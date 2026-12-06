/**
 * M&E Service
 * API calls for the Monitoring & Evaluation module (/api/me/...).
 *
 * The API is the authority on who may change what; each plan and activity
 * comes back with can_edit / can_record flags for deciding what to render.
 */

import api from './api';
import {
  MeContext,
  MeLookups,
  MePlan,
  MePlanTreeNode,
  MePlanPayload,
  MePlanLevel,
  MePlanStatus,
  MeFramework,
  MeOutcome,
  MeOutput,
  MeFrameworkPayload,
  MeActivity,
  MeActivityPayload,
  MeActivityStatus,
  MeSchedule,
  MeSchedulePayload,
  MeImplementationBundle,
  MeImplementationPayload,
  MeIndicatorCategory,
  MeCategoryGroup,
  MeReportScope,
  MeMonthlyOverview,
  MeBudgetRegister,
  MeSchedulingRequired,
  MeRollup,
  MeOverview,
} from '../types';

// ============================================================================
// CONTEXT AND LOOKUPS
// ============================================================================

export const getMeContext = async (): Promise<MeContext> => {
  const res = await api.get('/me/context');
  return res.data.data;
};

/**
 * Everything the user may see at a glance. The Super Admin may narrow to one
 * department; for anyone else departmentId is ignored (they see their own).
 */
export const getMeOverview = async (departmentId?: number | null, asOf?: string): Promise<MeOverview> => {
  const params: Record<string, string | number> = {};
  if (departmentId) params.department_id = departmentId;
  if (asOf) params.asOf = asOf;
  const res = await api.get('/me/overview', { params });
  return res.data.data;
};

/** Departments, active projects and active users for pickers. */
export const getMeLookups = async (): Promise<MeLookups> => {
  const res = await api.get('/me/lookups');
  return res.data.data;
};

// ============================================================================
// PLANS
// ============================================================================

export interface MePlanFilters {
  level?: MePlanLevel;
  status?: MePlanStatus;
  department_id?: number;
  fiscal_year?: number;
  parent_id?: number;
  root_only?: boolean;
  q?: string;
}

export const listMePlans = async (filters: MePlanFilters = {}): Promise<MePlan[]> => {
  const res = await api.get('/me/plans', { params: filters });
  return res.data.data;
};

/** The whole pyramid, or the sub-tree under rootId. */
export const getMePlanTree = async (rootId?: number): Promise<MePlanTreeNode[]> => {
  const res = await api.get('/me/plans/tree', { params: rootId ? { rootId } : {} });
  return res.data.data;
};

/** One plan with its direct children and its ancestors (breadcrumb). */
export const getMePlan = async (id: number): Promise<MePlan> => {
  const res = await api.get(`/me/plans/${id}`);
  return res.data.data;
};

export const createMePlan = async (payload: MePlanPayload): Promise<MePlan> => {
  const res = await api.post('/me/plans', payload);
  return res.data.data;
};

export const updateMePlan = async (id: number, payload: Partial<MePlanPayload>): Promise<MePlan> => {
  const res = await api.put(`/me/plans/${id}`, payload);
  return res.data.data;
};

export const deleteMePlan = async (id: number): Promise<void> => {
  await api.delete(`/me/plans/${id}`);
};

// ============================================================================
// RESULTS FRAMEWORK
// ============================================================================

export const getMeFramework = async (planId: number): Promise<MeFramework> => {
  const res = await api.get(`/me/plans/${planId}/framework`);
  return res.data.data;
};

export const createMeOutcome = async (planId: number, payload: MeFrameworkPayload): Promise<MeOutcome> => {
  const res = await api.post(`/me/plans/${planId}/outcomes`, payload);
  return res.data.data;
};

export const updateMeOutcome = async (id: number, payload: Partial<MeFrameworkPayload>): Promise<MeOutcome> => {
  const res = await api.put(`/me/outcomes/${id}`, payload);
  return res.data.data;
};

export const deleteMeOutcome = async (id: number): Promise<void> => {
  await api.delete(`/me/outcomes/${id}`);
};

export const createMeOutput = async (outcomeId: number, payload: MeFrameworkPayload): Promise<MeOutput> => {
  const res = await api.post(`/me/outcomes/${outcomeId}/outputs`, payload);
  return res.data.data;
};

export const updateMeOutput = async (id: number, payload: Partial<MeFrameworkPayload>): Promise<MeOutput> => {
  const res = await api.put(`/me/outputs/${id}`, payload);
  return res.data.data;
};

export const deleteMeOutput = async (id: number): Promise<void> => {
  await api.delete(`/me/outputs/${id}`);
};

// ============================================================================
// ACTIVITIES
// ============================================================================

export interface MeActivityFilters {
  /** 'me' = activities the signed-in user is responsible for, in any department. */
  responsible?: 'me';
  responsible_user_id?: number;
  /** Includes the plan's sub-tree. */
  plan_id?: number;
  department_id?: number;
  status?: MeActivityStatus;
  q?: string;
}

