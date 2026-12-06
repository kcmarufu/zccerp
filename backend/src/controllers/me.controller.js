/**
 * Monitoring & Evaluation Controller
 *
 * Thin HTTP layer over me.service / meReport.service. Route-level
 * permissions (requirePermission in routes/index.js) open the door; the
 * services re-check department and ownership against the rows being changed,
 * because an activity's responsible person may sit in any department.
 */

const meService = require('../services/me.service');
const meReportService = require('../services/meReport.service');

const { MeError } = meService;

/** Map a thrown error to a response: MeError carries its own status. */
const sendError = (res, error, fallback) => {
  if (error instanceof MeError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  // Database guards that back up the service checks.
  if (error && error.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ success: false, error: 'That code or entry already exists' });
  }
  if (error && (error.code === 'ER_ROW_IS_REFERENCED_2' || error.code === 'ER_ROW_IS_REFERENCED')) {
    return res.status(409).json({ success: false, error: 'This item is still in use and cannot be deleted' });
  }
  if (error && error.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
    return res.status(400).json({ success: false, error: 'A value is out of range' });
  }
  console.error(`M&E error (${fallback}):`, error);
  return res.status(500).json({ success: false, error: fallback });
};

const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

const scopeOf = (req) => (req.query.scope === 'self' ? 'self' : 'tree');

/**
 * Wrap a handler: (req) => Promise<data>. Keeps every endpoint's
 * success/error shape identical without repeating try/catch forty times.
 */
const handle = (fallback, fn, status = 200) => async (req, res) => {
  try {
    ok(res, await fn(req), status);
  } catch (error) {
    sendError(res, error, fallback);
  }
};

class MeController {
  constructor() {
    // Context and lookups
    this.getContext = handle('Failed to load M&E context', async (req) => meService.getContext(req.user));
    this.getLookups = handle('Failed to load lookups', async () => meService.getLookups());

    // Plans
    this.listPlans = handle('Failed to load plans', async (req) => meService.listPlans(req.query, req.user));
    this.getPlanTree = handle('Failed to load plan tree', async (req) => meService.getPlanTree(req.query.rootId, req.user));
    this.getPlan = handle('Failed to load plan', async (req) => meService.getPlan(Number(req.params.id), req.user));
    this.createPlan = handle('Failed to create plan', async (req) => meService.createPlan(req.body, req.user), 201);
    this.updatePlan = handle('Failed to update plan', async (req) => meService.updatePlan(Number(req.params.id), req.body, req.user));
    this.deletePlan = handle('Failed to delete plan', async (req) => meService.deletePlan(Number(req.params.id), req.user));

    // Results framework
    this.getFramework = handle('Failed to load results framework', async (req) => meService.getFramework(Number(req.params.id), req.user));
    this.createOutcome = handle('Failed to create outcome', async (req) => meService.createOutcome(Number(req.params.id), req.body, req.user), 201);
    this.updateOutcome = handle('Failed to update outcome', async (req) => meService.updateOutcome(Number(req.params.id), req.body, req.user));
    this.deleteOutcome = handle('Failed to delete outcome', async (req) => meService.deleteOutcome(Number(req.params.id), req.user));
    this.createOutput = handle('Failed to create output', async (req) => meService.createOutput(Number(req.params.id), req.body, req.user), 201);
    this.updateOutput = handle('Failed to update output', async (req) => meService.updateOutput(Number(req.params.id), req.body, req.user));
    this.deleteOutput = handle('Failed to delete output', async (req) => meService.deleteOutput(Number(req.params.id), req.user));

    // Activities
    this.listActivities = handle('Failed to load activities', async (req) => meService.listActivities(req.query, req.user));
    this.getActivity = handle('Failed to load activity', async (req) => meService.getActivity(Number(req.params.id), req.user));
    this.createActivity = handle('Failed to create activity', async (req) => meService.createActivity(Number(req.params.id), req.body, req.user), 201);
    this.updateActivity = handle('Failed to update activity', async (req) => meService.updateActivity(Number(req.params.id), req.body, req.user));
    this.setActivityStatus = handle('Failed to update activity status', async (req) => meService.setActivityStatus(Number(req.params.id), req.body.status, req.user));
    this.deleteActivity = handle('Failed to delete activity', async (req) => meService.deleteActivity(Number(req.params.id), req.user));

    // Schedules
    this.getSchedules = handle('Failed to load schedules', async (req) => meService.getSchedules(Number(req.params.id), req.user));
    this.createSchedule = handle('Failed to create schedule', async (req) => meService.createSchedule(Number(req.params.id), req.body, req.user), 201);
    this.updateSchedule = handle('Failed to update schedule', async (req) => meService.updateSchedule(Number(req.params.id), req.body, req.user));
    this.deleteSchedule = handle('Failed to delete schedule', async (req) => meService.deleteSchedule(Number(req.params.id), req.user));

    // Implementation
    this.getImplementation = handle('Failed to load implementation', async (req) => meService.getImplementation(Number(req.params.id), req.user));
    this.saveImplementation = handle('Failed to save implementation', async (req) => meService.saveImplementation(Number(req.params.id), req.body, req.user));
    this.deleteImplementation = handle('Failed to delete implementation record', async (req) => meService.deleteImplementation(Number(req.params.id), req.user));

    // Indicator categories
    this.listCategories = handle('Failed to load indicator categories', async (req) => meService.listCategories(req.query));
    this.createCategory = handle('Failed to create indicator category', async (req) => meService.createCategory(req.body, req.user), 201);
    this.updateCategory = handle('Failed to update indicator category', async (req) => meService.updateCategory(Number(req.params.id), req.body, req.user));

    // Reports (derived)
    this.monthlyOverview = handle('Failed to build monthly overview', async (req) => meReportService.monthlyOverview(Number(req.params.id), scopeOf(req), req.user));
    this.budgetRegister = handle('Failed to build budget register', async (req) => meReportService.budgetRegister(Number(req.params.id), scopeOf(req), req.user));
    this.schedulingRequired = handle('Failed to build scheduling list', async (req) => meReportService.schedulingRequired(Number(req.params.id), scopeOf(req), req.user));
    this.rollup = handle('Failed to build roll-up', async (req) => meReportService.rollup(Number(req.params.id), req.query.asOf || null, req.user));
    this.overview = handle('Failed to build M&E overview', async (req) => meReportService.overview(req.user, req.query.department_id, req.query.asOf || null));
  }
}

module.exports = new MeController();
