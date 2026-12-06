/**
 * Import a CPJS-style M&E work-plan workbook (.xlsx) into the M&E module.
 *
 *   node src/scripts/importMeWorkbook.js <file.xlsx>                 dry run: report only, writes nothing
 *   node src/scripts/importMeWorkbook.js <file.xlsx> --commit        import
 *   node src/scripts/importMeWorkbook.js <file.xlsx> --commit --replace
 *                                         re-import: first delete the plan an earlier import created
 *
 * Workbook layout it understands (the CPJS July–December 2026 tracker):
 *
 *   "Activity register"      one row per activity: Activity ID, Project, Outcome / output,
 *                            Activity, Source locations, Responsible person, Source activity
 *                            budget, Source scheduled months, Issues requiring confirmation
 *   "<Month> <Year>" sheets  one row per activity × location × month: location, dates, delivery
 *                            and participant targets/achievements, one "<category> reached"
 *                            column per indicator category, location budget/spend, delivery
 *                            status, issues, and W1–W4 source week marks
 *   "Continuous activities"  multi-month activities tracked as one, with start/end month,
 *                            per-month progress and an overall status
 *
 * What it creates — one plan, through the normal service layer so every M&E
 * rule applies exactly as it does in the app:
 *
 *   plan        "<DEPT> Work Plan <first month>–<last month> <year>"  (6-month, the department
 *               taken from the activity IDs, e.g. CPJS-003 -> CPJS)
 *   outcomes    one per project + outcome text ("Outcome 1: ..."), outputs beneath ("Output 1.1: ...")
 *   activities  keeping the workbook's Activity IDs (CPJS-003 ...) as activity codes
 *   schedules   one per location-month row (location "To confirm" is left blank)
 *   actuals     for rows marked Completed or carrying achieved/reached/spend figures;
 *               "Not reported" rows stay unrecorded so they show under Needs attention
 *   categories  any "<category> reached" column not yet in M&E Settings is added
 *
 * Responsible people are matched to user accounts by name (first matching
 * person becomes the responsible user; the full text is kept). Projects are
 * matched by the PROJECT_MAP below.
 */

require('dotenv').config();
const path = require('path');
const ExcelJS = require('exceljs');
const { query, pool } = require('../config/database');
const meService = require('../services/me.service');

const args = process.argv.slice(2);
const FILE = args.find((a) => !a.startsWith('--'));
const COMMIT = args.includes('--commit');
const REPLACE = args.includes('--replace');

/**
 * Workbook project abbreviation -> projects.project_code. CCRM, PIND and NAPA
 * match the project names directly; CCMP and LFP are matched by subject and
 * should be confirmed (change here, or per activity in the app).
 */
const PROJECT_MAP = {
  CCRM: '2003', // Church Community Reconciliation Mission
  CCMP: '2506', // Church and Community Mobilisation for Transformation & Livelihoods
  LFP: '0307',  // Peacebuilding, Sustainability and Livelihoods Project
  PIND: '3400', // Promoting Inclusive National Dialogue, Peace and Reconciliation in Zimbabwe
  NAPA: '2302', // NAPA Project
};

/** Spellings in the workbook that differ from the user accounts. */
const NAME_ALIASES = { romio: 'romeo', romoe: 'romeo', anny: 'annie' };

