/**
 * Role-Based Access Control Configuration
 * Defines permissions for each role in the system
 */

const ROLES = {
  ADMIN: 'ADMIN',
  GENERAL_USER: 'GENERAL_USER',
  PROGRAM_LEAD: 'PROGRAM_LEAD',
  HEAD_OF_PROGRAMS: 'HEAD_OF_PROGRAMS',
  FINANCE_CLERK: 'FINANCE_CLERK',
  PROCUREMENT_OFFICER: 'PROCUREMENT_OFFICER',
  PROCUREMENT_COMMITTEE: 'PROCUREMENT_COMMITTEE'
};

const PERMISSIONS = {
  // Request permissions
  CREATE_REQUEST: 'create_request',
  VIEW_OWN_REQUESTS: 'view_own_requests',
  VIEW_DEPARTMENT_REQUESTS: 'view_department_requests',
  VIEW_ALL_REQUESTS: 'view_all_requests',
  EDIT_REQUEST: 'edit_request',
  DELETE_REQUEST: 'delete_request',
  SUBMIT_REQUEST: 'submit_request',
  
  // Approval permissions
  APPROVE_AS_LEAD: 'approve_as_lead',
  APPROVE_AS_HOP: 'approve_as_hop',
  APPROVE_AS_FINANCE: 'approve_as_finance',
  REJECT_REQUEST: 'reject_request',
  
  // Budget permissions
  VIEW_BUDGET_LINES: 'view_budget_lines',
  MANAGE_BUDGET_LINES: 'manage_budget_lines',
  TOP_UP_BUDGET: 'top_up_budget',
  
  // Reports
  VIEW_REPORTS: 'view_reports',
  EXPORT_DATA: 'export_data',
  
  // User management
  VIEW_USERS: 'view_users',
  MANAGE_USERS: 'manage_users',

  // Procurement permissions
  CREATE_PURCHASE_REQUEST: 'create_purchase_request',
  VIEW_PURCHASE_REQUESTS: 'view_purchase_requests',
  APPROVE_PURCHASE_REQUEST: 'approve_purchase_request',
  MANAGE_QUOTATIONS: 'manage_quotations',
  MANAGE_VENDORS: 'manage_vendors',
  COMMITTEE_REVIEW: 'committee_review',
  PROC_FINANCE_APPROVE: 'proc_finance_approve',

  // Monitoring & Evaluation. These are the coarse route-level gates; the
  // department and ownership rules that narrow them live in the ME helpers
  // further down (canAuthorMePlans, canEditMePlan, canRecordMeActivity).
  VIEW_ME: 'view_me',
  CREATE_ME_PLAN: 'create_me_plan',
  EDIT_ME_PLAN: 'edit_me_plan',
  RECORD_ME_IMPLEMENTATION: 'record_me_implementation',
  MANAGE_ME_SETTINGS: 'manage_me_settings',

  // Performance appraisals (HR). Route-level gates only: appraisal.service
  // re-checks ownership (the appraisee), routing (who may review this one) and
  // the HR Office (hasFullHrAccess) against the appraisal being changed.
  CREATE_APPRAISAL: 'create_appraisal',
  REVIEW_APPRAISAL: 'review_appraisal',
  FILE_APPRAISAL: 'file_appraisal',
  VIEW_ALL_APPRAISALS: 'view_all_appraisals'
};

