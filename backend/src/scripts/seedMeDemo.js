/**
 * M&E demo data — for trying the module locally. NOT for production.
 *
 *   node src/scripts/seedMeDemo.js            add (or refresh) the demo data
 *   node src/scripts/seedMeDemo.js --remove   remove it again
 *
 * Builds a small but realistic pyramid through the real service layer, so
 * every validation and status rule applies exactly as it would in the UI:
 *
 *   [DEMO] ZCC Strategic Plan 2026–2028            (organisation-wide)
 *     ├─ [DEMO] CPJS Annual Plan 2026
 *     │    └─ [DEMO] CPJS Work Plan Jul–Dec 2026   outcomes → outputs → activities
 *     │         └─ [DEMO] CPJS November 2026
 *     └─ [DEMO] HSD Annual Plan 2026
 *          └─ [DEMO] HSD Work Plan Jul–Dec 2026
 *
 * with schedules by location/month/week, monthly actuals up to the current
 * month (some deliberately missing, so "Needs attention" has something to
 * show), participant breakdowns, a continuous activity, one completed and one
 * cancelled activity, and a cross-department implementer (a Finance staff
 * member responsible for HSD cash transfers).
 *
 * Everything it creates is titled "[DEMO] ..." and activity codes start with
 * "DEMO-", so --remove deletes exactly that and nothing else. Responsible
 * people are real active users, picked by department.
 */

require('dotenv').config();
const { query, pool } = require('../config/database');
const meService = require('../services/me.service');

const PREFIX = '[DEMO]';
const REMOVE = process.argv.includes('--remove');

// Deterministic pseudo-random numbers, so every run produces the same data.
let seed = 20261118;
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const between = (lo, hi) => Math.round(lo + rand() * (hi - lo));

/** Indicator category ids, looked up by name (see the migration seed). */
const CAT = {};

const LOCATIONS = ['Harare', 'Bulawayo', 'Mutare', 'Gweru', 'Masvingo', 'Chinhoyi', 'Marondera', 'Kwekwe', 'Bindura', 'Hwange'];

async function removeDemo() {
  const plans = await query(`SELECT id FROM me_plans WHERE title LIKE ?`, [`${PREFIX}%`]);
  const ids = plans.map((p) => p.id);
  if (!ids.length) return 0;
  const acts = await query(
    `SELECT a.id FROM me_activities a JOIN me_outputs o ON o.id = a.output_id
       JOIN me_outcomes oc ON oc.id = o.outcome_id WHERE oc.plan_id IN (?)`, [ids]
  );
  const aids = acts.map((a) => a.id);
  if (aids.length) {
    await query('DELETE FROM me_implementation_records WHERE activity_id IN (?)', [aids]); // breakdown cascades
    await query('DELETE FROM me_activities WHERE id IN (?)', [aids]); // schedules cascade
  }
  await query('DELETE FROM me_outcomes WHERE plan_id IN (?)', [ids]); // outputs cascade
  // Children before parents.
  let remaining = [...ids];
  while (remaining.length) {
    const leaves = await query(
      'SELECT id FROM me_plans WHERE id IN (?) AND id NOT IN (SELECT parent_plan_id FROM me_plans WHERE parent_plan_id IS NOT NULL)',
      [remaining]
    );
    if (!leaves.length) break;
    await query('DELETE FROM me_plans WHERE id IN (?)', [leaves.map((l) => l.id)]);
    remaining = remaining.filter((id) => !leaves.some((l) => l.id === id));
  }
  return ids.length;
}

async function usersOf(deptCode) {
  return query(
    `SELECT u.id FROM users u JOIN departments d ON d.id = u.department_id JOIN roles r ON r.id = u.role_id
      WHERE u.is_active = TRUE AND d.department_code = ? AND u.employee_id <> 'SYSTEM'
      ORDER BY (r.role_name = 'GENERAL_USER') DESC, u.id`, [deptCode]
  );
}