/** Categories that belong in the Demographic group; everything else is a stakeholder group. */
const DEMOGRAPHIC = ['women/girls', 'men/boys', 'youth', 'persons with disabilities'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const report = { warnings: [], unmatchedPeople: new Map(), matchedPeople: new Map() };
const warn = (msg) => report.warnings.push(msg);

// ============================================================================
// Reading cells
// ============================================================================

/** Plain value of an exceljs cell value: text, number, Date or ''. */
function plain(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return plain(v.result);
    if ('text' in v) return plain(v.text);
    if ('error' in v) return '';
    return '';
  }
  return v;
}
const text = (v) => {
  const p = plain(v);
  if (p instanceof Date) return p.toISOString().slice(0, 10);
  return String(p).replace(/\s+/g, ' ').trim();
};
const num = (v) => {
  const p = plain(v);
  if (p === '' || p instanceof Date) return null;
  const n = Number(String(p).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Rows of a sheet below its "Activity ID" header, as objects keyed by header text. */
function readTable(ws) {
  let headerRow = null;
  ws.eachRow((row, i) => { if (!headerRow && text(row.getCell(1).value) === 'Activity ID') headerRow = i; });
  if (!headerRow) return { headers: [], rows: [] };
  const headers = [];
  ws.getRow(headerRow).eachCell({ includeEmpty: true }, (cell, col) => { headers[col] = text(cell.value); });
  const rows = [];
  for (let i = headerRow + 1; i <= ws.rowCount; i += 1) {
    const row = ws.getRow(i);
    const id = text(row.getCell(1).value);
    if (!id) continue;
    const obj = { _row: i };
    headers.forEach((h, col) => { if (h) obj[h] = row.getCell(col).value; });
    rows.push(obj);
  }
  return { headers: headers.filter(Boolean), rows };
}

// ============================================================================
// Matching
// ============================================================================

const normName = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const normCat = (s) => s.toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();

function buildPeopleMatcher(users, deptCode) {
  // Procurement Committee logins are review accounts, not the staff member.
  const staff = users.filter((u) => u.role_name !== 'PROCUREMENT_COMMITTEE');
  const byFull = new Map();
  const byFirstInDept = new Map();
  for (const u of staff) {
    const full = normName(`${u.first_name} ${u.last_name}`);
    if (!byFull.has(full)) byFull.set(full, []);
    byFull.get(full).push(u);
    if (u.department_code === deptCode) {
      const first = normName(u.first_name);
      if (!byFirstInDept.has(first)) byFirstInDept.set(first, []);
      byFirstInDept.get(first).push(u);
    }
  }
  const unique = (list) => (list && list.length === 1 ? list[0] : null);

  /** One person's name -> user, or null. */
  const one = (raw) => {
    let name = normName(raw.replace(/\b(program(me)? officers?|officers?|pr)\b\.?/gi, ''));
    if (!name || name === 'to confirm') return null;
    const parts = name.split(' ');
    if (NAME_ALIASES[parts[0]]) parts[0] = NAME_ALIASES[parts[0]];
    name = parts.join(' ');
    if (parts.length >= 2) {
      const inDept = (byFull.get(name) || []).filter((u) => u.department_code === deptCode);
      return unique(inDept) || unique(byFull.get(name));
    }
    return unique(byFirstInDept.get(name));
  };

  /** "Romio Gohwa & Annie Mbewe" -> first person who resolves to exactly one user. */
  return (raw) => {
    const s = text(raw);
    if (!s || /^to confirm$/i.test(s)) return null;
    const pieces = s.split(/\s*(?:,|&|\/|\band\b)\s*/i).filter(Boolean);
    for (const p of pieces) {
      const u = one(p);
      if (u) {
        report.matchedPeople.set(s, `${u.first_name} ${u.last_name}`.trim());
        return u.id;
      }
    }
    report.unmatchedPeople.set(s, (report.unmatchedPeople.get(s) || 0) + 1);
    return null;
  };
}

/** "Outcome 1: X Output 1.1: Y" -> { outcome, output } */
function splitOutcome(raw, project) {
  const s = text(raw);
  if (!s) return { outcomeTitle: `${project} activities (outcome not recorded)`, outcomeCode: null, outputTitle: null, outputCode: null };
  const m = /^(.*?)\s+(Output\s+([\d.]+)\s*:\s*.*)$/i.exec(s);
  const outcomePart = m ? m[1] : s;
  const outputPart = m ? m[2] : null;
  const oc = /^Outcome\s+([\d.]+)\s*:\s*(.*)$/i.exec(outcomePart);
  const op = outputPart ? /^Output\s+([\d.]+)\s*:\s*(.*)$/i.exec(outputPart) : null;
  return {
    outcomeCode: oc ? `${project} OC${oc[1]}` : null,
    outcomeTitle: oc ? oc[2] : outcomePart,
    outputCode: op ? `OP${op[1]}` : null,
    outputTitle: op ? op[2] : null,
  };
}

const monthIndex = (name) => MONTHS.findIndex((m) => m.toLowerCase() === String(name || '').trim().toLowerCase()) + 1;

// ============================================================================
// Main
// ============================================================================

async function main() {
  if (!FILE) {
    console.error('usage: node src/scripts/importMeWorkbook.js <file.xlsx> [--commit] [--replace]');
    process.exit(1);
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(FILE);
  const fileName = path.basename(FILE);

  // ---- Sheets ---------------------------------------------------------------
  const register = wb.getWorksheet('Activity register');
  if (!register) throw new Error('Sheet "Activity register" not found');
  const reg = readTable(register).rows;

  const monthSheets = wb.worksheets
    .map((ws) => ({ ws, m: /^([A-Za-z]+)\s+(\d{4})$/.exec(ws.name.trim()) }))
    .filter((x) => x.m && monthIndex(x.m[1]))
    .map((x) => ({ name: x.ws.name, year: Number(x.m[2]), month: monthIndex(x.m[1]), table: readTable(x.ws) }))
    .sort((a, b) => a.year - b.year || a.month - b.month);
  if (!monthSheets.length) throw new Error('No "<Month> <Year>" sheets found');

  const contSheet = wb.getWorksheet('Continuous activities');
  const continuous = new Map((contSheet ? readTable(contSheet).rows : []).map((r) => [text(r['Activity ID']), r]));

  // ---- Reference data ---------------------------------------------------------
  const deptCode = text(reg[0]['Activity ID']).split('-')[0];
  const [dept] = await query('SELECT id, department_code, department_name FROM departments WHERE department_code = ?', [deptCode]);
  if (!dept) throw new Error(`Department ${deptCode} (from activity IDs) not found`);

  const users = await query(
    `SELECT u.id, u.first_name, u.last_name, r.role_name, d.department_code
       FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN departments d ON d.id = u.department_id
      WHERE u.is_active = TRUE AND u.employee_id <> 'SYSTEM'`
  );
  const matchPerson = buildPeopleMatcher(users, deptCode);

  const projects = await query('SELECT id, project_code, project_name FROM projects');
  const projectId = (abbr) => {
    const code = PROJECT_MAP[abbr];
    const p = code && projects.find((x) => x.project_code === code);
    if (!p && abbr) warn(`Project "${abbr}" has no match — its activities are imported without a project`);
    return p ? p.id : null;
  };

  // ---- Indicator categories ----------------------------------------------------
  const catColumns = [];
  for (const ms of monthSheets) {
    for (const h of ms.table.headers) {
      if (/ reached$/i.test(h) && !/^participants reached$/i.test(h) && !catColumns.includes(h)) catColumns.push(h);
    }
  }
  const existingCats = await query('SELECT id, name, category_group FROM me_indicator_categories');
  const catPlan = catColumns.map((col, i) => {
    const name = col.replace(/\s+reached$/i, '').trim();
    const found = existingCats.find((c) => normCat(c.name) === normCat(name));
    return { col, name, id: found ? found.id : null, group: DEMOGRAPHIC.includes(normCat(name)) ? 'DEMOGRAPHIC' : 'STAKEHOLDER', sort: (i + 1) * 10 };
  });

  // ---- Months covered ------------------------------------------------------------
  const first = monthSheets[0];
  const last = monthSheets[monthSheets.length - 1];
  const lastDay = new Date(Date.UTC(last.year, last.month, 0)).getUTCDate();
  const planTitle = `${dept.department_code} Work Plan ${MONTHS[first.month - 1]}–${MONTHS[last.month - 1]} ${last.year}`;
  const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;

  // ---- Build the in-memory model ---------------------------------------------
  const activities = reg.map((r, order) => {
    const id = text(r['Activity ID']);
    const project = text(r.Project);
    const c = continuous.get(id);
    const desc = [];
    const locs = text(r['Source locations']);
    if (locs && !/^to confirm$/i.test(locs)) desc.push(`Locations: ${locs}`);
    const months = text(r['Source scheduled months']);
    if (months) desc.push(`Source schedule: ${months}`);
    const issues = text(r['Issues requiring confirmation']);
    if (issues) desc.push(`To confirm: ${issues}`);
    let start = null; let end = null;
    if (c) {
      const sm = monthIndex(text(c['Start month']));
      const em = monthIndex(text(c['Expected completion month']));
      if (sm && em) { start = ym(first.year, sm); end = ym(first.year, em); }
      const planned = text(c['Planned months']);
      if (planned && planned.split(',').length !== (em - sm + 1)) desc.push(`Planned months: ${planned}`);
    }
    return {
      id, order, project, row: r._row,
      ...splitOutcome(r['Outcome / output'], project || 'Other'),
      title: text(r.Activity) || id,
      description: desc.join('\n') || null,
      responsibleText: text(r['Responsible person']) || null,
      responsibleUserId: matchPerson(r['Responsible person']),
      projectId: projectId(project),
      budget: num(r['Source activity budget']) || 0,
      isContinuous: Boolean(c),
      start, end,
      continuousRow: c || null,
      schedules: [],
    };
  });
  const byId = new Map(activities.map((a) => [a.id, a]));

  for (const ms of monthSheets) {
    for (const r of ms.table.rows) {
      const id = text(r['Activity ID']);
      const a = byId.get(id);
      if (!a) { warn(`${ms.name} row ${r._row}: ${id} is not in the Activity register — skipped`); continue; }
      if (a.isContinuous) { warn(`${ms.name} row ${r._row}: ${id} is a continuous activity — location row skipped`); continue; }
      const loc = text(r.Location);
      const weeks = ['W1', 'W2', 'W3', 'W4'].filter((w) => text(r[`${w} source`]));
      const status = text(r['Delivery status']);
      const unit = text(r['Delivery unit']);
      const dTarget = num(r['Delivery target']);
      const dAchieved = num(r['Delivery achieved']);
      const reached = num(r['Participants reached']);
      const spend = num(r['Location monthly spend']);
      const notes = [];
      notes.push(`Ref ${text(r['Location reference']) || id}`);
      const src = text(r['Source activity schedule']);
      if (src && !/^source weeks as marked/i.test(src)) notes.push(`Dates: ${src}`);
      const confirmed = plain(r['Confirmed location dates']);
      if (confirmed) notes.push(`Confirmed dates: ${confirmed instanceof Date ? confirmed.toISOString().slice(0, 10) : text(confirmed)}`);
      if (dTarget) notes.push(`Delivery target: ${dTarget} ${unit}`.trim());
      const issues = text(r['Issues and follow-up actions']);
      if (issues) notes.push(`Issues: ${issues}`);

      const counts = [];
      for (const cp of catPlan) {
        const v = num(r[cp.col]);
        if (v !== null) counts.push({ cat: cp, count: v });
      }
      const hasActuals = status === 'Completed' || dAchieved !== null || reached !== null || spend !== null;
      a.schedules.push({
        sheet: ms.name, row: r._row, year: ms.year, month: ms.month,
        location: loc && !/^to confirm$/i.test(loc) ? loc : null,
        weeks,
        target: num(r['Participant target']) || 0,
        budget: num(r['Location monthly budget']) || 0,
        notes: notes.join('\n'),
        status,
        actual: hasActuals ? {
          implemented: status === 'Completed' || (dAchieved || 0) > 0 || (reached || 0) > 0,
          reached: reached || 0,
          spend: spend || 0,
          narrative: [
            dTarget || dAchieved ? `Delivered ${dAchieved ?? 0} of ${dTarget ?? '?'} ${unit}`.trim() + '.' : null,
            issues || null,
          ].filter(Boolean).join(' '),
          counts,
        } : null,
      });
    }
  }

  // Outcome / output tree, in register order.
  const outcomes = [];
  for (const a of activities) {
    const okey = `${a.project}|${a.outcomeTitle}`;
    let oc = outcomes.find((o) => o.key === okey);
    if (!oc) { oc = { key: okey, code: a.outcomeCode, title: a.outcomeTitle, project: a.project, outputs: [] }; outcomes.push(oc); }
    const pkey = a.outputTitle || '(none)';
    let op = oc.outputs.find((o) => o.key === pkey);
    if (!op) { op = { key: pkey, code: a.outputCode, title: a.outputTitle || 'Activities under this outcome', activities: [] }; oc.outputs.push(op); }
    op.activities.push(a);
  }
  // Number outcomes that had no "Outcome N:" prefix within their project.
  const perProject = {};
  for (const oc of outcomes) {
    perProject[oc.project] = (perProject[oc.project] || 0) + 1;
    if (!oc.code) oc.code = `${oc.project || 'Other'} OC${perProject[oc.project]}`;
  }

  // ---- Report ---------------------------------------------------------------------
  const scheduleCount = activities.reduce((n, a) => n + a.schedules.length, 0);
  const actualCount = activities.reduce((n, a) => n + a.schedules.filter((s) => s.actual).length, 0);
  console.log(`\nWorkbook: ${fileName}`);
  console.log(`Plan: "${planTitle}" (${dept.department_name}), ${ym(first.year, first.month)} to ${ym(last.year, last.month)}`);
  console.log(`  ${outcomes.length} outcomes, ${outcomes.reduce((n, o) => n + o.outputs.length, 0)} outputs, ${activities.length} activities `
    + `(${activities.filter((a) => a.isContinuous).length} continuous, ${activities.filter((a) => !a.isContinuous && !a.schedules.length).length} unscheduled)`);
  console.log(`  ${scheduleCount} location-month schedules, ${actualCount} with actuals recorded`);
  console.log(`  Projects: ${[...new Set(activities.map((a) => a.project))].map((p) => `${p || '—'}→${PROJECT_MAP[p] || 'none'}`).join(', ')}`);
  const newCats = catPlan.filter((c) => !c.id);
  console.log(`  Indicator categories: ${catPlan.length} columns, ${newCats.length} new: ${newCats.map((c) => c.name).join('; ') || 'none'}`);
  console.log(`  Responsible people matched to accounts: ${activities.filter((a) => a.responsibleUserId).length} of ${activities.length} activities`);
  if (report.matchedPeople.size) {
    console.log('  Responsible person -> account (first named person who matches):');
    for (const [name, account] of report.matchedPeople) console.log(`    - "${name}" -> ${account}`);
  }
  if (report.unmatchedPeople.size) {
    console.log('  Not matched to an account (kept as text):');
    for (const [name, n] of report.unmatchedPeople) console.log(`    - "${name}" (${n})`);
  }
  if (report.warnings.length) {
    console.log('  Warnings:');
    report.warnings.forEach((w) => console.log(`    - ${w}`));
  }

  if (!COMMIT) {
    console.log('\nDry run only — nothing was written. Add --commit to import.');
    return;
  }

  // ---- Write ---------------------------------------------------------------------
  const [admin] = await query(
    `SELECT u.*, r.role_name AS role, d.department_code FROM users u JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
      WHERE r.role_name = 'ADMIN' AND u.is_active = TRUE AND u.employee_id <> 'SYSTEM' ORDER BY u.id LIMIT 1`
  );
  if (!admin) throw new Error('No active Super Admin account to import as');

  const existing = await query('SELECT id, description FROM me_plans WHERE title = ?', [planTitle]);
  if (existing.length) {
    if (!REPLACE) throw new Error(`A plan called "${planTitle}" already exists. Re-run with --replace to re-import it.`);
    if (!String(existing[0].description || '').startsWith('Imported from')) {
      throw new Error(`"${planTitle}" exists but was not created by an import — refusing to replace it.`);
    }
    await deletePlanTree(existing[0].id);
    console.log(`Removed the previous import of "${planTitle}".`);
  }

  let plan = null;
  const codeTaken = await query('SELECT activity_code FROM me_activities WHERE activity_code IN (?)', [activities.map((a) => a.id)]);
  if (codeTaken.length) throw new Error(`Activity codes already in use: ${codeTaken.map((c) => c.activity_code).join(', ')}`);

  try {
    for (const cp of newCats) {
      const c = await meService.createCategory({ name: cp.name, category_group: cp.group, sort_order: cp.sort, is_active: true }, admin);
      cp.id = c.id;
    }

    plan = await meService.createPlan({
      plan_level: 'SIX_MONTH',
      title: planTitle,
      description: `Imported from ${fileName} on ${new Date().toISOString().slice(0, 10)}. Activity IDs are kept as activity codes.`,
      department_id: dept.id,
      period_start_date: `${ym(first.year, first.month)}-01`,
      period_end_date: `${ym(last.year, last.month)}-${String(lastDay).padStart(2, '0')}`,
      fiscal_year: last.year,
      status: 'ACTIVE',
    }, admin);

    let recorded = 0; let dropped = 0;
    for (const oc of outcomes) {
      const outcome = await meService.createOutcome(plan.id, { code: oc.code, title: oc.title }, admin);
      for (const op of oc.outputs) {
        const output = await meService.createOutput(outcome.id, { code: op.code, title: op.title }, admin);
        for (const a of op.activities) {
          const act = await meService.createActivity(output.id, {
            activity_code: a.id,
            title: a.title,
            description: a.description,
            responsible_user_id: a.responsibleUserId,
            responsible_text: a.responsibleText && !/^to confirm$/i.test(a.responsibleText) ? a.responsibleText.slice(0, 255) : null,
            department_id: dept.id,
            project_id: a.projectId,
            budget_amount: a.budget,
            is_continuous: a.isContinuous,
            start_month: a.start,
            end_month: a.end,
          }, admin);

          for (const s of a.schedules) {
            const sched = await meService.createSchedule(act.id, {
              location: s.location,
              scheduled_year: s.year,
              scheduled_month: s.month,
              week_flags: s.weeks.length ? s.weeks : null,
              participant_target: s.target,
              allocated_budget: s.budget,
              notes: s.notes,
            }, admin);
            if (!s.actual) continue;
            const reached = s.actual.implemented ? s.actual.reached : 0;
            const breakdown = [];
            for (const c of s.actual.counts) {
              if (c.count > reached) { dropped += 1; warn(`${s.sheet} row ${s.row}: ${c.cat.name} ${c.count} exceeds reached ${reached} — count left out`); continue; }
              breakdown.push({ indicator_category_id: c.cat.id, count: c.count });
            }
            await meService.saveImplementation(act.id, {
              schedule_id: sched.id,
              was_implemented: s.actual.implemented,
              participants_reached: reached,
              spent_amount: s.actual.spend,
              narrative: s.actual.narrative || null,
              breakdown: s.actual.implemented ? breakdown : [],
            }, admin);
            recorded += 1;
          }

          // Continuous: per-month progress cells and the overall status.
          if (a.isContinuous && a.continuousRow) {
            for (let m = 1; m <= 12; m += 1) {
              const cell = text(a.continuousRow[`${MONTHS[m - 1]} progress`]);
              if (!cell) continue;
              const p = /complete/i.test(cell) ? 'COMPLETE' : /progress|started|ongoing/i.test(cell) && !/not started/i.test(cell) ? 'IN_PROGRESS' : 'NOT_STARTED';
              await meService.saveImplementation(act.id, { year: first.year, month: m, progress_status: p, narrative: cell }, admin);
              recorded += 1;
            }
            if (/complete/i.test(text(a.continuousRow['Overall status']))) await meService.setActivityStatus(act.id, 'COMPLETED', admin);
          }
          // Every location row completed -> the activity is completed.
          if (!a.isContinuous && a.schedules.length && a.schedules.every((s) => s.status === 'Completed')) {
            await meService.setActivityStatus(act.id, 'COMPLETED', admin);
          }
        }
      }
    }
    console.log(`\nImported "${planTitle}" (plan id ${plan.id}): ${activities.length} activities, ${scheduleCount} schedules, ${recorded} monthly records.`);
    if (dropped) console.log(`${dropped} category count(s) were larger than the participants reached and were left out (see warnings above).`);
    if (newCats.length) console.log(`Added indicator categories: ${newCats.map((c) => c.name).join('; ')}`);
  } catch (err) {
    if (plan) {
      await deletePlanTree(plan.id).catch(() => {});
      console.error('Import failed — the partly imported plan was removed again.');
    }
    throw err;
  }
}

/** Delete a plan and everything under it (used for --replace and to undo a failed import). */
async function deletePlanTree(planId) {
  const ids = (await query(
    `WITH RECURSIVE t AS (SELECT id FROM me_plans WHERE id = ? UNION ALL SELECT c.id FROM me_plans c JOIN t ON c.parent_plan_id = t.id)
     SELECT id FROM t`, [planId]
  )).map((r) => r.id);
  const acts = (await query(
    `SELECT a.id FROM me_activities a JOIN me_outputs o ON o.id = a.output_id JOIN me_outcomes oc ON oc.id = o.outcome_id
      WHERE oc.plan_id IN (?)`, [ids]
  )).map((r) => r.id);
  if (acts.length) {
    await query('DELETE FROM me_implementation_records WHERE activity_id IN (?)', [acts]);
    await query('DELETE FROM me_activities WHERE id IN (?)', [acts]);
  }
  await query('DELETE FROM me_outcomes WHERE plan_id IN (?)', [ids]);
  for (const id of ids.reverse()) await query('DELETE FROM me_plans WHERE id = ?', [id]);
}

main()
  .then(() => pool.end())
  .catch(async (err) => {
    console.error('Import failed:', err.message);
    await pool.end();
    process.exit(1);
  });