const ROLE_PERMISSIONS = {
  [ROLES.ADMIN]: [
    PERMISSIONS.CREATE_REQUEST,
    PERMISSIONS.VIEW_OWN_REQUESTS,
    PERMISSIONS.VIEW_DEPARTMENT_REQUESTS,
    PERMISSIONS.VIEW_ALL_REQUESTS,
    PERMISSIONS.EDIT_REQUEST,
    PERMISSIONS.DELETE_REQUEST,
    PERMISSIONS.SUBMIT_REQUEST,
    PERMISSIONS.APPROVE_AS_LEAD,
    PERMISSIONS.APPROVE_AS_HOP,
    PERMISSIONS.APPROVE_AS_FINANCE,
    PERMISSIONS.REJECT_REQUEST,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.MANAGE_BUDGET_LINES,
    PERMISSIONS.TOP_UP_BUDGET,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.VIEW_USERS,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.CREATE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.APPROVE_PURCHASE_REQUEST,
    PERMISSIONS.MANAGE_QUOTATIONS,
    PERMISSIONS.MANAGE_VENDORS,
    PERMISSIONS.COMMITTEE_REVIEW,
    PERMISSIONS.PROC_FINANCE_APPROVE,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.CREATE_ME_PLAN,
    PERMISSIONS.EDIT_ME_PLAN,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.MANAGE_ME_SETTINGS,
    PERMISSIONS.CREATE_APPRAISAL,
    PERMISSIONS.REVIEW_APPRAISAL,
    PERMISSIONS.FILE_APPRAISAL,
    PERMISSIONS.VIEW_ALL_APPRAISALS
  ],
  
  [ROLES.GENERAL_USER]: [
    PERMISSIONS.CREATE_REQUEST,
    PERMISSIONS.VIEW_OWN_REQUESTS,
    PERMISSIONS.EDIT_REQUEST,
    PERMISSIONS.DELETE_REQUEST,
    PERMISSIONS.SUBMIT_REQUEST,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.CREATE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL
  ],
  
  [ROLES.PROGRAM_LEAD]: [
    PERMISSIONS.VIEW_OWN_REQUESTS,
    PERMISSIONS.VIEW_DEPARTMENT_REQUESTS,
    PERMISSIONS.APPROVE_AS_LEAD,
    PERMISSIONS.REJECT_REQUEST,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.CREATE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.APPROVE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.CREATE_ME_PLAN,
    PERMISSIONS.EDIT_ME_PLAN,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL,
    PERMISSIONS.REVIEW_APPRAISAL,
    PERMISSIONS.FILE_APPRAISAL,
    PERMISSIONS.VIEW_ALL_APPRAISALS
  ],
  
  [ROLES.HEAD_OF_PROGRAMS]: [
    // A Head of Department raises their own floats like any member of staff;
    // those requests are approved by the General Secretary (see isGsTrackRole).
    PERMISSIONS.CREATE_REQUEST,
    PERMISSIONS.EDIT_REQUEST,
    PERMISSIONS.DELETE_REQUEST,
    PERMISSIONS.SUBMIT_REQUEST,
    PERMISSIONS.VIEW_OWN_REQUESTS,
    PERMISSIONS.VIEW_DEPARTMENT_REQUESTS,
    PERMISSIONS.APPROVE_AS_HOP,
    PERMISSIONS.REJECT_REQUEST,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.CREATE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.APPROVE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.CREATE_ME_PLAN,
    PERMISSIONS.EDIT_ME_PLAN,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL,
    PERMISSIONS.REVIEW_APPRAISAL,
    PERMISSIONS.FILE_APPRAISAL,
    PERMISSIONS.VIEW_ALL_APPRAISALS
  ],
  
  [ROLES.FINANCE_CLERK]: [
    PERMISSIONS.CREATE_REQUEST,
    PERMISSIONS.VIEW_OWN_REQUESTS,
    PERMISSIONS.EDIT_REQUEST,
    PERMISSIONS.DELETE_REQUEST,
    PERMISSIONS.SUBMIT_REQUEST,
    PERMISSIONS.VIEW_ALL_REQUESTS,
    PERMISSIONS.APPROVE_AS_FINANCE,
    PERMISSIONS.REJECT_REQUEST,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.MANAGE_BUDGET_LINES,
    PERMISSIONS.TOP_UP_BUDGET,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.VIEW_USERS,
    PERMISSIONS.CREATE_PURCHASE_REQUEST,
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.APPROVE_PURCHASE_REQUEST,
    PERMISSIONS.PROC_FINANCE_APPROVE,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL
  ],

  [ROLES.PROCUREMENT_OFFICER]: [
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.MANAGE_QUOTATIONS,
    PERMISSIONS.MANAGE_VENDORS,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.EXPORT_DATA,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL
  ],

  [ROLES.PROCUREMENT_COMMITTEE]: [
    PERMISSIONS.VIEW_PURCHASE_REQUESTS,
    PERMISSIONS.COMMITTEE_REVIEW,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.VIEW_BUDGET_LINES,
    PERMISSIONS.VIEW_ME,
    PERMISSIONS.RECORD_ME_IMPLEMENTATION,
    PERMISSIONS.CREATE_APPRAISAL
  ]
};

