/**
 * Performance Appraisal Service (HR)
 *
 * Reproduces the ZCC Performance Appraisal template: header block, Section 1
 * objectives, Section 2 questions (staff + supervisor comment), Section 3
 * competencies (reviewee + reviewer rating 1-5), Annual Training Plan and the
 * staff / appraiser signatures. The template's fixed wording lives once in
 * appraisal_question_defs / appraisal_competency_defs; creating an appraisal
 * copies one row per definition, so every appraisal opens pre-populated.
 *
 * Workflow
 *   DRAFT ─submit→ SUBMITTED ─(reviewer saves or acts)→ UNDER_REVIEW
 *   SUBMITTED / UNDER_REVIEW ─approve→ APPROVED ─file (HR Office)→ FILED
 *                            ─return→ RETURNED ─submit→ SUBMITTED
 *                            ─reject→ REJECTED (final)
 *
 * Who reviews (by the appraisee's role, as for floats and leave, or by the
 * position on the appraisal when that ranks higher — see titleTier)
 *   Head of Department (HEAD_OF_PROGRAMS or a "Head of ..." title), and ADMIN
 *                                → the General Secretary's desk: any Super
 *                                  Admin. Reuses isGsTrackRole; the GS is the
 *                                  Super Admin account titled as such.
 *   Named staff routed to the GS for leave (leaveApproval's
 *   GS_APPROVED_LEAVE_USER_IDS, e.g. Kudzai Gwamanda) → the GS desk too.
 *   Department Lead (PROGRAM_LEAD or a "... Lead" title)
 *                                → their department's Head of Department
 *                                  (the GS desk if the department has none).
 *   everyone else (Projects Officer, IT Officer, Programs Intern, Accounts
 *   Clerk, General Hand, ...)    → their department's HOD or Leads, one shared
 *                                  queue (the GS desk if it has neither).
 *
 * Signatures: on submitting / approving, the signer may add their saved
 * signature image (uploaded once, kept in user_signatures). A copy is taken
 * for the appraisal, so replacing the saved image later never alters a signed
 * appraisal. The PDF shows the image above the typed name.
 *   The Super Admin may act on any appraisal, as for leave. Nobody reviews
 *   their own.
 * The first reviewer to save or act claims it (reviewer_user_id); from then on
 * only that reviewer, or a Super Admin, acts on it.
 *
 * Who sees what
 *   The appraisee: their own, at every status.
 *   A reviewer: what is routed to them now, and what they reviewed before.
 *   The HR Office (hasFullHrAccess: Super Admin, Admin & HR HOP/Lead): every
 *   appraisal once submitted — drafts stay private to the appraisee.
 */

const fs = require('fs');
const path = require('path');
const { query, transaction } = require('../config/database');
const { dirFor, resolveStoredPath } = require('../config/uploads');
const { ROLES, isGsTrackRole, hasFullHrAccess } = require('../config/roles');
const { isGsApprovedLeaveUser } = require('./leaveApproval.service');
const hrService = require('./hr.service');

class AppraisalError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = (m) => new AppraisalError(400, m);
const forbidden = (m) => new AppraisalError(403, m);
const notFound = (m) => new AppraisalError(404, m);
const conflict = (m) => new AppraisalError(409, m);

const STATUS = {
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  RETURNED: 'RETURNED',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  FILED: 'FILED',
};
const OWNER_EDITABLE = [STATUS.DRAFT, STATUS.RETURNED];
const PENDING_REVIEW = [STATUS.SUBMITTED, STATUS.UNDER_REVIEW];
/** Statuses with no further action: a new appraisal may be started. */
const CLOSED = [STATUS.APPROVED, STATUS.REJECTED, STATUS.FILED];

const STAFF_LEVELS = ['GENERAL', 'OFFICER', 'MANAGEMENT', 'SENIOR_MANAGEMENT'];
const levelRank = (level) => STAFF_LEVELS.indexOf(level);

/** Template ratings scale (Section 3). */
const RATING_SCALE = [
  { value: 5, label: 'Highly competent', description: 'Performance significantly and consistently exceeds position requirements and expectations. Performance is far above what is normally expected of someone at this level.' },
  { value: 4, label: 'More than Competent', description: 'Performance consistently exceeds position requirements and expectations. Performance is far above what is normally expected of someone at this level.' },
  { value: 3, label: 'Competent', description: 'Performance consistently meets position requirements and expectations. Performance is equal to what is normally expected of someone at this level.' },
  { value: 2, label: 'Training/ Development Recommended', description: 'Performance is below position requirements and expectations. Performance is below what is normally expected of someone at this level.' },
  { value: 1, label: 'Needing Significant Improvement', description: 'Performance is significantly and consistently below position requirements and expectations. Performance is far below what is normally expected of someone at this level.' },
];

/**
 * Competencies rated only for approvers (user decision 2026-12-06): Leadership
 * applies to staff who approve others' work — Heads of Department, Leads and
 * the Super Admin. For everyone else it is hidden and never required.
 */
const APPROVER_ONLY_KEYS = ['leadership'];
const APPROVER_ROLES = [ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD];

/**
 * Seniority read from a job title (user decision 2026-12-15):
 *   'HOD'  — Head of Department (any "Head of ..."), Deputy General Secretary:
 *            approved by the General Secretary or the Super Admin.
 *   'LEAD' — Department Lead (any "... Lead"): approved by their HOD.
 *   null   — everyone else (Projects Officer, IT Officer, Programs Intern,
 *            Accounts Clerk, General Hand, ...): approved by their Lead or HOD.
 * Kept in step with appraisalApproverFor in frontend/src/utils/jobTitles.ts.
 */
