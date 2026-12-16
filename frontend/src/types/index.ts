/**
 * TypeScript Type Definitions
 * Finance Module - ERP System
 */

// User & Auth Types
export type UserRole = 'ADMIN' | 'GENERAL_USER' | 'PROGRAM_LEAD' | 'HEAD_OF_PROGRAMS' | 'FINANCE_CLERK' | 'PROCUREMENT_OFFICER' | 'PROCUREMENT_COMMITTEE';

export interface User {
  id: number;
  employee_id: string;
  email: string;
  first_name: string;
  last_name: string;
  department_id: number;
  department_name: string;
  department_code: string;
  role: UserRole;
  role_name: UserRole;
  /** Display title that overrides the role label (e.g. "General Secretary"). Cosmetic only. */
  job_title?: string | null;
  is_active: boolean;
  last_login: string | null;
}

export interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

// Request Types
export type RequestStatus = 
  | 'DRAFT'
  | 'PENDING_ADMIN_APPROVAL'
  | 'PENDING_GS_APPROVAL'
  | 'PENDING_LEAD_APPROVAL'
  | 'PENDING_HOP_APPROVAL'
  | 'PENDING_FINANCE_APPROVAL'
  | 'APPROVED'
  | 'DISPATCHED'
  | 'PENDING_RECONCILIATION'
  | 'RECON_PENDING_LEAD'
  | 'RECON_PENDING_FINANCE'
  | 'RECONCILED'
  | 'REJECTED'
  | 'CANCELLED';

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface RequestItem {
  id?: number;
  request_id?: number;
  item_description: string;
  description?: string;
  quantity: number;
  unit_of_measure: string;
  unit_price: number;
  total_price?: number;
  subtotal?: number;
  budget_line_id: number;
  budget_code?: string;
  budget_name?: string;
  budget_balance?: number;
  notes?: string;
}

export interface Request {
  id: number;
  request_code: string;
  requester_id: number;
  requester_first_name: string;
  requester_last_name: string;
  requester_email?: string;
  department_id: number;
  department_name: string;
  department_code: string;
  donor_id?: number;
  donor_name?: string;
  donor_code?: string;
  project_id?: number;
  project_name?: string;
  project_code?: string;
  routing_department_id?: number | null;
  routing_department_name?: string | null;
  routing_department_code?: string | null;
  status: RequestStatus;
  total_amount: number;
  justification: string;
  description?: string;
  priority: Priority;
  has_per_diem_claim?: boolean;
  is_activity_request?: boolean;
  activity_start_date?: string | null;
  activity_end_date?: string | null;
  submitted_at: string | null;
  lead_approved_at: string | null;
  hop_approved_at: string | null;
  finance_approved_at: string | null;
  dispatched_at: string | null;
  completed_at: string | null;
  created_at: string;
  created_by?: number;
  created_by_name?: string;
  updated_at: string;
  version: number;
  items?: RequestItem[];
  approvalTrail?: ApprovalLog[];
  /** Funds held between Finance approval and dispatch. */
  reservation?: BudgetReservation | null;
}

export interface CreateRequestPayload {
  justification: string;
  priority?: Priority;
  items: Array<{
    item_description?: string;
    itemDescription?: string;
    quantity: number;
    unit_of_measure?: string;
    unitOfMeasure?: string;
    unit_price?: number;
    unitPrice?: number;
    budget_line_id?: number;
    budgetLineId?: number;
    notes?: string;
  }>;
}

// Approval Types
export type ApprovalAction = 'APPROVED' | 'REJECTED' | 'RETURNED' | 'SUBMITTED' | 'CANCELLED' | 'APPROVE' | 'REJECT';

export interface ApprovalLog {
  id: number;
  request_id: number;
  approver_id: number;
  approver_first_name: string;
  approver_last_name: string;
  approver_email: string;
  actor_name?: string;
  actor_role?: string;
  actor_department_code?: string | null;
  /** Approver's display title override, when they have one. */
  actor_job_title?: string | null;
  comment?: string;
  approver_role: UserRole;
  action: ApprovalAction;
  previous_status: RequestStatus;
  new_status: RequestStatus;
  comments: string | null;
  created_at: string;
}

export interface ApprovalPayload {
  action: 'APPROVED' | 'REJECTED';
  comments?: string;
  version: number;
}

// Project Types
export interface Project {
  id: number;
  project_code: string;
  project_name: string;
  donor_id: number;
  donor_name?: string;
  donor_code?: string;
  currency_code?: string;
  department_id?: number | null;
  department_name?: string;
  department_code?: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  total_budget: number;
  last_request_seq: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  budget_lines_count?: number;
  total_allocated?: number;
  total_spent?: number;
  budget_lines?: BudgetLine[];
}

// Budget Types
export interface BudgetLine {
  id: number;
  budget_code: string;
  budget_name: string;
  donor_id?: number;
  donor_name?: string;
  donor_code?: string;
  currency_code?: string;
  department_id: number;
  department_name: string;
  department_code: string;
  category?: string;
  project_id?: number;
  project_code?: string;
  project_name?: string;
  fiscal_year: number;
  allocated_amount: number;
  spent_amount: number;
  /** Available to new requests: allocated − spent − reserved. */
  balance: number;
  /** allocated − spent, before reservations. */
  book_balance?: number;
  /** Held for approved requests awaiting dispatch / payment. */
  reserved_amount?: number;
  utilization_percentage: number;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface BudgetImpact {
  budget_line_id: number;
  budget_code: string;
  budget_name: string;
  allocated_amount: number;
  spent_amount: number;
  current_balance: number;
  requested_amount: number;
  balanceAfterApproval: number;
  hasInsufficientFunds: boolean;
  utilizationBeforePercent: string;
  utilizationAfterPercent: string;
}

export interface BudgetTransaction {
  id: number;
  budget_line_id: number;
  request_id: number | null;
  request_code?: string;
  transaction_type: 'ALLOCATION' | 'TOP_UP' | 'DEDUCTION' | 'REVERSAL' | 'ADJUSTMENT';
  amount: number;
  balance_before: number;
  balance_after: number;
  description: string;
  first_name: string;
  last_name: string;
  created_at: string;
}

// Department Type
export interface Department {
  id: number;
  department_name: string;
  department_code: string;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: {
    requests: T[];
    pagination: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    };
  };
}

// Currency Type
export type Currency = 'ZIG' | 'USD';

// Request Category Type
export type RequestCategory =
  | 'PROCUREMENT'
  | 'TRANSPORT'
  | 'ACCOMMODATION'
  | 'REIMBURSEMENT'
  | 'PER_DIEM'
  | 'TRAINING'
  | 'MAINTENANCE'
  | 'CAPACITY_BUILDING'
  | 'COMMUNITY_OUTREACH'
  | 'FIELD_OPERATIONS'
  | 'MEAL'
  | 'RESEARCH'
  | 'ADVOCACY'
  | 'BENEFICIARY_SUPPORT'
  | 'IT_SYSTEMS'
  | 'OFFICE_SUPPLIES'
  | 'UTILITIES'
  | 'VEHICLE_FLEET'
  | 'SECURITY'
  | 'STAFF_WELFARE'
  | 'AUDIT_COMPLIANCE'
  | 'LEGAL_CONSULTANCY'
  | 'SUBSCRIPTIONS'
  | 'OTHER';

// Form Types for Request Creation
export interface RequestFormItem {
  id: string; // UUID for React key
  category: RequestCategory;
  itemDescription: string;
  quantity: number;
  unitOfMeasure: string;
  unitPrice: number;
  totalCost: number;
  budgetLineId: number | '';
  notes: string;
}

export interface RequestFormData {
  justification: string;
  currency: Currency;
  isAdminRequest: boolean;
  isActivityRequest: boolean;
  activityStartDate: string;
  activityEndDate: string;
  items: RequestFormItem[];
  supportingDocuments: File[];
  hasPerDiemClaim?: boolean;
  perDiemClaim?: PerDiemClaimFormData;
}

// ============================================================================
// PER DIEM / TRAVEL & SUBSISTENCE CLAIM TYPES
// ============================================================================

export interface PerDiemTripItemFormData {
  id?: string;
  recipient_user_id?: number | null;
  recipient_name?: string;
  trip_date: string;
  return_date?: string;
  from_location: string;
  to_location: string;
  departure_time: string;
  arrival_time: string;
  purpose: string;
  breakfast: boolean;
  lunch: boolean;
  dinner: boolean;
  overnight_stay: boolean;
  rate_breakfast?: number;
  rate_lunch?: number;
  rate_dinner?: number;
  rate_overnight?: number;
  rate_accommodation?: number;
  accommodation?: boolean;
  line_total?: number;
}

export interface PerDiemCostDistributionFormData {
  id?: string;
  account_name: string;
  account_code: string;
  partner_project?: string;
  amount: number;
}

export interface PerDiemClaimFormData {
  full_name: string;
  designation: string;
  project_id?: number | null;
  strategic_focus?: string;
  budget_line_id?: number | null;
  less_outstanding_advance: number;
  trip_items: PerDiemTripItemFormData[];
  cost_distribution: PerDiemCostDistributionFormData[];
}

