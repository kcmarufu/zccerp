/**
 * M&E Reports — every figure here is DERIVED from the me_* rows on request.
 * Nothing is stored twice.
 *
 * Each report covers a plan and, by default, every plan beneath it in the
 * pyramid (scope=tree). Every activity belongs to exactly one plan, so
 * including descendants can never double-count. scope=self limits a report to
 * the plan's own activities.
 *
 * Counting rules, used identically by every report:
 *
 *   Planned unit
 *     - non-continuous activity: one per confirmed schedule (a schedule with a
 *       month and status SCHEDULED or DONE), i.e. one per location-month;
 *     - continuous activity: one per month between start_month and end_month,
 *       because it is tracked as one activity, not repeated per schedule.
 *     Cancelled activities plan nothing.
 *
 *   Implemented unit
 *     - non-continuous: each distinct (activity, schedule, month) with a record
 *       marked was_implemented;
 *     - continuous: each distinct (activity, month) with any such record.
 *
 *   Target   = participant_target of confirmed schedules in the month.
 *   Reached  = participants_reached of the month's records.
 *   Category columns = breakdown counts of the month's records. These are
 *     SUBSETS of Reached — reported side by side, never added together.
 */

const { query } = require('../config/database');
const { ROLES, canViewMePlan } = require('../config/roles');
const meService = require('./me.service');

const { MeError, monthKey } = meService;

const num = (v) => (v == null ? 0 : Number(v));
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
const round2 = (v) => Math.round(v * 100) / 100;