const titleTier = (title) => {
  const t = String(title || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (!t) return null;
  if (t.startsWith('head of ') || t === 'hod' || t === 'deputy general secretary') return 'HOD';
  if (t === 'lead' || t.endsWith(' lead')) return 'LEAD';
  return null;
};

const competencyApplies = (key, employeeRole, position) =>
  !APPROVER_ONLY_KEYS.includes(key) || APPROVER_ROLES.includes(employeeRole) || Boolean(titleTier(position));

const GS_JOB_TITLE = 'General Secretary';

/**
 * Appraisal periods (user decision 2026-12-06): staff are appraised every six
 * months and every year. Stored in review_schedule with review_year; one
 * appraisal per staff member per period and year (a REJECTED one may be redone).
 */
const REVIEW_SCHEDULES = {
  MID_YEAR: '6-month review (mid-year)',
  ANNUAL: 'Annual review',
};
const MIN_REVIEW_YEAR = 2020;

/**
 * Accounts with a zero leave-accrual rate are secondary/system accounts; they
 * may not apply for leave and, by the same rule, may not be appraised
 * (user decision 2026-12-06). Reuses hr.service's isZeroRateEmployee so the
 * two modules agree on who is zero-rate.
 */
const ZERO_RATE_APPRAISAL_MESSAGE =
  'This account does not accrue leave (0 days a month), so it cannot be used for a performance appraisal. '
  + 'Please use your main staff account, or contact the system administrator.';

async function isZeroRateUser(userId) {
  const emp = await query('SELECT id FROM hr_employees WHERE user_id = ? ORDER BY is_active DESC, id DESC LIMIT 1', [userId]);
  if (!emp.length) return false;
  // isZeroRateEmployee takes a connection; give it the pool through the same shape.
  return hrService.isZeroRateEmployee({ execute: async (sql, params) => [await query(sql, params)] }, emp[0].id);
}

async function assertMayBeAppraised(userId) {
  if (await isZeroRateUser(userId)) throw forbidden(ZERO_RATE_APPRAISAL_MESSAGE);
}

/** Default period for a new appraisal: the mid-year review until September, then the annual. */
/** Default reporting period for a schedule and year: 1 Jan to 30 Jun, or the whole year. */
const defaultReportingPeriod = (schedule, year) => ({
  period_start: `${year}-01-01`,
  period_end: schedule === 'MID_YEAR' ? `${year}-06-30` : `${year}-12-31`,
});

const defaultPeriod = () => {
  const [y, m] = today().split('-').map(Number);
  return { review_schedule: m <= 9 ? 'MID_YEAR' : 'ANNUAL', review_year: y };
};

// ── small helpers ───────────────────────────────────────────────────────────

/** "First Last", ignoring stray spaces stored in the name columns. */
const fullName = (first, last) =>
  [first, last].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
const userName = (user) => fullName(user.first_name, user.last_name) || user.email || `User ${user.id}`;
/** Today's calendar date in Harare (the server clock runs on UTC). */
const ORG_TIME_ZONE = 'Africa/Harare';
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ORG_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());

const text = (v, max, field) => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const s = String(v).trim();
  if (max && s.length > max) throw badRequest(`${field} is too long (at most ${max} characters)`);
  return s === '' ? null : s;
};

const rating = (v, field) => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 5) throw badRequest(`${field} must be a whole number from 1 to 5`);
  return n;
};

const dateOrNull = (v, field) => {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw badRequest(`${field} must be a date (YYYY-MM-DD)`);
  return s;
};

/** Reporting period sanity: both or neither, and "to" not before "from". */
const assertReportingPeriod = (start, end) => {
  if (start && end && String(end) < String(start)) throw badRequest('The reporting period cannot end before it starts');
};

/** "3 years 4 months" from a hire date, for the "Length of time in post" default. */
const lengthInPost = (hireDate) => {
  if (!hireDate) return null;
  const start = new Date(hireDate);
  if (Number.isNaN(start.getTime())) return null;
  const now = new Date();
  let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
  if (now.getDate() < start.getDate()) months -= 1;
  if (months < 0) return null;
  const y = Math.floor(months / 12);
  const m = months % 12;
  const parts = [];
  if (y) parts.push(`${y} year${y === 1 ? '' : 's'}`);
  if (m || !y) parts.push(`${m} month${m === 1 ? '' : 's'}`);
  return parts.join(' ');
};

/** Default staff level from the system role; the appraisee may change it in draft. */
const defaultStaffLevel = (role) => {
  if (role === ROLES.ADMIN || role === ROLES.HEAD_OF_PROGRAMS) return 'SENIOR_MANAGEMENT';
  if (role === ROLES.PROGRAM_LEAD) return 'MANAGEMENT';
  return 'GENERAL';
};

/** Is this question shown for this staff level? (min_staff_level NULL = everyone) */
const questionApplies = (def, staffLevel) =>
  !def.min_staff_level || levelRank(staffLevel) >= levelRank(def.min_staff_level);

// ── routing ─────────────────────────────────────────────────────────────────

const TRACK = { GS: 'GS', HOD: 'HOD', DEPARTMENT: 'DEPARTMENT' };

/** Active approvers in a department: { hods, leads } user rows. */
async function departmentApprovers(departmentId) {
  const rows = await query(
    `SELECT u.id, u.first_name, u.last_name, u.email, r.role_name
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.department_id = ? AND u.is_active = TRUE AND u.deleted_at IS NULL
        AND r.role_name IN (?, ?)`,
    [departmentId, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD]
  );
  return {
    hods: rows.filter((r) => r.role_name === ROLES.HEAD_OF_PROGRAMS),
    leads: rows.filter((r) => r.role_name === ROLES.PROGRAM_LEAD),
  };
}

/**
 * Which desk reviews this appraisal. `a` needs employee_role, employee_user_id
 * and department_id. `approvers` is departmentApprovers(a.department_id).
 */
function reviewTrack(a, approvers) {
  const tier = titleTier(a.position);
  if (isGsTrackRole(a.employee_role) || a.employee_role === ROLES.ADMIN || tier === 'HOD') return TRACK.GS;
  if (isGsApprovedLeaveUser(a.employee_user_id)) return TRACK.GS;
  const hods = approvers.hods.filter((u) => Number(u.id) !== Number(a.employee_user_id));
  const leads = approvers.leads.filter((u) => Number(u.id) !== Number(a.employee_user_id));
  if (a.employee_role === ROLES.PROGRAM_LEAD || tier === 'LEAD') return hods.length ? TRACK.HOD : TRACK.GS;
  return hods.length || leads.length ? TRACK.DEPARTMENT : TRACK.GS;
}

