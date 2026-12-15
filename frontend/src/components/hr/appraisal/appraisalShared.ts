/**
 * Shared labels and helpers for the Performance Appraisal screens.
 */
import { AppraisalStaffLevel, AppraisalStatus, AppraisalReviewTrack } from '../../../types';

export const STATUS_LABELS: Record<AppraisalStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  RETURNED: 'Returned for changes',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FILED: 'Filed',
};

export const STATUS_COLORS: Record<AppraisalStatus, 'default' | 'info' | 'warning' | 'success' | 'error' | 'primary' | 'secondary'> = {
  DRAFT: 'default',
  SUBMITTED: 'info',
  UNDER_REVIEW: 'primary',
  RETURNED: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  FILED: 'secondary',
};

export const STAFF_LEVEL_LABELS: Record<AppraisalStaffLevel, string> = {
  GENERAL: 'General staff',
  OFFICER: 'Officer',
  MANAGEMENT: 'Management',
  SENIOR_MANAGEMENT: 'Senior Management',
};

export const STAFF_LEVEL_ORDER: AppraisalStaffLevel[] = ['GENERAL', 'OFFICER', 'MANAGEMENT', 'SENIOR_MANAGEMENT'];

/** Is a question with this minimum level shown for this staff level? */
export const questionAppliesAt = (minLevel: AppraisalStaffLevel | null, level: AppraisalStaffLevel): boolean =>
  !minLevel || STAFF_LEVEL_ORDER.indexOf(level) >= STAFF_LEVEL_ORDER.indexOf(minLevel);

export const TRACK_LABELS: Record<AppraisalReviewTrack, string> = {
  GS: 'the General Secretary',
  HOD: 'your Head of Department',
  DEPARTMENT: 'your Head of Department or Department Lead',
};

/** Template introduction, shown at the top of the form. */
export const TEMPLATE_INTRODUCTION =
  'The performance appraisal process at Zimbabwe Council of Churches is designed to provide an honest, accurate and thorough description of the performance of every staff member. The appraisal is used to encourage feedback between staff and management, to identify training needs, to identify opportunities for promotion and to assist in the process of salary review. This is also an important process for the reviewer, as the appraisal process provides an opportunity to demonstrate innovation, effective communication and other attributes that are expected of leaders.';

export const TRAINING_PLAN_NOTE =
  'Your training plan for the previous year should also be reviewed during the annual appraisal to ensure your training needs have been met and identify any outstanding areas to be included on your new training plan.';

export const AUDIT_LABELS: Record<string, string> = {
  CREATED: 'Started',
  SUBMITTED: 'Submitted',
  RESUBMITTED: 'Resubmitted',
  REVIEW_STARTED: 'Review started',
  REVIEW_TAKEN_OVER: 'Review taken over',
  APPROVED: 'Approved',
  RETURNED: 'Returned for changes',
  REJECTED: 'Rejected',
  FILED: 'Filed',
};

/**
 * Colour per rating, so a chosen score stands out at a glance:
 * 1 red · 2 orange · 3 blue · 4 light green · 5 green.
 */
export const RATING_COLORS: Record<number, { bg: string; hover: string }> = {
  1: { bg: '#d32f2f', hover: '#b71c1c' },
  2: { bg: '#ef6c00', hover: '#e65100' },
  3: { bg: '#1976d2', hover: '#1565c0' },
  4: { bg: '#43a047', hover: '#2e7d32' },
  5: { bg: '#1b5e20', hover: '#124116' },
};

export const ratingText = (r: number | null | undefined): string => (r ? `${r} / 5` : '—');