const REQUEST_STATUS = {
  DRAFT: 'DRAFT',
  PENDING_ADMIN_APPROVAL: 'PENDING_ADMIN_APPROVAL',
  PENDING_GS_APPROVAL: 'PENDING_GS_APPROVAL',
  PENDING_LEAD_APPROVAL: 'PENDING_LEAD_APPROVAL',
  PENDING_HOP_APPROVAL: 'PENDING_HOP_APPROVAL',
  PENDING_FINANCE_APPROVAL: 'PENDING_FINANCE_APPROVAL',
  APPROVED: 'APPROVED',
  DISPATCHED: 'DISPATCHED',
  PENDING_RECONCILIATION: 'PENDING_RECONCILIATION',
  RECON_PENDING_LEAD: 'RECON_PENDING_LEAD',
  RECON_PENDING_FINANCE: 'RECON_PENDING_FINANCE',
  RECONCILED: 'RECONCILED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED'
};

/**
 * Statuses in which the requester may still amend their own request — the
 * header, the items, and every attached form (per diem claim, attachments).
 *
 * The rule is "not yet approved at the department level": a float sitting on a
 * Lead/HOP/Admin desk has had no approval decision taken on it, so correcting a
 * figure or a date before the reviewer opens it costs nothing. Once a
 * department approver acts the request moves to PENDING_FINANCE_APPROVAL and is
 * frozen, because from that point somebody has approved a specific set of
 * numbers.
 *
 * This lives here, exported once, because the rule used to be re-typed in each
 * handler: requests allowed the pending stages while the per diem claim still
 * only allowed DRAFT/REJECTED, so "Save Changes" on a submitted float failed
 * with "Claims can only be edited on DRAFT or REJECTED requests".
 */
const REQUESTER_EDITABLE_STATUSES = [
  REQUEST_STATUS.DRAFT,
  REQUEST_STATUS.REJECTED,
  REQUEST_STATUS.PENDING_LEAD_APPROVAL,
  REQUEST_STATUS.PENDING_ADMIN_APPROVAL,
  REQUEST_STATUS.PENDING_GS_APPROVAL,
  REQUEST_STATUS.PENDING_HOP_APPROVAL
];

const STATUS_TRANSITIONS = {
  [REQUEST_STATUS.DRAFT]: [REQUEST_STATUS.PENDING_LEAD_APPROVAL, REQUEST_STATUS.PENDING_ADMIN_APPROVAL, REQUEST_STATUS.PENDING_GS_APPROVAL, REQUEST_STATUS.CANCELLED],
  [REQUEST_STATUS.PENDING_ADMIN_APPROVAL]: [REQUEST_STATUS.PENDING_FINANCE_APPROVAL, REQUEST_STATUS.REJECTED],
  [REQUEST_STATUS.PENDING_GS_APPROVAL]: [REQUEST_STATUS.PENDING_FINANCE_APPROVAL, REQUEST_STATUS.REJECTED],
  [REQUEST_STATUS.PENDING_LEAD_APPROVAL]: [REQUEST_STATUS.PENDING_FINANCE_APPROVAL, REQUEST_STATUS.REJECTED],
  [REQUEST_STATUS.PENDING_HOP_APPROVAL]: [REQUEST_STATUS.PENDING_FINANCE_APPROVAL, REQUEST_STATUS.REJECTED],
  [REQUEST_STATUS.PENDING_FINANCE_APPROVAL]: [REQUEST_STATUS.APPROVED, REQUEST_STATUS.REJECTED],
  [REQUEST_STATUS.APPROVED]: [REQUEST_STATUS.DISPATCHED],
  [REQUEST_STATUS.DISPATCHED]: [REQUEST_STATUS.PENDING_RECONCILIATION],
  [REQUEST_STATUS.PENDING_RECONCILIATION]: [REQUEST_STATUS.RECON_PENDING_LEAD, REQUEST_STATUS.DISPATCHED],
  [REQUEST_STATUS.RECON_PENDING_LEAD]: [REQUEST_STATUS.RECON_PENDING_FINANCE, REQUEST_STATUS.DISPATCHED],
  [REQUEST_STATUS.RECON_PENDING_FINANCE]: [REQUEST_STATUS.RECONCILED, REQUEST_STATUS.DISPATCHED],
  [REQUEST_STATUS.RECONCILED]: [],
  [REQUEST_STATUS.REJECTED]: [],
  [REQUEST_STATUS.CANCELLED]: []
};

const FINANCE_DEPT_CODE = 'FOS';
const ADMIN_HR_DEPT_CODE = 'AHR';

const isFinanceManager = (user) => {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  return [ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role) &&
    user.department_code === FINANCE_DEPT_CODE;
};