export interface PerDiemTripItem extends Omit<PerDiemTripItemFormData, 'id'> {
  id: number;
  claim_id: number;
  row_order: number;
  rate_breakfast: number;
  rate_lunch: number;
  rate_dinner: number;
  rate_overnight: number;
  line_total: number;
  recipient_display_name?: string;
  recipient_email?: string;
  created_at: string;
  updated_at: string;
}

export interface PerDiemCostDistribution extends Omit<PerDiemCostDistributionFormData, 'id'> {
  id: number;
  claim_id: number;
  row_order: number;
  created_at: string;
  updated_at: string;
}

export interface PerDiemClaim {
  id: number;
  request_id: number;
  full_name: string;
  designation: string;
  project_id: number | null;
  project_name?: string;
  project_code?: string;
  strategic_focus: string | null;
  budget_line_id: number | null;
  budget_code?: string;
  budget_name?: string;
  trip_start_date: string | null;
  trip_end_date: string | null;
  total_claimed: number;
  less_outstanding_advance: number;
  amount_payable: number;
  advance_reconciliation_due: string | null;
  reconciled_at: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  trip_items: PerDiemTripItem[];
  cost_distribution: PerDiemCostDistribution[];
}

export interface PerDiemRates {
  breakfast: number;
  lunch: number;
  dinner: number;
  overnight: number;
  accommodation: number;
}

// ============================================================================
// RECONCILIATION TYPES
// ============================================================================

export type ReconciliationStatus = 'SUBMITTED' | 'APPROVED' | 'REJECTED';

export interface ReconciliationItem {
  id?: number;
  reconciliation_id?: number;
  request_item_id?: number;
  description: string;
  budgeted_amount: number;
  actual_amount: number;
  variance?: number;
  notes?: string;
  original_description?: string;
  original_quantity?: number;
  original_unit_price?: number;
}

export interface Reconciliation {
  id: number;
  request_id: number;
  reconciled_by: number;
  reconciled_by_first_name: string;
  reconciled_by_last_name: string;
  status: ReconciliationStatus;
  total_spent: number;
  total_returned: number;
  notes: string | null;
  overspend_notes?: string | null;
  finance_reviewer_id: number | null;
  reviewer_first_name?: string;
  reviewer_last_name?: string;
  finance_comments: string | null;
  lead_comments?: string | null;
  lead_action?: string | null;
  lead_reviewer_name?: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  items?: ReconciliationItem[];
}

export interface ReconciliationSubmitPayload {
  items: Array<{
    requestItemId?: number;
    description: string;
    budgetedAmount: number;
    actualAmount: number;
    notes?: string;
  }>;
  notes?: string;
  overspendNotes?: string;
  totalSpent: number;
  totalReturned: number;
  actualStartDate?: string;
  actualEndDate?: string;
}

// ============================================================================
// HR TYPES
// ============================================================================

export type EmploymentStatus = 'ACTIVE' | 'ON_LEAVE' | 'SUSPENDED' | 'NOTICE_PERIOD' | 'TERMINATED' | 'RETIRED';
export type ContractType = 'PERMANENT' | 'FIXED_TERM' | 'CASUAL' | 'INTERN' | 'CONSULTANT';
export type LeaveStatus = 'PENDING' | 'DEPT_APPROVED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ESCALATED';
/**
 * NOT_STARTED is virtual — no timesheet row exists for that month yet.
 * LOCKED is how an APPROVED timesheet reports once it has been sealed.
 */
export type TimesheetStatus =
  | 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW'
  | 'APPROVED' | 'REJECTED' | 'RETURNED' | 'LOCKED';

export interface HREmployee {
  // --- Accrual settings -----------------------------------------------------
  /** False for accounts that must never earn leave (service, contractor). */
  accrual_enabled?: boolean | number;
  /** Days earned per month by THIS person; null = the standard rate. */
  monthly_accrual_days?: number | string | null;
  /** Why this person's rate differs, e.g. "Level of effort — 50%". */
  accrual_note?: string | null;

  // --- Education / qualifications -------------------------------------------
  // Summary fields; the certificates themselves are files in hr_documents.
  highest_qualification?: string | null;
  field_of_study?: string | null;
  institution?: string | null;
  year_qualified?: number | string | null;
  professional_body?: string | null;

  id: number;
  employee_number: string;
  user_id: number | null;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  gender: string | null;
  national_id: string | null;
  personal_email: string | null;
  /** Login address from User Admin (null when no system account is linked). */
  system_email?: string | null;
  system_role?: string | null;
  phone_number: string | null;
  address: string | null;
  department_id: number | null;
  department_name?: string;
  job_title: string | null;
  employment_status: EmploymentStatus;
  contract_type: ContractType;
  hire_date: string;
  termination_date: string | null;
  termination_reason: string | null;
  supervisor_id: number | null;
  supervisor_name?: string;
  salary_grade_id: number | null;
  bank_name: string | null;
  bank_branch: string | null;
  bank_account_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  donor_funding_source: string | null;
  cost_center: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  contracts?: HRContract[];
  leaveBalances?: HRLeaveBalance[];
}

export interface HRContract {
  id: number;
  employee_id: number;
  employee_name?: string;
  contract_type: ContractType;
  start_date: string;
  end_date: string | null;
  salary_amount: number;
  currency: string;
  terms_summary: string | null;
  document_url: string | null;
  status: string;
  created_at: string;
}

export interface HRLeaveType {
  /** Types like Study Leave cannot be submitted without a document. */
  requires_document?: boolean | number;
  /** Days granted before the vacation balance is charged (Compassionate 12, Sick 90). */
  free_days_limit?: number | null;
  /** Rolling window the allowance is measured over, in months. */
  free_days_window_months?: number | null;
  is_deductible?: boolean | number;
  is_accrual_target?: boolean | number;
  id: number;
  name: string;
  leave_name?: string;            // alias used in some pages
  description: string | null;
  days_per_year: number;
  default_days_per_year?: number; // alias used in some pages
  is_paid: boolean;
  carry_forward: boolean;
  max_carry_forward_days: number | null;
  requires_documentation: boolean;
  is_active: boolean;
}

export interface HRLeaveRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  first_name?: string;
  last_name?: string;
  department_name?: string;
  leave_type_id: number;
  leave_type_name?: string;
  start_date: string;
  end_date: string;
  days_requested: number;
  total_days?: number;              // alias used in some pages
  reason: string | null;
  status: LeaveStatus;
  // Stage 1 (departmental) approval
  dept_approved_by?: number | null;
  dept_approved_by_name?: string | null;
  dept_approved_at?: string | null;
  dept_rejection_reason?: string | null;
  // Stage 2 (HR) approval
  approver_id: number | null;
  approver_name?: string;
  approved_by?: number | null;      // alias
  approved_by_name?: string | null; // alias
  approver_comments: string | null;
  approval_comments?: string | null; // alias
  approved_at: string | null;
  hr_rejection_reason?: string | null;
  rejection_reason?: string | null;
  created_at: string;

  // --- Balance snapshot -----------------------------------------------------
  /** Standing balance at the moment the request was raised (deductible types only). */
  balance_before?: number | null;
  /** Balance that remains once the request is approved (deductible types only). */
  balance_after?: number | null;
  /** Live balance for this employee/leave-type/year, recomputed on read. */
  current_balance?: number | null;
  /** True when balance_before/after were re-projected onto the live balance. */
  balance_is_live?: boolean;
  /** Days actually charged to the vacation pool (may be less than requested). */
  deductible_days?: number;
  /** Days covered by the leave type's free allowance. */
  free_days_used?: number;
  free_days_limit?: number | null;
  free_days_window_months?: number | null;
  updated_at?: string;
  /** True when at least one day of this request is charged to the balance. */
  is_deductible?: boolean | number;
  is_accrual_target?: boolean | number;
  /** Role the requester held, used to explain who must approve. */
  requester_role?: UserRole | string;
  employee_number?: string | null;
  department_id?: number | null;
  employee_user_id?: number | null;
}

/**
 * One immutable entry in a leave request's audit trail.
 */
export interface HRLeaveAuditEntry {
  /** Negative for merged-in manual adjustments, which have their own table. */
  id: number;
  /**
   * 'REQUEST'    — an entry in this request's own lifecycle.
   * 'ADJUSTMENT' — a manual top-up or deduction on the same employee's balance,
   *                merged into the trail so the balance movement is explained.
   */
  source?: 'REQUEST' | 'ADJUSTMENT';
  leave_request_id: number | null;
  employee_id: number;
  leave_type_id: number;
  leave_type_name?: string | null;
  action:
    | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'ACCRUAL_ADJUSTMENT'
    | 'MANUAL_TOP_UP' | 'MANUAL_DEDUCTION'
    | string;
  from_status: string | null;
  to_status: string | null;
  actor_user_id: number | null;
  /** Null when the entry was written by an automated job. */
  actor_name?: string | null;
  actor_role: string | null;
  comments: string | null;
  days_affected: number;
  is_deductible: boolean | number;
  balance_before: number | null;
  balance_after: number | null;
  entitlement_at: number | null;
  taken_at: number | null;
  pending_at: number | null;
  fiscal_year: number | null;
  created_at: string;
  /** Adjustments only: signed day movement (+ credit, − deduction). */
  adjustment_days?: number;
  /** Adjustments only: true when it landed after this request was raised. */
  after_request?: boolean;
}

