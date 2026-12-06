/**
 * Starting M&E work plan for HSD — CFGB SULRP Year 3 (project 0210).
 *
 *   node src/scripts/seedHsdCfgbPlan.js            create (or re-create) the plan
 *   node src/scripts/seedHsdCfgbPlan.js --remove   remove it
 *
 * Creates, through the normal service layer:
 *
 *   CFGB SULRP Year 3 Annual Plan (Aug 2026 – Jul 2027)      annual, linked to project 0210
 *     └─ CFGB SULRP Year 3 Work Plan Aug 2026 – Jan 2027    six-month: outcomes, outputs, activities
 *
 * with schedules by ward and month, participant targets and budgets, and
 * monthly progress recorded up to the current month. Targets, budgets, wards
 * and recorded figures are a starting point for the HSD team to review and
 * replace with confirmed project figures.
 *
 * --remove deletes exactly these two plans (matched by title AND by the
 * marker in their description), never anything else.
 */

require('dotenv').config();
const { query, pool } = require('../config/database');
const meService = require('../services/me.service');

const REMOVE = process.argv.includes('--remove');
const MARKER = 'Starting work plan for CFGB SULRP Year 3';
const ANNUAL_TITLE = 'CFGB SULRP Year 3 Annual Plan (Aug 2026 – Jul 2027)';
const SIX_TITLE = 'CFGB SULRP Year 3 Work Plan Aug 2026 – Jan 2027';

// Deterministic pseudo-random numbers, so every run gives the same figures.
let seed = 31002026;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const between = (lo, hi) => Math.round(lo + rand() * (hi - lo));

async function removePlans() {
  const plans = await query('SELECT id FROM me_plans WHERE title IN (?, ?) AND description LIKE ?', [ANNUAL_TITLE, SIX_TITLE, `${MARKER}%`]);
  const ids = plans.map((p) => p.id);
  if (!ids.length) return 0;
  const acts = (await query(
    `SELECT a.id FROM me_activities a JOIN me_outputs o ON o.id = a.output_id JOIN me_outcomes oc ON oc.id = o.outcome_id
      WHERE oc.plan_id IN (?)`, [ids]
  )).map((a) => a.id);
  if (acts.length) {
    await query('DELETE FROM me_implementation_records WHERE activity_id IN (?)', [acts]);
    await query('DELETE FROM me_activities WHERE id IN (?)', [acts]);
  }
  await query('DELETE FROM me_outcomes WHERE plan_id IN (?)', [ids]);
  // Child before parent.
  const ordered = await query('SELECT id FROM me_plans WHERE id IN (?) ORDER BY parent_plan_id IS NULL, id DESC', [ids]);
  for (const p of ordered) await query('DELETE FROM me_plans WHERE id = ?', [p.id]);
  return ids.length;
}

/*
 * The framework. Each activity:
 *   code, title, description, budget, owner (index into the HSD staff list,
 *   or 'FOS' for a Finance officer), and either
 *     sched: [[month (1-12, year inferred), ward, target, budget, weeks], ...]
 *     tbc:   [[ward, target, budget, note]]   schedules still to confirm
 *   or continuous: [startMonthKey, endMonthKey]
 */
const W = {
  chivi10: 'Chivi Ward 10', chivi14: 'Chivi Ward 14', chivi18: 'Chivi Ward 18',
  mwenezi5: 'Mwenezi Ward 5', mwenezi9: 'Mwenezi Ward 9', zaka21: 'Zaka Ward 21',
};