async function main() {
  const [{ db }] = await query('SELECT DATABASE() AS db');
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to run with NODE_ENV=production — this is demo data for local testing.');
    process.exit(1);
  }

  const removed = await removeDemo();
  if (REMOVE) {
    console.log(`Removed ${removed} demo plan(s) and everything under them from "${db}".`);
    return;
  }
  if (removed) console.log(`Cleared the previous demo data (${removed} plans).`);

  const admins = await query(
    `SELECT u.*, r.role_name AS role, d.department_code FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE r.role_name = 'ADMIN' AND u.is_active = TRUE AND u.employee_id <> 'SYSTEM' ORDER BY u.id LIMIT 1`
  );
  if (!admins.length) throw new Error('No active Super Admin account to create the demo data as.');
  const admin = admins[0];

  const depts = await query("SELECT id, department_code FROM departments WHERE department_code IN ('CPJS','HSD','FOS')");
  const deptId = (code) => {
    const d = depts.find((x) => x.department_code === code);
    if (!d) throw new Error(`Department ${code} not found`);
    return d.id;
  };
  const people = { CPJS: await usersOf('CPJS'), HSD: await usersOf('HSD'), FOS: await usersOf('FOS') };
  let pick = { CPJS: 0, HSD: 0, FOS: 0 };
  const nextPerson = (code) => {
    const list = people[code];
    if (!list.length) return null;
    const u = list[pick[code] % list.length];
    pick[code] += 1;
    return u.id;
  };

  const cats = await query('SELECT id, name FROM me_indicator_categories');
  const catId = (name) => (cats.find((c) => c.name === name) || {}).id;
  Object.assign(CAT, {
    women: catId('Women/girls'), men: catId('Men/boys'), youth: catId('Youth'),
    pwd: catId('Persons with disabilities'), lef: catId('Local Ecumenical Fellowship Leadership'),
  });

  const today = new Date();
  const currentKey = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

  const plan = (data) => meService.createPlan({ status: 'ACTIVE', ...data, title: `${PREFIX} ${data.title}` }, admin);

  // ---- The pyramid ---------------------------------------------------------
  const strategic = await plan({ plan_level: 'STRATEGIC_3YR', title: 'ZCC Strategic Plan 2026–2028', period_start_date: '2026-01-01', period_end_date: '2028-12-31', department_id: null,
    description: 'Organisation-wide strategic plan. Departmental annual plans feed into it.' });
  await meService.createOutcome(strategic.id, { code: 'SG1', title: 'Just, peaceful and cohesive communities', description: 'Led by CPJS.' }, admin);
  await meService.createOutcome(strategic.id, { code: 'SG2', title: 'Resilient communities able to withstand shocks', description: 'Led by HSD.' }, admin);

  const cpjsAnnual = await plan({ parent_plan_id: strategic.id, plan_level: 'ANNUAL', title: 'CPJS Annual Plan 2026', period_start_date: '2026-01-01', period_end_date: '2026-12-31', fiscal_year: 2026, department_id: deptId('CPJS') });
  const cpjsSix = await plan({ parent_plan_id: cpjsAnnual.id, plan_level: 'SIX_MONTH', title: 'CPJS Work Plan Jul–Dec 2026', period_start_date: '2026-07-01', period_end_date: '2026-12-31', fiscal_year: 2026, department_id: deptId('CPJS') });
  const cpjsNov = await plan({ parent_plan_id: cpjsSix.id, plan_level: 'MONTHLY', title: 'CPJS November 2026', period_start_date: '2026-11-01', period_end_date: '2026-11-30', fiscal_year: 2026, department_id: deptId('CPJS') });

  const hsdAnnual = await plan({ parent_plan_id: strategic.id, plan_level: 'ANNUAL', title: 'HSD Annual Plan 2026', period_start_date: '2026-01-01', period_end_date: '2026-12-31', fiscal_year: 2026, department_id: deptId('HSD') });
  const hsdSix = await plan({ parent_plan_id: hsdAnnual.id, plan_level: 'SIX_MONTH', title: 'HSD Work Plan Jul–Dec 2026', period_start_date: '2026-07-01', period_end_date: '2026-12-31', fiscal_year: 2026, department_id: deptId('HSD') });

  // ---- Frameworks ----------------------------------------------------------
  // Each activity: [code, title, opts]. opts.months = scheduled months; 'tbc'
  // adds a schedule still to be confirmed; continuous = [from, to].
  const frameworks = [
    {
      plan: cpjsSix, dept: 'CPJS', stakeholder: true,
      outcomes: [
        { code: 'OC1', title: 'Churches actively promote peace and social cohesion in communities', outputs: [
          { code: 'OP1.1', title: 'Local Ecumenical Fellowships trained in conflict transformation', activities: [
            ['DEMO-CPJS-001', 'Conflict transformation training for LEF leaders', { months: [7, 8, 9, 10], target: 30, budget: 9600 }],
            ['DEMO-CPJS-002', 'Peace dialogues with church and traditional leaders', { months: [7, 8, 9, 10, 11], target: 40, budget: 7500 }],
          ] },
          { code: 'OP1.2', title: 'Community peace structures established', activities: [
            ['DEMO-CPJS-003', 'Establish ward peace committees', { months: [9, 10], tbc: true, target: 25, budget: 4800 }],
            ['DEMO-CPJS-004', 'Weekly peace radio programme', { continuous: [8, 12], budget: 6000, responsible_text: 'CPJS Communications' }],
          ] },
        ] },
        { code: 'OC2', title: 'Citizens participate in governance and accountability processes', outputs: [
          { code: 'OP2.1', title: 'Civic education delivered through churches', activities: [
            ['DEMO-CPJS-005', 'Civic education workshops for youth', { months: [7, 8, 10, 11], target: 45, budget: 8000 }],
            ['DEMO-CPJS-006', 'Women in leadership forum', { months: [9], target: 60, budget: 3500, complete: true }],
          ] },
          { code: 'OP2.2', title: 'Social accountability monitoring', activities: [
            ['DEMO-CPJS-007', 'Community budget-tracking clinics', { months: [], budget: 4200 }],
            ['DEMO-CPJS-008', 'Advocacy meeting with local authorities', { months: [], budget: 2500, cancel: true }],
          ] },
        ] },
      ],
    },
    {
      plan: cpjsNov, dept: 'CPJS', stakeholder: true,
      outcomes: [
        { code: 'NOV', title: 'November priorities', outputs: [
          { code: 'N1', title: '16 Days of Activism against gender-based violence', activities: [
            ['DEMO-CPJS-009', '16 Days of Activism ecumenical church services', { months: [11], target: 150, budget: 3000, locations: ['Harare', 'Bulawayo'] }],
          ] },
        ] },
      ],
    },
    {
      plan: hsdSix, dept: 'HSD', stakeholder: false,
      outcomes: [
        { code: 'OC1', title: 'Vulnerable households have improved food security and livelihoods', outputs: [
          { code: 'OP1.1', title: 'Households supported with agricultural inputs', activities: [
            ['DEMO-HSD-001', 'Distribution of drought-tolerant seed packs', { months: [9, 10, 11], target: 120, budget: 15000 }],
            ['DEMO-HSD-002', 'Farmer field school sessions', { continuous: [7, 11], budget: 5400 }],
          ] },
          { code: 'OP1.2', title: 'Cash transfers to the most vulnerable households', activities: [
            ['DEMO-HSD-003', 'Cash transfer distribution', { months: [7, 8, 9, 10, 11], target: 80, budget: 24000, responsible: 'FOS' }],
          ] },
        ] },
        { code: 'OC2', title: 'Communities are better prepared for disasters', outputs: [
          { code: 'OP2.1', title: 'Disaster risk reduction committees trained', activities: [
            ['DEMO-HSD-004', 'DRR committee training', { months: [8, 9, 10], target: 35, budget: 6600 }],
            ['DEMO-HSD-005', 'Community early-warning drills', { months: [10], tbc: true, target: 100, budget: 2800 }],
          ] },
          { code: 'OP2.2', title: 'Psychosocial support provided', activities: [
            ['DEMO-HSD-006', 'Psychosocial support sessions for GBV survivors', { continuous: [9, 12], budget: 4500 }],
          ] },
        ] },
      ],
    },
  ];

  let counts = { outcomes: 0, outputs: 0, activities: 0, schedules: 0, records: 0 };

  for (const fw of frameworks) {
    for (const oc of fw.outcomes) {
      const outcome = await meService.createOutcome(fw.plan.id, { code: oc.code, title: oc.title }, admin);
      counts.outcomes += 1;
      for (const op of oc.outputs) {
        const output = await meService.createOutput(outcome.id, { code: op.code, title: op.title }, admin);
        counts.outputs += 1;
        for (const [code, title, o] of op.activities) {
          const responsible = o.responsible_text ? null : nextPerson(o.responsible || fw.dept);
          const act = await meService.createActivity(output.id, {
            activity_code: code,
            title,
            responsible_user_id: responsible,
            responsible_text: o.responsible_text || null,
            department_id: deptId(fw.dept),
            budget_amount: o.budget,
            is_continuous: Boolean(o.continuous),
            start_month: o.continuous ? key(2026, o.continuous[0]) : null,
            end_month: o.continuous ? key(2026, o.continuous[1]) : null,
          }, admin);
          counts.activities += 1;

          if (o.cancel) {
            await meService.updateActivity(act.id, { status: 'CANCELLED' }, admin);
            continue;
          }

          // ---- Schedules + actuals for a regular activity ----------------
          if (!o.continuous) {
            const monthBudget = o.months.length ? Math.round(o.budget / (o.months.length + (o.tbc ? 1 : 0))) : 0;
            for (const m of o.months) {
              const locs = o.locations || [LOCATIONS[between(0, LOCATIONS.length - 1)]];
              for (const loc of locs) {
                const w = between(1, 3);
                const sched = await meService.createSchedule(act.id, {
                  location: loc, scheduled_year: 2026, scheduled_month: m,
                  week_flags: rand() < 0.3 ? [`W${w}`, `W${w + 1}`] : [`W${w}`],
                  participant_target: o.target, allocated_budget: Math.round(monthBudget / locs.length),
                }, admin);
                counts.schedules += 1;

                const k = key(2026, m);
                // Past months: mostly recorded (a few left blank so they show as overdue).
                // This month: about half recorded so far. Future: nothing yet.
                const record = k < currentKey ? rand() < 0.82 : k === currentKey ? rand() < 0.45 : false;
                if (!record) continue;
                const implemented = rand() < 0.9;
                const reached = implemented ? Math.max(1, Math.round(o.target * (0.75 + rand() * 0.55))) : 0;
                const day = String(between(3, 26)).padStart(2, '0');
                await meService.saveImplementation(act.id, {
                  schedule_id: sched.id,
                  was_implemented: implemented,
                  implemented_date: implemented ? `${k}-${day}` : null,
                  participants_reached: reached,
                  spent_amount: implemented ? Math.round(sched.allocated_budget * (0.82 + rand() * 0.25)) : 0,
                  narrative: implemented
                    ? `Held in ${loc} with ${reached} participants. ${rand() < 0.5 ? 'Good participation from youth.' : 'Follow-up visit agreed with local leaders.'}`
                    : 'Postponed: venue unavailable. To be rescheduled.',
                  breakdown: implemented ? breakdown(reached, fw.stakeholder) : [],
                }, admin);
                counts.records += 1;
              }
            }
            if (o.tbc) {
              await meService.createSchedule(act.id, {
                location: LOCATIONS[between(0, LOCATIONS.length - 1)], participant_target: o.target,
                allocated_budget: monthBudget, notes: 'Awaiting confirmation of venue and date from the local fellowship',
              }, admin);
              counts.schedules += 1;
            }
          } else {
            // ---- Continuous: one progress cell per month ------------------
            for (let m = o.continuous[0]; m <= o.continuous[1]; m += 1) {
              const k = key(2026, m);
              if (k > currentKey || (k === currentKey && rand() < 0.5)) continue;
              const reached = between(40, 160);
              await meService.saveImplementation(act.id, {
                year: 2026, month: m,
                progress_status: 'IN_PROGRESS',
                implemented_date: `${k}-${String(between(3, 26)).padStart(2, '0')}`,
                participants_reached: reached,
                spent_amount: Math.round(o.budget / (o.continuous[1] - o.continuous[0] + 1) * (0.85 + rand() * 0.2)),
                narrative: `${reached} people reached this month.`,
                breakdown: breakdown(reached, fw.stakeholder),
              }, admin);
              counts.records += 1;
            }
          }
          if (o.complete) await meService.setActivityStatus(act.id, 'COMPLETED', admin);
        }
      }
    }
  }

  console.log(`Demo M&E data added to "${db}":`);
  console.log(`  6 plans, ${counts.outcomes + 2} outcomes, ${counts.outputs} outputs, ${counts.activities} activities,`);
  console.log(`  ${counts.schedules} schedules, ${counts.records} monthly records (actuals up to ${currentKey}).`);
  console.log('Remove it with: node src/scripts/seedMeDemo.js --remove');
}

/**
 * Category counts for `reached` people. Each is a SUBSET of the total and
 * they overlap (a young woman counts as both), so they deliberately do not
 * add up to `reached`.
 */
function breakdown(reached, stakeholder) {
  const women = Math.round(reached * (0.5 + rand() * 0.15));
  const out = [
    { indicator_category_id: CAT.women, count: women },
    { indicator_category_id: CAT.men, count: reached - women },
    { indicator_category_id: CAT.youth, count: Math.round(reached * (0.3 + rand() * 0.2)) },
    { indicator_category_id: CAT.pwd, count: Math.round(reached * (0.03 + rand() * 0.05)) },
  ];
  if (stakeholder) out.push({ indicator_category_id: CAT.lef, count: Math.round(reached * (0.1 + rand() * 0.15)) });
  // A category that has been renamed or removed is simply skipped.
  return out.filter((b) => b.indicator_category_id);
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error('Demo seed failed:', err.message);
    await pool.end();
    process.exit(1);
  });