/** A supporting document attached to a leave request. */
export interface HRLeaveAttachment {
  id: number;
  leave_request_id: number;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  description: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
}

/** A manual credit or debit applied to someone's leave balance. */
export interface HRLeaveAdjustment {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_number?: string | null;
  department_name?: string | null;
  leave_type_id: number;
  leave_type_name?: string;
  fiscal_year: number;
  /** Positive = top-up, negative = deduction. */
  adjustment_days: number;
  reason: string;
  balance_before: number | null;
  balance_after: number | null;
  adjusted_by: number | null;
  adjusted_by_name?: string | null;
  adjusted_by_role: string | null;
  created_at: string;
}

/** One employee's standing leave position, for the register view. */
export interface HRLeaveRegisterRow {
  employee_id: number;
  employee_number: string | null;
  employee_name: string;
  department_id: number | null;
  department_name: string | null;
  position_title: string | null;
  role_name: string;
  entitlement: number;
  carried_forward: number;
  taken: number;
  pending: number;
  remaining_days: number;
  /** Days credited by the monthly accrual job this year. */
  accrued_this_year: number;
  /** Net of every manual top-up and deduction this year. */
  manual_adjustments: number;
  /** Whether this employee earns leave monthly. */
  accrual_enabled?: boolean | number;
  /** Their own rate, when it differs from the standard one. */
  accrual_rate_override?: number | string | null;
  accrual_note?: string | null;
  /** Approved days overlapping the requested reporting period. */
  taken_in_period: number;
  /** Days awaiting approval that overlap the reporting period. */
  pending_in_period: number;
  /** How many approved or pending requests overlap the reporting period. */
  requests_in_period: number;
}

/**
 * One person's accrual statement: every credit, adjustment and deduction over
 * a year, with a running balance.
 */
export interface HRAccrualHistory {
  fiscal_year: number;
  months_covered: number;
  totals: {
    accrued: number;
    adjusted: number;
    taken: number;
    net: number;
  };
  accruals: Array<{
    fiscal_year: number;
    accrual_month: number;
    days_added: number;
    created_at: string;
    leave_type_name: string;
    triggered_by_name: string | null;
  }>;
  adjustments: Array<{
    adjustment_days: number;
    reason: string;
    created_at: string;
    leave_type_name: string;
    adjusted_by_name: string | null;
  }>;
  /** Chronological statement; `days` is signed and `balance_after` runs. */
  events: Array<{
    date: string;
    type: 'ACCRUAL' | 'TOP_UP' | 'DEDUCTION' | 'LEAVE_TAKEN';
    label: string;
    days: number;
    detail: string;
    balance_after: number;
  }>;
  employee?: HREmployee;
}

/**
 * One employee's entire leave year: the accrual statement, plus their balance
 * per leave type and every request they made — whatever its status. Backs the
 * View drill-down on the Leave Register.
 */
export interface HRLeaveStatement extends HRAccrualHistory {
  balances: Array<{
    leave_type_id: number;
    leave_type_name: string;
    total_days: number;
    used_days: number;
    pending_days: number;
    remaining_days: number;
    carried_forward: number;
    is_deductible: boolean | number;
    year: number;
  }>;
  requests: Array<{
    id: number;
    start_date: string;
    end_date: string;
    days_requested: number;
    deductible_days: number;
    free_days_used: number;
    status: string;
    balance_before: number | null;
    balance_after: number | null;
    reason: string | null;
    rejection_reason: string | null;
    approved_at: string | null;
    created_at: string;
    leave_type_name: string;
    is_deductible: boolean | number;
    approved_by_name: string | null;
    covering_employee_name: string | null;
  }>;
  request_totals: {
    approved: number;
    pending: number;
    rejected: number;
    cancelled: number;
    count: number;
  };
}

/** Accrual totals per department and per month. */
export interface HRAccrualReport {
  fiscal_year: number;
  totals: {
    credit_events: number;
    employees: number;
    days_accrued: number;
  };
  byDepartment: Array<{
    department_id: number | null;
    department_name: string;
    employees_credited: number;
    days_accrued: number;
  }>;
  byMonth: Array<{
    month: number;
    employees_credited: number;
    days_accrued: number;
    last_run: string;
  }>;
  adjustments: Array<{
    department_name: string;
    days_added: number;
    days_removed: number;
    adjustment_count: number;
  }>;
}

/**
 * Leave analytics for the HR Office / Super Admin oversight views.
 */
export interface HRLeaveAnalytics {
  fiscal_year: number;
  high_balance_threshold: number;
  summary: {
    employees: number;
    total_entitlement: number;
    total_taken: number;
    total_pending: number;
    total_remaining: number;
    avg_remaining: number;
  };
  /** Employees banking more days than the threshold allows. */
  highBalances: Array<{
    employee_id: number;
    employee_number: string | null;
    employee_name: string;
    department_name: string | null;
    leave_type_name: string;
    entitlement: number;
    carried_forward: number;
    taken: number;
    pending: number;
    remaining_days: number;
  }>;
  /** Employees who have taken 5 days or fewer all year. */
  lowUtilisation: Array<{
    employee_id: number;
    employee_number: string | null;
    employee_name: string;
    department_name: string | null;
    days_taken: number;
  }>;
  byDepartment: Array<{
    department_id: number | null;
    department_name: string | null;
    employees: number;
    days_taken: number;
    days_remaining: number;
  }>;
  byLeaveType: Array<{
    leave_type_id: number;
    leave_name: string;
    leave_code: string;
    is_deductible: boolean | number;
    request_count: number;
    days_approved: number;
    days_pending: number;
  }>;
  monthlyTrend: Array<{ month: number; request_count: number; days: number }>;
  /** Pending requests, oldest first, with how long they have been waiting. */
  pendingAging: Array<{
    id: number;
    employee_name: string;
    department_name: string | null;
    leave_type_name: string;
    start_date: string;
    total_days: number;
    created_at: string;
    days_waiting: number;
  }>;
  /** Recent runs of the 25th-of-month accrual job. */
  accrualHistory: Array<{
    fiscal_year: number;
    accrual_month: number;
    run_at: string;
    employees_credited: number;
    days_added: number;
  }>;
}

export interface HRLeaveBalance {
  id: number;
  employee_id: number;
  leave_type_id: number;
  leave_type_name?: string;
  year: number;
  entitled_days: number;
  used_days: number;
  pending_days: number;
  balance_days: number;
  total_days: number;      // alias used in some pages (= entitled_days)
  remaining_days: number;  // alias used in some pages (= balance_days)
}

export interface HRTimesheetEntry {
  id?: number;
  timesheet_id?: number;
  entry_date: string;
  hours_worked: number;
  donor_id?: number;
  donor_name?: string;
  project_code?: string;
  activity_description?: string;
}

export interface HRTimesheet {
  id: number;
  employee_id: number;
  employee_name?: string;
  first_name?: string;
  last_name?: string;
  department_name?: string;
  month: number;
  year: number;
  total_hours: number;
  status: TimesheetStatus;
  submitted_at: string | null;
  approved_at: string | null;
  approver_id: number | null;
  approver_name?: string;
  approved_by_name?: string;  // alias used in some pages
  comments: string | null;
  notes: string | null;
  created_at: string;
  entries?: HRTimesheetEntry[];
}

export interface HRPerformanceReview {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_number?: string;   // used in some pages
  job_title?: string;         // used in some pages
  department_name?: string;   // used in some pages
  reviewer_id: number;
  reviewer_name?: string;
  review_period: string;
  review_type: string;
  review_date: string;
  overall_score: number | null;
  overall_rating: number | null;  // Rating component requires number | null
  job_knowledge_score: number | null;
  quality_of_work_score: number | null;
  productivity_score: number | null;
  communication_score: number | null;
  teamwork_score: number | null;
  initiative_score: number | null;
  attendance_score: number | null;
  areas_for_improvement: string | null;
  areas_of_improvement?: string | null;   // alias used in some pages
  training_recommendations: string | null;
  reviewer_comments: string | null;
  comments?: string | null;               // alias used in some pages
  achievements: string | null;
  status: string;
  created_at: string;
}

export interface HRTrainingRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  department_name?: string;         // used in some pages
  training_name: string;
  training_title?: string;          // alias used in some pages
  training_type?: string;           // used in some pages
  provider: string | null;
  start_date: string;
  end_date: string | null;
  duration_days: number | null;
  cost: number;
  currency: string;
  donor_funded?: boolean;           // used in some pages
  certification_received?: boolean; // used in some pages
  certification_name?: string | null;
  status: string;
  certificate_url: string | null;
  notes: string | null;
  created_at: string;
}