const FRAMEWORK = [
  {
    code: 'OC1',
    title: 'Targeted smallholder households have improved food security and resilience to climate shocks',
    outputs: [
      {
        code: 'OP1.1',
        title: 'Smallholder farmers adopt conservation agriculture and climate-smart practices',
        activities: [
          ['HSD-001', 'Training of lead farmers in conservation agriculture (Pfumvudza / Intwasa)', 'Two-day practical training for lead farmers, who each cascade to 10 follower farmers.', 9600, 0,
            { sched: [[8, W.chivi10, 30, 1600, ['W2']], [8, W.chivi14, 30, 1600, ['W3']], [8, W.mwenezi5, 30, 1600, ['W4']], [9, W.mwenezi9, 30, 1600, ['W1']], [9, W.zaka21, 30, 1600, ['W2']], [9, W.chivi18, 30, 1600, ['W3']]] }],
          ['HSD-002', 'Establishment and management of conservation agriculture demonstration plots', 'One demonstration plot per ward, managed by lead farmers with AGRITEX support through the season.', 7200, 1,
            { continuous: ['2026-09', '2027-01'] }],
          ['HSD-003', 'Distribution of drought-tolerant seed and inputs to vulnerable households', 'Small-grain (sorghum, pearl millet) and legume (cowpea) seed packs plus fertiliser, ahead of the 2026/27 rains.', 42000, 2,
            { sched: [[10, W.chivi10, 180, 7000, ['W3', 'W4']], [10, W.chivi14, 170, 7000, ['W3', 'W4']], [11, W.mwenezi5, 160, 7000, ['W1', 'W2']], [11, W.mwenezi9, 160, 7000, ['W1', 'W2']], [11, W.zaka21, 150, 7000, ['W2']], [11, W.chivi18, 150, 7000, ['W3']]] }],
          ['HSD-004', 'Farmer field days on climate-smart agriculture', 'Field days at demonstration plots for farmers, traditional leaders and AGRITEX officers.', 4500, 3,
            { sched: [[1, W.chivi14, 120, 1500, ['W3']], [1, W.mwenezi5, 120, 1500, ['W4']]], tbc: [[W.zaka21, 100, 1500, 'Date depends on crop stage after the rains']] }],
        ],
      },
      {
        code: 'OP1.2',
        title: 'Households have improved access to water for productive use',
        activities: [
          ['HSD-005', 'Rehabilitation of community boreholes for nutrition gardens', 'Repair of hand pumps and garden fencing; borehole committees trained in maintenance.', 18500, 4,
            { sched: [[9, W.chivi18, 60, 6000, ['W2', 'W3']], [10, W.mwenezi9, 60, 6000, ['W1', 'W2']], [11, W.zaka21, 60, 6500, ['W3']]] }],
          ['HSD-006', 'Training of water point committees in operation and maintenance', 'Committee roles, minor repairs, user fees and record keeping.', 3600, 4,
            { sched: [[10, W.chivi18, 15, 1200, ['W4']], [11, W.mwenezi9, 15, 1200, ['W3']], [12, W.zaka21, 15, 1200, ['W1']]] }],
        ],
      },
    ],
  },
  {
    code: 'OC2',
    title: 'Vulnerable households have improved nutrition and diversified incomes',
    outputs: [
      {
        code: 'OP2.1',
        title: 'Households improve dietary diversity and child feeding practices',
        activities: [
          ['HSD-007', 'Community nutrition education and cooking demonstrations', 'Sessions on dietary diversity, infant and young child feeding, and use of small grains, led with Ministry of Health village health workers.', 6000, 5,
            { sched: [[8, W.chivi10, 50, 1000, ['W4']], [9, W.mwenezi5, 50, 1000, ['W2']], [10, W.zaka21, 50, 1000, ['W3']], [11, W.chivi14, 50, 1000, ['W2']], [12, W.mwenezi9, 50, 1000, ['W1']], [1, W.chivi18, 50, 1000, ['W3']]] }],
          ['HSD-008', 'Support to household kitchen gardens', 'Vegetable seed, tools and follow-up visits for kitchen gardens at vulnerable households.', 5400, 5,
            { continuous: ['2026-08', '2026-12'] }],
        ],
      },
      {
        code: 'OP2.2',
        title: 'Households increase savings and access to markets',
        activities: [
          ['HSD-009', 'Formation and training of internal savings and lending (ISAL) groups', 'New groups formed and trained in group governance, savings and loan management.', 7800, 6,
            { sched: [[8, W.chivi14, 40, 1300, ['W1']], [8, W.mwenezi5, 40, 1300, ['W2']], [9, W.zaka21, 40, 1300, ['W1']], [9, W.chivi18, 40, 1300, ['W4']], [10, W.mwenezi9, 40, 1300, ['W2']], [10, W.chivi10, 40, 1300, ['W3']]] }],
          ['HSD-010', 'Market linkage meetings between producer groups and buyers', 'Connecting small-grain and legume producer groups with aggregators and local buyers.', 4200, 6,
            { sched: [[12, W.chivi10, 60, 2100, ['W2']]], tbc: [[W.mwenezi5, 60, 2100, 'Awaiting confirmation of buyer attendance']] }],
          ['HSD-011', 'Small livestock (goat) pass-on scheme', 'Goats distributed to vulnerable households, with offspring passed on to the next household.', 15000, 7,
            { tbc: [['To confirm', 75, 15000, 'Procurement of goats in progress; distribution month to be confirmed']] }],
        ],
      },
    ],
  },
  {
    code: 'OC3',
    title: 'Community structures and the project team are able to manage, monitor and sustain project results',
    outputs: [
      {
        code: 'OP3.1',
        title: 'Project performance is monitored, reviewed and accounted for',
        activities: [
          ['HSD-012', 'Quarterly community review meetings', 'Review of progress, feedback and complaints with ward committees and traditional leaders.', 3000, 8,
            { sched: [[9, W.chivi10, 40, 750, ['W4']], [9, W.mwenezi5, 40, 750, ['W4']], [12, W.chivi10, 40, 750, ['W3']], [12, W.mwenezi5, 40, 750, ['W3']]] }],
          ['HSD-013', 'Partner financial spot-check and joint monitoring visit', 'Finance and programme spot-check of project records and a joint field visit ahead of the CFGB report.', 2500, 'FOS',
            { sched: [[11, W.chivi14, 0, 2500, ['W4']]] }],
          ['HSD-014', 'Mid-year progress report to CFGB', 'Narrative and financial report covering August 2026 – January 2027.', 0, 0,
            { sched: [[1, 'Harare (office)', 0, 0, ['W4']]] }],
        ],
      },
    ],
  },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run with NODE_ENV=production.');
    process.exit(1);
  }
  const removed = await removePlans();
  if (REMOVE) { console.log(`Removed ${removed} CFGB SULRP Year 3 plan(s).`); return; }
  if (removed) console.log('Replacing the existing CFGB SULRP Year 3 plans.');

  const [admin] = await query(
    `SELECT u.*, r.role_name AS role, d.department_code FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE r.role_name = 'ADMIN' AND u.is_active = TRUE AND u.employee_id <> 'SYSTEM' ORDER BY u.id LIMIT 1`
  );
  const [hsd] = await query("SELECT id FROM departments WHERE department_code = 'HSD'");
  const [project] = await query("SELECT id FROM projects WHERE project_code = '0210'");
  if (!admin || !hsd) throw new Error('Super Admin account or HSD department not found');

  const staff = await query(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id JOIN departments d ON d.id = u.department_id
      WHERE u.is_active = TRUE AND d.department_code = 'HSD' AND r.role_name = 'GENERAL_USER' ORDER BY u.id`
  );
  const [fos] = await query(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id JOIN departments d ON d.id = u.department_id
      WHERE u.is_active = TRUE AND d.department_code = 'FOS' AND r.role_name = 'FINANCE_CLERK' ORDER BY u.id LIMIT 1`
  );
  const owner = (o) => (o === 'FOS' ? (fos ? fos.id : null) : (staff.length ? staff[o % staff.length].id : null));

  const cats = await query('SELECT id, name FROM me_indicator_categories WHERE is_active = 1');
  const cat = (name) => (cats.find((c) => c.name.toLowerCase() === name.toLowerCase()) || {}).id;
  const C = {
    women: cat('Women/girls'), men: cat('Men/boys'), youth: cat('Youth'), pwd: cat('Persons with disabilities'),
    leaders: cat('Community / Traditional Leaders'), gov: cat('Government Line Ministries / Departments'), members: cat('Community Members'),
  };

  const today = new Date();
  const currentKey = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}`;
  const yearOf = (m) => (m >= 8 ? 2026 : 2027);
  const key = (m) => `${yearOf(m)}-${String(m).padStart(2, '0')}`;

  const annual = await meService.createPlan({
    plan_level: 'ANNUAL', title: ANNUAL_TITLE, department_id: hsd.id, project_id: project ? project.id : null,
    period_start_date: '2026-08-01', period_end_date: '2027-07-31', fiscal_year: 2026, status: 'ACTIVE',
    description: `${MARKER}. Canadian Foodgrains Bank — food security, nutrition and livelihoods programme, Year 3. Review targets, budgets and wards with the project team.`,
  }, admin);
  await meService.createOutcome(annual.id, { code: 'G', title: 'Contribute to sustainable food security and resilient livelihoods for vulnerable rural households' }, admin);

  const six = await meService.createPlan({
    parent_plan_id: annual.id, plan_level: 'SIX_MONTH', title: SIX_TITLE, department_id: hsd.id, project_id: project ? project.id : null,
    period_start_date: '2026-08-01', period_end_date: '2027-01-31', fiscal_year: 2026, status: 'ACTIVE',
    description: `${MARKER}: first half of the project year. Progress is recorded up to the current month.`,
  }, admin);

  let n = { activities: 0, schedules: 0, records: 0 };

  /** Category counts — each a subset of `reached`, so they overlap rather than add up. */
  const breakdown = (reached, withStakeholders) => {
    const women = Math.round(reached * (0.58 + rand() * 0.12)); // CFGB programmes reach mostly women farmers
    const out = [
      { indicator_category_id: C.women, count: women },
      { indicator_category_id: C.men, count: reached - women },
      { indicator_category_id: C.youth, count: Math.round(reached * (0.18 + rand() * 0.12)) },
      { indicator_category_id: C.pwd, count: Math.round(reached * (0.03 + rand() * 0.04)) },
    ];
    if (withStakeholders) {
      out.push({ indicator_category_id: C.leaders, count: between(2, 6) });
      out.push({ indicator_category_id: C.gov, count: between(1, 3) });
    }
    return out.filter((b) => b.indicator_category_id && b.count <= reached);
  };

  for (const oc of FRAMEWORK) {
    const outcome = await meService.createOutcome(six.id, { code: oc.code, title: oc.title }, admin);
    for (const op of oc.outputs) {
      const output = await meService.createOutput(outcome.id, { code: op.code, title: op.title }, admin);
      for (const [code, title, description, budget, who, o] of op.activities) {
        const act = await meService.createActivity(output.id, {
          activity_code: code, title, description, budget_amount: budget,
          responsible_user_id: owner(who), department_id: hsd.id, project_id: project ? project.id : null,
          is_continuous: Boolean(o.continuous),
          start_month: o.continuous ? o.continuous[0] : null, end_month: o.continuous ? o.continuous[1] : null,
        }, admin);
        n.activities += 1;

        for (const [m, ward, target, alloc, weeks] of o.sched || []) {
          const s = await meService.createSchedule(act.id, {
            location: ward, scheduled_year: yearOf(m), scheduled_month: m, week_flags: weeks,
            participant_target: target, allocated_budget: alloc,
          }, admin);
          n.schedules += 1;
          const k = key(m);
          // Past months recorded (one deliberately left open); this month part-way.
          const record = k < currentKey ? !(code === 'HSD-007' && m === 10) : k === currentKey ? rand() < 0.5 : false;
          if (!record) continue;
          const isMeeting = target === 0;
          const reached = isMeeting ? 0 : Math.max(1, Math.round(target * (0.85 + rand() * 0.25)));
          const day = String(between(4, 26)).padStart(2, '0');
          await meService.saveImplementation(act.id, {
            schedule_id: s.id, was_implemented: true, implemented_date: `${k}-${day}`,
            participants_reached: reached,
            spent_amount: Math.round(alloc * (0.86 + rand() * 0.16)),
            narrative: isMeeting ? 'Completed as planned.' : `Held in ${ward} with ${reached} participants. AGRITEX extension officer attended.`,
            breakdown: isMeeting ? [] : breakdown(reached, /review|field day|market/i.test(title)),
          }, admin);
          n.records += 1;
        }
        for (const [ward, target, alloc, note] of o.tbc || []) {
          await meService.createSchedule(act.id, {
            location: ward === 'To confirm' ? null : ward, participant_target: target, allocated_budget: alloc, notes: note,
          }, admin);
          n.schedules += 1;
        }
        if (o.continuous) {
          const [from, to] = o.continuous;
          for (let y = Number(from.slice(0, 4)), m = Number(from.slice(5)); `${y}-${String(m).padStart(2, '0')}` <= to;) {
            const k = `${y}-${String(m).padStart(2, '0')}`;
            if (k < currentKey) {
              const reached = between(35, 90);
              await meService.saveImplementation(act.id, {
                year: y, month: m, progress_status: 'IN_PROGRESS', implemented_date: `${k}-${String(between(5, 25)).padStart(2, '0')}`,
                participants_reached: reached, spent_amount: Math.round(budget / 6),
                narrative: `${reached} households visited; follow-up on plot management.`,
                breakdown: breakdown(reached, false),
              }, admin);
              n.records += 1;
            }
            m += 1; if (m > 12) { m = 1; y += 1; }
          }
        }
      }
    }
  }

  console.log(`Created "${ANNUAL_TITLE}" and "${SIX_TITLE}" (HSD, project 0210):`);
  console.log(`  3 outcomes, 5 outputs, ${n.activities} activities, ${n.schedules} schedules, ${n.records} monthly records up to ${currentKey}.`);
}

main()
  .then(() => pool.end())
  .catch(async (err) => { console.error('Failed:', err.message); await pool.end(); process.exit(1); });
