#!/usr/bin/env node
/**
 * One-off repair (2026-11-30): payment requisitions generated from purchase
 * requests whose items do not add up to the awarded total.
 *
 * The float's items used to be written as requested quantity × the supplier's
 * unit price. Whenever a supplier quoted another quantity (4 days of a
 * shuttle against 2 requested), a lot price (1 × 2,710 for 160 T-shirts) or a
 * line on no item (VAT), the items and the float's amount disagreed, and the
 * budget check before approval tested the wrong figure.
 *
 * Only floats with nothing deducted yet are rewritten — the payment
 * deductions already made are each recorded against the actual payment, and
 * were checked to be correct. Reservations are re-synced from the corrected
 * budget impact.
 *
 *   node scripts/fixPrFloatItems.js           # dry run: lists what would change
 *   node scripts/fixPrFloatItems.js --apply   # rewrites the items
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { query, transaction } = require('../src/config/database');
const svc = require('../src/services/procurement.service');
const reservations = require('../src/services/budgetReservation.service');

const APPLY = process.argv.includes('--apply');
const cents = (v) => Math.round(Number(v || 0) * 100);

(async () => {
  const floats = await query(
    `SELECT r.id, r.request_code, r.status, r.total_amount, r.source_proc_request_id AS pr_id, pr.request_code AS pr_code,
            (SELECT COALESCE(SUM(ri.quantity * ri.unit_price), 0) FROM request_items ri WHERE ri.request_id = r.id) AS items_total,
            (SELECT COUNT(*) FROM budget_transactions bt WHERE bt.request_id = r.id) AS txns
       FROM requests r JOIN proc_requests pr ON pr.id = r.source_proc_request_id
      WHERE r.status NOT IN ('RECONCILED', 'CANCELLED', 'REJECTED')`
  );
  const broken = floats.filter((f) => cents(f.items_total) !== cents(f.total_amount));
  console.log(`${floats.length} open payment requisitions, ${broken.length} whose items do not add up to their amount`);
  for (const f of broken) {
    const award = await svc.isHighValueRequest(f.pr_id);
    console.log(`  ${f.request_code} (${f.pr_code}, ${f.status}): items ${Number(f.items_total).toFixed(2)}, amount ${Number(f.total_amount).toFixed(2)}, awarded ${award.amount.toFixed(2)}, budget transactions ${f.txns}`);
    if (Number(f.txns) > 0) { console.log('    SKIPPED — already has budget transactions, review by hand'); continue; }
    if (cents(award.amount) !== cents(f.total_amount)) { console.log('    SKIPPED — float amount differs from the award, review by hand'); continue; }
    if (!APPLY) continue;
    await transaction(async (conn) => {
      const [prRows] = await conn.execute('SELECT * FROM proc_requests WHERE id = ?', [f.pr_id]);
      await svc._writeFloatItems(conn, f.id, prRows[0]);
      await conn.execute(
        `INSERT INTO approval_logs (request_id, approver_id, approver_role, action, previous_status, new_status, comments)
         VALUES (?, 112, 'ADMIN', 'COMMENT', NULL, NULL, ?)`,
        [f.id, `System correction: items restated from the awarded quotation(s) of ${f.pr_code} so they add up to the awarded total of $${award.amount.toFixed(2)} (they showed $${Number(f.items_total).toFixed(2)}). Amount unchanged; nothing had been deducted from the budget.`]
      );
      const [active] = await conn.execute(
        "SELECT COUNT(*) AS n FROM budget_reservations WHERE source_type = 'PR' AND source_id = ? AND status = 'ACTIVE'", [f.pr_id]
      );
      if (Number(active[0].n)) {
        const impact = await svc.getBudgetImpact(f.pr_id, conn);
        await reservations.syncPrReservation(conn, f.pr_id, impact, { id: 112, role: 'ADMIN' }, { reason: 'items restated to the awarded total' });
      }
    });
    const [after] = await query('SELECT COALESCE(SUM(quantity * unit_price), 0) AS t FROM request_items WHERE request_id = ?', [f.id]);
    console.log(`    FIXED — items now ${Number(after.t).toFixed(2)}`);
  }
  if (!APPLY && broken.length) console.log('Dry run. Re-run with --apply to rewrite them.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