export interface HRDisciplinaryRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  employee_number?: string;   // used in some pages
  incident_date: string;
  type: string;
  action_type?: string;       // alias used in some pages
  description: string;
  action_taken: string | null;
  issued_by: number;
  issuer_name?: string;
  status: string;
  follow_up_date?: string | null;  // used in some pages
  notes?: string | null;           // used in some pages
  resolution_date: string | null;
  resolution_notes: string | null;
  document_url: string | null;
  created_at: string;
}

export interface HRExitClearance {
  id: number;
  employee_id: number;
  employee_name?: string;
  exit_type: string;
  last_working_day: string;
  reason: string | null;
  status: string;
  hr_cleared: boolean;
  hr_clearance?: boolean;     // alias used in some pages
  finance_cleared: boolean;
  it_cleared: boolean;
  admin_cleared: boolean;
  outstanding_leave_days: number;
  outstanding_advances: number;
  final_salary: number;
  gratuity: number;
  total_final_payment: number;
  exit_interview_conducted: boolean;
  exit_interview_date: string | null;
  exit_interview_notes?: string | null;  // used in some pages
  notes: string | null;
  created_at: string;
}

export interface HRDocument {
  id: number;
  employee_id: number;
  document_type: string;
  document_name: string;
  file_url: string;
  file_size: number | null;
  uploaded_by: number;
  uploader_name?: string;
  notes: string | null;
  created_at: string;
}

export interface HRDashboardStats {
  totalEmployees: number;
  activeEmployees?: number;
  pendingLeaveRequests: number;
  expiringContracts: number;
  byDepartment: Array<{
    department_name: string;
    count: number;
  }>;
  byStatus?: Array<{
    employment_status: string;
    count: number;
  }>;
  byContractType?: Array<{
    employment_type: string;
    count: number;
  }>;
  recentHires?: HREmployee[];
  upcomingBirthdays?: Array<{
    id?: number;            // used as React key in some pages
    employee_id: number;
    first_name: string;
    last_name: string;
    date_of_birth: string;
    department_name?: string;
  }>;
}

// ============================================================================
// PROCUREMENT TYPES
// ============================================================================

export type ProcurementStatus =
  | 'DRAFT'
  | 'PENDING_DEPT_APPROVAL'
  // A Head of Department's request, approved by the General Secretary.
  | 'PENDING_GS_APPROVAL'
  | 'PENDING_FINANCE_APPROVAL'
  | 'PENDING_PROCUREMENT'
  | 'PENDING_COMMITTEE'
  // Selected quotation >= USD 5,000: recommended by the committee, awaiting the
  // Super Admin and the Finance Lead / Head of Department (both required).
  | 'PENDING_HIGH_VALUE_APPROVAL'
  // Workflow v2: the department checks the award before Finance.
  | 'PENDING_DEPT_CONFIRMATION'
  | 'PENDING_FINAL_FINANCE'
  // Workflow v2: sent back to Procurement to amend after the Committee.
  | 'RETURNED_TO_PROCUREMENT'
  // Workflow v2: Finance approved and paid part; batches outstanding.
  | 'PENDING_PAYMENT'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

/** One payment Finance made against a purchase request (workflow v2). */
export interface ProcPaymentBatch {
  id: number;
  request_id: number;
  float_request_id?: number | null;
  batch_no: number;
  amount: number | string;
  payment_date: string;
  payment_reference?: string | null;
  /** BANK, CASH or MOBILE_MONEY. */
  payment_method?: 'BANK' | 'CASH' | 'MOBILE_MONEY' | null;
  /** The bank used, for a bank payment. */
  bank_name?: string | null;
  notes?: string | null;
  paid_by: number;
  first_name?: string;
  last_name?: string;
  pop_count?: number;
  /** Set when Finance reversed the batch; it no longer counts as paid. */
  reversed_at?: string | null;
  reversal_reason?: string | null;
  reversed_by_first_name?: string;
  reversed_by_last_name?: string;
  created_at: string;
}

export interface ProcBudgetImpactLine {
  budget_line_id: number;
  budget_code: string;
  budget_name: string;
  allocated_amount: number;
  spent_amount: number;
  balance: number;
  /** Held on this line for other approved requests; already left out of `balance`. */
  reserved_by_others?: number;
  request_amount: number;
  already_paid: number;
  still_needed: number;
  balance_after: number;
  sufficient: boolean;
}

/** How the Committee's award differs from what the department asked for. */
export interface ProcAwardComparison {
  estimated_total: number;
  awarded_total: number;
  has_changes: boolean;
  changes: string[];
}

export interface ProcRequestItem {
  id?: number;
  request_id?: number;
  item_description: string;
  specifications?: string;
  /** What is being bought (supplier-register category). Blank = inferred by the server. */
  category?: string | null;
  quantity: number;
  unit_of_measure: string;
  estimated_unit_price: number;
  total_estimated_price?: number;
  estimated_total?: number;   // alias used in some pages
  budget_line_id: number | null;
  budget_code?: string;        // used in some pages
  budget_name?: string;
  notes?: string;
  /** Written from the selected quotation when it goes to the Committee. */
  actual_unit_price?: number | null;
  actual_total?: number | null;
  actual_quotation_id?: number | null;
  /** 0 when the selected supplier could not supply this line at all. */
  is_available?: number;
}

/** One supplier's share of one requested item, in the supplier's quoted terms. */
export interface ProcItemAward {
  request_item_id: number;
  quotation_id: number;
  quantity: number;
  unit_price: number;
  line_total: number;
  vendor_name?: string;
}

/**
 * One line of a supplier's quotation. Either priced against a requested item
 * (`request_item_id` set) or keyed in by the Procurement team (`is_manual`),
 * for a substitute or an extra the supplier proposes.
 */
export interface ProcQuotationItem {
  id?: number;
  quotation_id?: number;
  request_item_id?: number | null;
  description: string;
  quantity: number;
  unit_of_measure?: string;
  /** Null when the line is marked not available. */
  unit_price: number | null;
  total_price?: number | null;
  is_available: number | boolean;
  is_manual?: number | boolean;
  notes?: string | null;
  sort_order?: number;
  /** Joined from the requested item, for the side-by-side comparison. */
  request_item_description?: string;
  requested_quantity?: number;
  requested_unit_price?: number;
}

export interface ProcRequest {
  id: number;
  request_code: string;
  title?: string;
  requester_id: number;
  first_name: string;
  last_name: string;
  requester_email?: string;
  requester_role?: string;
  /** 1 when raised by a Head of Department — the General Secretary approves it. */
  is_gs_track?: number;
  department_id: number;
  department_name: string;
  department_code: string;
  donor_id?: number | null;
  donor_name?: string;
  donor_code?: string;
  project_id?: number | null;
  project_name?: string;
  project_code?: string;
  justification: string;
  expected_delivery_date?: string | null;
  priority: Priority;
  total_estimated_amount: number;
  status: ProcurementStatus;
  rejection_reason?: string | null;
  submitted_at?: string | null;
  dept_approved_at?: string | null;
  finance_approved_at?: string | null;
  procurement_assigned_at?: string | null;
  committee_reviewed_at?: string | null;
  final_approved_at?: string | null;
  selected_quotation_id?: number | null;
  pop_file_url?: string | null;
  quotation_count?: number;          // used in some pages
  created_at: string;
  updated_at: string;
  items?: ProcRequestItem[];
  quotations?: ProcQuotation[];
  /** Who supplies what: one row per item and supplier (an item may be shared). */
  item_awards?: ProcItemAward[];
  approvalTrail?: any[];             // used in some pages
  // ── Workflow v2 (purchase request → float requisition) ──
  /** 2 = unified flow: department confirmation, float generated, batch payments. */
  workflow_version?: number;
  rejected_from_status?: string | null;
  /** Who amends a request sent back after the Committee. */
  returned_to?: 'PROCUREMENT' | 'REQUESTER' | null;
  routing_department_id?: number | null;
  dept_confirmed_at?: string | null;
  payment_mode?: 'FULL' | 'BATCH' | null;
  payable_amount?: number | string | null;
  float_request_id?: number | null;
  float_request?: { id: number; request_code: string; status: string; total_amount: number | string } | null;
  payment_batches?: ProcPaymentBatch[];
  paid_amount?: number;
  outstanding_amount?: number | null;
  award_comparison?: ProcAwardComparison | null;
  /** Per budget line: balance, what this request takes, and whether it fits. */
  budget_impact?: ProcBudgetImpactLine[];
  selected_quotation_amount?: number | null;
  /** Funds held on the budget lines between Finance approval and payment. */
  reservation?: BudgetReservation | null;
  final_finance_approved_by?: number | null;
  final_finance_approver_name?: string | null;
  /** Proof of payment due: 5 working days after Finance approval. */
  pop_due_at?: string | null;
  /** Approved for payment and nothing paid yet. */
  pop_pending?: boolean;
  pop_overdue?: boolean;
  pop_deadline_working_days?: number;
  // ── What is actually paid (Finance may pay more or less than the quotation) ──
  /** Finance's revised payment lines; empty when it is paid as awarded. */
  payment_lines?: ProcPaymentLine[];
  payment_adjusted?: boolean;
  payment_adjusted_at?: string | null;
  payment_adjusted_by_name?: string | null;
  payment_adjustment_reason?: string | null;
  /** What will be paid in total: the revised figures, or the award. */
  amount_to_pay?: number | null;
  /** How much more than the awarded quotation is being paid (0 when not more). */
  overpaid_amount?: number;
  /** How much more than the invoices' total is being paid (0 when not more, or no invoices). */
  over_invoice_amount?: number;
  invoices?: ProcInvoice[];
  invoice_total?: number | null;
  invoice_count?: number;
}