/**
 * Heads of Department (CPJS, AHR, HSD, FOS) sit above their own department's
 * approval desk, so the requests they raise — floats, purchase requests and the
 * reconciliations that follow — are approved by the General Secretary (a Super
 * Admin account) instead of a departmental Lead/HOD. Finance, dispatch and
 * everything after run exactly as they do for any other requester.
 */
const isGsTrackRole = (role) => role === ROLES.HEAD_OF_PROGRAMS;

/**
 * SQL condition, true when the request aliased `alias` was raised by someone on
 * the General Secretary track. Used to keep those requests off departmental
 * desks and on the Super Admin's.
 */
const gsTrackRequesterSql = (alias = 'r') => `EXISTS (
  SELECT 1 FROM users gs_u JOIN roles gs_r ON gs_r.id = gs_u.role_id
  WHERE gs_u.id = ${alias}.requester_id AND gs_r.role_name = '${ROLES.HEAD_OF_PROGRAMS}'
)`;

const isAdminHrManager = (user) => {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  return [ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role) &&
    user.department_code === ADMIN_HR_DEPT_CODE;
};

/**
 * The programme departments' Leads and Heads of Department do not see the
 * vendor database — supplier records are for Procurement, Finance and Admin/HR.
 */
const VENDOR_DB_EXCLUDED_DEPT_CODES = ['CPJS', 'HSD'];

const canViewVendorDatabase = (user) => {
  if (!user) return false;
  if ([ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role)) {
    return !VENDOR_DB_EXCLUDED_DEPT_CODES.includes(user.department_code);
  }
  return [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_CLERK].includes(user.role);
};

/** Adding, editing and deactivating vendors. Finance Clerks only read. */
const canManageVendors = (user) =>
  canViewVendorDatabase(user) && user.role !== ROLES.FINANCE_CLERK;

/**
 * HR module access levels.
 *
 *   FULL       — Super Admin, and the HOP/Lead of Admin & HR (the HR Office).
 *                Sees and administers every department, and may approve leave
 *                anywhere in the organisation.
 *   DEPARTMENT — HOP/Lead of any other department (CPJS, FOS, HSD). Sees only
 *                their own department, and only the Dashboard, Leave Management
 *                and Leave Analytics areas.
 *   SELF       — everyone else, including Finance Clerks. They raise their own
 *                leave and see nothing but their own records.
 */
const HR_ACCESS = {
  FULL: 'FULL',
  DEPARTMENT: 'DEPARTMENT',
  SELF: 'SELF',
};

const hrAccessLevel = (user) => {
  if (!user || !user.role) return HR_ACCESS.SELF;
  if (user.role === ROLES.ADMIN) return HR_ACCESS.FULL;

  if ([ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role)) {
    return user.department_code === ADMIN_HR_DEPT_CODE
      ? HR_ACCESS.FULL
      : HR_ACCESS.DEPARTMENT;
  }

  // FINANCE_CLERK and PROCUREMENT_* hold finance/procurement privileges, but in
  // the HR module they are ordinary staff.
  return HR_ACCESS.SELF;
};

/** Sees every department's HR data. */
const hasFullHrAccess = (user) => hrAccessLevel(user) === HR_ACCESS.FULL;

/** Sees HR data, but only for their own department. */
const hasDepartmentHrAccess = (user) => hrAccessLevel(user) === HR_ACCESS.DEPARTMENT;

/** Sees any HR data beyond their own records. */
const hasHrOversight = (user) => hrAccessLevel(user) !== HR_ACCESS.SELF;

/**
 * The department filter to apply for this user, or null for "no restriction".
 * `requested` lets a FULL-access user narrow to one department explicitly.
 */
const hrDepartmentScope = (user, requested = null) => {
  if (hasFullHrAccess(user)) return requested ? Number(requested) : null;
  return user && user.department_id ? Number(user.department_id) : -1;
};

/**
 * Timesheet module access levels.
 *
 *   ORGANISATION — Super Admin, and the HOP/Lead of Admin & HR (the HR Office).
 *                  Sees every department's timesheets, owns the LOE register
 *                  organisation-wide, and manages public holidays.
 *   DEPARTMENT   — HOP/Lead of any other department. Sees and approves their
 *                  own department's timesheets and may READ its allocations,
 *                  but may not change an HR-controlled LOE.
 *   SELF         — everyone else. Their own timesheets only.
 *
 * These mirror the HR ladder deliberately, so a person's standing is the same
 * in both modules and there is one rule to reason about.
 */