/** May `user` review `a` right now? `approvers` as for reviewTrack. */
function canReviewNow(user, a, approvers) {
  if (!user || !a) return false;
  if (!PENDING_REVIEW.includes(a.status)) return false;
  if (Number(user.id) === Number(a.employee_user_id)) return false;

  // Super Admin oversight: any appraisal but their own.
  if (user.role === ROLES.ADMIN) return true;

  // Claimed: only the claiming reviewer (or a Super Admin, above).
  if (a.status === STATUS.UNDER_REVIEW && a.reviewer_user_id) {
    return Number(a.reviewer_user_id) === Number(user.id);
  }

  const sameDept = Number(user.department_id) === Number(a.department_id);
  switch (reviewTrack(a, approvers)) {
    case TRACK.HOD:
      return sameDept && user.role === ROLES.HEAD_OF_PROGRAMS;
    case TRACK.DEPARTMENT:
      return sameDept && [ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role);
    default:
      return false; // GS track: Super Admin only (handled above)
  }
}

/** Default "Supervisor" name for the header: who will review it. */
async function defaultSupervisorName(employee, approvers, position) {
  const track = reviewTrack(
    { employee_role: employee.role, employee_user_id: employee.id, department_id: employee.department_id, position },
    approvers
  );
  if (track === TRACK.HOD || (track === TRACK.DEPARTMENT && approvers.hods.length)) {
    const hod = approvers.hods.find((u) => Number(u.id) !== Number(employee.id));
    if (hod) return userName(hod);
  }
  if (track === TRACK.DEPARTMENT) {
    const lead = approvers.leads.find((u) => Number(u.id) !== Number(employee.id));
    if (lead) return userName(lead);
  }
  const gs = await query(
    `SELECT u.id, u.first_name, u.last_name, u.email
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.role_name = ? AND u.job_title = ? AND u.is_active = TRUE AND u.deleted_at IS NULL
      ORDER BY u.id LIMIT 1`,
    [ROLES.ADMIN, GS_JOB_TITLE]
  );
  return gs.length ? userName(gs[0]) : null;
}

// ── loading ─────────────────────────────────────────────────────────────────

const HEADER_SELECT = `
  SELECT a.*,
         eu.first_name AS employee_first_name, eu.last_name AS employee_last_name,
         eu.email AS employee_email, er.role_name AS employee_role,
         d.department_name, d.department_code,
         ru.first_name AS reviewer_first_name, ru.last_name AS reviewer_last_name,
         fu.first_name AS filed_by_first_name, fu.last_name AS filed_by_last_name,
         he.employee_number
    FROM appraisals a
    JOIN users eu ON eu.id = a.employee_user_id
    JOIN roles er ON er.id = eu.role_id
    JOIN departments d ON d.id = a.department_id
    LEFT JOIN users ru ON ru.id = a.reviewer_user_id
    LEFT JOIN users fu ON fu.id = a.filed_by
    LEFT JOIN hr_employees he ON he.id = a.employee_id`;

const shapeHeader = (row) => {
  const {
    employee_first_name, employee_last_name, reviewer_first_name, reviewer_last_name,
    filed_by_first_name, filed_by_last_name, ...rest
  } = row;
  return {
    ...rest,
    employee_name: fullName(employee_first_name, employee_last_name) || row.employee_email,
    reviewer_name: fullName(reviewer_first_name, reviewer_last_name) || null,
    filed_by_name: fullName(filed_by_first_name, filed_by_last_name) || null,
    review_schedule_label: REVIEW_SCHEDULES[row.review_schedule] || row.review_schedule || null,
  };
};

async function loadHeader(id) {
  const rows = await query(`${HEADER_SELECT} WHERE a.id = ?`, [id]);
  if (!rows.length) throw notFound('Appraisal not found');
  return shapeHeader(rows[0]);
}

/** May `user` open this appraisal at all? */
function canView(user, a, approvers) {
  if (!user || !a) return false;
  if (Number(user.id) === Number(a.employee_user_id)) return true;
  if (a.status === STATUS.DRAFT) return false; // private until submitted
  if (hasFullHrAccess(user)) return true;
  if (a.reviewer_user_id && Number(a.reviewer_user_id) === Number(user.id)) return true;
  return canReviewNow(user, a, approvers);
}

/** What the user may do with this appraisal, for the UI and the guards. */
function permissionsFor(user, a, approvers) {
  const isOwner = Number(user.id) === Number(a.employee_user_id);
  return {
    is_owner: isOwner,
    can_edit: isOwner && OWNER_EDITABLE.includes(a.status),
    can_submit: isOwner && OWNER_EDITABLE.includes(a.status),
    can_delete: isOwner && a.status === STATUS.DRAFT && !a.submitted_at,
    can_review: canReviewNow(user, a, approvers),
    can_file: hasFullHrAccess(user) && a.status === STATUS.APPROVED,
  };
}

async function loadSections(id, employeeRole, position) {
  const [objectives, questions, competencies, training, signatures, audit] = await Promise.all([
    query(
      `SELECT id, row_no, objective, indicator, time_frame, performance_status, comments, sort_order
         FROM appraisal_objectives WHERE appraisal_id = ? ORDER BY sort_order, id`, [id]),
    query(
      `SELECT q.id, q.question_key, q.staff_comment, q.supervisor_comment, q.sort_order,
              qd.label, qd.prompt, qd.min_staff_level
         FROM appraisal_questions q
         LEFT JOIN appraisal_question_defs qd ON qd.question_key = q.question_key
        WHERE q.appraisal_id = ? ORDER BY q.sort_order, q.id`, [id]),
    query(
      `SELECT c.id, c.competency_key, c.reviewee_rating, c.reviewer_rating, c.comment, c.sort_order,
              cd.label, cd.description, COALESCE(cd.is_overall, 0) AS is_overall
         FROM appraisal_competencies c
         LEFT JOIN appraisal_competency_defs cd ON cd.competency_key = c.competency_key
        WHERE c.appraisal_id = ? ORDER BY c.sort_order, c.id`, [id]),
    query(
      `SELECT id, training_needed, how_met, timing, benefit, sort_order
         FROM appraisal_training_plan WHERE appraisal_id = ? ORDER BY sort_order, id`, [id]),
    query(
      `SELECT id, role, signed_by, signed_name, signed_date, signature_path, created_at
         FROM appraisal_signatures WHERE appraisal_id = ? ORDER BY FIELD(role, 'STAFF', 'APPRAISER')`, [id]),
    getAuditRows(id),
  ]);
  return {
    objectives,
    questions,
    competencies: competencies.map((c) => ({
      ...c,
      is_overall: Boolean(Number(c.is_overall)),
      approvers_only: APPROVER_ONLY_KEYS.includes(c.competency_key),
      applies: competencyApplies(c.competency_key, employeeRole, position),
    })),
    training_plan: training,
    // The image goes out as a data URL (small, and needs no second authorised
    // request); the stored path never leaves the server.
    signatures: signatures.map(({ signature_path: p, ...s }) => ({ ...s, image: imageDataUrl(p) })),
    audit,
  };
}

