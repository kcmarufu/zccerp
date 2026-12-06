/**
 * Shared PDF download utility.
 * Uses html2pdf.js to convert HTML strings to downloadable PDFs
 * without opening a print dialog.
 */
import html2pdf from 'html2pdf.js';
import { formatDate, formatDateTime, formatClock } from './datetime';

/** Build a full travel-claim page HTML block (starts with a page-break div). */
export const buildTravelClaimPageHTML = (claim: any, requestCode: string): string => {
  const fmtAmt = (v: any) => '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const payable = Number(claim.amount_payable) >= 0;

  const tripRows = (claim.trip_items || []).map((t: any, _i: number) => `
    <tr>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;white-space:nowrap">${formatDate(t.trip_date, { omitYear: true })}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;white-space:nowrap">${formatDate(t.return_date, { omitYear: true })}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0">${t.recipient_display_name || t.recipient_name || claim.full_name || '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0">${t.from_location || '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0">${t.to_location || '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0">${formatClock(t.departure_time)}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0">${formatClock(t.arrival_time)}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;max-width:130px">${t.purpose || '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right">${Number(t.rate_breakfast     || 0) > 0 ? fmtAmt(t.rate_breakfast)     : '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right">${Number(t.rate_lunch         || 0) > 0 ? fmtAmt(t.rate_lunch)         : '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right">${Number(t.rate_dinner        || 0) > 0 ? fmtAmt(t.rate_dinner)        : '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right">${Number(t.rate_overnight     || 0) > 0 ? fmtAmt(t.rate_overnight)     : '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right">${Number(t.rate_accommodation || 0) > 0 ? fmtAmt(t.rate_accommodation) : '—'}</td>
      <td style="padding:4px 6px;border-bottom:1px solid #e0e0e0;text-align:right;font-weight:bold;color:#006064">${fmtAmt(t.line_total)}</td>
    </tr>`).join('');

  const distRows = (claim.cost_distribution || []).map((d: any, _i: number) => `
    <tr>
      <td style="padding:4px 7px;border-bottom:1px solid #e0e0e0">${d.account_name}</td>
      <td style="padding:4px 7px;border-bottom:1px solid #e0e0e0">${d.account_code}</td>
      <td style="padding:4px 7px;border-bottom:1px solid #e0e0e0">${d.partner_project || '—'}</td>
      <td style="padding:4px 7px;border-bottom:1px solid #e0e0e0;text-align:right;font-weight:bold">${fmtAmt(d.amount)}</td>
    </tr>`).join('');

  return `
<div style="page-break-before:auto"></div>
<div style="font-family:Arial,sans-serif;font-size:11px;color:#1a1a1a;padding:24px">

  <div style="border-bottom:2px solid #006064;color:#006064;padding:10px 14px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center">
    <div>
      <div style="font-size:13px;font-weight:bold;letter-spacing:0.5px;color:#006064">ERP Connect &mdash; Zimbabwe Council of Churches</div>
      <div style="font-size:15px;font-weight:bold;margin-top:2px">Travel &amp; Subsistence Claim</div>
      <div style="font-size:10px;color:#555">${requestCode} &nbsp;|&nbsp; Attached to Float Requisition</div>
    </div>
    <div style="font-size:10px;color:#555">${formatDate(new Date())}</div>
  </div>

  <table style="width:100%;border-collapse:collapse;margin-bottom:12px;font-size:11px">
    <thead><tr style="background:#e0f2f1;color:#004d40"><th colspan="4" style="padding:6px 9px;text-align:left;border-bottom:1.5px solid #006064">A. Employee &amp; Trip Assignment</th></tr></thead>
    <tbody>
      <tr>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:20%;font-weight:bold">Staff Name</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:30%">${claim.full_name || '—'}</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:20%;font-weight:bold">Designation</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:30%">${claim.designation || '—'}</td>
      </tr>
      <tr>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;font-weight:bold">Project</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0">${claim.project_name ? `${claim.project_code} — ${claim.project_name}` : '—'}</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;font-weight:bold">Budget Line</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0">${claim.budget_name ? `${claim.budget_code} — ${claim.budget_name}` : '—'}</td>
      </tr>
      ${claim.strategic_focus ? `<tr><td style="padding:5px 9px;font-weight:bold">Purpose of the visit</td><td colspan="3" style="padding:5px 9px">${claim.strategic_focus}</td></tr>` : ''}
    </tbody>
  </table>

  <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:10px">
    <thead>
      <tr style="background:#e0f2f1;color:#004d40">
        <th colspan="14" style="padding:5px 9px;text-align:left;border-bottom:1.5px solid #006064;font-size:11px">B. Trip Items (${(claim.trip_items || []).length})</th>
      </tr>
      <tr style="background:#006064;color:white">
        <th style="padding:5px 6px;text-align:left">Depart</th>
        <th style="padding:5px 6px;text-align:left">Return</th>
        <th style="padding:5px 6px;text-align:left">Recipient</th>
        <th style="padding:5px 6px;text-align:left">From</th>
        <th style="padding:5px 6px;text-align:left">To</th>
        <th style="padding:5px 6px;text-align:left">Dep</th>
        <th style="padding:5px 6px;text-align:left">Arr</th>
        <th style="padding:5px 6px;text-align:left">Purpose</th>
        <th style="padding:5px 6px;text-align:right">B'fast</th>
        <th style="padding:5px 6px;text-align:right">Lunch</th>
        <th style="padding:5px 6px;text-align:right">Dinner</th>
        <th style="padding:5px 6px;text-align:right">O/P</th>
        <th style="padding:5px 6px;text-align:right">Accom.</th>
        <th style="padding:5px 6px;text-align:right">Line Total</th>
      </tr>
    </thead>
    <tbody>
      ${tripRows || '<tr><td colspan="14" style="padding:8px;text-align:center;color:#999;font-style:italic">No trip items recorded</td></tr>'}
      <tr style="font-weight:bold;border-top:1.5px solid #006064">
        <td colspan="13" style="padding:5px 9px;text-align:right">TOTAL CLAIMED:</td>
        <td style="padding:5px 9px;text-align:right;color:#006064;font-size:12px">${fmtAmt(claim.total_claimed)}</td>
      </tr>
    </tbody>
  </table>

  <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:11px">
    <thead><tr style="background:#e0f2f1;color:#004d40"><th colspan="4" style="padding:6px 9px;text-align:left;border-bottom:1.5px solid #006064">C. Financial Summary</th></tr></thead>
    <tbody>
      <tr>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:25%;font-weight:bold">Total Claimed</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:25%;font-weight:bold">${fmtAmt(claim.total_claimed)}</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:25%;font-weight:bold">Less Outstanding Advance</td>
        <td style="padding:5px 9px;border-bottom:1px solid #e0e0e0;width:25%;font-weight:bold">${fmtAmt(claim.less_outstanding_advance)}</td>
      </tr>
      <tr>
        <td colspan="2" style="padding:7px 9px;font-weight:bold;font-size:14px;color:${payable ? '#2e7d32' : '#bf360c'}">${fmtAmt(Math.abs(Number(claim.amount_payable || 0)))}</td>
        <td colspan="2" style="padding:7px 9px;font-weight:bold;color:${payable ? '#2e7d32' : '#bf360c'}">${payable ? 'Amount Payable to Employee' : 'Surplus to Refund'}</td>
      </tr>
      ${claim.advance_reconciliation_due ? `<tr><td style="padding:5px 9px;font-weight:bold">Reconciliation Due</td><td colspan="3" style="padding:5px 9px;color:#006064;font-weight:bold">${formatDate(claim.advance_reconciliation_due)}</td></tr>` : ''}
    </tbody>
  </table>

  ${(claim.cost_distribution || []).length > 0 ? `
  <table style="width:100%;border-collapse:collapse;margin-bottom:14px;font-size:11px">
    <thead>
      <tr style="background:#e0f2f1;color:#004d40"><th colspan="4" style="padding:6px 9px;text-align:left;border-bottom:1.5px solid #006064">D. Cost Distribution</th></tr>
      <tr style="background:#006064;color:white;font-size:10px">
        <th style="padding:4px 7px;text-align:left">Account Name</th><th style="padding:4px 7px;text-align:left">Code</th>
        <th style="padding:4px 7px;text-align:left">Partner / Project</th><th style="padding:4px 7px;text-align:right">Amount</th>
      </tr>
    </thead>
    <tbody>${distRows}</tbody>
  </table>` : ''}

  <div style="margin-top:18px;padding-top:8px;border-top:1px solid #ccc">
    <div style="font-size:9px;color:#666">ERP Connect - Zimbabwe Council of Churches &nbsp;|&nbsp; CONFIDENTIAL &nbsp;|&nbsp; Generated: ${formatDateTime(new Date())}</div>
  </div>

</div>`;
};