export const listMeActivities = async (filters: MeActivityFilters = {}): Promise<MeActivity[]> => {
  const res = await api.get('/me/activities', { params: filters });
  return res.data.data;
};

export const getMeActivity = async (id: number): Promise<MeActivity> => {
  const res = await api.get(`/me/activities/${id}`);
  return res.data.data;
};

export const createMeActivity = async (outputId: number, payload: MeActivityPayload): Promise<MeActivity> => {
  const res = await api.post(`/me/outputs/${outputId}/activities`, payload);
  return res.data.data;
};

export const updateMeActivity = async (id: number, payload: Partial<MeActivityPayload>): Promise<MeActivity> => {
  const res = await api.put(`/me/activities/${id}`, payload);
  return res.data.data;
};

/** Responsible person: IN_PROGRESS / COMPLETED. Plan editors: any status. */
export const setMeActivityStatus = async (id: number, status: MeActivityStatus): Promise<MeActivity> => {
  const res = await api.put(`/me/activities/${id}/status`, { status });
  return res.data.data;
};

export const deleteMeActivity = async (id: number): Promise<void> => {
  await api.delete(`/me/activities/${id}`);
};

// ============================================================================
// SCHEDULES
// ============================================================================

export const getMeSchedules = async (activityId: number): Promise<MeSchedule[]> => {
  const res = await api.get(`/me/activities/${activityId}/schedules`);
  return res.data.data;
};

export const createMeSchedule = async (activityId: number, payload: MeSchedulePayload): Promise<MeSchedule> => {
  const res = await api.post(`/me/activities/${activityId}/schedules`, payload);
  return res.data.data;
};

export const updateMeSchedule = async (id: number, payload: MeSchedulePayload): Promise<MeSchedule> => {
  const res = await api.put(`/me/schedules/${id}`, payload);
  return res.data.data;
};

export const deleteMeSchedule = async (id: number): Promise<void> => {
  await api.delete(`/me/schedules/${id}`);
};

// ============================================================================
// IMPLEMENTATION
// ============================================================================

/** Activity, its schedules, every monthly record (with breakdown) and the categories. */
export const getMeImplementation = async (activityId: number): Promise<MeImplementationBundle> => {
  const res = await api.get(`/me/activities/${activityId}/implementation`);
  return res.data.data;
};

/** Create or update one month's actuals; returns the refreshed bundle. */
export const saveMeImplementation = async (activityId: number, payload: MeImplementationPayload): Promise<MeImplementationBundle> => {
  const res = await api.put(`/me/activities/${activityId}/implementation`, payload);
  return res.data.data;
};

export const deleteMeImplementation = async (recordId: number): Promise<void> => {
  await api.delete(`/me/implementation/${recordId}`);
};

// ============================================================================
// INDICATOR CATEGORIES
// ============================================================================

export const listMeCategories = async (includeInactive = false): Promise<MeIndicatorCategory[]> => {
  const res = await api.get('/me/indicator-categories', { params: includeInactive ? { include_inactive: 1 } : {} });
  return res.data.data;
};

export interface MeCategoryPayload {
  name: string;
  category_group: MeCategoryGroup;
  sort_order?: number;
  is_active?: boolean;
}

export const createMeCategory = async (payload: MeCategoryPayload): Promise<MeIndicatorCategory> => {
  const res = await api.post('/me/indicator-categories', payload);
  return res.data.data;
};

export const updateMeCategory = async (id: number, payload: Partial<MeCategoryPayload>): Promise<MeIndicatorCategory> => {
  const res = await api.put(`/me/indicator-categories/${id}`, payload);
  return res.data.data;
};

// ============================================================================
// REPORTS (derived on request)
// ============================================================================

export const getMeMonthlyOverview = async (planId: number, scope: MeReportScope = 'tree'): Promise<MeMonthlyOverview> => {
  const res = await api.get(`/me/plans/${planId}/reports/monthly-overview`, { params: { scope } });
  return res.data.data;
};

export const getMeBudgetRegister = async (planId: number, scope: MeReportScope = 'tree'): Promise<MeBudgetRegister> => {
  const res = await api.get(`/me/plans/${planId}/reports/budget-register`, { params: { scope } });
  return res.data.data;
};

export const getMeSchedulingRequired = async (planId: number, scope: MeReportScope = 'tree'): Promise<MeSchedulingRequired> => {
  const res = await api.get(`/me/plans/${planId}/reports/scheduling-required`, { params: { scope } });
  return res.data.data;
};

/** asOf 'YYYY-MM' limits figures to months up to and including it. */
export const getMeRollup = async (planId: number, asOf?: string): Promise<MeRollup> => {
  const res = await api.get(`/me/plans/${planId}/reports/rollup`, { params: asOf ? { asOf } : {} });
  return res.data.data;
};

/** Errors from the M&E API carry a readable message in response.data.error. */
export const meErrorMessage = (err: any, fallback = 'Something went wrong'): string =>
  err?.response?.data?.error || err?.message || fallback;
