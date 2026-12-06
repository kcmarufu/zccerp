/**
 * Monitoring & Evaluation Service
 *
 * Plans (the pyramid), the results framework under a plan (outcomes ->
 * outputs -> activities), activity schedules, and monthly implementation
 * records with their participant breakdown.
 *
 * Access (see the ME helpers in config/roles.js):
 *   - everyone views everything;
 *   - HSD/CPJS HOP+Leads edit plans of their own department, or
 *     organisation-wide ones; the Super Admin edits everything;
 *   - the activity's responsible person, in any department, schedules it and
 *     records its implementation.
 * Route-level permissions only open the door; every write here re-checks the
 * department/ownership rule against the row it is about to change.
 *
 * A CLOSED plan is frozen: nothing under it can change until an editor sets it
 * back to DRAFT or ACTIVE.
 *
 * Roll-ups live in meReport.service.js and are computed, never stored.
 */

const { query, transaction } = require('../config/database');
const {
  ROLES,
  canAuthorMePlans,
  canEditMePlan,
  canViewMePlan,
  canViewMeActivity,
  canRecordMeActivity,
  canManageMeSettings,
} = require('../config/roles');

// ============================================================================
// CONSTANTS AND SMALL HELPERS
// ============================================================================

/** Highest level first. A child plan must sit strictly below its parent. */
const PLAN_LEVELS = ['STRATEGIC_3YR', 'STRATEGIC_2YR', 'ANNUAL', 'SIX_MONTH', 'QUARTERLY', 'MONTHLY'];
const PLAN_STATUSES = ['DRAFT', 'ACTIVE', 'CLOSED'];
const ACTIVITY_STATUSES = ['NOT_SCHEDULED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const SCHEDULE_STATUSES = ['TO_CONFIRM', 'SCHEDULED', 'DONE'];
const PROGRESS_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETE'];
const CATEGORY_GROUPS = ['DEMOGRAPHIC', 'STAKEHOLDER'];
const WEEK_FLAGS = ['W1', 'W2', 'W3', 'W4', 'W5'];

/** Statuses a responsible person may set on their own activity. */
const IMPLEMENTER_ACTIVITY_STATUSES = ['IN_PROGRESS', 'COMPLETED'];

class MeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const badRequest = (m) => new MeError(400, m);
const forbidden = (m) => new MeError(403, m);
const notFound = (m) => new MeError(404, m);
const conflict = (m) => new MeError(409, m);

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);

/** Trimmed string or null. Throws when required and empty, or too long. */
const text = (value, label, { required = false, max = null } = {}) => {
  const s = value == null ? '' : String(value).trim();
  if (!s) {
    if (required) throw badRequest(`${label} is required`);
    return null;
  }
  if (max && s.length > max) throw badRequest(`${label} must be at most ${max} characters`);
  return s;
};