const TIMESHEET_ACCESS = {
  ORGANISATION: 'ORGANISATION',
  DEPARTMENT: 'DEPARTMENT',
  SELF: 'SELF',
};

const timesheetAccessLevel = (user) => {
  const level = hrAccessLevel(user);
  if (level === HR_ACCESS.FULL) return TIMESHEET_ACCESS.ORGANISATION;
  if (level === HR_ACCESS.DEPARTMENT) return TIMESHEET_ACCESS.DEPARTMENT;
  return TIMESHEET_ACCESS.SELF;
};

/** Sees every department's timesheets and allocations. */
const hasOrgTimesheetAccess = (user) =>
  timesheetAccessLevel(user) === TIMESHEET_ACCESS.ORGANISATION;

/** Sees timesheets beyond their own — a department head, or the HR Office. */
const hasTeamTimesheetAccess = (user) =>
  timesheetAccessLevel(user) !== TIMESHEET_ACCESS.SELF;

/**
 * May set an employee's LOE allocation.
 *
 * Only the HR Office and the Super Admin. A department HOP/Lead reads their
 * department's allocations but does not change them — the brief is explicit
 * that LOE is HR-controlled.
 */
const canManageLoe = (user) => hasOrgTimesheetAccess(user);

/** May add, edit or remove public holidays. */
const canManageHolidays = (user) => hasOrgTimesheetAccess(user);

/**
 * Must this person complete a monthly timesheet?
 * Everyone except the Super Admin, who approves but never submits.
 */
const requiresTimesheet = (user) => Boolean(user) && user.role !== ROLES.ADMIN;

/** Timesheet statuses. NOT_STARTED is virtual — no row exists yet. */
const TIMESHEET_STATUS = {
  NOT_STARTED: 'NOT_STARTED',
  DRAFT: 'DRAFT',
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  RETURNED: 'RETURNED',
  LOCKED: 'LOCKED',
};

/** Statuses the owner may still edit and (re)submit from. */
const TIMESHEET_EDITABLE_STATUSES = [
  TIMESHEET_STATUS.DRAFT,
  TIMESHEET_STATUS.REJECTED,
  TIMESHEET_STATUS.RETURNED,
];

/** Statuses that are waiting on an approver. */
const TIMESHEET_PENDING_STATUSES = [
  TIMESHEET_STATUS.SUBMITTED,
  TIMESHEET_STATUS.UNDER_REVIEW,
];

/**
 * Monitoring & Evaluation access.
 *
 * Viewing is departmentalised (canViewMePlan below): the Super Admin sees every
 * department, everyone else their own department plus organisation-wide
 * plans. Writing is narrower still, and depends on department and ownership as
 * well as role, so the PERMISSIONS above are only the route-level gate:
 *
 *   ADMIN                — everything, including M&E settings.
 *   HSD / CPJS HOP+Lead  — "authors": create plans, and edit plans (and their
 *                          results framework, schedules and actuals) owned by
 *                          their own department or organisation-wide plans.
 *   Responsible person   — whoever is named responsible_user_id on an activity,
 *                          in ANY department and ANY role, may schedule that
 *                          activity and record its implementation.
 *
 * A HOP/Lead of another department holds CREATE/EDIT_ME_PLAN at the role
 * level but canAuthorMePlans() refuses them, so they act only as a
 * responsible person.
 */
const ME_AUTHOR_DEPT_CODES = ['HSD', 'CPJS'];

/**
 * May see this plan (and its framework, schedules and reports).
 *
 * M&E is departmentalised: the Super Admin sees every department; everyone
 * else sees their own department's plans plus organisation-wide ones
 * (department_id NULL — the strategic plans every department feeds).
 * An activity's responsible person in another department still sees THAT
 * activity — see canViewMeActivity — but not the rest of the plan.
 */
const canViewMePlan = (user, plan) => {
  if (!user || !plan) return false;
  if (user.role === ROLES.ADMIN) return true;
  return plan.department_id == null || Number(plan.department_id) === Number(user.department_id);
};

/** `activity` needs responsible_user_id and plan_department_id. */
const canViewMeActivity = (user, activity) => {
  if (!user || !activity) return false;
  if (activity.responsible_user_id != null && Number(activity.responsible_user_id) === Number(user.id)) return true;
  return canViewMePlan(user, { department_id: activity.plan_department_id });
};