/** One line Finance pays for: an awarded item at its revised terms, or a charge of its own. */
export interface ProcPaymentLine {
  id?: number;
  request_item_id: number | null;
  quotation_id: number | null;
  description: string;
  quantity: number | string;
  unit_of_measure?: string | null;
  unit_price: number | string;
  line_total?: number | string;
  budget_line_id: number;
  budget_code?: string;
  vendor_name?: string | null;
}

/** A supplier invoice uploaded by Procurement or Finance. */
export interface ProcInvoice {
  id: number;
  request_id: number;
  quotation_id: number | null;
  vendor_name: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  amount: number | string | null;
  currency: string;
  notes: string | null;
  file_name: string;
  file_size: number | null;
  uploaded_by: number;
  uploaded_by_first_name: string;
  uploaded_by_last_name: string;
  uploaded_by_role?: string;
  created_at: string;
}

/**
 * Money held on budget lines for an approved request until it is dispatched
 * (float) or paid (purchase request) — at most 10 working days, after which
 * the request is rejected automatically and the funds released.
 */
export interface BudgetReservation {
  status: 'ACTIVE' | 'CONSUMED' | 'RELEASED' | 'EXPIRED';
  amount: number;
  reserved_at: string;
  expires_at: string | null;
  closed_at?: string | null;
  close_reason?: string | null;
  window_working_days: number;
  lines: { budget_line_id: number; budget_code: string; budget_name: string; amount: number; status: string }[];
}

/** The signed-in Finance user's proof-of-payment deadlines. */
export interface PopObligations {
  blocked: boolean;
  deadline_working_days: number;
  overdue: { id: number; request_code: string; title: string; pop_due_at: string; payable_amount: number | string }[];
  due: { id: number; request_code: string; title: string; pop_due_at: string; payable_amount: number | string }[];
}

export interface ProcQuotation {
  id: number;
  request_id: number;
  vendor_id?: number | null;
  vendor_name?: string;
  vendor_code?: string;
  vendor_email?: string;        // used in some pages
  vendor_phone?: string;        // used in some pages
  quotation_number?: string;    // used in some pages
  file_url: string;
  file_name: string;
  file_size?: number;
  amount: number;
  total_amount: number;         // alias used in some pages (always present)
  currency: string;
  validity_date?: string | null; // used in some pages
  delivery_timeline?: string | null; // used in some pages
  is_selected: boolean;
  /**
   * Set when only some of this quotation's lines were awarded (a split award):
   * the value of those lines. Null when the whole quotation was selected.
   */
  awarded_amount?: number | string | null;
  /** VAT / other charges included in awarded_amount for a split award; null = not paid. */
  other_charges_awarded?: number | string | null;
  is_prequalified?: boolean;    // used in some pages
  vendor_category?: string | null;
  antiterror_verified?: boolean | number | null;
  notes?: string | null;
  uploaded_by: number;
  uploader_name?: string;
  uploaded_at: string;
  created_at: string;
  /** The supplier's priced breakdown, one line per requested item. */
  items?: ProcQuotationItem[];
}

export interface ProcVendor {
  id: number;
  vendor_code?: string;
  company_name: string;
  contact_person?: string;
  email?: string;
  phone?: string;
  address?: string;
  tin_number?: string;
  registration_number?: string;
  category?: string;
  notes?: string;
  is_prequalified: boolean;
  /** 1 verified, 0 not verified, null when nobody has recorded the check yet. */
  antiterror_verified?: boolean | number | null;
  is_active: boolean;
  /** Average of the ratings in proc_supplier_ratings; null when nobody has rated the supplier. */
  rating?: number | string | null;
  rating_count?: number;
  quotation_count?: number;  // used in VendorDatabase page
  created_at?: string;
  updated_at?: string;
}

export interface ProcDashboardStats {
  totalRequests: number;
  draftCount?: number;
  pendingDeptApproval?: number;
  pendingFinanceApproval?: number;
  pendingProcurement?: number;
  pendingCommittee?: number;
  pendingFinalFinance?: number;
  totalFinalFinance?: number;   // alias used in DashboardPage
  completedCount?: number;
  rejectedCount?: number;
  totalValue?: number;
  // fields used directly in ProcurementDashboard page
  totalPending?: number;
  totalInProcurement?: number;
  totalAwaitingCommittee?: number;
  totalCompleted?: number;
  totalRejected?: number;
  statusSummary?: Record<string, number>;
  byStatus?: Record<string, number>;
  recentRequests?: ProcRequest[];
  myPendingActions?: number;
}

export interface ProcCommitteeReview {
  id: number;
  request_id: number;
  reviewer_id: number;
  reviewer_name?: string;
  reviewer_first_name?: string;
  reviewer_last_name?: string;
  decision: 'APPROVED' | 'REJECTED' | 'ABSTAINED';
  selected_quotation_id?: number | null;
  justification?: string | null;
  voted_at: string;
  created_at: string;
}

export interface CreateProcRequestPayload {
  title?: string;
  justification: string;
  priority?: Priority;
  donor_id?: number | null;
  project_id?: number | null;
  expected_delivery_date?: string | null;
  items: Array<{
    item_description: string;
    specifications?: string;
    quantity: number;
    unit_of_measure: string;
    estimated_unit_price: number;
    budget_line_id?: number | null;
    notes?: string;
  }>;
}

// ============================================================================
// TIMESHEET MODULE
// ============================================================================
// Projects and partners are read from the Float Requisition registers, so the
// shapes below carry them rather than defining a second source of truth.

export type TimesheetAccessLevel = 'ORGANISATION' | 'DEPARTMENT' | 'SELF';

export interface TimesheetSettings {
  standard_daily_hours: number;
  /** ISO weekday numbers, 1 = Monday .. 7 = Sunday. */
  work_days: number[];
  /** Day of the following month by which a timesheet is due. */
  submission_due_day: number;
  updated_at?: string | null;
}

export interface TimesheetContext {
  employee_id: number | null;
  requires_timesheet: boolean;
  access_level: TimesheetAccessLevel;
  can_manage_loe: boolean;
  can_manage_holidays: boolean;
  department_id: number | null;
  department_name?: string | null;
  role: UserRole;
  settings: TimesheetSettings;
}

export interface PublicHoliday {
  id: number;
  holiday_date: string;
  holiday_name: string;
  is_recurring: boolean | number;
  notes?: string | null;
  is_active?: boolean | number;
  created_by_name?: string | null;
}

export interface TimesheetProject {
  id: number;
  project_code: string;
  project_name: string;
  department_id: number | null;
  department_name?: string | null;
  partner_id: number | null;
  partner_name: string | null;
  partner_code: string | null;
  start_date?: string | null;
  end_date?: string | null;
}

export interface TimesheetPartner {
  id: number;
  partner_code: string;
  partner_name: string;
  project_count: number;
}

export interface TimesheetEmployee {
  employee_id: number;
  employee_name: string;
  employee_number: string | null;
  department_id: number | null;
  department_name: string | null;
  position_title: string | null;
  user_id: number | null;
  role: UserRole;
}

export interface LoeAllocation {
  id?: number;
  employee_id?: number;
  project_id: number;
  project_code?: string;
  project_name?: string;
  partner_name?: string | null;
  partner_code?: string | null;
  loe_year?: number;
  effective_from_month: number;
  effective_to_month: number;
  loe_percent: number;
  notes?: string | null;
  updated_by_name?: string | null;
}

export interface LoeRegisterEntry extends TimesheetEmployee {
  year: number;
  allocations: LoeAllocation[];
  total_percent: number;
  /** True when the allocations for the period total exactly 100%. */
  is_complete: boolean;
  project_count: number;
}

/** One day of the month, classified for the expected-hours calculation. */
export interface TimesheetDay {
  day: number;
  date: string;
  /** ISO weekday, 1 = Monday. */
  weekday: number;
  is_work_day: boolean;
  is_weekend: boolean;
  holiday_name: string | null;
  leave_type: string | null;
  /** False on weekends, public holidays and approved leave. */
  is_expected: boolean;
}