function getAuditRows(id) {
  return query(
    `SELECT au.id, au.action, au.from_status, au.to_status, au.comment, au.created_at,
            au.actor_user_id, u.first_name, u.last_name
       FROM appraisal_audit au LEFT JOIN users u ON u.id = au.actor_user_id
      WHERE au.appraisal_id = ? ORDER BY au.created_at, au.id`,
    [id]
  ).then((rows) => rows.map(({ first_name, last_name, ...r }) => ({ ...r, actor_name: fullName(first_name, last_name) || null })));
}

const audit = (conn, id, user, action, from, to, comment = null) =>
  conn.query(
    `INSERT INTO appraisal_audit (appraisal_id, actor_user_id, action, from_status, to_status, comment)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, user.id, action, from, to, comment]
  );

// ── section writers (inside a transaction) ──────────────────────────────────

/** Replace Section 1 rows. `fields` limits which columns a reviewer may touch. */
async function writeObjectives(conn, id, rows, mode) {
  if (!Array.isArray(rows)) throw badRequest('objectives must be a list');
  if (mode === 'owner') {
    await conn.query('DELETE FROM appraisal_objectives WHERE appraisal_id = ?', [id]);
    let n = 0;
    for (const r of rows) {
      const row = {
        objective: text(r.objective, null, 'Performance objective'),
        indicator: text(r.indicator, null, 'Performance deliverable'),
        time_frame: text(r.time_frame, 100, 'Time frame'),
        performance_status: text(r.performance_status, 100, 'Performance status'),
        comments: text(r.comments, null, 'Comments'),
      };
      if (!Object.values(row).some((v) => v)) continue; // skip blank rows
      n += 1;
      await conn.query(
        `INSERT INTO appraisal_objectives
           (appraisal_id, row_no, objective, indicator, time_frame, performance_status, comments, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, n, row.objective, row.indicator, row.time_frame, row.performance_status, row.comments, n]
      );
    }
    return;
  }
  // Reviewer: only the status and comments of existing rows.
  for (const r of rows) {
    if (!r.id) continue;
    await conn.query(
      `UPDATE appraisal_objectives SET performance_status = ?, comments = ?
        WHERE id = ? AND appraisal_id = ?`,
      [text(r.performance_status, 100, 'Performance status') ?? null, text(r.comments, null, 'Comments') ?? null, r.id, id]
    );
  }
}

/** Section 2: the owner writes staff_comment, the reviewer supervisor_comment. */
async function writeQuestions(conn, id, rows, mode) {
  if (!Array.isArray(rows)) throw badRequest('questions must be a list');
  const column = mode === 'owner' ? 'staff_comment' : 'supervisor_comment';
  for (const r of rows) {
    if (!r.question_key) continue;
    const value = text(mode === 'owner' ? r.staff_comment : r.supervisor_comment, null, 'Comment');
    if (value === undefined) continue;
    await conn.query(
      `UPDATE appraisal_questions SET ${column} = ? WHERE appraisal_id = ? AND question_key = ?`,
      [value, id, r.question_key]
    );
  }
}

/**
 * Section 3: the owner writes reviewee_rating, the reviewer reviewer_rating.
 * The single "Reason for rating / comment" box is shared, as on paper: the
 * owner fills it in draft and the reviewer may extend it during review.
 * The "overall" row is mirrored onto the appraisal header.
 */
async function writeCompetencies(conn, id, rows, mode) {
  if (!Array.isArray(rows)) throw badRequest('competencies must be a list');
  const ratingColumn = mode === 'owner' ? 'reviewee_rating' : 'reviewer_rating';
  for (const r of rows) {
    if (!r.competency_key) continue;
    const label = r.competency_key.replace(/_/g, ' ');
    const value = rating(mode === 'owner' ? r.reviewee_rating : r.reviewer_rating, `Rating for ${label}`);
    const comment = text(r.comment, null, 'Comment');
    const sets = [];
    const params = [];
    if (value !== undefined) { sets.push(`${ratingColumn} = ?`); params.push(value); }
    if (comment !== undefined) { sets.push('comment = ?'); params.push(comment); }
    if (!sets.length) continue;
    await conn.query(
      `UPDATE appraisal_competencies SET ${sets.join(', ')} WHERE appraisal_id = ? AND competency_key = ?`,
      [...params, id, r.competency_key]
    );
  }
  await syncOverall(conn, id);
}

async function syncOverall(conn, id) {
  await conn.query(
    `UPDATE appraisals a
       JOIN appraisal_competencies c ON c.appraisal_id = a.id
       JOIN appraisal_competency_defs cd ON cd.competency_key = c.competency_key AND cd.is_overall = 1
        SET a.overall_reviewee_rating = c.reviewee_rating,
            a.overall_reviewer_rating = c.reviewer_rating,
            a.overall_comment = c.comment
      WHERE a.id = ?`,
    [id]
  );
}