/** 'YYYY-MM' keys from a to b inclusive. */
const monthRange = (fromKey, toKey) => {
  const out = [];
  if (!fromKey || !toKey || toKey < fromKey) return out;
  let [y, m] = fromKey.split('-').map(Number);
  const [ty, tm] = toKey.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(monthKey(y, m));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (key) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

class MeReportService {

  /**
   * Load everything a report needs for a plan (and its sub-tree) in a handful
   * of queries, then compute in memory. Volumes are small: hundreds of
   * activities per plan at most.
   */
  /** Every plan the user may see, with a parent -> visible children index. */
  async visiblePlans(user) {
    const all = await query(
      `SELECT p.id, p.parent_plan_id, p.title, p.plan_level, p.status, p.department_id, p.period_start_date, p.period_end_date,
              d.department_code, d.department_name
         FROM me_plans p LEFT JOIN departments d ON d.id = p.department_id
        ORDER BY p.period_start_date, p.title`
    );
    const plans = all.filter((p) => canViewMePlan(user, p));
    const childrenOf = new Map();
    for (const p of plans) {
      if (!p.parent_plan_id) continue;
      if (!childrenOf.has(p.parent_plan_id)) childrenOf.set(p.parent_plan_id, []);
      childrenOf.get(p.parent_plan_id).push(p);
    }
    return { plans, childrenOf };
  }

  /**
   * A plan and (scope=tree) every plan beneath it that the user may see.
   * Another department's plan reads as "not found", and another department's
   * child plans are left out of a parent's figures — M&E is departmentalised.
   */
  async loadScope(planId, scope = 'tree', user = null) {
    const { plans, childrenOf } = await this.visiblePlans(user || { role: ROLES.ADMIN });
    const root = plans.find((p) => p.id === Number(planId));
    if (!root) throw new MeError(404, 'Plan not found');

    const scopePlans = [];
    const walk = (p) => {
      scopePlans.push(p);
      if (scope !== 'self') (childrenOf.get(p.id) || []).forEach(walk);
    };
    walk(root);
    const ctx = await this.loadPlanSet(scopePlans);
    return { ...ctx, root, childrenOf };
  }

  /** Activities, schedules, records and breakdown for a set of plans. */
  async loadPlanSet(scopePlans) {
    const planIds = scopePlans.length ? scopePlans.map((p) => p.id) : [0];

    const activities = await query(
      `SELECT a.id, a.activity_code, a.title, a.status, a.is_continuous, a.budget_amount,
              a.start_month, a.end_month, a.responsible_user_id, a.responsible_text,
              a.project_id, pr.project_code, pr.project_name,
              TRIM(CONCAT(COALESCE(u.first_name,''),' ',COALESCE(u.last_name,''))) AS responsible_name,
              d.department_code,
              o.id AS output_id, o.code AS output_code, o.title AS output_title,
              oc.id AS outcome_id, oc.code AS outcome_code, oc.title AS outcome_title,
              oc.plan_id, p.title AS plan_title, p.plan_level
         FROM me_activities a
         JOIN me_outputs o ON o.id = a.output_id
         JOIN me_outcomes oc ON oc.id = o.outcome_id
         JOIN me_plans p ON p.id = oc.plan_id
         LEFT JOIN users u ON u.id = a.responsible_user_id
         LEFT JOIN departments d ON d.id = COALESCE(a.department_id, p.department_id)
         LEFT JOIN projects pr ON pr.id = a.project_id
        WHERE oc.plan_id IN (?)
        ORDER BY p.period_start_date, oc.sort_order, oc.id, o.sort_order, o.id, a.sort_order, a.id`,
      [planIds]
    );
    activities.forEach((a) => {
      a.budget_amount = num(a.budget_amount);
      a.is_continuous = Boolean(a.is_continuous);
    });

    const activityIds = activities.map((a) => a.id);
    const [schedules, records] = activityIds.length
      ? await Promise.all([
        query('SELECT * FROM me_activity_schedules WHERE activity_id IN (?)', [activityIds]),
        query('SELECT * FROM me_implementation_records WHERE activity_id IN (?)', [activityIds]),
      ])
      : [[], []];
    schedules.forEach((s) => { s.allocated_budget = num(s.allocated_budget); });
    records.forEach((r) => { r.spent_amount = num(r.spent_amount); });

    const breakdown = records.length
      ? await query('SELECT * FROM me_participant_breakdown WHERE implementation_record_id IN (?)', [records.map((r) => r.id)])
      : [];
    const breakdownByRecord = new Map();
    for (const b of breakdown) {
      if (!breakdownByRecord.has(b.implementation_record_id)) breakdownByRecord.set(b.implementation_record_id, []);
      breakdownByRecord.get(b.implementation_record_id).push(b);
    }

    const categories = await query(
      `SELECT * FROM me_indicator_categories
        WHERE is_active = 1 OR id IN (SELECT DISTINCT indicator_category_id FROM me_participant_breakdown)
        ORDER BY FIELD(category_group, 'DEMOGRAPHIC', 'STAKEHOLDER'), sort_order, name`
    );

    return {
      scopePlans,
      activities,
      activityById: new Map(activities.map((a) => [a.id, a])),
      schedules,
      records,
      breakdownByRecord,
      categories,
    };
  }

  /**
   * Planned / implemented / target / reached / money / category counts for the
   * given activities, restricted to the months monthOk() accepts.
   */
  aggregate(ctx, activityIds, monthOk = () => true) {
    const res = {
      planned: 0, implemented: 0, target: 0, reached: 0,
      allocated_in_period: 0, spent: 0, categories: {},
    };
    for (const c of ctx.categories) res.categories[c.id] = 0;

    for (const id of activityIds) {
      const a = ctx.activityById.get(id);
      if (!a || a.status === 'CANCELLED' || !a.is_continuous) continue;
      for (const k of monthRange(a.start_month && a.start_month.slice(0, 7), a.end_month && a.end_month.slice(0, 7))) {
        if (monthOk(k)) res.planned += 1;
      }
    }

    for (const s of ctx.schedules) {
      if (!activityIds.has(s.activity_id) || s.scheduled_month == null) continue;
      if (s.schedule_status === 'TO_CONFIRM') continue;
      const k = monthKey(s.scheduled_year, s.scheduled_month);
      if (!monthOk(k)) continue;
      const a = ctx.activityById.get(s.activity_id);
      if (a.status === 'CANCELLED') continue;
      res.target += num(s.participant_target);
      res.allocated_in_period += s.allocated_budget;
      if (!a.is_continuous) res.planned += 1;
    }

    const implementedKeys = new Set();
    for (const r of ctx.records) {
      if (!activityIds.has(r.activity_id)) continue;
      const k = monthKey(r.year, r.month);
      if (!monthOk(k)) continue;
      res.reached += num(r.participants_reached);
      res.spent += r.spent_amount;
      if (r.was_implemented) {
        const a = ctx.activityById.get(r.activity_id);
        implementedKeys.add(a.is_continuous ? `${r.activity_id}|${k}` : `${r.activity_id}|${r.schedule_key}|${k}`);
      }
      for (const b of ctx.breakdownByRecord.get(r.id) || []) {
        res.categories[b.indicator_category_id] = (res.categories[b.indicator_category_id] || 0) + num(b.count);
      }
    }
    res.implemented = implementedKeys.size;
    res.implementation_percent = pct(res.implemented, res.planned);
    res.reach_percent = pct(res.reached, res.target);
    res.allocated_in_period = round2(res.allocated_in_period);
    res.spent = round2(res.spent);
    return res;
  }

  categoryColumns(ctx) {
    return ctx.categories.map((c) => ({
      id: c.id, name: c.name, category_group: c.category_group, is_active: Boolean(c.is_active),
    }));
  }

  planHeader(ctx, scope) {
    const { root } = ctx;
    return {
      id: root.id, title: root.title, plan_level: root.plan_level, status: root.status,
      period_start_date: root.period_start_date, period_end_date: root.period_end_date,
      scope, plan_count: ctx.scopePlans.length, activity_count: ctx.activities.length,
    };
  }

  // ==========================================================================
  // MONTHLY OVERVIEW
  // ==========================================================================

  async monthlyOverview(planId, scope, user) {
    const ctx = await this.loadScope(planId, scope, user);
    const allIds = new Set(ctx.activities.map((a) => a.id));

    // The plan's months, plus any month that carries data outside them.
    const keys = new Set(monthRange(ctx.root.period_start_date.slice(0, 7), ctx.root.period_end_date.slice(0, 7)));
    for (const s of ctx.schedules) if (s.scheduled_month != null) keys.add(monthKey(s.scheduled_year, s.scheduled_month));
    for (const r of ctx.records) keys.add(monthKey(r.year, r.month));
    const months = [...keys].sort();

    const rows = months.map((k) => ({ month: k, label: monthLabel(k), ...this.aggregate(ctx, allIds, (m) => m === k) }));
    const cumulative = { month: null, label: 'Cumulative', ...this.aggregate(ctx, allIds) };

    return {
      plan: this.planHeader(ctx, scope),
      categories: this.categoryColumns(ctx),
      rows,
      cumulative,
      note: 'Category counts are subsets of participants reached and are not added together.',
    };
  }

  // ==========================================================================
  // ACTIVITY + BUDGET REGISTER
  // ==========================================================================

  async budgetRegister(planId, scope, user) {
    const ctx = await this.loadScope(planId, scope, user);
    const allocated = new Map();
    const spent = new Map();
    const reached = new Map();
    const target = new Map();
    for (const s of ctx.schedules) {
      allocated.set(s.activity_id, (allocated.get(s.activity_id) || 0) + s.allocated_budget);
      target.set(s.activity_id, (target.get(s.activity_id) || 0) + num(s.participant_target));
    }
    for (const r of ctx.records) {
      spent.set(r.activity_id, (spent.get(r.activity_id) || 0) + r.spent_amount);
      reached.set(r.activity_id, (reached.get(r.activity_id) || 0) + num(r.participants_reached));
    }

    const totals = { budget: 0, allocated: 0, unallocated: 0, spent: 0, variance: 0 };
    const rows = ctx.activities.map((a) => {
      const row = {
        activity_id: a.id,
        activity_code: a.activity_code,
        title: a.title,
        status: a.status,
        is_continuous: a.is_continuous,
        plan_id: a.plan_id, plan_title: a.plan_title, plan_level: a.plan_level,
        outcome_id: a.outcome_id, outcome_code: a.outcome_code, outcome_title: a.outcome_title,
        output_id: a.output_id, output_code: a.output_code, output_title: a.output_title,
        responsible: a.responsible_name || a.responsible_text || null,
        department_code: a.department_code,
        budget: round2(a.budget_amount),
        allocated: round2(allocated.get(a.id) || 0),
        spent: round2(spent.get(a.id) || 0),
        participant_target: target.get(a.id) || 0,
        participants_reached: reached.get(a.id) || 0,
      };
      row.unallocated = round2(row.budget - row.allocated);
      /** Positive = under budget, negative = overspent. */
      row.variance = round2(row.budget - row.spent);
      row.utilisation_percent = pct(row.spent, row.budget);
      totals.budget += row.budget;
      totals.allocated += row.allocated;
      totals.spent += row.spent;
      return row;
    });
    totals.budget = round2(totals.budget);
    totals.allocated = round2(totals.allocated);
    totals.spent = round2(totals.spent);
    totals.unallocated = round2(totals.budget - totals.allocated);
    totals.variance = round2(totals.budget - totals.spent);
    totals.utilisation_percent = pct(totals.spent, totals.budget);

    return { plan: this.planHeader(ctx, scope), rows, totals };
  }

  // ==========================================================================
  // SCHEDULING REQUIRED
  // ==========================================================================

  async schedulingRequired(planId, scope, user) {
    const ctx = await this.loadScope(planId, scope, user);
    const byActivity = new Map();
    for (const s of ctx.schedules) {
      if (!byActivity.has(s.activity_id)) byActivity.set(s.activity_id, []);
      byActivity.get(s.activity_id).push(s);
    }

    const rows = [];
    for (const a of ctx.activities) {
      if (['CANCELLED', 'COMPLETED'].includes(a.status)) continue;
      const sched = byActivity.get(a.id) || [];
      const toConfirm = sched.filter((s) => s.schedule_status === 'TO_CONFIRM');
      const confirmed = sched.filter((s) => s.scheduled_month != null && s.schedule_status !== 'TO_CONFIRM');
      const reasons = [];
      if (a.is_continuous) {
        if (!a.start_month || !a.end_month) reasons.push('No planned months');
      } else if (!confirmed.length) {
        reasons.push(sched.length ? 'No confirmed month' : 'Not scheduled');
      }
      if (toConfirm.length) reasons.push(`${toConfirm.length} schedule${toConfirm.length === 1 ? '' : 's'} to confirm`);
      if (a.status === 'NOT_SCHEDULED' && !reasons.length) reasons.push('Status is Not scheduled');
      if (!reasons.length) continue;
      rows.push({
        activity_id: a.id,
        activity_code: a.activity_code,
        title: a.title,
        status: a.status,
        is_continuous: a.is_continuous,
        plan_id: a.plan_id, plan_title: a.plan_title,
        output_code: a.output_code, output_title: a.output_title,
        responsible: a.responsible_name || a.responsible_text || null,
        department_code: a.department_code,
        budget: round2(a.budget_amount),
        reasons,
        to_confirm: toConfirm.map((s) => ({
          id: s.id, location: s.location, scheduled_year: s.scheduled_year, scheduled_month: s.scheduled_month,
          week_flags: s.week_flags, notes: s.notes,
        })),
      });
    }
    return { plan: this.planHeader(ctx, scope), rows };
  }

  // ==========================================================================
  // PYRAMID ROLL-UP
  // ==========================================================================

  /**
   * Every plan in the sub-tree with its own figures and its sub-tree totals.
   * `asOf` ('YYYY-MM') limits planned/implemented/reach/spend to months up to
   * and including it — "how are we doing so far".
   */
  async rollup(planId, asOf, user) {
    if (asOf && !/^\d{4}-\d{2}$/.test(asOf)) throw new MeError(400, 'asOf must be YYYY-MM');
    const ctx = await this.loadScope(planId, 'tree', user);
    const monthOk = asOf ? (k) => k <= asOf : () => true;

    const activitiesByPlan = new Map();
    for (const a of ctx.activities) {
      if (!activitiesByPlan.has(a.plan_id)) activitiesByPlan.set(a.plan_id, []);
      activitiesByPlan.get(a.plan_id).push(a);
    }
    const summarise = (acts) => this.summarise(ctx, acts, monthOk);

    const build = (plan) => {
      const children = (ctx.childrenOf.get(plan.id) || []).map(build);
      const own = activitiesByPlan.get(plan.id) || [];
      const subtreeActs = [...own];
      const collect = (p) => {
        subtreeActs.push(...(activitiesByPlan.get(p.id) || []));
        (ctx.childrenOf.get(p.id) || []).forEach(collect);
      };
      (ctx.childrenOf.get(plan.id) || []).forEach(collect);
      return {
        id: plan.id,
        title: plan.title,
        plan_level: plan.plan_level,
        status: plan.status,
        period_start_date: plan.period_start_date,
        period_end_date: plan.period_end_date,
        own: summarise(own),
        total: summarise(subtreeActs),
        children,
      };
    };

    return { as_of: asOf || null, tree: build(ctx.root) };
  }

  /**
   * Headline figures for a set of activities: counts by status, planned vs
   * implemented and target vs reached for months monthOk() accepts, budget,
   * allocation and spend.
   */
  summarise(ctx, acts, monthOk = () => true) {
    if (!ctx.allocatedByActivity) {
      ctx.allocatedByActivity = new Map();
      for (const s of ctx.schedules) {
        ctx.allocatedByActivity.set(s.activity_id, (ctx.allocatedByActivity.get(s.activity_id) || 0) + s.allocated_budget);
      }
    }
    const ids = new Set(acts.map((a) => a.id));
    const agg = this.aggregate(ctx, ids, monthOk);
    const statusCounts = { NOT_SCHEDULED: 0, SCHEDULED: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 };
    let budget = 0;
    let allocated = 0;
    for (const a of acts) {
      statusCounts[a.status] = (statusCounts[a.status] || 0) + 1;
      budget += a.budget_amount;
      allocated += ctx.allocatedByActivity.get(a.id) || 0;
    }
    return {
      activity_count: acts.length,
      status_counts: statusCounts,
      planned: agg.planned,
      implemented: agg.implemented,
      implementation_percent: agg.implementation_percent,
      target: agg.target,
      reached: agg.reached,
      reach_percent: agg.reach_percent,
      budget: round2(budget),
      allocated: round2(allocated),
      spent: agg.spent,
      utilisation_percent: pct(agg.spent, budget),
    };
  }

  // ==========================================================================
  // M&E HOME — everything the user may see, at a glance
  // ==========================================================================

  /**
   * Overview across every plan the user may see (Super Admin: every
   * department, optionally narrowed to one; others: their department and
   * organisation-wide plans). Figures run to the end of `asOf` (default: the
   * current month), so implementation % means "of what should have happened
   * by now".
   */
  async overview(user, departmentId, asOf) {
    if (asOf && !/^\d{4}-\d{2}$/.test(asOf)) throw new MeError(400, 'asOf must be YYYY-MM');
    const isAdmin = user.role === ROLES.ADMIN;
    const today = new Date();
    const currentMonth = monthKey(today.getUTCFullYear(), today.getUTCMonth() + 1);
    const cutoff = asOf || currentMonth;
    const monthOk = (k) => k <= cutoff;

    const { plans, childrenOf } = await this.visiblePlans(user);
    const deptFilter = isAdmin && departmentId ? Number(departmentId) : null;
    const scopePlans = deptFilter ? plans.filter((p) => Number(p.department_id) === deptFilter) : plans;
    const inScope = new Set(scopePlans.map((p) => p.id));
    const ctx = await this.loadPlanSet(scopePlans);

    const actsByPlan = new Map();
    for (const a of ctx.activities) {
      if (!actsByPlan.has(a.plan_id)) actsByPlan.set(a.plan_id, []);
      actsByPlan.get(a.plan_id).push(a);
    }
    const subtreeActs = (plan) => {
      const out = [...(actsByPlan.get(plan.id) || [])];
      for (const c of childrenOf.get(plan.id) || []) if (inScope.has(c.id)) out.push(...subtreeActs(c));
      return out;
    };

    const planSummaries = scopePlans.map((p) => ({
      id: p.id,
      title: p.title,
      plan_level: p.plan_level,
      status: p.status,
      department_id: p.department_id,
      department_code: p.department_code || null,
      department_name: p.department_name || null,
      /** Parent within this view; null makes it a root here. */
      parent_plan_id: p.parent_plan_id && inScope.has(p.parent_plan_id) ? p.parent_plan_id : null,
      period_start_date: p.period_start_date,
      period_end_date: p.period_end_date,
      own: this.summarise(ctx, actsByPlan.get(p.id) || [], monthOk),
      total: this.summarise(ctx, subtreeActs(p), monthOk),
    }));

    // By department: the Super Admin comparison across departments.
    let departments = null;
    if (isAdmin && !deptFilter) {
      const planById = new Map(scopePlans.map((p) => [p.id, p]));
      const groups = new Map();
      for (const p of scopePlans) {
        const key = p.department_id == null ? 'org' : String(p.department_id);
        if (!groups.has(key)) {
          groups.set(key, {
            department_id: p.department_id,
            department_code: p.department_code || null,
            department_name: p.department_name || 'Organisation-wide',
            plan_count: 0,
            acts: [],
          });
        }
        groups.get(key).plan_count += 1;
      }
      for (const a of ctx.activities) {
        const p = planById.get(a.plan_id);
        groups.get(p.department_id == null ? 'org' : String(p.department_id)).acts.push(a);
      }
      departments = [...groups.values()]
        .map(({ acts, ...g }) => ({ ...g, summary: this.summarise(ctx, acts, monthOk) }))
        .sort((x, y) => (x.department_id == null) - (y.department_id == null)
          || String(x.department_name).localeCompare(String(y.department_name)));
    }

    // ---- Needs attention ---------------------------------------------------
    const open = (a) => !['CANCELLED', 'COMPLETED'].includes(a.status);
    const recordedSchedule = new Set(ctx.records.filter((r) => r.schedule_id).map((r) => r.schedule_id));
    const recordedContinuous = new Set(ctx.records.filter((r) => !r.schedule_id).map((r) => `${r.activity_id}|${monthKey(r.year, r.month)}`));
    const activityRef = (a) => ({
      activity_id: a.id, activity_code: a.activity_code, title: a.title, plan_id: a.plan_id, plan_title: a.plan_title,
      responsible: a.responsible_name || a.responsible_text || null, department_code: a.department_code,
    });

    // Past months with a confirmed schedule (or a continuous month) and nothing recorded.
    const overdue = [];
    for (const s of ctx.schedules) {
      const a = ctx.activityById.get(s.activity_id);
      if (!a || !open(a) || a.is_continuous || s.scheduled_month == null || s.schedule_status === 'TO_CONFIRM') continue;
      const k = monthKey(s.scheduled_year, s.scheduled_month);
      if (k >= currentMonth || recordedSchedule.has(s.id)) continue;
      overdue.push({ ...activityRef(a), month: k, location: s.location, kind: 'SCHEDULE' });
    }
    for (const a of ctx.activities) {
      if (!open(a) || !a.is_continuous) continue;
      for (const k of monthRange(a.start_month && a.start_month.slice(0, 7), a.end_month && a.end_month.slice(0, 7))) {
        if (k >= currentMonth || recordedContinuous.has(`${a.id}|${k}`)) continue;
        overdue.push({ ...activityRef(a), month: k, location: null, kind: 'CONTINUOUS' });
      }
    }
    overdue.sort((x, y) => x.month.localeCompare(y.month) || x.activity_code.localeCompare(y.activity_code));

    // One line per activity: how many past months are unrecorded, and which.
    const grouped = new Map();
    for (const o of overdue) {
      if (!grouped.has(o.activity_id)) grouped.set(o.activity_id, { ...o, months: [], locations: new Set() });
      const g = grouped.get(o.activity_id);
      if (!g.months.includes(o.month)) g.months.push(o.month);
      if (o.location) g.locations.add(o.location);
      g.missing = (g.missing || 0) + 1;
    }
    const overdueByActivity = [...grouped.values()]
      .map(({ locations, location, ...g }) => ({
        ...g,
        month: g.months[0],
        last_month: g.months[g.months.length - 1],
        location_count: locations.size,
      }))
      .sort((x, y) => y.missing - x.missing || x.month.localeCompare(y.month) || x.activity_code.localeCompare(y.activity_code));

    const confirmed = new Set(ctx.schedules
      .filter((s) => s.scheduled_month != null && s.schedule_status !== 'TO_CONFIRM').map((s) => s.activity_id));
    const toConfirm = new Set(ctx.schedules.filter((s) => s.schedule_status === 'TO_CONFIRM').map((s) => s.activity_id));
    const scheduling = ctx.activities.filter((a) => open(a) && (
      (a.is_continuous ? !(a.start_month && a.end_month) : !confirmed.has(a.id)) || toConfirm.has(a.id)
    )).map(activityRef);

    return {
      as_of: cutoff,
      current_month: currentMonth,
      department_id: deptFilter,
      kpis: this.summarise(ctx, ctx.activities, monthOk),
      analytics: this.analytics(ctx, cutoff),
      plan_count: scopePlans.length,
      departments,
      plans: planSummaries,
      attention: {
        overdue_count: overdue.length,
        overdue_activity_count: overdueByActivity.length,
        overdue: overdueByActivity.slice(0, 25),
        scheduling_count: scheduling.length,
        scheduling: scheduling.slice(0, 15),
      },
    };
  }

  /**
   * Chart series for the Overview, all derived from the loaded rows:
   *   monthly    planned/implemented, target/reached, spend per month across
   *              every month that carries a schedule, record or continuous
   *              month, with running (cumulative) allocation and spend
   *   categories each indicator category as a count and a share of everyone
   *              reached (subsets: shares overlap and never sum to 100%)
   *   projects   budget, allocation, spend and implementation per project
   * Figures for implementation, reach and spend stop at `cutoff`; future months
   * still show what is planned for them.
   */
  analytics(ctx, cutoff) {
    const monthOk = (k) => k <= cutoff;
    const allIds = new Set(ctx.activities.map((a) => a.id));

    const keys = new Set();
    for (const s of ctx.schedules) if (s.scheduled_month != null) keys.add(monthKey(s.scheduled_year, s.scheduled_month));
    for (const r of ctx.records) keys.add(monthKey(r.year, r.month));
    for (const a of ctx.activities) {
      if (a.is_continuous) monthRange(a.start_month && a.start_month.slice(0, 7), a.end_month && a.end_month.slice(0, 7)).forEach((k) => keys.add(k));
    }
    const sorted = [...keys].sort();
    const months = sorted.length ? monthRange(sorted[0], sorted[sorted.length - 1]) : [];

    let cumAllocated = 0;
    let cumSpent = 0;
    const monthly = months.map((k) => {
      const agg = this.aggregate(ctx, allIds, (m) => m === k);
      const future = k > cutoff;
      cumAllocated += agg.allocated_in_period;
      if (!future) cumSpent += agg.spent;
      return {
        month: k,
        label: monthLabel(k),
        is_future: future,
        planned: agg.planned,
        implemented: future ? null : agg.implemented,
        target: agg.target,
        reached: future ? null : agg.reached,
        allocated: round2(agg.allocated_in_period),
        spent: future ? null : agg.spent,
        cumulative_allocated: round2(cumAllocated),
        cumulative_spent: future ? null : round2(cumSpent),
      };
    });

    const toDate = this.aggregate(ctx, allIds, monthOk);
    const categories = ctx.categories
      .map((c) => ({
        id: c.id,
        name: c.name,
        category_group: c.category_group,
        count: toDate.categories[c.id] || 0,
        percent_of_reached: pct(toDate.categories[c.id] || 0, toDate.reached),
      }))
      .filter((c) => c.count > 0)
      .sort((x, y) => (x.category_group === y.category_group ? y.count - x.count : x.category_group === 'DEMOGRAPHIC' ? -1 : 1));

    const groups = new Map();
    for (const a of ctx.activities) {
      const key = a.project_id || 0;
      if (!groups.has(key)) {
        groups.set(key, { project_id: a.project_id || null, project_code: a.project_code || null, project_name: a.project_name || 'No project', acts: [] });
      }
      groups.get(key).acts.push(a);
    }
    const projects = [...groups.values()].map(({ acts, ...g }) => {
      const sm = this.summarise(ctx, acts, monthOk);
      return {
        ...g,
        activity_count: sm.activity_count,
        budget: sm.budget,
        allocated: sm.allocated,
        spent: sm.spent,
        utilisation_percent: sm.utilisation_percent,
        planned: sm.planned,
        implemented: sm.implemented,
        implementation_percent: sm.implementation_percent,
      };
    }).sort((x, y) => y.budget - x.budget);

    return { monthly, categories, reached_to_date: toDate.reached, projects };
  }
}

module.exports = new MeReportService();