/**
 * The digital stamp in the top-right corner of a float requisition PDF.
 *
 * Only a RECONCILED request carries one — a green PAID stamp, since a
 * reconciled float has been paid and closed (a float generated from a
 * purchase request is reconciled when its last payment is made). Every other
 * status prints no stamp, leaving the clean signature lines.
 *
 * downloadHTMLAsPDF finds the stamp by data-stamp and pins it to page one; in
 * a print window it sits at the top right of the first page.
 */
export const buildDigitalStamp = (status?: string, paidOn?: string | Date | null): string => {
  if (String(status || '').toUpperCase() !== 'RECONCILED') return '';
  const date = paidOn ? formatDate(paidOn) : '';
  return `
<div data-stamp="true" style="position:absolute;top:16px;right:22px;z-index:20;transform:rotate(-12deg);
  border:3px solid #2e7d32;border-radius:8px;padding:5px 16px 4px;color:#2e7d32;text-align:center;
  font-family:Arial,sans-serif;background:transparent;opacity:0.85;box-shadow:inset 0 0 0 2px rgba(46,125,50,0.25);">
  <div style="font-size:28px;font-weight:900;letter-spacing:5px;line-height:1">PAID</div>
  <div style="font-size:7.5px;font-weight:bold;letter-spacing:1.2px;margin-top:3px">ERP CONNECT &middot; RECONCILED</div>
  ${date ? `<div style="font-size:7.5px;font-weight:bold;letter-spacing:0.5px;margin-top:1px">${date}</div>` : ''}
</div>`;
};