/** Annual Training Plan: replaced as a whole (completed jointly). */
async function writeTraining(conn, id, rows) {
  if (!Array.isArray(rows)) throw badRequest('training_plan must be a list');
  await conn.query('DELETE FROM appraisal_training_plan WHERE appraisal_id = ?', [id]);
  let n = 0;
  for (const r of rows) {
    const row = {
      training_needed: text(r.training_needed, null, 'Training needed'),
      how_met: text(r.how_met, null, 'How it will be met'),
      timing: text(r.timing, 100, 'Timing'),
      benefit: text(r.benefit, null, 'Benefit'),
    };
    if (!Object.values(row).some((v) => v)) continue;
    n += 1;
    await conn.query(
      `INSERT INTO appraisal_training_plan (appraisal_id, training_needed, how_met, timing, benefit, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, row.training_needed, row.how_met, row.timing, row.benefit, n]
    );
  }
}

/**
 * Sign as STAFF or APPRAISER. With useImage, the signer's saved signature
 * image is copied for this appraisal (see snapshotSignature).
 */
async function sign(conn, id, role, user, signedName, useImage = false) {
  const imagePath = useImage ? await snapshotSignature(user.id, id, role) : null;
  await conn.query(
    `INSERT INTO appraisal_signatures (appraisal_id, role, signed_by, signed_name, signed_date, signature_path)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE signed_by = VALUES(signed_by), signed_name = VALUES(signed_name),
                             signed_date = VALUES(signed_date), signature_path = VALUES(signature_path),
                             created_at = CURRENT_TIMESTAMP`,
    [id, role, user.id, signedName || userName(user), today(), imagePath]
  );
}

// ── signature images ────────────────────────────────────────────────────────

const SIGNATURE_MAX_BYTES = 1024 * 1024; // 1 MB
const SIGNATURE_TYPES = { png: 'image/png', jpg: 'image/jpeg' };

/** 'png' | 'jpg' from the file's first bytes (the declared type is not trusted). */
const imageKind = (buf) => {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  return null;
};

/** A stored image as a data URL, or null when there is none / it is missing. */
function imageDataUrl(storedPath) {
  const file = resolveStoredPath(storedPath);
  if (!file) return null;
  try {
    const buf = fs.readFileSync(file);
    const kind = imageKind(buf);
    return kind ? `data:${SIGNATURE_TYPES[kind]};base64,${buf.toString('base64')}` : null;
  } catch (err) {
    console.error('Could not read signature image:', err.message);
    return null;
  }
}

/** Copy the user's saved signature for one appraisal; returns the copy's path. */
async function snapshotSignature(userId, appraisalId, role) {
  const rows = await query('SELECT file_path FROM user_signatures WHERE user_id = ?', [userId]);
  const source = rows.length ? resolveStoredPath(rows[0].file_path) : null;
  if (!source) throw badRequest('You have no saved signature image. Upload one first, or sign with your name only.');
  const dir = dirFor('SIGNATURE');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `appraisal-${appraisalId}-${role.toLowerCase()}-${Date.now()}${path.extname(source)}`);
  fs.copyFileSync(source, target);
  return target;
}

// ── completeness checks ─────────────────────────────────────────────────────

/** Ratings that must be present before submit (reviewee) / approve (reviewer). */
async function missingRatings(id, column, employeeRole, position, runner = query) {
  const rows = await runner(
    `SELECT COALESCE(cd.label, c.competency_key) AS label, c.competency_key
       FROM appraisal_competencies c
       LEFT JOIN appraisal_competency_defs cd ON cd.competency_key = c.competency_key
      WHERE c.appraisal_id = ? AND c.${column} IS NULL`,
    [id]
  );
  return rows.filter((r) => competencyApplies(r.competency_key, employeeRole, position)).map((r) => r.label);
}

// ── the service ─────────────────────────────────────────────────────────────

const appraisalService = {
  STATUS,
  RATING_SCALE,
  STAFF_LEVELS,
  REVIEW_SCHEDULES,

  /**
   * May the signed-in user start an appraisal, and for which periods?
   * { can_start, blocked_reason, open_appraisal, schedules, default_schedule, default_year, taken }
   */
  async getContext(user) {
    const zeroRate = await isZeroRateUser(user.id);
    const open = await query(
      `SELECT id, status FROM appraisals WHERE employee_user_id = ? AND status NOT IN (?, ?, ?) LIMIT 1`,
      [user.id, ...CLOSED]
    );
    const taken = await query(
      `SELECT review_schedule, review_year, status FROM appraisals
        WHERE employee_user_id = ? AND status <> 'REJECTED' AND review_year IS NOT NULL`,
      [user.id]
    );
    let blocked = null;
    if (zeroRate) blocked = ZERO_RATE_APPRAISAL_MESSAGE;
    else if (!user.department_id) blocked = 'Your account has no department; ask HR to set it first.';
    const def = defaultPeriod();
    return {
      can_start: !blocked && !open.length,
      blocked_reason: blocked,
      open_appraisal: open[0] || null,
      schedules: Object.entries(REVIEW_SCHEDULES).map(([value, label]) => ({ value, label })),
      default_schedule: def.review_schedule,
      default_year: def.review_year,
      taken,
    };
  },

  /** Template definitions and scale, for building the form. */
  async getTemplate() {
    const [questions, competencies] = await Promise.all([
      query(`SELECT question_key, label, prompt, min_staff_level, sort_order
               FROM appraisal_question_defs WHERE is_active = 1 ORDER BY sort_order`),
      query(`SELECT competency_key, label, description, is_overall, sort_order
               FROM appraisal_competency_defs WHERE is_active = 1 ORDER BY sort_order`),
    ]);
    return {
      questions,
      competencies: competencies.map((c) => ({
        ...c,
        is_overall: Boolean(Number(c.is_overall)),
        approvers_only: APPROVER_ONLY_KEYS.includes(c.competency_key),
      })),
      rating_scale: RATING_SCALE,
      staff_levels: STAFF_LEVELS,
    };
  },

  /**
   * Start an appraisal for the signed-in user, pre-filled from their records
   * and pre-populated with the template's rows. One open appraisal at a time.
   */
  async create(data, user) {
    const open = await query(
      `SELECT id, status FROM appraisals
        WHERE employee_user_id = ? AND status NOT IN (?, ?, ?) LIMIT 1`,
      [user.id, ...CLOSED]
    );
    if (open.length) {
      throw conflict(`You already have an appraisal in progress (#${open[0].id}, ${open[0].status}). Finish it first.`);
    }
    if (!user.department_id) throw badRequest('Your account has no department; ask HR to set it first.');
    await assertMayBeAppraised(user.id);

    const def = defaultPeriod();
    const schedule = data.review_schedule !== undefined ? String(data.review_schedule) : def.review_schedule;
    if (!REVIEW_SCHEDULES[schedule]) throw badRequest('Choose the period: 6-month review or Annual review');
    const year = data.review_year !== undefined ? Number(data.review_year) : def.review_year;
    if (!Number.isInteger(year) || year < MIN_REVIEW_YEAR || year > def.review_year + 1) {
      throw badRequest(`Choose a year from ${MIN_REVIEW_YEAR} to ${def.review_year + 1}`);
    }
    const dup = await query(
      `SELECT id, status FROM appraisals
        WHERE employee_user_id = ? AND review_schedule = ? AND review_year = ? AND status <> 'REJECTED' LIMIT 1`,
      [user.id, schedule, year]
    );
    if (dup.length) {
      throw conflict(`You already have a ${REVIEW_SCHEDULES[schedule]} for ${year} (#${dup[0].id}, ${dup[0].status}).`);
    }

    const emp = await query(
      'SELECT id, position_title, hire_date FROM hr_employees WHERE user_id = ? ORDER BY is_active DESC, id DESC LIMIT 1',
      [user.id]
    );
    const employee = emp[0] || null;
    const approvers = await departmentApprovers(user.department_id);

    const staffLevel = data.staff_level !== undefined ? data.staff_level : defaultStaffLevel(user.role);
    if (!STAFF_LEVELS.includes(staffLevel)) throw badRequest('Unknown staff level');

    const position = text(data.position, 255, 'Position') ?? ((employee && employee.position_title) || user.job_title || null);
    const header = {
      review_date: dateOrNull(data.review_date, 'Date of review') ?? today(),
      length_in_post: text(data.length_in_post, 100, 'Length of time in post') ?? lengthInPost(employee && employee.hire_date),
      supervisor_name: text(data.supervisor_name, 255, 'Supervisor')
        ?? await defaultSupervisorName({ ...user }, approvers, position),
      position,
      overall_deliverables: text(data.overall_deliverables, null, 'Overall performance deliverables') ?? null,
    };

    const reporting = defaultReportingPeriod(schedule, year);
    if (data.period_start !== undefined) reporting.period_start = dateOrNull(data.period_start, 'Reporting period from');
    if (data.period_end !== undefined) reporting.period_end = dateOrNull(data.period_end, 'Reporting period to');
    assertReportingPeriod(reporting.period_start, reporting.period_end);

    const id = await transaction(async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO appraisals
           (employee_user_id, employee_id, department_id, review_date, length_in_post, supervisor_name,
            position, review_schedule, review_year, period_start, period_end, overall_deliverables,
            staff_level, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?)`,
        [user.id, employee ? employee.id : null, user.department_id, header.review_date, header.length_in_post,
          header.supervisor_name, header.position, schedule, year, reporting.period_start, reporting.period_end,
          header.overall_deliverables, staffLevel, user.id]
      );
      const newId = res.insertId;
      await conn.query(
        `INSERT INTO appraisal_questions (appraisal_id, question_key, sort_order)
         SELECT ?, question_key, sort_order FROM appraisal_question_defs WHERE is_active = 1`,
        [newId]
      );
      await conn.query(
        `INSERT INTO appraisal_competencies (appraisal_id, competency_key, sort_order)
         SELECT ?, competency_key, sort_order FROM appraisal_competency_defs WHERE is_active = 1`,
        [newId]
      );
      await audit(conn, newId, user, 'CREATED', null, STATUS.DRAFT, `${REVIEW_SCHEDULES[schedule]} ${year}`);
      return newId;
    });
    return this.get(id, user);
  },

  /** One appraisal with every section, its trail, and what the caller may do. */
  async get(id, user) {
    const a = await loadHeader(id);
    const approvers = await departmentApprovers(a.department_id);
    if (!canView(user, a, approvers)) throw forbidden('You do not have access to this appraisal');
    const sections = await loadSections(id, a.employee_role, a.position);
    return {
      ...a,
      ...sections,
      // Questions hidden for this staff level stay stored but are flagged.
      questions: sections.questions.map((q) => ({ ...q, applies: questionApplies(q, a.staff_level) })),
      review_track: reviewTrack(a, approvers),
      permissions: permissionsFor(user, a, approvers),
    };
  },

  async getAudit(id, user) {
    const a = await loadHeader(id);
    const approvers = await departmentApprovers(a.department_id);
    if (!canView(user, a, approvers)) throw forbidden('You do not have access to this appraisal');
    return getAuditRows(id);
  },

  /**
   * Lists, by view:
   *   mine   — the caller's own appraisals (default)
   *   queue  — waiting on the caller as reviewer
   *   filing — APPROVED and FILED, for the HR Office
   *   all    — every submitted appraisal, for the HR Office (filters: status, department_id)
   *   reviewed — appraisals the caller reviewed
   */
  async list(filters, user) {
    const view = filters.view || 'mine';
    const where = [];
    const params = [];

    if (view === 'mine') {
      where.push('a.employee_user_id = ?'); params.push(user.id);
    } else if (view === 'reviewed') {
      where.push('a.reviewer_user_id = ?'); params.push(user.id);
    } else if (view === 'queue') {
      where.push('a.status IN (?, ?)'); params.push(...PENDING_REVIEW);
      where.push('a.employee_user_id <> ?'); params.push(user.id);
      if (user.role !== ROLES.ADMIN) { where.push('a.department_id = ?'); params.push(user.department_id); }
    } else if (view === 'filing' || view === 'all') {
      if (!hasFullHrAccess(user)) throw forbidden('Only the HR Office sees all appraisals');
      if (view === 'filing') { where.push('a.status IN (?, ?)'); params.push(STATUS.APPROVED, STATUS.FILED); }
      else { where.push('a.status <> ?'); params.push(STATUS.DRAFT); }
      if (filters.department_id) { where.push('a.department_id = ?'); params.push(Number(filters.department_id)); }
    } else {
      throw badRequest('Unknown view');
    }
    if (filters.status) { where.push('a.status = ?'); params.push(String(filters.status)); }

    const rows = (await query(
      `${HEADER_SELECT} WHERE ${where.join(' AND ')}
       ORDER BY COALESCE(a.submitted_at, a.created_at) DESC, a.id DESC`,
      params
    )).map(shapeHeader);

    if (view !== 'queue') return rows;

    // The queue's routing depends on each department's approvers.
    const cache = new Map();
    const result = [];
    for (const a of rows) {
      if (!cache.has(a.department_id)) cache.set(a.department_id, await departmentApprovers(a.department_id));
      if (canReviewNow(user, a, cache.get(a.department_id))) result.push(a);
    }
    return result;
  },

  /** The appraisee saves their draft (DRAFT / RETURNED). Any section may be sent. */
  async update(id, data, user) {
    const a = await loadHeader(id);
    if (Number(a.employee_user_id) !== Number(user.id)) throw forbidden('Only the staff member edits their own appraisal');
    if (!OWNER_EDITABLE.includes(a.status)) throw conflict(`This appraisal is ${a.status} and can no longer be edited`);

    const header = {
      review_date: dateOrNull(data.review_date, 'Date of review'),
      length_in_post: text(data.length_in_post, 100, 'Length of time in post'),
      supervisor_name: text(data.supervisor_name, 255, 'Supervisor'),
      position: text(data.position, 255, 'Position'),
      // review_schedule / review_year are fixed when the appraisal is started;
      // the reporting period within it may be adjusted (e.g. someone who joined mid-year).
      period_start: dateOrNull(data.period_start, 'Reporting period from'),
      period_end: dateOrNull(data.period_end, 'Reporting period to'),
      overall_deliverables: text(data.overall_deliverables, null, 'Overall performance deliverables'),
    };
    if (header.period_start !== undefined || header.period_end !== undefined) {
      assertReportingPeriod(
        header.period_start !== undefined ? header.period_start : a.period_start,
        header.period_end !== undefined ? header.period_end : a.period_end
      );
    }
    if (data.staff_level !== undefined) {
      if (!STAFF_LEVELS.includes(data.staff_level)) throw badRequest('Unknown staff level');
      header.staff_level = data.staff_level;
    }

    await transaction(async (conn) => {
      const sets = Object.entries(header).filter(([, v]) => v !== undefined);
      if (sets.length) {
        await conn.query(
          `UPDATE appraisals SET ${sets.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`,
          [...sets.map(([, v]) => v), id]
        );
      }
      if (data.objectives !== undefined) await writeObjectives(conn, id, data.objectives, 'owner');
      if (data.questions !== undefined) await writeQuestions(conn, id, data.questions, 'owner');
      if (data.competencies !== undefined) await writeCompetencies(conn, id, data.competencies, 'owner');
      if (data.training_plan !== undefined) await writeTraining(conn, id, data.training_plan);
    });
    return this.get(id, user);
  },

  /** The appraisee deletes a draft that was never submitted. */
  async remove(id, user) {
    const a = await loadHeader(id);
    if (Number(a.employee_user_id) !== Number(user.id)) throw forbidden('Only the staff member deletes their own draft');
    if (a.status !== STATUS.DRAFT || a.submitted_at) throw conflict('Only a draft that was never submitted can be deleted');
    await query('DELETE FROM appraisals WHERE id = ?', [id]);
    return { id, deleted: true };
  },

  /** DRAFT / RETURNED → SUBMITTED. Signs as the staff member. */
  async submit(id, user, body = {}) {
    const a = await loadHeader(id);
    if (Number(a.employee_user_id) !== Number(user.id)) throw forbidden('Only the staff member submits their own appraisal');
    if (!OWNER_EDITABLE.includes(a.status)) throw conflict(`This appraisal is ${a.status} and cannot be submitted`);
    await assertMayBeAppraised(user.id);

    const [objectives] = await Promise.all([
      query('SELECT COUNT(*) AS n FROM appraisal_objectives WHERE appraisal_id = ? AND objective IS NOT NULL', [id]),
    ]);
    if (!Number(objectives[0].n)) throw badRequest('Add at least one performance objective (Section 1) before submitting');
    if (!a.period_start || !a.period_end) throw badRequest('Enter the reporting period (from and to) before submitting');
    const missing = await missingRatings(id, 'reviewee_rating', a.employee_role, a.position);
    if (missing.length) throw badRequest(`Rate yourself on: ${missing.join(', ')}`);

    const approvers = await departmentApprovers(a.department_id);
    const track = reviewTrack(a, approvers);
    const signedName = text(body.signed_name, 255, 'Signature name') || a.employee_name;

    await transaction(async (conn) => {
      await conn.query(
        `UPDATE appraisals SET status = 'SUBMITTED', submitted_at = NOW(), reviewer_user_id = NULL WHERE id = ?`,
        [id]
      );
      await sign(conn, id, 'STAFF', user, signedName, Boolean(body.use_signature));
      await audit(conn, id, user, a.status === STATUS.RETURNED ? 'RESUBMITTED' : 'SUBMITTED',
        a.status, STATUS.SUBMITTED, track === TRACK.GS ? 'Routed to the General Secretary' : null);
    });
    return this.get(id, user);
  },

  /** Load + check the caller may review; claims a SUBMITTED appraisal. */
  async _forReview(id, user, conn) {
    const a = await loadHeader(id);
    const approvers = await departmentApprovers(a.department_id);
    if (!canReviewNow(user, a, approvers)) {
      if (!PENDING_REVIEW.includes(a.status)) throw conflict(`This appraisal is ${a.status}, not awaiting review`);
      throw forbidden('This appraisal is not routed to you');
    }
    if (a.status === STATUS.SUBMITTED || !a.reviewer_user_id || Number(a.reviewer_user_id) !== Number(user.id)) {
      await conn.query(
        `UPDATE appraisals SET status = 'UNDER_REVIEW', reviewer_user_id = ? WHERE id = ?`,
        [user.id, id]
      );
      if (a.status === STATUS.SUBMITTED) {
        await audit(conn, id, user, 'REVIEW_STARTED', STATUS.SUBMITTED, STATUS.UNDER_REVIEW);
      } else {
        await audit(conn, id, user, 'REVIEW_TAKEN_OVER', STATUS.UNDER_REVIEW, STATUS.UNDER_REVIEW,
          a.reviewer_name ? `Taken over from ${a.reviewer_name}` : null);
      }
    }
    return a;
  },

  /** The reviewer saves ratings and comments without deciding yet. */
  async saveReview(id, data, user) {
    await transaction(async (conn) => {
      await this._forReview(id, user, conn);
      await writeReviewerSections(conn, id, data);
    });
    return this.get(id, user);
  },

  /**
   * The reviewer decides. action: 'approve' | 'return' | 'reject'.
   * Any ratings / comments sent with it are saved first.
   */
  async decide(id, action, data, user) {
    if (!['approve', 'return', 'reject'].includes(action)) throw badRequest('Unknown review action');
    const comment = text(data.comment, null, 'Comment');
    if ((action === 'return' || action === 'reject') && !comment) {
      throw badRequest(action === 'return' ? 'Say what needs changing before returning it' : 'Give a reason for rejecting it');
    }

    await transaction(async (conn) => {
      const a = await this._forReview(id, user, conn);
      await writeReviewerSections(conn, id, data);

      if (action === 'approve') {
        const required = await missingRatings(id, 'reviewer_rating', a.employee_role, a.position,
          async (sql, params) => (await conn.query(sql, params))[0]);
        if (required.length) throw badRequest(`Give your rating for: ${required.join(', ')}`);

        await conn.query(
          `UPDATE appraisals SET status = 'APPROVED', reviewed_at = NOW(), reviewer_user_id = ? WHERE id = ?`,
          [user.id, id]
        );
        await sign(conn, id, 'APPRAISER', user, text(data.signed_name, 255, 'Signature name'), Boolean(data.use_signature));
        await audit(conn, id, user, 'APPROVED', STATUS.UNDER_REVIEW, STATUS.APPROVED, comment);
      } else if (action === 'return') {
        // Back to the staff member; they re-sign when they resubmit.
        await conn.query(
          `UPDATE appraisals SET status = 'RETURNED', reviewed_at = NOW() WHERE id = ?`, [id]);
        await conn.query(`DELETE FROM appraisal_signatures WHERE appraisal_id = ? AND role = 'STAFF'`, [id]);
        await audit(conn, id, user, 'RETURNED', STATUS.UNDER_REVIEW, STATUS.RETURNED, comment);
      } else {
        await conn.query(
          `UPDATE appraisals SET status = 'REJECTED', reviewed_at = NOW() WHERE id = ?`, [id]);
        await audit(conn, id, user, 'REJECTED', STATUS.UNDER_REVIEW, STATUS.REJECTED, comment);
      }
      return a;
    });
    return this.get(id, user);
  },

  /**
   * HR Office files an APPROVED appraisal. The controller then generates the
   * PDF from the filed record and stores it (setFiledDocument).
   */
  async file(id, user, { comment, documentPath } = {}) {
    if (!hasFullHrAccess(user)) throw forbidden('Only the HR Office files appraisals');
    const a = await loadHeader(id);
    if (a.status !== STATUS.APPROVED) throw conflict(`Only an APPROVED appraisal can be filed (this one is ${a.status})`);
    await transaction(async (conn) => {
      await conn.query(
        `UPDATE appraisals SET status = 'FILED', filed_at = NOW(), filed_by = ?, filed_document_path = ? WHERE id = ?`,
        [user.id, documentPath || null, id]
      );
      await audit(conn, id, user, 'FILED', STATUS.APPROVED, STATUS.FILED, text(comment, null, 'Comment') || null);
    });
    return this.get(id, user);
  },

  // ── My saved signature (reused when signing appraisals) ──

  /** { has_signature, image (data URL), updated_at } for the signed-in user. */
  async getMySignature(user) {
    const rows = await query('SELECT file_path, updated_at FROM user_signatures WHERE user_id = ?', [user.id]);
    const image = rows.length ? imageDataUrl(rows[0].file_path) : null;
    return { has_signature: Boolean(image), image, updated_at: image ? rows[0].updated_at : null };
  },

  /** Save (or replace) the signed-in user's signature image: PNG or JPEG, up to 1 MB. */
  async saveMySignature(user, file) {
    if (!file || !file.buffer) throw badRequest('Choose an image of your signature to upload');
    if (file.buffer.length > SIGNATURE_MAX_BYTES) throw badRequest('The signature image must be 1 MB or smaller');
    const kind = imageKind(file.buffer);
    if (!kind) throw badRequest('The signature must be a PNG or JPEG image');

    const dir = dirFor('SIGNATURE');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `user-${user.id}-${Date.now()}.${kind}`);
    fs.writeFileSync(target, file.buffer);

    const old = await query('SELECT file_path FROM user_signatures WHERE user_id = ?', [user.id]);
    await query(
      `INSERT INTO user_signatures (user_id, file_path) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE file_path = VALUES(file_path), updated_at = CURRENT_TIMESTAMP`,
      [user.id, target]
    );
    // Signed appraisals keep their own copies, so the old saved file can go.
    const oldFile = old.length ? resolveStoredPath(old[0].file_path) : null;
    if (oldFile && oldFile !== target) fs.promises.unlink(oldFile).catch(() => {});
    return this.getMySignature(user);
  },

  /** Remove the saved image. Appraisals already signed with it keep their copies. */
  async deleteMySignature(user) {
    const old = await query('SELECT file_path FROM user_signatures WHERE user_id = ?', [user.id]);
    await query('DELETE FROM user_signatures WHERE user_id = ?', [user.id]);
    const oldFile = old.length ? resolveStoredPath(old[0].file_path) : null;
    if (oldFile) fs.promises.unlink(oldFile).catch(() => {});
    return { has_signature: false, image: null, updated_at: null };
  },

  /** Record where the filed PDF was stored (called right after file()). */
  async setFiledDocument(id, documentPath) {
    await query('UPDATE appraisals SET filed_document_path = ? WHERE id = ? AND status = ?', [documentPath, id, STATUS.FILED]);
  },
};

/** Reviewer-side writes shared by saveReview and decide. */
async function writeReviewerSections(conn, id, data) {
  if (data.objectives !== undefined) await writeObjectives(conn, id, data.objectives, 'reviewer');
  if (data.questions !== undefined) await writeQuestions(conn, id, data.questions, 'reviewer');
  if (data.competencies !== undefined) await writeCompetencies(conn, id, data.competencies, 'reviewer');
  if (data.training_plan !== undefined) await writeTraining(conn, id, data.training_plan);
}

module.exports = appraisalService;
module.exports.AppraisalError = AppraisalError;
module.exports.titleTier = titleTier;