/** Integer id or null. */
const idOrNull = (value, label) => {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${label} is not valid`);
  return n;
};

const nonNegInt = (value, label) => {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw badRequest(`${label} must be a whole number of 0 or more`);
  return n;
};

const money = (value, label) => {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw badRequest(`${label} must be an amount of 0 or more`);
  if (n > 9999999999999.99) throw badRequest(`${label} is too large`);
  return Math.round(n * 100) / 100;
};

const bool = (value) => value === true || value === 1 || value === '1' || value === 'true';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' (validated as a real calendar date) or null. */
const dateOrNull = (value, label) => {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).slice(0, 10);
  if (!DATE_RE.test(s)) throw badRequest(`${label} must be a date (YYYY-MM-DD)`);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw badRequest(`${label} is not a real date`);
  }
  return s;
};

/** Accepts 'YYYY-MM' or 'YYYY-MM-DD'; returns the first of that month. */
const monthStartOrNull = (value, label) => {
  if (value === undefined || value === null || value === '') return null;
  const s = String(value).trim();
  const m = /^(\d{4})-(\d{2})(-\d{2})?$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw badRequest(`${label} must be a month (YYYY-MM)`);
  return `${m[1]}-${m[2]}-01`;
};

const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

const validYear = (value, label) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 2000 || n > 2100) throw badRequest(`${label} is not a valid year`);
  return n;
};

const validMonth = (value, label) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 12) throw badRequest(`${label} must be a month from 1 to 12`);
  return n;
};

/** 'W1,W3' from an array or a comma string; only W1..W5, de-duplicated and ordered. */
const normaliseWeeks = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parts = Array.isArray(value) ? value : String(value).split(',');
  const picked = new Set();
  for (const p of parts) {
    const w = String(p).trim().toUpperCase();
    if (!w) continue;
    if (!WEEK_FLAGS.includes(w)) throw badRequest(`Week "${p}" is not valid (use W1 to W5)`);
    picked.add(w);
  }
  const out = WEEK_FLAGS.filter((w) => picked.has(w));
  return out.length ? out.join(',') : null;
};

const fullName = (alias) => `TRIM(CONCAT(COALESCE(${alias}.first_name,''),' ',COALESCE(${alias}.last_name,'')))`;

/** DECIMAL columns come back as strings — turn the named ones into numbers. */
const numberise = (row, keys) => {
  if (!row) return row;
  for (const k of keys) if (row[k] != null) row[k] = Number(row[k]);
  return row;
};

// ============================================================================
// SHARED LOADERS
// ============================================================================

const PLAN_SELECT = `
  SELECT p.*,
         d.department_name, d.department_code,
         pr.project_code, pr.project_name,
         ${fullName('cu')} AS created_by_name,
         pp.title AS parent_title, pp.plan_level AS parent_level,
         (SELECT COUNT(*) FROM me_plans c WHERE c.parent_plan_id = p.id) AS child_count,
         (SELECT COUNT(*) FROM me_activities a
            JOIN me_outputs o ON o.id = a.output_id
            JOIN me_outcomes oc ON oc.id = o.outcome_id
           WHERE oc.plan_id = p.id) AS activity_count
    FROM me_plans p
    LEFT JOIN departments d ON d.id = p.department_id
    LEFT JOIN projects pr ON pr.id = p.project_id
    LEFT JOIN users cu ON cu.id = p.created_by
    LEFT JOIN me_plans pp ON pp.id = p.parent_plan_id`;

/** Activity joined up to its plan; the shape the ME access helpers expect. */
const activitySelect = (extraColumns = '') => `
  SELECT a.*,
         o.code AS output_code, o.title AS output_title,
         oc.id AS outcome_id, oc.code AS outcome_code, oc.title AS outcome_title,
         p.id AS plan_id, p.title AS plan_title, p.plan_level, p.status AS plan_status,
         p.department_id AS plan_department_id,
         p.period_start_date AS plan_period_start, p.period_end_date AS plan_period_end,
         ${fullName('ru')} AS responsible_name,
         rd.department_code AS responsible_department_code,
         d.department_name, d.department_code,
         pr.project_code, pr.project_name
         ${extraColumns}
    FROM me_activities a
    JOIN me_outputs o ON o.id = a.output_id
    JOIN me_outcomes oc ON oc.id = o.outcome_id
    JOIN me_plans p ON p.id = oc.plan_id
    LEFT JOIN users ru ON ru.id = a.responsible_user_id
    LEFT JOIN departments rd ON rd.id = ru.department_id
    LEFT JOIN departments d ON d.id = a.department_id
    LEFT JOIN projects pr ON pr.id = a.project_id`;
const ACTIVITY_SELECT = activitySelect();

/** Per-activity totals shown in the framework view. */
const ACTIVITY_TOTALS = `,
  (SELECT COUNT(*) FROM me_activity_schedules s WHERE s.activity_id = a.id) AS schedule_count,
  (SELECT COUNT(*) FROM me_activity_schedules s WHERE s.activity_id = a.id AND s.schedule_status = 'TO_CONFIRM') AS to_confirm_count,
  (SELECT COALESCE(SUM(s.allocated_budget),0) FROM me_activity_schedules s WHERE s.activity_id = a.id) AS allocated_total,
  (SELECT COALESCE(SUM(s.participant_target),0) FROM me_activity_schedules s WHERE s.activity_id = a.id) AS target_total,
  (SELECT COALESCE(SUM(r.spent_amount),0) FROM me_implementation_records r WHERE r.activity_id = a.id) AS spent_total,
  (SELECT COALESCE(SUM(r.participants_reached),0) FROM me_implementation_records r WHERE r.activity_id = a.id) AS reached_total,
  (SELECT COUNT(*) FROM me_implementation_records r WHERE r.activity_id = a.id AND r.was_implemented = 1) AS implemented_count`;

const ACTIVITY_NUMBERS = ['budget_amount'];

class MeService {

  // ==========================================================================
  // CONTEXT AND LOOKUPS
  // ==========================================================================

  getContext(user) {
    return {
      user_id: user.id,
      department_id: user.department_id,
      department_code: user.department_code,
      can_author_plans: canAuthorMePlans(user),
      can_manage_settings: canManageMeSettings(user),
      is_admin: user.role === ROLES.ADMIN,
      /** Super Admin only; everyone else sees their own department + organisation-wide plans. */
      can_view_all_departments: user.role === ROLES.ADMIN,
      plan_levels: PLAN_LEVELS,
    };
  }

  async getLookups() {
    const [departments, projects, users] = await Promise.all([
      query('SELECT id, department_name, department_code FROM departments WHERE is_active = TRUE ORDER BY department_name'),
      query('SELECT id, project_code, project_name, department_id FROM projects WHERE is_active = 1 ORDER BY project_code'),
      query(`SELECT u.id, ${fullName('u')} AS full_name, u.job_title, u.department_id, d.department_code
               FROM users u LEFT JOIN departments d ON d.id = u.department_id
              WHERE u.is_active = TRUE ORDER BY u.first_name, u.last_name`),
    ]);
    return { departments, projects, users };
  }

  // ==========================================================================
  // PLANS
  // ==========================================================================

  decoratePlan(plan, user) {
    if (!plan) return plan;
    plan.child_count = Number(plan.child_count || 0);
    plan.activity_count = Number(plan.activity_count || 0);
    plan.can_edit = canEditMePlan(user, plan);
    return plan;
  }

  async getPlanRow(planId) {
    const rows = await query(`${PLAN_SELECT} WHERE p.id = ?`, [planId]);
    if (!rows.length) throw notFound('Plan not found');
    return rows[0];
  }

  /** Plan row the user may see; another department's plan reads as "not found". */
  async getVisiblePlanRow(planId, user) {
    const plan = await this.getPlanRow(planId);
    if (!canViewMePlan(user, plan)) throw notFound('Plan not found');
    return plan;
  }

  /**
   * SQL condition limiting plans (aliased `alias`) to what the user may see.
   * Returns [sql, params]; an empty condition for the Super Admin.
   */
  visiblePlansSql(user, alias = 'p') {
    if (user.role === ROLES.ADMIN) return ['1 = 1', []];
    return [`(${alias}.department_id IS NULL OR ${alias}.department_id = ?)`, [Number(user.department_id)]];
  }

  async listPlans(filters, user) {
    const [visSql, visParams] = this.visiblePlansSql(user);
    const where = [visSql];
    const params = [...visParams];
    if (filters.level) { where.push('p.plan_level = ?'); params.push(filters.level); }
    if (filters.status) { where.push('p.status = ?'); params.push(filters.status); }
    if (filters.department_id) { where.push('p.department_id = ?'); params.push(Number(filters.department_id)); }
    if (filters.fiscal_year) { where.push('p.fiscal_year = ?'); params.push(Number(filters.fiscal_year)); }
    if (filters.parent_id) { where.push('p.parent_plan_id = ?'); params.push(Number(filters.parent_id)); }
    if (bool(filters.root_only)) where.push('p.parent_plan_id IS NULL');
    if (filters.q) { where.push('p.title LIKE ?'); params.push(`%${filters.q}%`); }
    const sql = `${PLAN_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY FIELD(p.plan_level, ${PLAN_LEVELS.map(() => '?').join(',')}), p.period_start_date DESC, p.title`;
    const rows = await query(sql, [...params, ...PLAN_LEVELS]);
    return rows.map((r) => this.decoratePlan(r, user));
  }

  /**
   * The whole pyramid, or the sub-tree under rootId, as nested nodes.
   * Plans are few (hundreds at most), so one query and an in-memory build.
   */
  async getPlanTree(rootId, user) {
    const [visSql, visParams] = this.visiblePlansSql(user);
    const rows = (await query(`${PLAN_SELECT} WHERE ${visSql} ORDER BY p.period_start_date, p.title`, visParams))
      .map((r) => this.decoratePlan(r, user));
    // A plan whose parent the user cannot see becomes a root of their tree.
    const byId = new Map(rows.map((r) => [r.id, { ...r, children: [] }]));
    const roots = [];
    for (const node of byId.values()) {
      const parent = node.parent_plan_id ? byId.get(node.parent_plan_id) : null;
      if (parent) parent.children.push(node);
      else roots.push(node);
    }
    for (const node of byId.values()) node.child_count = node.children.length;
    if (rootId) {
      const root = byId.get(Number(rootId));
      if (!root) throw notFound('Plan not found');
      return [root];
    }
    return roots;
  }

  /** Ids of the plan and every plan beneath it. */
  async getSubtreePlanIds(planId) {
    const rows = await query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM me_plans WHERE id = ?
         UNION ALL
         SELECT c.id FROM me_plans c JOIN tree t ON c.parent_plan_id = t.id
       ) SELECT id FROM tree`,
      [planId]
    );
    return rows.map((r) => r.id);
  }

  /** Root-first chain of ancestors, for the breadcrumb. */
  async getAncestors(planId) {
    const rows = await query(
      `WITH RECURSIVE up AS (
         SELECT id, parent_plan_id, title, plan_level, 0 AS depth FROM me_plans WHERE id = ?
         UNION ALL
         SELECT p.id, p.parent_plan_id, p.title, p.plan_level, up.depth + 1
           FROM me_plans p JOIN up ON p.id = up.parent_plan_id
       ) SELECT id, title, plan_level, depth FROM up WHERE depth > 0 ORDER BY depth DESC`,
      [planId]
    );
    return rows.map(({ id, title, plan_level }) => ({ id, title, plan_level }));
  }

  async getPlan(planId, user) {
    const plan = this.decoratePlan(await this.getVisiblePlanRow(planId, user), user);
    const [visSql, visParams] = this.visiblePlansSql(user);
    const [children, ancestors] = await Promise.all([
      query(`${PLAN_SELECT} WHERE p.parent_plan_id = ? AND ${visSql} ORDER BY p.period_start_date, p.title`, [planId, ...visParams]),
      this.getAncestors(planId),
    ]);
    plan.children = children.map((c) => this.decoratePlan(c, user));
    // Breadcrumb stops at the first plan the user cannot see.
    const visibleAncestors = [];
    for (let i = ancestors.length - 1; i >= 0; i -= 1) {
      const row = await query('SELECT department_id FROM me_plans WHERE id = ?', [ancestors[i].id]);
      if (!row.length || !canViewMePlan(user, row[0])) break;
      visibleAncestors.unshift(ancestors[i]);
    }
    plan.ancestors = visibleAncestors;
    return plan;
  }

  async assertExists(table, id, label) {
    if (id == null) return;
    const rows = await query(`SELECT id FROM \`${table}\` WHERE id = ?`, [id]);
    if (!rows.length) throw badRequest(`${label} does not exist`);
  }

  /**
   * Validate a full plan record (create, or existing merged with changes).
   * Checks the level ordering and period containment against the parent and,
   * on update, against the existing children.
   */
  async validatePlan(input, user, existing = null) {
    const plan = {
      parent_plan_id: idOrNull(input.parent_plan_id, 'Parent plan'),
      plan_level: input.plan_level,
      title: text(input.title, 'Title', { required: true, max: 255 }),
      description: text(input.description, 'Description'),
      project_id: idOrNull(input.project_id, 'Project'),
      department_id: idOrNull(input.department_id, 'Department'),
      period_start_date: dateOrNull(input.period_start_date, 'Period start'),
      period_end_date: dateOrNull(input.period_end_date, 'Period end'),
      fiscal_year: input.fiscal_year === undefined || input.fiscal_year === null || input.fiscal_year === ''
        ? null : validYear(input.fiscal_year, 'Fiscal year'),
      status: input.status || 'DRAFT',
    };

    if (!PLAN_LEVELS.includes(plan.plan_level)) throw badRequest('Plan level is not valid');
    if (!PLAN_STATUSES.includes(plan.status)) throw badRequest('Plan status is not valid');
    if (!plan.period_start_date || !plan.period_end_date) throw badRequest('Plan period start and end dates are required');
    if (plan.period_end_date < plan.period_start_date) throw badRequest('Plan period end must be on or after its start');

    // Department: a non-admin author always plans for their own department.
    if (user.role !== ROLES.ADMIN) {
      plan.department_id = Number(user.department_id);
    }
    await this.assertExists('departments', plan.department_id, 'Department');
    await this.assertExists('projects', plan.project_id, 'Project');

    const rank = PLAN_LEVELS.indexOf(plan.plan_level);

    if (plan.parent_plan_id) {
      if (existing && plan.parent_plan_id === existing.id) throw badRequest('A plan cannot be its own parent');
      const parents = await query('SELECT id, plan_level, period_start_date, period_end_date, title, department_id FROM me_plans WHERE id = ?', [plan.parent_plan_id]);
      if (!parents.length || !canViewMePlan(user, parents[0])) throw badRequest('Parent plan does not exist');
      const parent = parents[0];
      if (rank <= PLAN_LEVELS.indexOf(parent.plan_level)) {
        throw badRequest(`A ${plan.plan_level} plan cannot sit under a ${parent.plan_level} plan — a child plan must be a lower level than its parent`);
      }
      if (plan.period_start_date < parent.period_start_date || plan.period_end_date > parent.period_end_date) {
        throw badRequest(`The plan period must fall within its parent "${parent.title}" (${parent.period_start_date} to ${parent.period_end_date})`);
      }
    }

    if (existing) {
      const children = await query('SELECT title, plan_level, period_start_date, period_end_date FROM me_plans WHERE parent_plan_id = ?', [existing.id]);
      for (const c of children) {
        if (PLAN_LEVELS.indexOf(c.plan_level) <= rank) {
          throw badRequest(`Child plan "${c.title}" is a ${c.plan_level} plan, so this plan cannot become ${plan.plan_level}`);
        }
        if (c.period_start_date < plan.period_start_date || c.period_end_date > plan.period_end_date) {
          throw badRequest(`Child plan "${c.title}" (${c.period_start_date} to ${c.period_end_date}) would fall outside the new period`);
        }
      }
      // Activities' planned months must stay inside the plan period.
      const out = await query(
        `SELECT COUNT(*) AS n FROM me_activities a
           JOIN me_outputs o ON o.id = a.output_id JOIN me_outcomes oc ON oc.id = o.outcome_id
          WHERE oc.plan_id = ? AND (a.start_month < ? OR a.end_month > ?)`,
        [existing.id, `${plan.period_start_date.slice(0, 7)}-01`, `${plan.period_end_date.slice(0, 7)}-01`]
      );
      if (Number(out[0].n) > 0) {
        throw badRequest(`${out[0].n} activit${Number(out[0].n) === 1 ? 'y is' : 'ies are'} planned outside the new period — adjust them first`);
      }
    }
    return plan;
  }

  async createPlan(data, user) {
    if (!canAuthorMePlans(user)) throw forbidden('Only HSD/CPJS Heads of Department and Leads, or the Super Admin, can create M&E plans');
    const plan = await this.validatePlan(data, user);
    const result = await query(
      `INSERT INTO me_plans (parent_plan_id, plan_level, title, description, project_id, department_id,
                             period_start_date, period_end_date, fiscal_year, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [plan.parent_plan_id, plan.plan_level, plan.title, plan.description, plan.project_id, plan.department_id,
        plan.period_start_date, plan.period_end_date, plan.fiscal_year, plan.status, user.id]
    );
    return this.getPlan(result.insertId, user);
  }

  async updatePlan(planId, data, user) {
    const existing = await this.getPlanRow(planId);
    if (!canEditMePlan(user, existing)) throw forbidden('You cannot edit this plan');
    const fields = ['parent_plan_id', 'plan_level', 'title', 'description', 'project_id', 'department_id',
      'period_start_date', 'period_end_date', 'fiscal_year', 'status'];
    const merged = { ...existing };
    for (const f of fields) if (has(data, f)) merged[f] = data[f];
    // A non-admin never moves a plan to another department; validatePlan
    // pins it to their own, which canEditMePlan has just confirmed it already is
    // (or it is organisation-wide, which they may not reassign).
    if (user.role !== ROLES.ADMIN && existing.department_id == null) {
      throw forbidden('Only the Super Admin can edit an organisation-wide plan\'s details');
    }
    const plan = await this.validatePlan(merged, user, existing);
    await query(
      `UPDATE me_plans SET parent_plan_id = ?, plan_level = ?, title = ?, description = ?, project_id = ?,
              department_id = ?, period_start_date = ?, period_end_date = ?, fiscal_year = ?, status = ?
        WHERE id = ?`,
      [plan.parent_plan_id, plan.plan_level, plan.title, plan.description, plan.project_id, plan.department_id,
        plan.period_start_date, plan.period_end_date, plan.fiscal_year, plan.status, planId]
    );
    return this.getPlan(planId, user);
  }

  async deletePlan(planId, user) {
    const existing = await this.getPlanRow(planId);
    if (!canEditMePlan(user, existing)) throw forbidden('You cannot delete this plan');
    if (Number(existing.child_count) > 0) throw conflict('This plan has child plans — delete or move them first');
    if (Number(existing.activity_count) > 0) throw conflict('This plan has activities — remove them first, or close the plan instead');
    await query('DELETE FROM me_plans WHERE id = ?', [planId]);
    return { id: Number(planId) };
  }

  /** Plan row for a write under it: must exist, be editable, and not CLOSED. */
  async planForWrite(planId, user) {
    const plan = await this.getPlanRow(planId);
    if (!canEditMePlan(user, plan)) throw forbidden('You cannot change this plan');
    if (plan.status === 'CLOSED') throw conflict('This plan is closed — reopen it before making changes');
    return plan;
  }

  // ==========================================================================
  // RESULTS FRAMEWORK
  // ==========================================================================

  /** Outcomes -> outputs -> activities for one plan, with per-activity totals. */
  async getFramework(planId, user) {
    const plan = this.decoratePlan(await this.getVisiblePlanRow(planId, user), user);
    const outcomes = await query('SELECT * FROM me_outcomes WHERE plan_id = ? ORDER BY sort_order, id', [planId]);
    const outputs = outcomes.length
      ? await query('SELECT * FROM me_outputs WHERE outcome_id IN (?) ORDER BY sort_order, id', [outcomes.map((o) => o.id)])
      : [];
    const activities = outputs.length
      ? await query(`${activitySelect(ACTIVITY_TOTALS)} WHERE a.output_id IN (?) ORDER BY a.sort_order, a.id`,
        [outputs.map((o) => o.id)])
      : [];

    return {
      plan,
      outcomes: outcomes.map((oc) => ({
        ...oc,
        outputs: outputs.filter((o) => o.outcome_id === oc.id).map((o) => ({
          ...o,
          activities: activities.filter((a) => a.output_id === o.id).map((a) => this.decorateActivity(a, user)),
        })),
      })),
    };
  }

  decorateActivity(a, user) {
    numberise(a, [...ACTIVITY_NUMBERS, 'allocated_total', 'spent_total', 'target_total', 'reached_total',
      'schedule_count', 'to_confirm_count', 'implemented_count']);
    a.is_continuous = Boolean(a.is_continuous);
    a.can_edit = canEditMePlan(user, { department_id: a.plan_department_id });
    a.can_record = canRecordMeActivity(user, a);
    /** False for a cross-department implementer: they see the activity, not its plan. */
    a.can_view_plan = canViewMePlan(user, { department_id: a.plan_department_id });
    return a;
  }

  async getOutcomeRow(id) {
    const rows = await query('SELECT * FROM me_outcomes WHERE id = ?', [id]);
    if (!rows.length) throw notFound('Outcome not found');
    return rows[0];
  }

  async getOutputRow(id) {
    const rows = await query(
      'SELECT o.*, oc.plan_id FROM me_outputs o JOIN me_outcomes oc ON oc.id = o.outcome_id WHERE o.id = ?', [id]
    );
    if (!rows.length) throw notFound('Output not found');
    return rows[0];
  }

  frameworkFields(data, { partialOf = null } = {}) {
    const src = partialOf ? { ...partialOf, ...data } : data;
    return {
      code: text(src.code, 'Code', { max: 50 }),
      title: text(src.title, 'Title', { required: true, max: 500 }),
      description: text(src.description, 'Description'),
      sort_order: src.sort_order === undefined || src.sort_order === null || src.sort_order === ''
        ? null : Number.parseInt(src.sort_order, 10) || 0,
    };
  }

  async createOutcome(planId, data, user) {
    await this.planForWrite(planId, user);
    const f = this.frameworkFields(data);
    const result = await query(
      `INSERT INTO me_outcomes (plan_id, code, title, description, sort_order)
       SELECT ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MAX(sort_order),0) + 10 FROM me_outcomes WHERE plan_id = ?))`,
      [planId, f.code, f.title, f.description, f.sort_order, planId]
    );
    return this.getOutcomeRow(result.insertId);
  }

  async updateOutcome(id, data, user) {
    const row = await this.getOutcomeRow(id);
    await this.planForWrite(row.plan_id, user);
    const f = this.frameworkFields(data, { partialOf: row });
    await query('UPDATE me_outcomes SET code = ?, title = ?, description = ?, sort_order = ? WHERE id = ?',
      [f.code, f.title, f.description, f.sort_order ?? row.sort_order, id]);
    return this.getOutcomeRow(id);
  }

  async deleteOutcome(id, user) {
    const row = await this.getOutcomeRow(id);
    await this.planForWrite(row.plan_id, user);
    const n = await query(
      'SELECT COUNT(*) AS n FROM me_activities a JOIN me_outputs o ON o.id = a.output_id WHERE o.outcome_id = ?', [id]
    );
    if (Number(n[0].n) > 0) throw conflict('This outcome has activities under it — remove them first');
    await query('DELETE FROM me_outcomes WHERE id = ?', [id]);
    return { id: Number(id) };
  }

  async createOutput(outcomeId, data, user) {
    const outcome = await this.getOutcomeRow(outcomeId);
    await this.planForWrite(outcome.plan_id, user);
    const f = this.frameworkFields(data);
    const result = await query(
      `INSERT INTO me_outputs (outcome_id, code, title, description, sort_order)
       SELECT ?, ?, ?, ?, COALESCE(?, (SELECT COALESCE(MAX(sort_order),0) + 10 FROM me_outputs WHERE outcome_id = ?))`,
      [outcomeId, f.code, f.title, f.description, f.sort_order, outcomeId]
    );
    return this.getOutputRow(result.insertId);
  }

  async updateOutput(id, data, user) {
    const row = await this.getOutputRow(id);
    await this.planForWrite(row.plan_id, user);
    const f = this.frameworkFields(data, { partialOf: row });
    await query('UPDATE me_outputs SET code = ?, title = ?, description = ?, sort_order = ? WHERE id = ?',
      [f.code, f.title, f.description, f.sort_order ?? row.sort_order, id]);
    return this.getOutputRow(id);
  }

  async deleteOutput(id, user) {
    const row = await this.getOutputRow(id);
    await this.planForWrite(row.plan_id, user);
    const n = await query('SELECT COUNT(*) AS n FROM me_activities WHERE output_id = ?', [id]);
    if (Number(n[0].n) > 0) throw conflict('This output has activities under it — remove them first');
    await query('DELETE FROM me_outputs WHERE id = ?', [id]);
    return { id: Number(id) };
  }

  // ==========================================================================
  // ACTIVITIES
  // ==========================================================================

  async getActivityRow(id) {
    const rows = await query(`${ACTIVITY_SELECT} WHERE a.id = ?`, [id]);
    if (!rows.length) throw notFound('Activity not found');
    return rows[0];
  }

  async getActivity(id, user) {
    return this.decorateActivity(await this.getVisibleActivityRow(id, user), user);
  }

  /** Activity the user may see: in a visible plan, or one they are responsible for. */
  async getVisibleActivityRow(id, user) {
    const row = await this.getActivityRow(id);
    if (!canViewMeActivity(user, row)) throw notFound('Activity not found');
    return row;
  }

  /**
   * Activities across plans. `responsible=me` gives a person their own
   * activities in every department; `plan_id` includes the plan's sub-tree.
   */
  async listActivities(filters, user) {
    const [visSql, visParams] = this.visiblePlansSql(user);
    // Visible plans, plus anything the user is personally responsible for.
    const where = [`(${visSql} OR a.responsible_user_id = ?)`];
    const params = [...visParams, user.id];
    if (filters.responsible === 'me') { where.push('a.responsible_user_id = ?'); params.push(user.id); }
    else if (filters.responsible_user_id) { where.push('a.responsible_user_id = ?'); params.push(Number(filters.responsible_user_id)); }
    if (filters.plan_id) {
      const ids = await this.getSubtreePlanIds(Number(filters.plan_id));
      if (!ids.length) return [];
      where.push('p.id IN (?)'); params.push(ids);
    }
    if (filters.department_id) { where.push('COALESCE(a.department_id, p.department_id) = ?'); params.push(Number(filters.department_id)); }
    if (filters.status) { where.push('a.status = ?'); params.push(filters.status); }
    if (filters.q) { where.push('(a.title LIKE ? OR a.activity_code LIKE ?)'); params.push(`%${filters.q}%`, `%${filters.q}%`); }
    const rows = await query(
      `${ACTIVITY_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY p.period_start_date DESC, a.activity_code LIMIT 1000`,
      params
    );
    return rows.map((r) => this.decorateActivity(r, user));
  }

  /** Next free '<PREFIX>-NNN' code. */
  async nextActivityCode(conn, prefix) {
    const [rows] = await conn.query('SELECT activity_code FROM me_activities WHERE activity_code LIKE ?', [`${prefix}-%`]);
    let max = 0;
    for (const r of rows) {
      const m = new RegExp(`^${prefix}-(\\d+)$`).exec(r.activity_code);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}-${String(max + 1).padStart(3, '0')}`;
  }

  async validateActivity(input, plan) {
    const a = {
      activity_code: text(input.activity_code, 'Activity code', { max: 50 }),
      title: text(input.title, 'Title', { required: true, max: 500 }),
      description: text(input.description, 'Description'),
      responsible_user_id: idOrNull(input.responsible_user_id, 'Responsible person'),
      responsible_text: text(input.responsible_text, 'Responsible (text)', { max: 255 }),
      department_id: idOrNull(input.department_id, 'Department'),
      project_id: idOrNull(input.project_id, 'Project'),
      budget_amount: money(input.budget_amount, 'Budget'),
      is_continuous: bool(input.is_continuous) ? 1 : 0,
      start_month: monthStartOrNull(input.start_month, 'Start month'),
      end_month: monthStartOrNull(input.end_month, 'End month'),
      status: input.status || null,
      sort_order: input.sort_order === undefined || input.sort_order === null || input.sort_order === ''
        ? null : Number.parseInt(input.sort_order, 10) || 0,
    };
    if (a.status && !ACTIVITY_STATUSES.includes(a.status)) throw badRequest('Activity status is not valid');
    if (a.start_month && a.end_month && a.end_month < a.start_month) throw badRequest('End month must be on or after the start month');
    if (a.is_continuous && (!a.start_month || !a.end_month)) {
      throw badRequest('A continuous activity needs a start and an end month');
    }
    const planFrom = `${plan.period_start_date.slice(0, 7)}-01`;
    const planTo = `${plan.period_end_date.slice(0, 7)}-01`;
    if ((a.start_month && a.start_month < planFrom) || (a.end_month && a.end_month > planTo)) {
      throw badRequest(`Planned months must fall within the plan period (${plan.period_start_date.slice(0, 7)} to ${plan.period_end_date.slice(0, 7)})`);
    }
    if (a.responsible_user_id) {
      const u = await query('SELECT id FROM users WHERE id = ? AND is_active = TRUE', [a.responsible_user_id]);
      if (!u.length) throw badRequest('The responsible person is not an active user');
    }
    // Defaults come from the plan.
    if (a.department_id == null) a.department_id = plan.department_id || null;
    if (a.project_id == null) a.project_id = plan.project_id || null;
    await this.assertExists('departments', a.department_id, 'Department');
    await this.assertExists('projects', a.project_id, 'Project');
    return a;
  }

  async createActivity(outputId, data, user) {
    const output = await this.getOutputRow(outputId);
    const plan = await this.planForWrite(output.plan_id, user);
    const a = await this.validateActivity(data, plan);

    const id = await transaction(async (conn) => {
      if (!a.activity_code) {
        let prefix = plan.department_code || 'ME';
        if (a.department_id && a.department_id !== plan.department_id) {
          const [d] = await conn.query('SELECT department_code FROM departments WHERE id = ?', [a.department_id]);
          if (d.length) prefix = d[0].department_code;
        }
        a.activity_code = await this.nextActivityCode(conn, prefix);
      }
      const [res] = await conn.query(
        `INSERT INTO me_activities (output_id, activity_code, title, description, responsible_user_id, responsible_text,
                                    department_id, project_id, budget_amount, is_continuous, start_month, end_month,
                                    status, sort_order, created_by)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                COALESCE(?, (SELECT COALESCE(MAX(sort_order),0) + 10 FROM me_activities WHERE output_id = ?)), ?`,
        [outputId, a.activity_code, a.title, a.description, a.responsible_user_id, a.responsible_text,
          a.department_id, a.project_id, a.budget_amount, a.is_continuous, a.start_month, a.end_month,
          a.status || 'NOT_SCHEDULED', a.sort_order, outputId, user.id]
      );
      if (!a.status) await this.syncActivityStatus(conn, res.insertId);
      return res.insertId;
    });
    return this.getActivity(id, user);
  }

  async updateActivity(id, data, user) {
    const row = await this.getActivityRow(id);
    const plan = await this.planForWrite(row.plan_id, user);
    const fields = ['activity_code', 'title', 'description', 'responsible_user_id', 'responsible_text', 'department_id',
      'project_id', 'budget_amount', 'is_continuous', 'start_month', 'end_month', 'status', 'sort_order'];
    const merged = {};
    for (const f of fields) merged[f] = has(data, f) ? data[f] : row[f];
    if (!text(merged.activity_code, 'Activity code')) throw badRequest('Activity code is required');

    let targetOutputId = row.output_id;
    if (has(data, 'output_id') && Number(data.output_id) !== Number(row.output_id)) {
      const target = await this.getOutputRow(Number(data.output_id));
      if (Number(target.plan_id) !== Number(row.plan_id)) throw badRequest('An activity can only be moved to an output in the same plan');
      targetOutputId = target.id;
    }

    const a = await this.validateActivity(merged, plan);
    await transaction(async (conn) => {
      await conn.query(
        `UPDATE me_activities SET output_id = ?, activity_code = ?, title = ?, description = ?, responsible_user_id = ?,
                responsible_text = ?, department_id = ?, project_id = ?, budget_amount = ?, is_continuous = ?,
                start_month = ?, end_month = ?, status = ?, sort_order = ?
          WHERE id = ?`,
        [targetOutputId, a.activity_code, a.title, a.description, a.responsible_user_id, a.responsible_text,
          a.department_id, a.project_id, a.budget_amount, a.is_continuous, a.start_month, a.end_month,
          a.status || row.status, a.sort_order ?? row.sort_order, id]
      );
      // Months or continuity changed without an explicit status: re-derive.
      if (!has(data, 'status')) await this.syncActivityStatus(conn, id);
    });
    return this.getActivity(id, user);
  }

  /**
   * The responsible person (or an editor) moves their activity to In progress
   * or Completed without needing plan-edit rights.
   */
  async setActivityStatus(id, status, user) {
    const row = await this.getActivityRow(id);
    this.assertCanRecord(row, user);
    const isEditor = canEditMePlan(user, { department_id: row.plan_department_id });
    const allowed = isEditor ? ACTIVITY_STATUSES : IMPLEMENTER_ACTIVITY_STATUSES;
    if (!allowed.includes(status)) {
      throw badRequest(`Status must be one of: ${allowed.join(', ')}`);
    }
    await query('UPDATE me_activities SET status = ? WHERE id = ?', [status, id]);
    return this.getActivity(id, user);
  }

  async deleteActivity(id, user) {
    const row = await this.getActivityRow(id);
    await this.planForWrite(row.plan_id, user);
    const n = await query('SELECT COUNT(*) AS n FROM me_implementation_records WHERE activity_id = ?', [id]);
    if (Number(n[0].n) > 0) throw conflict('This activity has implementation recorded — cancel it instead of deleting it');
    await query('DELETE FROM me_activities WHERE id = ?', [id]);
    return { id: Number(id) };
  }

  /**
   * Keep NOT_SCHEDULED / SCHEDULED / IN_PROGRESS in step with the data.
   * Never touches COMPLETED or CANCELLED (people set those), and never moves an
   * activity back out of IN_PROGRESS.
   */
  async syncActivityStatus(conn, activityId) {
    const [rows] = await conn.query(
      `SELECT a.status, a.is_continuous, a.start_month, a.end_month,
              EXISTS(SELECT 1 FROM me_implementation_records r WHERE r.activity_id = a.id AND r.was_implemented = 1) AS implemented,
              EXISTS(SELECT 1 FROM me_activity_schedules s WHERE s.activity_id = a.id
                       AND s.scheduled_month IS NOT NULL AND s.schedule_status <> 'TO_CONFIRM') AS confirmed
         FROM me_activities a WHERE a.id = ?`,
      [activityId]
    );
    if (!rows.length) return;
    const a = rows[0];
    if (['COMPLETED', 'CANCELLED', 'IN_PROGRESS'].includes(a.status)) return;
    let next = 'NOT_SCHEDULED';
    if (Number(a.implemented)) next = 'IN_PROGRESS';
    else if (Number(a.confirmed) || (a.is_continuous && a.start_month && a.end_month)) next = 'SCHEDULED';
    if (next !== a.status) await conn.query('UPDATE me_activities SET status = ? WHERE id = ?', [next, activityId]);
  }

  /**
   * A schedule is DONE exactly when one of its records says it was
   * implemented. Moves SCHEDULED <-> DONE only; TO_CONFIRM is left alone.
   */
  async syncScheduleDone(conn, scheduleId) {
    if (!scheduleId) return;
    const [rows] = await conn.query(
      `SELECT s.schedule_status,
              EXISTS(SELECT 1 FROM me_implementation_records r WHERE r.schedule_id = s.id AND r.was_implemented = 1) AS implemented
         FROM me_activity_schedules s WHERE s.id = ?`,
      [scheduleId]
    );
    if (!rows.length) return;
    const { schedule_status: status, implemented } = rows[0];
    if (Number(implemented) && status !== 'DONE') {
      await conn.query("UPDATE me_activity_schedules SET schedule_status = 'DONE' WHERE id = ?", [scheduleId]);
    } else if (!Number(implemented) && status === 'DONE') {
      await conn.query("UPDATE me_activity_schedules SET schedule_status = 'SCHEDULED' WHERE id = ?", [scheduleId]);
    }
  }

  // ==========================================================================
  // SCHEDULES
  // ==========================================================================

  assertCanRecord(activity, user) {
    if (!canRecordMeActivity(user, activity)) {
      throw forbidden('Only the activity\'s responsible person or an editor of its plan can do this');
    }
    if (activity.plan_status === 'CLOSED') throw conflict('This plan is closed — reopen it before making changes');
  }

  async getSchedules(activityId, user) {
    if (user) await this.getVisibleActivityRow(activityId, user);
    else await this.getActivityRow(activityId);
    const rows = await query(
      `SELECT s.*,
              (SELECT COUNT(*) FROM me_implementation_records r WHERE r.schedule_id = s.id) AS record_count
         FROM me_activity_schedules s WHERE s.activity_id = ?
        ORDER BY s.scheduled_year IS NULL, s.scheduled_year, s.scheduled_month, s.planned_start_date, s.location, s.id`,
      [activityId]
    );
    return rows.map((r) => numberise(r, ['allocated_budget', 'record_count']));
  }

  async getScheduleRow(id) {
    const rows = await query('SELECT * FROM me_activity_schedules WHERE id = ?', [id]);
    if (!rows.length) throw notFound('Schedule not found');
    return rows[0];
  }

  validateSchedule(input, activity) {
    const s = {
      location: text(input.location, 'Location', { max: 255 }),
      scheduled_year: input.scheduled_year === undefined || input.scheduled_year === null || input.scheduled_year === ''
        ? null : validYear(input.scheduled_year, 'Scheduled year'),
      scheduled_month: input.scheduled_month === undefined || input.scheduled_month === null || input.scheduled_month === ''
        ? null : validMonth(input.scheduled_month, 'Scheduled month'),
      week_flags: normaliseWeeks(input.week_flags),
      planned_start_date: dateOrNull(input.planned_start_date, 'Planned start'),
      planned_end_date: dateOrNull(input.planned_end_date, 'Planned end'),
      participant_target: nonNegInt(input.participant_target, 'Participant target'),
      allocated_budget: money(input.allocated_budget, 'Allocated budget'),
      schedule_status: input.schedule_status || null,
      notes: text(input.notes, 'Notes'),
    };
    if (s.planned_start_date && s.planned_end_date && s.planned_end_date < s.planned_start_date) {
      throw badRequest('Planned end date must be on or after the start date');
    }
    // A start date with no month implies the month.
    if (s.planned_start_date && s.scheduled_month == null) {
      s.scheduled_year = Number(s.planned_start_date.slice(0, 4));
      s.scheduled_month = Number(s.planned_start_date.slice(5, 7));
    }
    if ((s.scheduled_year == null) !== (s.scheduled_month == null)) {
      throw badRequest('Give both the scheduled year and month, or neither');
    }
    if (s.scheduled_month != null) {
      const key = `${monthKey(s.scheduled_year, s.scheduled_month)}-01`;
      const from = `${activity.plan_period_start.slice(0, 7)}-01`;
      const to = `${activity.plan_period_end.slice(0, 7)}-01`;
      if (key < from || key > to) {
        throw badRequest(`The scheduled month must fall within the plan period (${from.slice(0, 7)} to ${to.slice(0, 7)})`);
      }
      if (s.planned_start_date && s.planned_start_date.slice(0, 7) !== key.slice(0, 7)) {
        throw badRequest('The planned start date must fall in the scheduled month');
      }
    }
    if (s.schedule_status && !SCHEDULE_STATUSES.includes(s.schedule_status)) throw badRequest('Schedule status is not valid');
    if (s.scheduled_month == null) s.schedule_status = 'TO_CONFIRM';
    else if (!s.schedule_status) s.schedule_status = 'SCHEDULED';
    return s;
  }

  async createSchedule(activityId, data, user) {
    const activity = await this.getActivityRow(activityId);
    this.assertCanRecord(activity, user);
    if (activity.status === 'CANCELLED') throw conflict('This activity is cancelled');
    const s = this.validateSchedule(data, activity);
    const id = await transaction(async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO me_activity_schedules (activity_id, location, scheduled_year, scheduled_month, week_flags,
                                            planned_start_date, planned_end_date, participant_target, allocated_budget,
                                            schedule_status, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [activityId, s.location, s.scheduled_year, s.scheduled_month, s.week_flags, s.planned_start_date,
          s.planned_end_date, s.participant_target, s.allocated_budget, s.schedule_status, s.notes, user.id]
      );
      await this.syncActivityStatus(conn, activityId);
      return res.insertId;
    });
    return numberise(await this.getScheduleRow(id), ['allocated_budget']);
  }

  async updateSchedule(id, data, user) {
    const row = await this.getScheduleRow(id);
    const activity = await this.getActivityRow(row.activity_id);
    this.assertCanRecord(activity, user);
    const merged = { ...row };
    for (const k of Object.keys(data || {})) merged[k] = data[k];
    const s = this.validateSchedule(merged, activity);

    // Actuals are tied to their schedule's month; don't let the schedule move
    // out from under them.
    const recs = await query('SELECT DISTINCT year, month FROM me_implementation_records WHERE schedule_id = ?', [id]);
    if (recs.length && recs.some((r) => r.year !== s.scheduled_year || r.month !== s.scheduled_month)) {
      throw conflict('Implementation has been recorded for this schedule — its month can no longer change');
    }

    await transaction(async (conn) => {
      await conn.query(
        `UPDATE me_activity_schedules SET location = ?, scheduled_year = ?, scheduled_month = ?, week_flags = ?,
                planned_start_date = ?, planned_end_date = ?, participant_target = ?, allocated_budget = ?,
                schedule_status = ?, notes = ?
          WHERE id = ?`,
        [s.location, s.scheduled_year, s.scheduled_month, s.week_flags, s.planned_start_date, s.planned_end_date,
          s.participant_target, s.allocated_budget, s.schedule_status, s.notes, id]
      );
      await this.syncActivityStatus(conn, row.activity_id);
    });
    return numberise(await this.getScheduleRow(id), ['allocated_budget']);
  }

  async deleteSchedule(id, user) {
    const row = await this.getScheduleRow(id);
    const activity = await this.getActivityRow(row.activity_id);
    this.assertCanRecord(activity, user);
    const n = await query('SELECT COUNT(*) AS n FROM me_implementation_records WHERE schedule_id = ?', [id]);
    if (Number(n[0].n) > 0) throw conflict('Implementation has been recorded against this schedule — it cannot be deleted');
    await transaction(async (conn) => {
      await conn.query('DELETE FROM me_activity_schedules WHERE id = ?', [id]);
      // A schedule removed may leave the activity unscheduled again.
      const [a] = await conn.query('SELECT status FROM me_activities WHERE id = ?', [row.activity_id]);
      if (a.length && a[0].status === 'SCHEDULED') {
        await conn.query("UPDATE me_activities SET status = 'NOT_SCHEDULED' WHERE id = ?", [row.activity_id]);
      }
      await this.syncActivityStatus(conn, row.activity_id);
    });
    return { id: Number(id) };
  }

  // ==========================================================================
  // IMPLEMENTATION RECORDS
  // ==========================================================================

  async getImplementation(activityId, user) {
    const activity = await this.getActivity(activityId, user);
    const [schedules, records, categories] = await Promise.all([
      this.getSchedules(activityId, user),
      query(
        `SELECT r.*, ${fullName('u')} AS recorded_by_name
           FROM me_implementation_records r LEFT JOIN users u ON u.id = r.recorded_by
          WHERE r.activity_id = ? ORDER BY r.year, r.month, r.schedule_key`,
        [activityId]
      ),
      this.listCategories({ include_inactive: true }),
    ]);
    const breakdown = records.length
      ? await query('SELECT * FROM me_participant_breakdown WHERE implementation_record_id IN (?)', [records.map((r) => r.id)])
      : [];
    return {
      activity,
      schedules,
      categories,
      records: records.map((r) => ({
        ...numberise(r, ['spent_amount']),
        was_implemented: Boolean(r.was_implemented),
        breakdown: breakdown
          .filter((b) => b.implementation_record_id === r.id)
          .map(({ indicator_category_id, count }) => ({ indicator_category_id, count })),
      })),
    };
  }

  /**
   * Create or update one month's actuals (keyed by activity, schedule, year,
   * month) and replace its participant breakdown.
   *
   * Breakdown counts are SUBSETS of participants_reached: each one may be at
   * most the total, and they are never summed into it.
   */
  async saveImplementation(activityId, data, user) {
    const activity = await this.getActivityRow(activityId);
    this.assertCanRecord(activity, user);
    if (activity.status === 'CANCELLED') throw conflict('This activity is cancelled');

    let existing = null;
    if (data.id) {
      const rows = await query('SELECT * FROM me_implementation_records WHERE id = ? AND activity_id = ?', [data.id, activityId]);
      if (!rows.length) throw notFound('Implementation record not found for this activity');
      existing = rows[0];
    }

    const src = existing ? { ...existing, ...data } : data;
    const scheduleId = idOrNull(src.schedule_id, 'Schedule');
    let year = src.year;
    let month = src.month;

    if (scheduleId) {
      const sched = await query('SELECT * FROM me_activity_schedules WHERE id = ? AND activity_id = ?', [scheduleId, activityId]);
      if (!sched.length) throw badRequest('That schedule does not belong to this activity');
      const s = sched[0];
      if (s.scheduled_month != null) {
        if ((year != null && Number(year) !== s.scheduled_year) || (month != null && Number(month) !== s.scheduled_month)) {
          throw badRequest(`This schedule is for ${monthKey(s.scheduled_year, s.scheduled_month)} — record it in that month`);
        }
        year = s.scheduled_year;
        month = s.scheduled_month;
      }
    }
    year = validYear(year, 'Year');
    month = validMonth(month, 'Month');

    const isContinuous = Boolean(activity.is_continuous);
    let progress = isContinuous ? (src.progress_status || null) : null;
    if (progress && !PROGRESS_STATUSES.includes(progress)) throw badRequest('Progress status is not valid');

    let wasImplemented;
    if (has(data, 'was_implemented') || (existing && !has(data, 'progress_status'))) {
      wasImplemented = bool(src.was_implemented);
    } else {
      // A continuous activity's month counts as implemented once work started.
      wasImplemented = progress ? progress !== 'NOT_STARTED' : false;
    }
    if (isContinuous && !progress) progress = wasImplemented ? 'IN_PROGRESS' : 'NOT_STARTED';

    const reached = nonNegInt(src.participants_reached, 'Participants reached');
    const spent = money(src.spent_amount, 'Amount spent');
    const implementedDate = wasImplemented ? dateOrNull(src.implemented_date, 'Implemented date') : null;
    const narrative = text(src.narrative, 'Narrative');

    if (!wasImplemented && reached > 0) {
      throw badRequest('Participants reached must be 0 for a month in which the activity was not implemented');
    }

    // ---- Breakdown: independent subset counts ------------------------------
    const breakdownInput = has(data, 'breakdown') ? (data.breakdown || []) : null;
    let breakdown = null;
    if (breakdownInput !== null) {
      if (!Array.isArray(breakdownInput)) throw badRequest('Breakdown must be a list');
      const cats = await query('SELECT id, name, is_active FROM me_indicator_categories');
      const catById = new Map(cats.map((c) => [c.id, c]));
      const alreadyOnRecord = new Set();
      if (existing) {
        const prior = await query('SELECT indicator_category_id FROM me_participant_breakdown WHERE implementation_record_id = ?', [existing.id]);
        prior.forEach((p) => alreadyOnRecord.add(p.indicator_category_id));
      }
      const seen = new Set();
      breakdown = [];
      for (const b of breakdownInput) {
        const catId = idOrNull(b.indicator_category_id, 'Indicator category');
        const cat = catById.get(catId);
        if (!cat) throw badRequest('An indicator category in the breakdown does not exist');
        if (!cat.is_active && !alreadyOnRecord.has(catId)) throw badRequest(`"${cat.name}" is no longer in use`);
        if (seen.has(catId)) throw badRequest(`"${cat.name}" appears twice in the breakdown`);
        seen.add(catId);
        if (b.count === undefined || b.count === null || b.count === '') continue; // left blank = not recorded
        const count = nonNegInt(b.count, `${cat.name} count`);
        if (count > reached) {
          throw badRequest(`${cat.name} (${count}) cannot exceed participants reached (${reached}) — each category is a subset of the total`);
        }
        breakdown.push({ catId, count });
      }
    }

    const recordId = await transaction(async (conn) => {
      let id = existing ? existing.id : null;
      if (!id) {
        const [found] = await conn.query(
          'SELECT id FROM me_implementation_records WHERE activity_id = ? AND schedule_key = ? AND year = ? AND month = ?',
          [activityId, scheduleId || 0, year, month]
        );
        if (found.length) id = found[0].id;
      }
      if (id) {
        await conn.query(
          `UPDATE me_implementation_records SET schedule_id = ?, year = ?, month = ?, was_implemented = ?, progress_status = ?,
                  implemented_date = ?, participants_reached = ?, narrative = ?, spent_amount = ?
            WHERE id = ?`,
          [scheduleId, year, month, wasImplemented ? 1 : 0, progress, implementedDate, reached, narrative, spent, id]
        );
      } else {
        const [res] = await conn.query(
          `INSERT INTO me_implementation_records (activity_id, schedule_id, year, month, was_implemented, progress_status,
                                                  implemented_date, participants_reached, narrative, spent_amount, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [activityId, scheduleId, year, month, wasImplemented ? 1 : 0, progress, implementedDate, reached, narrative, spent, user.id]
        );
        id = res.insertId;
      }

      if (breakdown !== null) {
        await conn.query('DELETE FROM me_participant_breakdown WHERE implementation_record_id = ?', [id]);
        if (breakdown.length) {
          await conn.query(
            'INSERT INTO me_participant_breakdown (implementation_record_id, indicator_category_id, count) VALUES ?',
            [breakdown.map((b) => [id, b.catId, b.count])]
          );
        }
      } else {
        // Counts must stay subsets even when only the total was edited.
        const [over] = await conn.query(
          'SELECT COUNT(*) AS n FROM me_participant_breakdown WHERE implementation_record_id = ? AND count > ?', [id, reached]
        );
        if (Number(over[0].n) > 0) throw badRequest('Some category counts are now larger than participants reached — update the breakdown too');
      }

      await this.syncScheduleDone(conn, scheduleId);
      // The record may have been moved off a schedule it used to belong to.
      if (existing && existing.schedule_id && existing.schedule_id !== scheduleId) {
        await this.syncScheduleDone(conn, existing.schedule_id);
      }
      await this.syncActivityStatus(conn, activityId);
      return id;
    });

    const result = await this.getImplementation(activityId, user);
    return { record_id: recordId, ...result };
  }

  async deleteImplementation(id, user) {
    const rows = await query('SELECT * FROM me_implementation_records WHERE id = ?', [id]);
    if (!rows.length) throw notFound('Implementation record not found');
    const activity = await this.getActivityRow(rows[0].activity_id);
    this.assertCanRecord(activity, user);
    await transaction(async (conn) => {
      await conn.query('DELETE FROM me_implementation_records WHERE id = ?', [id]);
      await this.syncScheduleDone(conn, rows[0].schedule_id);
    });
    return { id: Number(id) };
  }

  // ==========================================================================
  // INDICATOR CATEGORIES
  // ==========================================================================

  async listCategories({ include_inactive = false } = {}) {
    return query(
      `SELECT * FROM me_indicator_categories ${bool(include_inactive) ? '' : 'WHERE is_active = 1'}
        ORDER BY FIELD(category_group, 'DEMOGRAPHIC', 'STAKEHOLDER'), sort_order, name`
    );
  }

  validateCategory(src) {
    const c = {
      name: text(src.name, 'Name', { required: true, max: 150 }),
      category_group: src.category_group,
      sort_order: Number.parseInt(src.sort_order, 10) || 0,
      is_active: src.is_active === undefined ? 1 : (bool(src.is_active) ? 1 : 0),
    };
    if (!CATEGORY_GROUPS.includes(c.category_group)) throw badRequest('Group must be DEMOGRAPHIC or STAKEHOLDER');
    return c;
  }

  async createCategory(data, user) {
    if (!canManageMeSettings(user)) throw forbidden('Only the Super Admin can manage M&E settings');
    const c = this.validateCategory(data);
    const res = await query(
      'INSERT INTO me_indicator_categories (name, category_group, sort_order, is_active) VALUES (?, ?, ?, ?)',
      [c.name, c.category_group, c.sort_order, c.is_active]
    );
    return (await query('SELECT * FROM me_indicator_categories WHERE id = ?', [res.insertId]))[0];
  }

  async updateCategory(id, data, user) {
    if (!canManageMeSettings(user)) throw forbidden('Only the Super Admin can manage M&E settings');
    const rows = await query('SELECT * FROM me_indicator_categories WHERE id = ?', [id]);
    if (!rows.length) throw notFound('Category not found');
    const c = this.validateCategory({ ...rows[0], ...data });
    await query('UPDATE me_indicator_categories SET name = ?, category_group = ?, sort_order = ?, is_active = ? WHERE id = ?',
      [c.name, c.category_group, c.sort_order, c.is_active, id]);
    return (await query('SELECT * FROM me_indicator_categories WHERE id = ?', [id]))[0];
  }
}

module.exports = new MeService();
module.exports.MeError = MeError;
module.exports.PLAN_LEVELS = PLAN_LEVELS;
module.exports.monthKey = monthKey;