export interface TimesheetMetrics {
  year: number;
  month: number;
  month_name: string;
  days_in_month: number;
  working_days: number;
  holiday_days: number;
  leave_days: number;
  available_days: number;
  daily_hours: number;
  expected_hours: number;
  days: TimesheetDay[];
}

export interface TimesheetLine {
  id: number;
  project_id: number | null;
  project_code?: string | null;
  project_name?: string | null;
  partner_name?: string | null;
  partner_code?: string | null;
  activity_description: string | null;
  loe_percent: number;
  /** Hours keyed by ISO date. */
  hours_by_date: Record<string, number>;
  total_hours: number;
  expected_hours: number;
  actual_percent: number;
  variance_percent: number;
  variance_hours: number;
  sort_order?: number;
}

export interface TimesheetAuditEntry {
  id: number;
  action: string;
  from_status: string | null;
  to_status: string | null;
  actor_id: number | null;
  actor_name: string | null;
  actor_role: string | null;
  job_title?: string | null;
  comments: string | null;
  created_at: string;
}

export interface TimesheetGrid {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_number: string | null;
  employee_email?: string | null;
  employee_role?: UserRole;
  department_id: number | null;
  department_name: string | null;
  position_title: string | null;
  job_title?: string | null;
  period_month: number;
  period_year: number;
  month: number;
  year: number;
  status: TimesheetStatus;
  /** The raw column value; `status` reports LOCKED once sealed. */
  stored_status: TimesheetStatus;
  is_locked: boolean;
  total_hours: number;
  expected_hours: number;
  completion_percent: number;
  notes: string | null;
  rejection_reason: string | null;
  returned_reason: string | null;
  submitted_at: string | null;
  supervisor_approved_at: string | null;
  locked_at: string | null;
  reviewed_by_name?: string | null;
  locked_by_name?: string | null;
  metrics: TimesheetMetrics;
  lines: TimesheetLine[];
  /** Column totals, keyed by ISO date. */
  daily_totals: Record<string, number>;
  allocations?: LoeAllocation[];
  audit_trail?: TimesheetAuditEntry[];
  is_owner?: boolean;
  can_edit?: boolean;
  can_approve?: boolean;
  can_reopen?: boolean;
}

export interface TimesheetGridSavePayload {
  lines: Array<{
    project_id: number;
    activity_description?: string | null;
    hours_by_date: Record<string, number>;
  }>;
  notes?: string | null;
}

export interface TimesheetMonthSummary {
  month: number;
  month_name: string;
  timesheet_id: number | null;
  status: TimesheetStatus;
  expected_hours: number;
  actual_hours: number;
  completion_percent: number;
  working_days: number;
  holiday_days: number;
  leave_days: number;
  available_days: number;
  submitted_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  rejection_reason: string | null;
  returned_reason: string | null;
  is_locked: boolean;
}

export interface TimesheetYearTracker {
  employee: {
    employee_id: number;
    employee_name: string;
    employee_number: string | null;
    department_id: number | null;
    department_name: string | null;
    position_title: string | null;
    role: UserRole;
  } | null;
  year: number;
  months: TimesheetMonthSummary[];
  summary: {
    expected_hours: number;
    actual_hours: number;
    completion_percent: number;
    approved_months: number;
    submitted_months: number;
    outstanding_months: number;
  };
}

export interface TimesheetTrackerProject {
  project_id: number | null;
  project_code: string | null;
  project_name: string | null;
  partner_name: string | null;
  loe_percent: number;
  expected_hours: number;
  actual_hours: number;
  actual_percent: number;
}

export interface TimesheetTrackerRow {
  employee_id: number;
  employee_name: string;
  employee_number: string | null;
  department_id: number | null;
  department_name: string | null;
  position_title: string | null;
  role: UserRole;
  year: number;
  month: number;
  month_name: string;
  timesheet_id: number | null;
  status: TimesheetStatus;
  expected_hours: number;
  actual_hours: number;
  completion_percent: number;
  working_days: number;
  holiday_days: number;
  leave_days: number;
  available_days: number;
  submitted_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  is_locked: boolean;
  projects: TimesheetTrackerProject[];
}

export interface TimesheetPeriodStats {
  year: number;
  month: number;
  month_name: string;
  headcount: number;
  status_counts: Record<string, number>;
  expected_hours: number;
  actual_hours: number;
  completion_percent: number;
}

export interface TimesheetApprovalQueueRow {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_number: string | null;
  position_title: string | null;
  department_id: number | null;
  department_name: string | null;
  employee_role: UserRole;
  month: number;
  year: number;
  status: TimesheetStatus;
  total_hours: number;
  expected_hours: number;
  submitted_at: string | null;
  notes: string | null;
}

export interface TimesheetListRow {
  id: number;
  employee_id: number;
  employee_name: string;
  employee_number: string | null;
  department_id: number | null;
  department_name: string | null;
  position_title: string | null;
  month: number;
  month_name: string;
  year: number;
  status: TimesheetStatus;
  total_hours: number;
  expected_hours: number;
  completion_percent: number;
  working_days: number;
  holiday_days: number;
  leave_days: number;
  submitted_at: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  rejection_reason: string | null;
  returned_reason: string | null;
  is_locked: boolean;
}

export interface TimesheetProjectSummaryRow {
  project_id: number | null;
  project_code: string | null;
  project_name: string | null;
  partner_id: number | null;
  partner_name: string | null;
  partner_code: string | null;
  staff_count: number;
  timesheet_count: number;
  actual_hours: number;
  average_loe_percent: number;
  actual_percent: number;
}

// ============================================================================
// MONITORING & EVALUATION (M&E)
// ============================================================================
// Mirrors backend/src/services/me.service.js and meReport.service.js.
// Report figures are derived server-side on request; nothing is stored twice.

export type MePlanLevel = 'STRATEGIC_3YR' | 'STRATEGIC_2YR' | 'ANNUAL' | 'SIX_MONTH' | 'QUARTERLY' | 'MONTHLY';
export type MePlanStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED';
export type MeActivityStatus = 'NOT_SCHEDULED' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type MeScheduleStatus = 'TO_CONFIRM' | 'SCHEDULED' | 'DONE';
export type MeProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE';
export type MeCategoryGroup = 'DEMOGRAPHIC' | 'STAKEHOLDER';
export type MeReportScope = 'tree' | 'self';

/** What the signed-in user may do in M&E (GET /me/context). */
export interface MeContext {
  user_id: number;
  department_id: number;
  department_code: string;
  /** HSD/CPJS HOP or Lead, or Super Admin. */
  can_author_plans: boolean;
  can_manage_settings: boolean;
  is_admin: boolean;
  /** Super Admin only. Everyone else sees their own department + organisation-wide plans. */
  can_view_all_departments: boolean;
  plan_levels: MePlanLevel[];
}

export interface MeLookups {
  departments: { id: number; department_name: string; department_code: string }[];
  projects: { id: number; project_code: string; project_name: string; department_id: number | null }[];
  users: { id: number; full_name: string; job_title: string | null; department_id: number; department_code: string | null }[];
}

export interface MePlan {
  id: number;
  parent_plan_id: number | null;
  plan_level: MePlanLevel;
  title: string;
  description: string | null;
  project_id: number | null;
  /** null = organisation-wide plan. */
  department_id: number | null;
  period_start_date: string;
  period_end_date: string;
  fiscal_year: number | null;
  status: MePlanStatus;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  department_name: string | null;
  department_code: string | null;
  project_code: string | null;
  project_name: string | null;
  created_by_name: string | null;
  parent_title: string | null;
  parent_level: MePlanLevel | null;
  child_count: number;
  activity_count: number;
  can_edit: boolean;
  /** Present on GET /me/plans/:id. */
  children?: MePlan[];
  ancestors?: { id: number; title: string; plan_level: MePlanLevel }[];
}

export interface MePlanTreeNode extends MePlan {
  children: MePlanTreeNode[];
}

export interface MePlanPayload {
  parent_plan_id?: number | null;
  plan_level: MePlanLevel;
  title: string;
  description?: string | null;
  project_id?: number | null;
  department_id?: number | null;
  period_start_date: string;
  period_end_date: string;
  fiscal_year?: number | null;
  status?: MePlanStatus;
}

export interface MeOutcome {
  id: number;
  plan_id: number;
  code: string | null;
  title: string;
  description: string | null;
  sort_order: number;
  outputs?: MeOutput[];
}

export interface MeOutput {
  id: number;
  outcome_id: number;
  code: string | null;
  title: string;
  description: string | null;
  sort_order: number;
  activities?: MeActivity[];
}

export interface MeFrameworkPayload {
  code?: string | null;
  title: string;
  description?: string | null;
  sort_order?: number | null;
}

