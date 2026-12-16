/**
 * Bring every procurement-generated payment requisition into line with its
 * purchase request — the justification (title and narration), partner,
 * project and priority, and, while nothing has been paid, the items,
 * quantities, prices and total.
 *
 * Requisitions created before the purchase request was amended kept the old
 * wording; from now on every change to a request refreshes its requisition
 * automatically, and this repairs the ones already out of step.
 *
 *   node src/scripts/resyncProcFloats.js            report what differs (changes nothing)
 *   node src/scripts/resyncProcFloats.js --apply    update them
 */

require('dotenv').config();
const { query, transaction, pool } = require('../config/database');
const svc = require('../services/procurement.service');

const APPLY = process.argv.includes('--apply');
const money = (v) => `$${Number(v || 0).toFixed(2)}`;

const snapshot = async (floatId) => {
  const [f] = await query('SELECT justification, total_amount, priority, project_id FROM requests WHERE id = ?', [floatId]);
  const items = await query(
    'SELECT item_description, quantity, unit_price, budget_line_id FROM request_items WHERE request_id = ? ORDER BY id', [floatId]
  );
  return { ...f, items: JSON.stringify(items.map((i) => [i.item_description, Number(i.quantity), Number(i.unit_price), i.budget_line_id])) };
};

(async () => {
  const rows = await query(
    `SELECT pr.id, pr.request_code, pr.title, pr.status, r.id AS float_id, r.request_code AS float_code, r.status AS float_status
       FROM proc_requests pr
       JOIN requests r ON r.source_proc_request_id = pr.id
      WHERE pr.workflow_version = 2
      ORDER BY pr.id`
  );
  let changed = 0;
  for (const row of rows) {
    const before = await snapshot(row.float_id);
    // Work out the result inside a transaction; keep it only with --apply.
    let after;
    try {
      await transaction(async (conn) => {
        await svc._refreshFloatContent(conn, row.id, row.float_id);
        const [[f]] = await conn.execute('SELECT justification, total_amount, priority, project_id FROM requests WHERE id = ?', [row.float_id]);
        const [items] = await conn.execute(
          'SELECT item_description, quantity, unit_price, budget_line_id FROM request_items WHERE request_id = ? ORDER BY id', [row.float_id]
        );
        after = { ...f, items: JSON.stringify(items.map((i) => [i.item_description, Number(i.quantity), Number(i.unit_price), i.budget_line_id])) };
        if (!APPLY) throw Object.assign(new Error('dry run'), { dryRun: true });
      });
    } catch (err) {
      if (!err.dryRun) { console.log(`  ! ${row.request_code} / ${row.float_code}: ${err.message}`); continue; }
    }
    const diffs = [];
    if (before.justification !== after.justification) diffs.push('justification/title');
    if (Number(before.total_amount) !== Number(after.total_amount)) diffs.push(`total ${money(before.total_amount)} → ${money(after.total_amount)}`);
    if (before.items !== after.items) diffs.push('items');
    if (before.priority !== after.priority) diffs.push(`priority ${before.priority} → ${after.priority}`);
    if (Number(before.project_id) !== Number(after.project_id)) diffs.push('project');
    if (diffs.length) {
      changed++;
      console.log(`${APPLY ? 'updated' : 'differs'}  ${row.float_code} (${row.float_status}) ← ${row.request_code} (${row.status}): ${diffs.join(', ')}`);
    }
  }
  console.log(`${rows.length} requisitions checked; ${changed} ${APPLY ? 'updated' : 'out of step (run with --apply to update)'}.`);
  await pool.end();
})().catch(async (err) => { console.error('Failed:', err); process.exitCode = 1; await pool.end(); });