/** May create plans at all (and is offered the authoring UI). */
const canAuthorMePlans = (user) => {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  return [ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD].includes(user.role) &&
    ME_AUTHOR_DEPT_CODES.includes(user.department_code);
};

/** May change this plan, its framework and its schedules. `plan` needs department_id. */
const canEditMePlan = (user, plan) => {
  if (!user || !plan) return false;
  if (user.role === ROLES.ADMIN) return true;
  if (!canAuthorMePlans(user)) return false;
  return plan.department_id == null || Number(plan.department_id) === Number(user.department_id);
};

/**
 * May schedule and record implementation for this activity.
 * `activity` needs responsible_user_id and the owning plan's department_id
 * (as plan_department_id).
 */
const canRecordMeActivity = (user, activity) => {
  if (!user || !activity) return false;
  if (activity.responsible_user_id != null && Number(activity.responsible_user_id) === Number(user.id)) return true;
  return canEditMePlan(user, { department_id: activity.plan_department_id });
};

const canManageMeSettings = (user) => Boolean(user) && user.role === ROLES.ADMIN;

const hasPermission = (role, permission) => {
  const permissions = ROLE_PERMISSIONS[role];
  return permissions && permissions.includes(permission);
};

const isValidTransition = (currentStatus, newStatus) => {
  const validTransitions = STATUS_TRANSITIONS[currentStatus];
  return validTransitions && validTransitions.includes(newStatus);
};

const getRequiredApprovalRole = (currentStatus) => {
  switch (currentStatus) {
    case REQUEST_STATUS.PENDING_ADMIN_APPROVAL:
      return [ROLES.ADMIN, ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS];
    case REQUEST_STATUS.PENDING_GS_APPROVAL:
      return [ROLES.ADMIN];
    case REQUEST_STATUS.PENDING_LEAD_APPROVAL:
      return [ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS];
    case REQUEST_STATUS.PENDING_HOP_APPROVAL:
      return [ROLES.HEAD_OF_PROGRAMS];
    case REQUEST_STATUS.PENDING_FINANCE_APPROVAL:
      return [ROLES.FINANCE_CLERK, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD];
    default:
      return null;
  }
};

const getNextApprovalStatus = (currentStatus) => {
  switch (currentStatus) {
    case REQUEST_STATUS.DRAFT:
      return REQUEST_STATUS.PENDING_LEAD_APPROVAL;
    case REQUEST_STATUS.PENDING_ADMIN_APPROVAL:
    case REQUEST_STATUS.PENDING_GS_APPROVAL:
      return REQUEST_STATUS.PENDING_FINANCE_APPROVAL;
    case REQUEST_STATUS.PENDING_LEAD_APPROVAL:
      return REQUEST_STATUS.PENDING_FINANCE_APPROVAL;
    case REQUEST_STATUS.PENDING_HOP_APPROVAL:
      return REQUEST_STATUS.PENDING_FINANCE_APPROVAL;
    case REQUEST_STATUS.PENDING_FINANCE_APPROVAL:
      return REQUEST_STATUS.APPROVED;
    default:
      return null;
  }
};

module.exports = {
  ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  REQUEST_STATUS,
  REQUESTER_EDITABLE_STATUSES,
  STATUS_TRANSITIONS,
  FINANCE_DEPT_CODE,
  ADMIN_HR_DEPT_CODE,
  hasPermission,
  isFinanceManager,
  isAdminHrManager,
  canViewVendorDatabase,
  canManageVendors,
  isGsTrackRole,
  gsTrackRequesterSql,
  HR_ACCESS,
  hrAccessLevel,
  hasFullHrAccess,
  hasDepartmentHrAccess,
  hasHrOversight,
  hrDepartmentScope,
  TIMESHEET_ACCESS,
  TIMESHEET_STATUS,
  TIMESHEET_EDITABLE_STATUSES,
  TIMESHEET_PENDING_STATUSES,
  timesheetAccessLevel,
  hasOrgTimesheetAccess,
  hasTeamTimesheetAccess,
  canManageLoe,
  canManageHolidays,
  requiresTimesheet,
  ME_AUTHOR_DEPT_CODES,
  canViewMePlan,
  canViewMeActivity,
  canAuthorMePlans,
  canEditMePlan,
  canRecordMeActivity,
  canManageMeSettings,
  isValidTransition,
  getRequiredApprovalRole,
  getNextApprovalStatus
};