export interface MeActivity {
  id: number;
  output_id: number;
  activity_code: string;
  title: string;
  description: string | null;
  responsible_user_id: number | null;
  responsible_text: string | null;
  department_id: number | null;
  project_id: number | null;
  budget_amount: number;
  is_continuous: boolean;
  /** First of the month, 'YYYY-MM-01'. */
  start_month: string | null;
  end_month: string | null;
  status: MeActivityStatus;
  sort_order: number;
  output_code: string | null;
  output_title: string;
  outcome_id: number;
  outcome_code: string | null;
  outcome_title: string;
  plan_id: number;
  plan_title: string;
  plan_level: MePlanLevel;
  plan_status: MePlanStatus;
  plan_department_id: number | null;
  plan_period_start: string;
  plan_period_end: string;
  responsible_name: string | null;
  responsible_department_code: string | null;
  department_name: string | null;
  department_code: string | null;
  project_code: string | null;
  project_name: string | null;
  /** May edit the activity itself (plan editor). */
  can_edit: boolean;
  /** May schedule it and record implementation (editor or responsible person). */
  can_record: boolean;
  /** False for a cross-department implementer: they see this activity but not its plan. */
  can_view_plan: boolean;
  // Totals, present in the framework view.
  schedule_count?: number;
  to_confirm_count?: number;
  allocated_total?: number;
  target_total?: number;
  spent_total?: number;
  reached_total?: number;
  implemented_count?: number;
}

export interface MeActivityPayload {
  output_id?: number;
  /** Left blank, the server assigns '<DEPT>-NNN'. */
  activity_code?: string | null;
  title: string;
  description?: string | null;
  responsible_user_id?: number | null;
  responsible_text?: string | null;
  department_id?: number | null;
  project_id?: number | null;
  budget_amount?: number;
  is_continuous?: boolean;
  /** 'YYYY-MM' or 'YYYY-MM-DD'. */
  start_month?: string | null;
  end_month?: string | null;
  status?: MeActivityStatus;
  sort_order?: number | null;
}

export interface MeFramework {
  plan: MePlan;
  outcomes: (MeOutcome & { outputs: (MeOutput & { activities: MeActivity[] })[] })[];
}

export interface MeSchedule {
  id: number;
  activity_id: number;
  location: string | null;
  scheduled_year: number | null;
  /** null while the month is still to be confirmed. */
  scheduled_month: number | null;
  /** e.g. 'W1,W3'. */
  week_flags: string | null;
  planned_start_date: string | null;
  planned_end_date: string | null;
  participant_target: number;
  allocated_budget: number;
  schedule_status: MeScheduleStatus;
  notes: string | null;
  record_count?: number;
}

export interface MeSchedulePayload {
  location?: string | null;
  scheduled_year?: number | null;
  scheduled_month?: number | null;
  week_flags?: string | string[] | null;
  planned_start_date?: string | null;
  planned_end_date?: string | null;
  participant_target?: number;
  allocated_budget?: number;
  schedule_status?: MeScheduleStatus;
  notes?: string | null;
}

export interface MeIndicatorCategory {
  id: number;
  name: string;
  category_group: MeCategoryGroup;
  sort_order: number;
  is_active: boolean | number;
}

/** A count for one category. A SUBSET of participants_reached, never summed into it. */
export interface MeBreakdownEntry {
  indicator_category_id: number;
  count: number;
}

export interface MeImplementationRecord {
  id: number;
  activity_id: number;
  schedule_id: number | null;
  year: number;
  month: number;
  was_implemented: boolean;
  /** Per-month progress cell for continuous activities. */
  progress_status: MeProgressStatus | null;
  implemented_date: string | null;
  participants_reached: number;
  narrative: string | null;
  spent_amount: number;
  recorded_by: number | null;
  recorded_by_name: string | null;
  recorded_at: string;
  updated_at: string;
  breakdown: MeBreakdownEntry[];
}

export interface MeImplementationPayload {
  /** Update this record; otherwise upserts on (schedule, year, month). */
  id?: number;
  schedule_id?: number | null;
  year?: number;
  month?: number;
  was_implemented?: boolean;
  progress_status?: MeProgressStatus | null;
  implemented_date?: string | null;
  participants_reached?: number;
  narrative?: string | null;
  spent_amount?: number;
  /** Replaces the record's breakdown. Omit to leave it unchanged. */
  breakdown?: { indicator_category_id: number; count: number | null }[];
}

export interface MeImplementationBundle {
  activity: MeActivity;
  schedules: MeSchedule[];
  categories: MeIndicatorCategory[];
  records: MeImplementationRecord[];
  record_id?: number;
}

// ---- Reports ---------------------------------------------------------------

export interface MeReportPlanHeader {
  id: number;
  title: string;
  plan_level: MePlanLevel;
  status: MePlanStatus;
  period_start_date: string;
  period_end_date: string;
  scope: MeReportScope;
  plan_count: number;
  activity_count: number;
}

export interface MeReportCategoryColumn {
  id: number;
  name: string;
  category_group: MeCategoryGroup;
  is_active: boolean;
}

export interface MeAggregate {
  planned: number;
  implemented: number;
  implementation_percent: number | null;
  target: number;
  reached: number;
  reach_percent: number | null;
  allocated_in_period: number;
  spent: number;
  /** category id -> count (subsets of reached). */
  categories: Record<number, number>;
}

export interface MeMonthlyOverviewRow extends MeAggregate {
  /** 'YYYY-MM', null on the cumulative row. */
  month: string | null;
  label: string;
}

export interface MeMonthlyOverview {
  plan: MeReportPlanHeader;
  categories: MeReportCategoryColumn[];
  rows: MeMonthlyOverviewRow[];
  cumulative: MeMonthlyOverviewRow;
  note: string;
}

export interface MeBudgetRegisterRow {
  activity_id: number;
  activity_code: string;
  title: string;
  status: MeActivityStatus;
  is_continuous: boolean;
  plan_id: number;
  plan_title: string;
  plan_level: MePlanLevel;
  outcome_id: number;
  outcome_code: string | null;
  outcome_title: string;
  output_id: number;
  output_code: string | null;
  output_title: string;
  responsible: string | null;
  department_code: string | null;
  budget: number;
  allocated: number;
  unallocated: number;
  spent: number;
  /** budget - spent: positive = under budget, negative = overspent. */
  variance: number;
  utilisation_percent: number | null;
  participant_target: number;
  participants_reached: number;
}

export interface MeBudgetRegister {
  plan: MeReportPlanHeader;
  rows: MeBudgetRegisterRow[];
  totals: { budget: number; allocated: number; unallocated: number; spent: number; variance: number; utilisation_percent: number | null };
}

export interface MeSchedulingRequiredRow {
  activity_id: number;
  activity_code: string;
  title: string;
  status: MeActivityStatus;
  is_continuous: boolean;
  plan_id: number;
  plan_title: string;
  output_code: string | null;
  output_title: string;
  responsible: string | null;
  department_code: string | null;
  budget: number;
  reasons: string[];
  to_confirm: { id: number; location: string | null; scheduled_year: number | null; scheduled_month: number | null; week_flags: string | null; notes: string | null }[];
}

export interface MeSchedulingRequired {
  plan: MeReportPlanHeader;
  rows: MeSchedulingRequiredRow[];
}

export interface MeRollupSummary {
  activity_count: number;
  status_counts: Record<MeActivityStatus, number>;
  planned: number;
  implemented: number;
  implementation_percent: number | null;
  target: number;
  reached: number;
  reach_percent: number | null;
  budget: number;
  allocated: number;
  spent: number;
  utilisation_percent: number | null;
}

export interface MeRollupNode {
  id: number;
  title: string;
  plan_level: MePlanLevel;
  status: MePlanStatus;
  period_start_date: string;
  period_end_date: string;
  /** This plan's own activities only. */
  own: MeRollupSummary;
  /** This plan plus every plan beneath it. */
  total: MeRollupSummary;
  children: MeRollupNode[];
}

export interface MeRollup {
  as_of: string | null;
  tree: MeRollupNode;
}

// ---- M&E Home (GET /me/overview) --------------------------------------------

export interface MeOverviewPlan {
  id: number;
  title: string;
  plan_level: MePlanLevel;
  status: MePlanStatus;
  department_id: number | null;
  department_code: string | null;
  department_name: string | null;
  /** Parent within this view (null = shown as a root). */
  parent_plan_id: number | null;
  period_start_date: string;
  period_end_date: string;
  own: MeRollupSummary;
  total: MeRollupSummary;
}

export interface MeOverviewDepartment {
  department_id: number | null;
  department_code: string | null;
  department_name: string;
  plan_count: number;
  summary: MeRollupSummary;
}

export interface MeAttentionItem {
  activity_id: number;
  activity_code: string;
  title: string;
  plan_id: number;
  plan_title: string;
  responsible: string | null;
  department_code: string | null;
  /** Present on overdue items: first unrecorded month, 'YYYY-MM'. */
  month?: string;
  /** Overdue items are grouped per activity: */
  last_month?: string;
  months?: string[];
  /** Location-months with nothing recorded. */
  missing?: number;
  location_count?: number;
  location?: string | null;
  kind?: 'SCHEDULE' | 'CONTINUOUS';
}