export const downloadHTMLAsPDF = (htmlString: string, filename: string): void => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');

  // Extract all <style> blocks and rewrite "body {" → ".pdf-root {"
  // so app styles aren't polluted while the element is briefly in the DOM.
  const styleContent = Array.from(doc.querySelectorAll('style'))
    .map(s => (s.textContent || '').replace(/\bbody\s*\{/g, '.pdf-root {'))
    .join('\n');

  // Extract the stamp (if any) from wherever it was injected and move it to the
  // FIRST position inside .pdf-root. Because the stamp uses position:absolute
  // relative to .pdf-root (position:relative), placing it first in the DOM ensures
  // html2canvas paints it at top:14px/right:14px on page 1 — not on a separate page.
  const stampEl = doc.querySelector('[data-stamp="true"]');
  let stampHTML = '';
  if (stampEl && stampEl.parentNode) {
    stampHTML = stampEl.outerHTML;
    stampEl.parentNode.removeChild(stampEl);
  }

  // Wrap body content.
  // html2pdf creates a <div> internally, so base styles (font, padding, bg)
  // must be applied directly on the wrapper — "body {}" won't auto-apply.
  const content = `
    <div class="pdf-root" style="font-family:Arial,sans-serif;font-size:11px;color:#1a1a1a;background:white;padding:20px;width:780px;box-sizing:border-box;position:relative;">
      ${stampHTML}
      <style>${styleContent}</style>
      ${doc.body.innerHTML}
    </div>
  `;

  html2pdf()
    .set({
      margin: 0,
      filename: filename.endsWith('.pdf') ? filename : `${filename}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        logging: false,
        scrollY: 0,
        scrollX: 0
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      // 'avoid-all' refuses to split ANY element, so a table that doesn't fit in
      // the space left on a page is pushed whole to the next one, leaving a large
      // blank gap. Let content flow instead and only keep individual rows intact.
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.page-footer'] }
    })
    .from(content)
    .save();
};

/**
 * The Purchase Order document for a request, as one HTML string: a single
 * order, or — when the items were split between suppliers — one page per
 * supplier, each listing only what that supplier was awarded and numbered
 * PO-<code>-1, -2, … so each page can be sent to its supplier on its own.
 */
export const buildPurchaseOrderDocument = (request: any): string => {
  const selected: any[] = (request.quotations || []).filter((q: any) => q.is_selected);
  if (selected.length <= 1) return buildPurchaseOrderHTML(request);

  const pages = selected.map((q: any, i: number) => {
    const html = buildPurchaseOrderHTML(request, q, `-${i + 1}`, `Supplier ${i + 1} of ${selected.length}`);
    return html.slice(html.indexOf('<body>') + '<body>'.length, html.lastIndexOf('</body>'));
  });
  const head = buildPurchaseOrderHTML(request, selected[0], '-1');
  return head.slice(0, head.indexOf('<body>') + '<body>'.length)
    // The PDF has no page margin — the first page is padded by the wrapper —
    // so each following page carries its own top padding.
    + pages.map((body, i) => (i === 0 ? body : `<div style="padding-top:44px">${body}</div>`))
      .join('<div class="html2pdf__page-break"></div>')
    + '</body></html>';
};

/** Download the Purchase Order(s) for a request as a single PDF. */
export const downloadPurchaseOrderPDF = (request: any, filename: string): void =>
  downloadHTMLAsPDF(buildPurchaseOrderDocument(request), filename);

/**
 * Single source of truth for the Purchase Order PDF.
 * Every PO in the system renders through this so the layout cannot drift
 * between the list, the detail page and the approvals desk.
 *
 * `supplierQuotation` narrows the order to one supplier of a split award.
 */
export const buildPurchaseOrderHTML = (request: any, supplierQuotation?: any, poSuffix = '', pageLabel = ''): string => {
  const quotations: any[] = request.quotations || [];
  const selectedQuot: any = supplierQuotation || quotations.find((q: any) => q.is_selected);
  // Each supplier's share of each item (an item may be shared between
  // suppliers). A share is in the supplier's quoted terms, so the PO prints the
  // quantity and price that supplier agreed to.
  const awards: any[] = request.item_awards || [];
  const shareOf = (item: any) => selectedQuot
    ? awards.find((a: any) => Number(a.request_item_id) === Number(item.id) && Number(a.quotation_id) === Number(selectedQuot.id))
    : undefined;
  const items: any[] = supplierQuotation
    ? (request.items || []).filter((it: any) => shareOf(it)
        || (!awards.some((a: any) => Number(a.request_item_id) === Number(it.id)) && Number(it.actual_quotation_id) === Number(supplierQuotation.id)))
    : (request.items || []);
  const reqCode = `${request.request_code}${poSuffix}`;

  const poDate = formatDate(request.final_finance_approved_at || new Date(), { long: true });

  // A supplier in a split award is paid only for the lines they won.
  const totalAmount = selectedQuot
    ? Number(selectedQuot.awarded_amount ?? selectedQuot.total_amount ?? 0)
    : items.reduce((s: number, it: any) => s + Number(it.quantity || 1) * Number(it.estimated_unit_price || 0), 0);

  // The order is placed at the selected supplier's quoted price. Those prices
  // are written onto each item as the actuals when the request goes to the
  // Committee, so the PO prints what the supplier will actually charge, line by
  // line. Where an item has no actual — an older request, priced before the
  // breakdown existed — the line shows a dash rather than the requester's
  // estimate, which was never a price the supplier agreed to.
  // The currency was a free-text field, and a quotation once reached a printed
  // Purchase Order carrying "USD150" — which rendered as "USD150 150.00", so the
  // order appeared to state the amount twice. Anything that is not a bare
  // three-letter code is not a currency and is not printed as one.
  const rawCurrency = String(selectedQuot?.currency ?? '').trim().toUpperCase();
  const currency = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : 'USD';
  const money = (n: number) => `${currency === 'USD' ? '$' : `${currency} `}${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // VAT / other charges: lines on the quotation tied to no item. A whole
  // quotation pays them as quoted; a split-award supplier only when
  // Procurement chose to, at other_charges_awarded.
  const otherChargeRows = (): string => {
    if (!selectedQuot) return '';
    const lines = (selectedQuot.items || []).filter((l: any) => l.request_item_id == null && Number(l.is_available) === 1);
    if (!lines.length) return '';
    const split = selectedQuot.awarded_amount != null;
    if (split && selectedQuot.other_charges_awarded == null) return '';
    const amount = split
      ? Number(selectedQuot.other_charges_awarded)
      : lines.reduce((t: number, l: any) => t + Number(l.total_price ?? Number(l.quantity || 0) * Number(l.unit_price || 0)), 0);
    if (!amount) return '';
    const label = lines.map((l: any) => l.description).filter(Boolean).join(', ') || 'VAT / other charges';
    return `<tr>
      <td></td>
      <td>${label}${split ? ' <em>(on the items awarded)</em>' : ''}</td>
      <td>—</td><td align="right">1</td><td>lot</td>
      <td align="right">${money(amount)}</td>
      <td align="right">${money(amount)}</td>
    </tr>`;
  };

  const itemRows = items.map((item: any, i: number) => {
    const unavailable = item.actual_quotation_id != null && Number(item.is_available) === 0;
    const share = shareOf(item);
    const unitPrice = share ? Number(share.unit_price) : item.actual_unit_price == null ? null : Number(item.actual_unit_price);
    const lineTotal = share ? Number(share.line_total) : item.actual_total == null
      ? (unitPrice == null ? null : unitPrice * Number(item.quantity || 1))
      : Number(item.actual_total);
    const quantity = share ? Number(share.quantity) : Number(item.quantity || 1);
    return `<tr${unavailable ? ' style="color:#999"' : ''}>
      <td>${i + 1}</td>
      <td>${item.item_description || item.description || '—'}${unavailable ? ' <em>(not supplied)</em>' : ''}</td>
      <td>${item.specifications || '—'}</td>
      <td align="right">${quantity}</td>
      <td>${item.unit || item.unit_of_measure || 'pcs'}</td>
      <td align="right">${unitPrice == null ? '—' : money(unitPrice)}</td>
      <td align="right">${lineTotal == null ? '—' : money(lineTotal)}</td>
    </tr>`;
  }).join('') + otherChargeRows();

  const supplierName = selectedQuot ? (selectedQuot.vendor_name || selectedQuot.vendor_company || 'selected supplier') : '';
  const grandTotalLabel = selectedQuot
    ? `GRAND TOTAL <span style="font-weight:normal">(as quoted by ${supplierName}${selectedQuot.quotation_number ? `, Ref ${selectedQuot.quotation_number}` : ''})</span>:`
    : 'ESTIMATED GRAND TOTAL <span style="font-weight:normal">(no supplier selected)</span>:';

  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Purchase Order — ${reqCode}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; font-size: 12px; color: #1a1a1a; margin: 0; padding: 24px; background: #fff; }
  .po-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #006064; padding-bottom: 14px; margin-bottom: 20px; }
  .org-name { font-size: 11px; font-weight: bold; color: #006064; }
  .po-title { font-size: 22px; font-weight: bold; color: #006064; margin: 4px 0 2px; }
  .po-sub { font-size: 11px; color: #555; }
  .org-address { font-size: 10px; color: #444; line-height: 1.5; margin-top: 8px; }
  .po-ref-box { text-align: right; }
  .po-ref { font-size: 15px; font-weight: bold; color: #006064; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th { background: #006064; color: #fff; padding: 7px 8px; font-size: 11px; text-align: left; }
  td { padding: 6px 8px; border-bottom: 1px solid #e0e0e0; font-size: 11px; }
  .total-row td { font-weight: bold; background: #e0f7fa; border-top: 2px solid #006064; }
  .page-footer { margin-top: 30px; border-top: 1px solid #ccc; padding-top: 6px; font-size: 10px; color: #888; }
</style></head><body>
<div class="po-header">
  <div>
    <div class="org-name">ZIMBABWE COUNCIL OF CHURCHES (ZCC)</div>
    <div class="po-title">PURCHASE ORDER</div>
    <div class="po-sub">Official Procurement Document</div>
    <div class="org-address">
      27 St Patricks Rd, Hatfield, Harare<br>
      Email Address: procurement@zccinzim.org<br>
      Phone Number: +263 4 572122 / 573073<br>
      Our Website: https://www.zimbabwecouncilofchurches.org/
    </div>
  </div>
  <div class="po-ref-box">
    <div class="po-ref">PO-${reqCode}</div>
    ${pageLabel ? `<div style="font-size:11px;color:#555;">${pageLabel}</div>` : ''}
    <div style="font-size:11px;color:#555;">Date: ${poDate}</div>
    ${selectedQuot ? `<div style="font-size:11px;color:#555;">Supplier: ${selectedQuot.vendor_name || selectedQuot.vendor_company || '—'}</div>` : ''}
    ${selectedQuot?.quotation_number ? `<div style="font-size:11px;color:#555;">Quotation Ref: ${selectedQuot.quotation_number}</div>` : ''}
  </div>
</div>
<table><thead><tr><th>#</th><th>Description</th><th>Specifications</th><th align="right">Qty</th><th>Unit</th><th align="right">Unit Price</th><th align="right">Total</th></tr></thead>
<tbody>${itemRows}
<tr class="total-row"><td colspan="6" align="right">${grandTotalLabel}</td><td align="right" style="white-space:nowrap">${money(totalAmount)}</td></tr>
</tbody></table>
<div class="page-footer">
  <div>Generated: ${formatDateTime(new Date())} &nbsp;|&nbsp; ERP Connect — Zimbabwe Council of Churches &nbsp;|&nbsp; OFFICIAL DOCUMENT</div>
</div>
</body></html>`;
};