export interface MeOverview {
  /** Figures run to the end of this month ('YYYY-MM'). */
  as_of: string;
  current_month: string;
  department_id: number | null;
  kpis: MeRollupSummary;
  analytics: MeOverviewAnalytics;
  plan_count: number;
  /** Super Admin, all departments: one row per department. Otherwise null. */
  departments: MeOverviewDepartment[] | null;
  plans: MeOverviewPlan[];
  attention: {
    /** Location-months with nothing recorded. */
    overdue_count: number;
    /** Activities those belong to (one list item each). */
    overdue_activity_count: number;
    overdue: MeAttentionItem[];
    scheduling_count: number;
    scheduling: MeAttentionItem[];
  };
}

/** Chart series for the M&E Overview (derived on request). */
export interface MeOverviewMonth {
  month: string;
  label: string;
  /** After the current month: planned figures only. */
  is_future: boolean;
  planned: number;
  implemented: number | null;
  target: number;
  reached: number | null;
  allocated: number;
  spent: number | null;
  cumulative_allocated: number;
  cumulative_spent: number | null;
}

export interface MeOverviewAnalytics {
  monthly: MeOverviewMonth[];
  /** Each category as a share of everyone reached; shares overlap. */
  categories: { id: number; name: string; category_group: MeCategoryGroup; count: number; percent_of_reached: number | null }[];
  reached_to_date: number;
  projects: {
    project_id: number | null; project_code: string | null; project_name: string;
    activity_count: number; budget: number; allocated: number; spent: number; utilisation_percent: number | null;
    planned: number; implemented: number; implementation_percent: number | null;
  }[];
}

// ============================================================================
// HR — PERFORMANCE APPRAISALS
// ============================================================================
// Mirrors backend/src/services/appraisal.service.js. The ZCC Performance
// Appraisal template: header, Section 1 objectives, Section 2 questions,
// Section 3 competencies (1-5), Annual Training Plan, signatures.

export type AppraisalStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'RETURNED' | 'APPROVED' | 'REJECTED' | 'FILED';
export type AppraisalStaffLevel = 'GENERAL' | 'OFFICER' | 'MANAGEMENT' | 'SENIOR_MANAGEMENT';
/** GS = the General Secretary's desk (any Super Admin); HOD = the department's Head; DEPARTMENT = its HOD or Leads. */
export type AppraisalReviewTrack = 'GS' | 'HOD' | 'DEPARTMENT';
export type AppraisalListView = 'mine' | 'queue' | 'reviewed' | 'filing' | 'all';
/** Appraisal period: every six months (mid-year) and every year. */
export type AppraisalSchedule = 'MID_YEAR' | 'ANNUAL';

/** GET /hr/appraisals/context — may I start one, and for which period? */
export interface AppraisalContext {
  can_start: boolean;
  /** Why this account may not be appraised at all (e.g. a zero leave-accrual account). */
  blocked_reason: string | null;
  open_appraisal: { id: number; status: AppraisalStatus } | null;
  schedules: { value: AppraisalSchedule; label: string }[];
  default_schedule: AppraisalSchedule;
  default_year: number;
  /** Periods already used (a REJECTED one may be redone). */
  taken: { review_schedule: AppraisalSchedule; review_year: number; status: AppraisalStatus }[];
}

export interface AppraisalRatingScaleItem {
  value: number;
  label: string;
  description: string;
}

export interface AppraisalQuestionDef {
  question_key: string;
  label: string;
  prompt: string;
  /** Shown from this level up; null = everyone. */
  min_staff_level: AppraisalStaffLevel | null;
  sort_order: number;
}

export interface AppraisalCompetencyDef {
  competency_key: string;
  label: string;
  description: string | null;
  is_overall: boolean;
  /** Rated only for approvers (HOD, Lead, Super Admin): Leadership. */
  approvers_only: boolean;
  sort_order: number;
}

/** GET /hr/appraisals/template */
export interface AppraisalTemplate {
  questions: AppraisalQuestionDef[];
  competencies: AppraisalCompetencyDef[];
  rating_scale: AppraisalRatingScaleItem[];
  staff_levels: AppraisalStaffLevel[];
}

export interface AppraisalObjective {
  id?: number;
  row_no?: number;
  objective: string | null;
  indicator: string | null;
  time_frame: string | null;
  performance_status: string | null;
  comments: string | null;
  sort_order?: number;
}

export interface AppraisalQuestion {
  id: number;
  question_key: string;
  label: string;
  prompt: string;
  min_staff_level: AppraisalStaffLevel | null;
  staff_comment: string | null;
  supervisor_comment: string | null;
  sort_order: number;
  /** False when hidden for this appraisal's staff level (still stored). */
  applies: boolean;
}

export interface AppraisalCompetency {
  id: number;
  competency_key: string;
  label: string;
  description: string | null;
  is_overall: boolean;
  approvers_only: boolean;
  /** False when not rated for this appraisee (Leadership for non-approvers). */
  applies: boolean;
  reviewee_rating: number | null;
  reviewer_rating: number | null;
  comment: string | null;
  sort_order: number;
}

export interface AppraisalTrainingRow {
  id?: number;
  training_needed: string | null;
  how_met: string | null;
  timing: string | null;
  benefit: string | null;
  sort_order?: number;
}

export interface AppraisalSignature {
  id: number;
  role: 'STAFF' | 'APPRAISER';
  signed_by: number | null;
  signed_name: string;
  signed_date: string;
  /** The signature image (data URL) when the signer added theirs; null = typed name only. */
  image: string | null;
  created_at: string;
}

/** My saved signature image, offered when I sign an appraisal. */
export interface MySignature {
  has_signature: boolean;
  image: string | null;
  updated_at: string | null;
}

export interface AppraisalAuditEntry {
  id: number;
  action: string;
  from_status: AppraisalStatus | null;
  to_status: AppraisalStatus | null;
  comment: string | null;
  created_at: string;
  actor_user_id: number | null;
  actor_name: string | null;
}

export interface AppraisalPermissions {
  is_owner: boolean;
  can_edit: boolean;
  can_submit: boolean;
  can_delete: boolean;
  can_review: boolean;
  can_file: boolean;
}

/** A row in any appraisal list (header only). */
export interface AppraisalSummary {
  id: number;
  employee_user_id: number;
  employee_id: number | null;
  employee_name: string;
  employee_email?: string;
  employee_role: string;
  employee_number?: string | null;
  department_id: number;
  department_name: string;
  department_code: string;
  reviewer_user_id: number | null;
  reviewer_name: string | null;
  review_date: string | null;
  length_in_post: string | null;
  supervisor_name: string | null;
  position: string | null;
  /** MID_YEAR | ANNUAL, fixed when started. */
  review_schedule: AppraisalSchedule | null;
  review_schedule_label: string | null;
  review_year: number | null;
  /** Reporting period the appraisal covers (YYYY-MM-DD); defaults from the schedule. */
  period_start: string | null;
  period_end: string | null;
  overall_deliverables: string | null;
  staff_level: AppraisalStaffLevel;
  status: AppraisalStatus;
  overall_reviewee_rating: number | null;
  overall_reviewer_rating: number | null;
  overall_comment: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  filed_at: string | null;
  filed_by: number | null;
  filed_by_name: string | null;
  filed_document_path: string | null;
  created_at: string;
  updated_at: string;
}

/** GET /hr/appraisals/:id — the whole form. */
export interface Appraisal extends AppraisalSummary {
  objectives: AppraisalObjective[];
  questions: AppraisalQuestion[];
  competencies: AppraisalCompetency[];
  training_plan: AppraisalTrainingRow[];
  signatures: AppraisalSignature[];
  audit: AppraisalAuditEntry[];
  review_track: AppraisalReviewTrack;
  permissions: AppraisalPermissions;
}

/** PUT /hr/appraisals/:id — the appraisee's draft. Send only what changed. */
export interface AppraisalOwnerPayload {
  review_date?: string | null;
  length_in_post?: string | null;
  supervisor_name?: string | null;
  position?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  overall_deliverables?: string | null;
  staff_level?: AppraisalStaffLevel;
  objectives?: AppraisalObjective[];
  questions?: { question_key: string; staff_comment: string | null }[];
  competencies?: { competency_key: string; reviewee_rating?: number | null; comment?: string | null }[];
  training_plan?: AppraisalTrainingRow[];
}

/** POST /hr/appraisals — the period is chosen here and cannot change afterwards. */
export interface AppraisalCreatePayload extends AppraisalOwnerPayload {
  review_schedule: AppraisalSchedule;
  review_year: number;
}

/** PUT /hr/appraisals/:id/review and the approve / return / reject bodies. */
export interface AppraisalReviewPayload {
  objectives?: { id: number; performance_status: string | null; comments: string | null }[];
  questions?: { question_key: string; supervisor_comment: string | null }[];
  competencies?: { competency_key: string; reviewer_rating?: number | null; comment?: string | null }[];
  training_plan?: AppraisalTrainingRow[];
  /** Required to return or reject. */
  comment?: string;
  /** Appraiser's signature name on approve (defaults to the reviewer's name). */
  signed_name?: string;
  /** Add my saved signature image when approving. */
  use_signature?: boolean;
}
