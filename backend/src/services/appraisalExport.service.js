/**
 * Performance Appraisal export — PDF and Excel laid out like the ZCC template.
 *
 * Works from the object appraisal.service.get() returns (it has already
 * checked the caller may see it). Uses the libraries the HR exports already
 * use (pdfkit, exceljs) and the same teal header band as hrExport.controller.
 *
 *   PDF:   header band, summary strip (status, reviewer, overall ratings),
 *          header block, Section 1 table, Section 2 Q&A (staff + supervisor),
 *          Section 3 ratings with the 1-5 scale, Annual Training Plan,
 *          signatures (with the uploaded images), then the approval trail.
 *          buildPdfMany puts several appraisals in one file behind a contents
 *          page; `sections` limits which parts are included.
 *   Excel: one sheet per section (buildExcel); buildExcelMany gives one
 *          workbook for many appraisals, a row per appraisal / item.
 */
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');

const BRAND = '#006064';
const INK = '#1a1a1a';
const MUTED = '#555555';
const RULE = '#b0bec5';
const HEAD_BG = '#e0f2f1';
const PANEL_BG = '#f7fafa';

/** Same colours as the form on screen: 1 red · 2 orange · 3 blue · 4 light green · 5 green. */
const RATING_COLORS = { 1: '#d32f2f', 2: '#ef6c00', 3: '#1976d2', 4: '#43a047', 5: '#1b5e20' };
const RATING_TINTS = { 1: '#fdecea', 2: '#fff3e0', 3: '#e3f2fd', 4: '#e8f5e9', 5: '#dcefe0' };

const STATUS_LABELS = {
  DRAFT: 'Draft', SUBMITTED: 'Submitted', UNDER_REVIEW: 'Under review', RETURNED: 'Returned for changes',
  APPROVED: 'Approved', REJECTED: 'Rejected', FILED: 'Filed',
};
const STAFF_LEVEL_LABELS = {
  GENERAL: 'General staff', OFFICER: 'Officer', MANAGEMENT: 'Management', SENIOR_MANAGEMENT: 'Senior Management',
};
const AUDIT_LABELS = {
  CREATED: 'Started', SUBMITTED: 'Submitted', RESUBMITTED: 'Resubmitted', REVIEW_STARTED: 'Review started',
  REVIEW_TAKEN_OVER: 'Review taken over', APPROVED: 'Approved', RETURNED: 'Returned for changes',
  REJECTED: 'Rejected', FILED: 'Filed',
};

/** The parts an export may include; the header band and summary strip are always there. */
const SECTION_KEYS = ['details', 'objectives', 'questions', 'competencies', 'training', 'signatures', 'trail'];
const normaliseSections = (sections) => {
  if (!Array.isArray(sections) || !sections.length) return new Set(SECTION_KEYS);
  return new Set(sections.filter((s) => SECTION_KEYS.includes(s)));
};

const INTRODUCTION =
  'The performance appraisal process at Zimbabwe Council of Churches is designed to provide an honest, accurate and thorough description of the performance of every staff member. The appraisal is used to encourage feedback between staff and management, to identify training needs, to identify opportunities for promotion and to assist in the process of salary review. This is also an important process for the reviewer, as the appraisal process provides an opportunity to demonstrate innovation, effective communication and other attributes that are expected of leaders.';
const TRAINING_NOTE =
  'Your training plan for the previous year should also be reviewed during the annual appraisal to ensure your training needs have been met and identify any outstanding areas to be included on your new training plan.';

const ORG_TIME_ZONE = 'Africa/Harare';
/** A DATE column arrives as 'YYYY-MM-DD'; show it without any timezone shift. */
const fmtDate = (d) => {
  if (!d) return '—';
  const s = String(d);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m && s.length <= 10) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${m[3]} ${months[Number(m[2]) - 1]} ${m[1]}`;
  }
  return new Date(d).toLocaleDateString('en-GB', { timeZone: ORG_TIME_ZONE, day: '2-digit', month: 'short', year: 'numeric' });
};
const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', {
    timeZone: ORG_TIME_ZONE, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }) : '—';
const dash = (v) => (v === null || v === undefined || String(v).trim() === '' ? '—' : String(v));
const reference = (a) => `APR-${String(a.id).padStart(5, '0')}`;
const periodText = (a) =>
  a.review_schedule_label ? `${a.review_schedule_label}${a.review_year ? ` ${a.review_year}` : ''}` : '—';
const ratingLabel = (scale, r) => (scale.find((x) => x.value === Number(r)) || {}).label || '';
const ratingText = (scale, r) => {
  if (!r) return '—';
  const label = ratingLabel(scale, r);
  return label ? `${r} - ${label}` : String(r);
};
const shownQuestions = (a) => a.questions.filter((q) => q.applies);
const shownCompetencies = (a) => a.competencies.filter((c) => c.applies);
const signature = (a, role) => a.signatures.find((s) => s.role === role);
/** The bytes of a signature image sent as a data URL by appraisal.service, or null. */
const imageBuffer = (dataUrl) => {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(String(dataUrl || ''));
  return m ? Buffer.from(m[2], 'base64') : null;
};

/** File name for downloads and the filed copy. */
const fileBase = (a) => {
  const name = String(a.employee_name || 'staff').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `appraisal-${reference(a)}-${name}`;
};

/** "01 Jan 2026 – 30 Jun 2026", or a dash. */
const reportingPeriodText = (a) =>
  a.period_start || a.period_end ? `${fmtDate(a.period_start)} – ${fmtDate(a.period_end)}` : '—';

// ── PDF: layout helpers ─────────────────────────────────────────────────────

const LEFT = 40;
const TOP = 40;
const BODY = 9.5;
const PAD = 5;

/**
 * Drawing helpers over one pdfkit document, sharing a cursor `y`.
 *
 * Built for long answers: body text is justified at a readable size, and a
 * table row taller than the space left on the page is split across pages —
 * each cell continues where it stopped, under a repeated header row — instead
 * of overflowing.
 */
function layout(doc) {
  const L = { y: TOP };
  const width = doc.page.width - LEFT * 2;
  const bottom = () => doc.page.height - 55;
  L.width = width;
  L.bottom = bottom;
  L.newPage = () => { doc.addPage(); L.y = TOP; };
  L.ensure = (h) => { if (L.y + h > bottom()) L.newPage(); };
  const just = (w, align = 'justify') => ({ width: w, align });

  /** keep: extra height that must fit under the heading (its first content). */
  L.heading = (title, sub, keep = 0) => {
    L.ensure((sub ? 70 : 56) + keep); // never leave a heading alone at the foot of a page
    L.y += 8;
    doc.rect(LEFT, L.y, 4, 16).fill(BRAND);
    doc.font('Helvetica-Bold').fontSize(13).fillColor(BRAND).text(title, LEFT + 10, L.y + 1, { width: width - 10 });
    L.y = doc.y + 2;
    if (sub) {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor(MUTED).text(sub, LEFT + 10, L.y, { width: width - 10 });
      L.y = doc.y + 2;
    }
    L.y += 6;
  };

  /** A justified paragraph that flows onto following pages when long. */
  L.paragraph = (text, opts = {}) => {
    const size = opts.size || BODY;
    doc.font(opts.font || 'Helvetica').fontSize(size).fillColor(opts.color || INK);
    const w = opts.width ?? width;
    L.ensure(Math.min(doc.heightOfString(text, just(w)), size * 3) + 4);
    doc.text(text, opts.x ?? LEFT, L.y, just(w));
    L.y = doc.y + (opts.gap ?? 6);
  };

  /**
   * Split `text` so the first part fits `maxH` at the current font and width.
   * Returns [fits, rest]; breaks between words, or inside a very long word.
   */
  const splitToHeight = (text, w, maxH, align) => {
    const str = String(text);
    if (doc.heightOfString(str, just(w, align)) <= maxH) return [str, ''];
    const words = str.split(/(\s+)/);
    let lo = 0;
    let hi = words.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (doc.heightOfString(words.slice(0, mid).join(''), just(w, align)) <= maxH) lo = mid;
      else hi = mid - 1;
    }
    if (lo === 0) {
      let c = str.length;
      while (c > 1 && doc.heightOfString(str.slice(0, c), just(w, align)) > maxH) c = Math.floor(c * 0.8);
      return [str.slice(0, c), str.slice(c)];
    }
    return [words.slice(0, lo).join('').trimEnd(), words.slice(lo).join('').trimStart()];
  };

  /**
   * A bordered table. columns: [{ label, width (fraction), bold?, align? }].
   * rows: arrays of cells, or { cells, bold: [col idx], fill, fills: [per cell],
   * colors: [per cell text colour] }. A cell is text, or { title, text } for a
   * bold first line over regular text. Rows grow to fit; a row taller than the
   * page's remaining space splits. keepTogether: start the table on a new page
   * rather than split it, when it fits on one.
   */
  L.table = (columns, rows, opts = {}) => {
    const size = opts.fontSize || BODY;
    const headSize = size - 0.5;
    const widths = columns.map((c) => c.width * width);
    const inner = (i) => widths[i] - PAD * 2;
    // Justify columns wide enough for it; narrow ones would open big word gaps.
    const alignFor = (i) => columns[i].align || (widths[i] >= 140 ? 'justify' : 'left');
    const fontFor = (i, header, bold) => (header || bold.includes(i) ? 'Helvetica-Bold' : 'Helvetica');
    const rich = (t) => t && typeof t === 'object';
    const plain = (t) => (rich(t) ? (t.text ? `${t.title}: ${t.text}` : t.title) : String(t));

    const cellHeight = (t, i, header, bold) => {
      const o = { width: inner(i), align: header ? 'left' : alignFor(i) };
      if (rich(t)) {
        doc.font('Helvetica-Bold').fontSize(size);
        let h = doc.heightOfString(t.title, o);
        if (t.text) { doc.font('Helvetica').fontSize(size - 1); h += 2 + doc.heightOfString(t.text, o); }
        return h;
      }
      doc.font(fontFor(i, header, bold)).fontSize(header ? headSize : size);
      return doc.heightOfString(String(t), o);
    };
    const measure = (cells, header, bold) => Math.max(...cells.map((t, i) => cellHeight(t, i, header, bold))) + PAD * 2;

    const paint = (cells, h, { header = false, bold = [], fill = null, fills = [], colors = [] } = {}) => {
      let x = LEFT;
      cells.forEach((t, i) => {
        const bg = header ? HEAD_BG : (fills[i] || fill);
        if (bg) doc.rect(x, L.y, widths[i], h).fill(bg);
        doc.lineWidth(0.5).rect(x, L.y, widths[i], h).stroke(RULE);
        const o = { width: inner(i), align: header ? 'left' : alignFor(i) };
        if (rich(t)) {
          doc.font('Helvetica-Bold').fontSize(size).fillColor(INK).text(t.title, x + PAD, L.y + PAD, o);
          if (t.text) doc.font('Helvetica').fontSize(size - 1).fillColor(MUTED).text(t.text, x + PAD, doc.y + 2, o);
        } else {
          doc.font(fontFor(i, header, bold)).fontSize(header ? headSize : size)
            .fillColor(header ? BRAND : (colors[i] || INK)).text(String(t), x + PAD, L.y + PAD, o);
        }
        x += widths[i];
      });
      L.y += h;
    };

    const header = columns.map((c) => c.label);
    const headerH = measure(header, true, []);
    const drawHeader = () => paint(header, headerH, { header: true });
    const list = rows.length ? rows : [[opts.empty || 'None recorded.', ...columns.slice(1).map(() => '')]];
    const shape = (r) => {
      // Never read .fill/.bold off an array: Array.prototype.fill exists.
      const isArr = Array.isArray(r);
      return {
        cells: isArr ? r : r.cells,
        bold: isArr || !r.bold ? columns.map((c, i) => (c.bold ? i : -1)) : r.bold,
        fill: isArr ? null : (r.fill || null),
        fills: isArr ? [] : (r.fills || []),
        colors: isArr ? [] : (r.colors || []),
      };
    };

    if (opts.keepTogether) {
      const total = headerH + list.reduce((s, r) => { const x = shape(r); return s + measure(x.cells, false, x.bold); }, 0);
      if (L.y + total > bottom() && total <= bottom() - TOP) L.newPage();
    }
    if (!opts.noHeader) { L.ensure(headerH + size * 3 + PAD * 2); drawHeader(); }

    list.forEach((r) => {
      const row = shape(r);
      let cells = row.cells;
      // Keep a short row whole: start it on a new page rather than split it.
      const fullH = measure(cells, false, row.bold);
      const minPiece = size * 3 + PAD * 2;
      if (L.y + fullH > bottom() && (fullH < (bottom() - TOP) * 0.35 || bottom() - L.y < minPiece)) {
        L.newPage();
        if (!opts.noHeader) drawHeader();
      }
      // Split while the row is taller than what is left on the page.
      for (;;) {
        const h = measure(cells, false, row.bold);
        const room = bottom() - L.y;
        if (h <= room) { paint(cells, h, row); break; }
        const parts = cells.map((t, i) => {
          doc.font(fontFor(i, false, row.bold)).fontSize(size);
          return splitToHeight(plain(t), inner(i), room - PAD * 2 - 2, alignFor(i));
        });
        paint(parts.map((p) => p[0]), room, row);
        cells = parts.map((p) => (p[1] ? `(continued) ${p[1]}` : ''));
        L.newPage();
        if (!opts.noHeader) drawHeader();
      }
    });
    L.y += opts.after ?? 10;
  };

  return L;
}

/** Page index (0-based) the document is writing on now. */
const currentPage = (doc) => doc.bufferedPageRange().start + doc.bufferedPageRange().count - 1;

// ── PDF: one appraisal ──────────────────────────────────────────────────────

/** Draw one appraisal from the top of the current page. */
function renderAppraisal(doc, a, scale, sections) {
  const L = layout(doc);
  const { width } = L;
  const half = width / 2;
  const has = (k) => sections.has(k);

  // ── Header band ──
  doc.rect(LEFT, L.y, width, 72).fill(BRAND);
  doc.fillColor('white').font('Helvetica').fontSize(8)
    .text('ZIMBABWE COUNCIL OF CHURCHES  ·  CONFIDENTIAL', LEFT + 14, L.y + 10, { characterSpacing: 0.5 });
  doc.font('Helvetica-Bold').fontSize(18).text('Performance Appraisal', LEFT + 14, L.y + 22);
  doc.font('Helvetica').fontSize(9.5)
    .text([a.employee_name, a.position, a.department_name].filter(Boolean).join('  ·  '), LEFT + 14, L.y + 48,
      { width: width - 200, lineBreak: false, ellipsis: true });
  const rx = LEFT + width - 170;
  doc.font('Helvetica-Bold').fontSize(8).text('REFERENCE', rx, L.y + 10);
  doc.fontSize(13).text(reference(a), rx, L.y + 21);
  doc.font('Helvetica').fontSize(8.5).text(periodText(a), rx, L.y + 39, { width: 160 });
  doc.text(reportingPeriodText(a), rx, L.y + 51, { width: 160 });
  L.y += 82;

  // ── Summary strip: status, reviewer, overall ratings ──
  const boxW = width / 4;
  const boxH = 46;
  const reviewerText = a.reviewer_name || dash(a.supervisor_name);
  const statusDate = a.status === 'FILED' ? a.filed_at : a.reviewed_at || a.submitted_at;
  const boxes = [
    ['STATUS', STATUS_LABELS[a.status] || a.status, statusDate ? fmtDate(statusDate) : 'Not yet submitted', null],
    ['REVIEWER', reviewerText, a.reviewed_at ? `Reviewed ${fmtDate(a.reviewed_at)}` : 'Supervisor', null],
    ['OVERALL SELF RATING', a.overall_reviewee_rating ? `${a.overall_reviewee_rating} / 5` : '—',
      ratingLabel(scale, a.overall_reviewee_rating), a.overall_reviewee_rating],
    ['OVERALL REVIEWER RATING', a.overall_reviewer_rating ? `${a.overall_reviewer_rating} / 5` : '—',
      ratingLabel(scale, a.overall_reviewer_rating), a.overall_reviewer_rating],
  ];
  boxes.forEach(([label, value, sub, r], i) => {
    const x = LEFT + i * boxW;
    doc.rect(x, L.y, boxW, boxH).fill(r ? RATING_TINTS[r] : PANEL_BG);
    doc.lineWidth(0.5).rect(x, L.y, boxW, boxH).stroke(RULE);
    doc.font('Helvetica-Bold').fontSize(7).fillColor(MUTED).text(label, x + 8, L.y + 7, { width: boxW - 16 });
    // Shrink a long value (e.g. a reviewer's full name) to fit on one line.
    let fsz = 11.5;
    doc.font('Helvetica-Bold');
    while (fsz > 7.5 && doc.fontSize(fsz).widthOfString(String(value)) > boxW - 24) fsz -= 0.5;
    doc.fontSize(fsz).fillColor(r ? RATING_COLORS[r] : INK)
      .text(value, x + 8, L.y + 18, { width: boxW - 16, height: fsz * 1.5, ellipsis: true });
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
      .text(sub || '', x + 8, L.y + 33, { width: boxW - 16, height: 11, ellipsis: true });
  });
  L.y += boxH + 12;

  // ── Header block (template fields, in order) ──
  if (has('details')) {
    L.paragraph(INTRODUCTION, { size: 8.5, color: MUTED, gap: 10 });
    const fields = [
      ['Name', a.employee_name], ['Date of review', fmtDate(a.review_date)],
      ['Position', a.position], ['Supervisor', a.supervisor_name],
      ['Department', a.department_name], ['Employee number', a.employee_number],
      ['Length of time in post', a.length_in_post], ['Staff level', STAFF_LEVEL_LABELS[a.staff_level] || a.staff_level],
      ['Performance review schedule', periodText(a)], ['Reporting period', reportingPeriodText(a)],
    ];
    const valueW = half - 20;
    doc.font('Helvetica').fontSize(10.5);
    const rowsH = [];
    for (let i = 0; i < fields.length; i += 2) {
      const h = Math.max(...[fields[i], fields[i + 1]].filter(Boolean)
        .map((f) => Math.min(doc.heightOfString(dash(f[1]), { width: valueW }), 26)));
      rowsH.push(12 + h + 7);
    }
    const blockH = rowsH.reduce((s, h) => s + h, 0) + 10;
    L.ensure(blockH);
    doc.rect(LEFT, L.y, width, blockH).fill(PANEL_BG);
    doc.lineWidth(0.5).rect(LEFT, L.y, width, blockH).stroke(RULE);
    let fy = L.y + 8;
    for (let i = 0, r = 0; i < fields.length; i += 2, r += 1) {
      [fields[i], fields[i + 1]].forEach((f, j) => {
        if (!f) return;
        const x = LEFT + 10 + j * half;
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text(f[0].toUpperCase(), x, fy);
        doc.font('Helvetica').fontSize(10.5).fillColor(INK)
          .text(dash(f[1]), x, fy + 11, { width: valueW, height: 26, ellipsis: true });
      });
      fy += rowsH[r];
    }
    L.y += blockH + 8;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text('OVERALL PERFORMANCE DELIVERABLES', LEFT, L.y);
    L.y += 11;
    L.paragraph(dash(a.overall_deliverables), { gap: 8 });
  }

  // ── Section 1 ──
  if (has('objectives')) {
    L.heading('Section 1: Performance objectives');
    L.table(
      [
        { label: 'No', width: 0.05, align: 'left' }, { label: 'Performance objectives', width: 0.24 },
        { label: 'Performance deliverable (indicators)', width: 0.22 }, { label: 'Time frame', width: 0.11, align: 'left' },
        { label: 'Performance status', width: 0.14, align: 'left' }, { label: 'Comments', width: 0.24 },
      ],
      a.objectives.map((o, i) => [i + 1, dash(o.objective), dash(o.indicator), dash(o.time_frame), dash(o.performance_status), dash(o.comments)]),
      { empty: 'No objectives recorded.' }
    );
  }

  // ── Section 2: each question gets a full-width bar, then two half-width comments ──
  if (has('questions')) {
    L.heading('Section 2: Objectives and tasks');
    shownQuestions(a).forEach((q, n) => {
      const barText = `${n + 1}. ${q.label} — ${q.prompt}`;
      doc.font('Helvetica-Bold').fontSize(BODY);
      const barH = doc.heightOfString(barText, { width: width - PAD * 2, align: 'justify' }) + PAD * 2;
      // Keep the question with its comments: the bar never ends a page alone.
      doc.font('Helvetica').fontSize(BODY);
      const commentH = Math.max(
        doc.heightOfString(dash(q.staff_comment), { width: half - PAD * 2, align: 'justify' }),
        doc.heightOfString(dash(q.supervisor_comment), { width: half - PAD * 2, align: 'justify' })
      ) + PAD * 2;
      L.ensure(barH + BODY + PAD * 2 + 3 + Math.min(commentH, (L.bottom() - TOP) * 0.35));
      doc.rect(LEFT, L.y, width, barH).fill(HEAD_BG);
      doc.lineWidth(0.5).rect(LEFT, L.y, width, barH).stroke(RULE);
      doc.font('Helvetica-Bold').fontSize(BODY).fillColor(BRAND)
        .text(`${n + 1}. ${q.label} `, LEFT + PAD, L.y + PAD, { width: width - PAD * 2, align: 'justify', continued: true })
        .font('Helvetica').fillColor(INK).text(`— ${q.prompt}`);
      L.y += barH;
      L.table(
        [{ label: 'Staff comment', width: 0.5 }, { label: 'Supervisor’s comment', width: 0.5 }],
        [[dash(q.staff_comment), dash(q.supervisor_comment)]],
        { after: 8 }
      );
    });
  }

  // ── Section 3 ──
  if (has('competencies')) {
    // Keep the heading with the whole scale table (about 200pt), which never splits.
    L.heading('Section 3: Competency ratings', 'Ratings scale used', 210);
    L.table(
      [{ label: 'Rating', width: 0.08, align: 'left' }, { label: 'Level', width: 0.25, align: 'left' }, { label: 'Description', width: 0.67 }],
      scale.map((s) => ({
        cells: [String(s.value), s.label, s.description],
        bold: [0, 1],
        fills: [RATING_COLORS[s.value]],
        colors: ['#ffffff', RATING_COLORS[s.value]],
      })),
      { fontSize: 8, keepTogether: true }
    );
    const ratingCell = (r) => (r ? `${r} - ${ratingLabel(scale, r)}` : 'Not rated');
    L.table(
      [
        { label: 'Competency', width: 0.38 }, { label: 'Reviewee’s rating', width: 0.16, align: 'left' },
        { label: 'Reviewer’s rating', width: 0.16, align: 'left' }, { label: 'Reason for rating / comment', width: 0.30 },
      ],
      shownCompetencies(a).map((c, i) => ({
        cells: [
          c.is_overall ? { title: c.label } : { title: `${i + 1}. ${c.label}`, text: c.description || '' },
          ratingCell(c.reviewee_rating), ratingCell(c.reviewer_rating), dash(c.comment),
        ],
        bold: c.is_overall ? [1, 2] : [],
        fill: c.is_overall ? '#f1f8e9' : null,
        fills: [null, RATING_TINTS[c.reviewee_rating], RATING_TINTS[c.reviewer_rating]],
        colors: [null, RATING_COLORS[c.reviewee_rating] || MUTED, RATING_COLORS[c.reviewer_rating] || MUTED],
      }))
    );
  }

  // ── Annual Training Plan ──
  if (has('training')) {
    L.heading('Annual Training Plan', '(To be completed jointly by staff member and reviewer)', 70);
    L.paragraph(TRAINING_NOTE, { size: 8.5, color: MUTED });
    L.table(
      [
        { label: 'Training needed', width: 0.27 }, { label: 'How it will be met', width: 0.27 },
        { label: 'Timing', width: 0.14, align: 'left' }, { label: 'Benefit to you and the organisation', width: 0.32 },
      ],
      a.training_plan.map((t) => [dash(t.training_needed), dash(t.how_met), dash(t.timing), dash(t.benefit)]),
      { empty: 'No training needs recorded.' }
    );
  }

  // ── Signatures ──
  // An uploaded signature image sits above the line with the typed name under
  // it; without one, the typed name in italics is the signature.
  if (has('signatures')) {
    const sigs = [['Staff member’s signature', signature(a, 'STAFF')], ['Appraiser’s signature', signature(a, 'APPRAISER')]];
    const IMG_H = 46;
    // Both lines at the same height; room for an image only when there is one.
    const lineAt = sigs.some(([, s]) => s && imageBuffer(s.image)) ? 33 + IMG_H : 40;
    L.heading('Signatures', null, lineAt + 36);
    sigs.forEach(([label, s], j) => {
      const x = LEFT + j * half;
      const ly = L.y + lineAt;
      const lineW = half - 30;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text(label.toUpperCase(), x, L.y);
      const img = s && imageBuffer(s.image);
      if (img) {
        try {
          doc.image(img, x, L.y + 14, { fit: [lineW - 10, IMG_H + 14], valign: 'bottom' });
        } catch (err) {
          console.error('Appraisal PDF: signature image skipped:', err.message);
        }
      } else if (s) {
        doc.font('Times-Italic').fontSize(17).fillColor(INK).text(s.signed_name, x, ly - 22, { width: lineW, lineBreak: false });
      }
      doc.moveTo(x, ly).lineTo(x + lineW, ly).lineWidth(0.7).stroke(MUTED);
      doc.font('Helvetica').fontSize(9).fillColor(INK)
        .text(s ? s.signed_name : 'Name: ................................................', x, ly + 5, { width: lineW, lineBreak: false });
      doc.fillColor(MUTED).text(`Date: ${s ? fmtDate(s.signed_date) : '................................'}`, x, ly + 17);
    });
    L.y += lineAt + 36;
  }

  // ── Approval trail (for the file) ──
  if (has('trail')) {
    L.heading('Approval trail');
    L.table(
      [
        { label: 'Action', width: 0.2, align: 'left' }, { label: 'By', width: 0.22, align: 'left' },
        { label: 'Date', width: 0.2, align: 'left' }, { label: 'Comment', width: 0.38 },
      ],
      a.audit.map((e) => [AUDIT_LABELS[e.action] || e.action, dash(e.actor_name), fmtDateTime(e.created_at), dash(e.comment)]),
      { fontSize: 8.5, keepTogether: true }
    );
  }
}

// ── PDF: contents page for a multi-appraisal export ────────────────────────

const INDEX_ROW_H = 18;
const indexRowsOnPage = (doc, first) =>
  Math.floor(((doc.page.height - 55) - TOP - (first ? 120 : 30)) / INDEX_ROW_H);

function pagesForIndex(doc, n) {
  let pages = 1;
  let left = n - indexRowsOnPage(doc, true);
  while (left > 0) { pages += 1; left -= indexRowsOnPage(doc, false); }
  return pages;
}

/** Fill the reserved contents pages, once every appraisal's first page is known. */
function renderIndex(doc, list, scale, startPages, sections) {
  const width = doc.page.width - LEFT * 2;
  const cols = [
    ['Reference', 0.11], ['Staff member', 0.2], ['Department', 0.17], ['Review', 0.15],
    ['Status', 0.12], ['Self', 0.075], ['Reviewer', 0.085], ['Page', 0.09],
  ];
  let page = 0;
  let y = TOP;
  doc.switchToPage(page);
  doc.rect(LEFT, y, width, 60).fill(BRAND);
  doc.fillColor('white').font('Helvetica').fontSize(8)
    .text('ZIMBABWE COUNCIL OF CHURCHES  ·  CONFIDENTIAL', LEFT + 14, y + 10, { characterSpacing: 0.5 });
  doc.font('Helvetica-Bold').fontSize(18).text('Performance Appraisals', LEFT + 14, y + 22);
  doc.font('Helvetica').fontSize(9)
    .text(`${list.length} appraisals · generated ${fmtDateTime(new Date())}`, LEFT + 14, y + 44);
  y += 72;
  const included = SECTION_KEYS.length === sections.size ? 'all sections'
    : ['summary', ...SECTION_KEYS.filter((k) => sections.has(k))].join(', ');
  doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(`Includes: ${included}.`, LEFT, y);
  y += 20;

  const head = () => {
    let x = LEFT;
    doc.rect(LEFT, y, width, INDEX_ROW_H).fill(HEAD_BG);
    cols.forEach(([label, w]) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(BRAND).text(label, x + 4, y + 5, { width: w * width - 8, lineBreak: false });
      x += w * width;
    });
    y += INDEX_ROW_H;
  };
  head();
  list.forEach((a, i) => {
    if (y + INDEX_ROW_H > doc.page.height - 55) { page += 1; doc.switchToPage(page); y = TOP; head(); }
    const shortReview = `${a.review_schedule === 'ANNUAL' ? 'Annual' : a.review_schedule === 'MID_YEAR' ? 'Mid-year' : ''} ${a.review_year || ''}`.trim();
    const cells = [
      reference(a), a.employee_name, a.department_name, shortReview, STATUS_LABELS[a.status] || a.status,
      a.overall_reviewee_rating ? `${a.overall_reviewee_rating} / 5` : '—',
      a.overall_reviewer_rating ? `${a.overall_reviewer_rating} / 5` : '—',
      String(startPages[i] + 1),
    ];
    let x = LEFT;
    if (i % 2) doc.rect(LEFT, y, width, INDEX_ROW_H).fill(PANEL_BG);
    cells.forEach((t, j) => {
      const w = cols[j][1] * width;
      const r = j === 5 ? a.overall_reviewee_rating : j === 6 ? a.overall_reviewer_rating : null;
      doc.font(j === 0 || r ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(r ? RATING_COLORS[r] : INK)
        .text(dash(t), x + 4, y + 5, { width: w - 8, height: 11, ellipsis: true });
      x += w;
    });
    doc.moveTo(LEFT, y + INDEX_ROW_H).lineTo(LEFT + width, y + INDEX_ROW_H).lineWidth(0.3).stroke(RULE);
    y += INDEX_ROW_H;
  });
}

// ── PDF: documents ──────────────────────────────────────────────────────────

/**
 * Several appraisals in one PDF: a contents page (when more than one), then
 * each appraisal from a new page, with its own page numbering in the footer.
 * opts.sections: which parts to include (SECTION_KEYS); default all.
 * Resolves with the bytes.
 */
function buildPdfMany(list, scale, opts = {}) {
  return new Promise((resolve, reject) => {
    const sections = normaliseSections(opts.sections);
    const single = list.length === 1;
    const doc = new PDFDocument({
      margin: 40, size: 'A4', bufferPages: true,
      info: {
        Title: single ? `Performance Appraisal ${reference(list[0])} — ${list[0].employee_name}` : 'Performance Appraisals',
        Author: 'Zimbabwe Council of Churches',
      },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const indexPages = single ? 0 : pagesForIndex(doc, list.length);
      for (let p = 1; p < indexPages; p += 1) doc.addPage();

      const spans = []; // { a, start, end } page indexes per appraisal
      list.forEach((a, i) => {
        if (i > 0 || indexPages) doc.addPage();
        const start = currentPage(doc);
        renderAppraisal(doc, a, scale, sections);
        spans.push({ a, start, end: currentPage(doc) });
      });
      if (indexPages) renderIndex(doc, list, scale, spans.map((s) => s.start), sections);

      // ── Footer on every page ──
      const range = doc.bufferedPageRange();
      const width = doc.page.width - LEFT * 2;
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        // Writing inside the bottom margin would make pdfkit start a new page.
        doc.page.margins.bottom = 0;
        const fy = doc.page.height - 35;
        const span = spans.find((s) => i >= s.start && i <= s.end);
        const leftText = span
          ? `Confidential · ${reference(span.a)} · ${span.a.employee_name} · ${periodText(span.a)}`
          : 'Confidential · Performance Appraisals · contents';
        const pageText = span && !single
          ? `Page ${i - span.start + 1} of ${span.end - span.start + 1} · ${i + 1} / ${range.count}`
          : `Page ${i + 1} of ${range.count}`;
        doc.moveTo(LEFT, fy - 6).lineTo(LEFT + width, fy - 6).lineWidth(0.5).stroke(RULE);
        doc.font('Helvetica').fontSize(7).fillColor(MUTED)
          .text(leftText, LEFT, fy, { width: width * 0.55, lineBreak: false, ellipsis: true });
        doc.text(`Generated ${fmtDateTime(new Date())} · ${pageText}`, LEFT + width * 0.55, fy,
          { width: width * 0.45, align: 'right', lineBreak: false });
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

/** One appraisal as a PDF (the download, and the copy stored when HR files it). */
const buildPdf = (a, scale, opts = {}) => buildPdfMany([a], scale, opts);

// ── Excel ───────────────────────────────────────────────────────────────────

async function buildExcel(a, scale) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ERP Connect — Zimbabwe Council of Churches';
  wb.created = new Date();

  const headStyle = (row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF006064' } };
      c.alignment = { vertical: 'middle', wrapText: true };
    });
  };
  const wrapAll = (ws) => ws.eachRow((r) => r.eachCell((c) => {
    c.alignment = { ...(c.alignment || {}), vertical: 'top', wrapText: true };
    c.border = { top: { style: 'thin', color: { argb: 'FFB0BEC5' } }, bottom: { style: 'thin', color: { argb: 'FFB0BEC5' } },
      left: { style: 'thin', color: { argb: 'FFB0BEC5' } }, right: { style: 'thin', color: { argb: 'FFB0BEC5' } } };
  }));
  const titleRows = (ws, title, span) => {
    ws.mergeCells(1, 1, 1, span);
    ws.getCell(1, 1).value = `Performance Appraisal — ${title}`;
    ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: 'FF006064' } };
    ws.mergeCells(2, 1, 2, span);
    ws.getCell(2, 1).value = `${reference(a)} · ${a.employee_name} · ${a.department_name} · ${periodText(a)} · ${STATUS_LABELS[a.status] || a.status}`;
    ws.getCell(2, 1).font = { italic: true, color: { argb: 'FF555555' } };
    ws.addRow([]);
  };

  // Header block
  const s0 = wb.addWorksheet('Appraisal');
  s0.columns = [{ width: 34 }, { width: 70 }];
  titleRows(s0, 'Details', 2);
  [
    ['Reference', reference(a)], ['Name', a.employee_name], ['Department', a.department_name],
    ['Date of review', fmtDate(a.review_date)], ['Length of time in post', dash(a.length_in_post)],
    ['Supervisor', dash(a.supervisor_name)], ['Position', dash(a.position)],
    ['Performance review schedule', periodText(a)], ['Reporting period', reportingPeriodText(a)],
    ['Staff level', STAFF_LEVEL_LABELS[a.staff_level] || a.staff_level],
    ['Overall performance deliverables', dash(a.overall_deliverables)],
    ['Status', STATUS_LABELS[a.status] || a.status],
    ['Overall rating (reviewee)', ratingText(scale, a.overall_reviewee_rating)],
    ['Overall rating (reviewer)', ratingText(scale, a.overall_reviewer_rating)],
    ['Reviewed by', dash(a.reviewer_name)], ['Submitted', fmtDateTime(a.submitted_at)],
    ['Reviewed', fmtDateTime(a.reviewed_at)], ['Filed', a.filed_at ? `${fmtDateTime(a.filed_at)} by ${dash(a.filed_by_name)}` : '—'],
  ].forEach(([k, v]) => { const r = s0.addRow([k, v]); r.getCell(1).font = { bold: true }; });
  wrapAll(s0);

  // Section 1
  const s1 = wb.addWorksheet('Section 1 Objectives');
  s1.columns = [{ width: 6 }, { width: 40 }, { width: 36 }, { width: 16 }, { width: 20 }, { width: 40 }];
  titleRows(s1, 'Section 1: Performance objectives', 6);
  headStyle(s1.addRow(['No', 'Performance objectives', 'Performance deliverable (indicators)', 'Time frame', 'Performance status', 'Comments']));
  a.objectives.forEach((o, i) => s1.addRow([i + 1, dash(o.objective), dash(o.indicator), dash(o.time_frame), dash(o.performance_status), dash(o.comments)]));
  wrapAll(s1);

  // Section 2
  const s2 = wb.addWorksheet('Section 2 Objectives & tasks');
  s2.columns = [{ width: 26 }, { width: 50 }, { width: 45 }, { width: 45 }];
  titleRows(s2, 'Section 2: Objectives and tasks', 4);
  headStyle(s2.addRow(['Performance criteria', 'Definition/description', 'Staff comment', 'Supervisor’s comment']));
  shownQuestions(a).forEach((q) => {
    const r = s2.addRow([q.label, q.prompt, dash(q.staff_comment), dash(q.supervisor_comment)]);
    r.getCell(1).font = { bold: true };
  });
  wrapAll(s2);

  // Section 3
  const s3 = wb.addWorksheet('Section 3 Ratings');
  s3.columns = [{ width: 30 }, { width: 55 }, { width: 14 }, { width: 14 }, { width: 45 }];
  titleRows(s3, 'Section 3: Ratings', 5);
  headStyle(s3.addRow(['Competency', 'Definition', 'Reviewee’s Rating', 'Reviewer’s Rating', 'Reason for rating / comment']));
  shownCompetencies(a).forEach((c) => {
    const r = s3.addRow([c.label, c.description || '', c.reviewee_rating || '', c.reviewer_rating || '', dash(c.comment)]);
    r.getCell(1).font = { bold: true };
    if (c.is_overall) r.eachCell((cell) => { cell.font = { bold: true }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F8E9' } }; });
    [3, 4].forEach((i) => { r.getCell(i).alignment = { horizontal: 'center' }; });
  });
  wrapAll(s3);
  s3.addRow([]);
  const legendHead = s3.addRow(['Ratings scale used']);
  legendHead.getCell(1).font = { bold: true, color: { argb: 'FF006064' } };
  scale.forEach((s) => s3.addRow([`${s.value}. ${s.label}`, s.description]));

  // Training plan
  const s4 = wb.addWorksheet('Annual Training Plan');
  s4.columns = [{ width: 36 }, { width: 36 }, { width: 16 }, { width: 44 }];
  titleRows(s4, 'Annual Training Plan', 4);
  headStyle(s4.addRow(['Training needed', 'How it will be met', 'Timing', 'Benefit to you and the organisation']));
  a.training_plan.forEach((t) => s4.addRow([dash(t.training_needed), dash(t.how_met), dash(t.timing), dash(t.benefit)]));
  wrapAll(s4);

  // Signatures and trail
  const s5 = wb.addWorksheet('Signatures & trail');
  s5.columns = [{ width: 26 }, { width: 30 }, { width: 22 }, { width: 50 }];
  titleRows(s5, 'Signatures and approval trail', 4);
  headStyle(s5.addRow(['Signature', 'Name', 'Date', '']));
  [['Staff member', signature(a, 'STAFF')], ['Appraiser', signature(a, 'APPRAISER')]].forEach(([label, s]) =>
    s5.addRow([label, s ? s.signed_name : '—', s ? fmtDate(s.signed_date) : '—',
      s ? (s.image ? 'Signed with signature image (see PDF)' : 'Typed name') : '']));
  s5.addRow([]);
  headStyle(s5.addRow(['Action', 'By', 'Date', 'Comment']));
  a.audit.forEach((e) => s5.addRow([AUDIT_LABELS[e.action] || e.action, dash(e.actor_name), fmtDateTime(e.created_at), dash(e.comment)]));
  wrapAll(s5);

  return wb.xlsx.writeBuffer();
}


/**
 * Many appraisals in one workbook, for HR analysis: a Summary sheet (a row per
 * appraisal), then — as chosen in `sections` — Ratings (a row per appraisal,
 * a pair of columns per competency), Objectives, Objectives & tasks answers,
 * Training plan and Approval trail (a row per item, tagged with the reference).
 */
async function buildExcelMany(list, scale, opts = {}) {
  const sections = normaliseSections(opts.sections);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ERP Connect — Zimbabwe Council of Churches';
  wb.created = new Date();

  const BORDER = { style: 'thin', color: { argb: 'FFB0BEC5' } };
  const sheet = (name, columns) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = columns.map(([header, width]) => ({ header, width }));
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF006064' } };
      c.alignment = { vertical: 'middle', wrapText: true };
    });
    head.height = 30;
    return ws;
  };
  const finish = (ws) => {
    ws.eachRow((r, n) => {
      if (n === 1) return;
      r.eachCell({ includeEmpty: true }, (c) => {
        c.alignment = { ...(c.alignment || {}), vertical: 'top', wrapText: true };
        c.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
      });
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
  };
  const tint = (cell, r) => {
    if (!r) return;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${RATING_TINTS[r].slice(1)}` } };
    cell.font = { bold: true, color: { argb: `FF${RATING_COLORS[r].slice(1)}` } };
    cell.alignment = { horizontal: 'center' };
  };
  const base = (a) => [reference(a), a.employee_name];

  // Summary
  const s0 = sheet('Summary', [
    ['Reference', 13], ['Staff member', 24], ['Department', 22], ['Position', 24], ['Staff level', 16],
    ['Review', 22], ['Reporting period', 26], ['Status', 16], ['Supervisor', 22], ['Reviewed by', 22],
    ['Overall self rating', 12], ['Overall reviewer rating', 12], ['Overall comment', 40],
    ['Submitted', 18], ['Reviewed', 18], ['Filed', 18], ['Staff signed', 14], ['Appraiser signed', 14],
  ]);
  list.forEach((a) => {
    const st = signature(a, 'STAFF');
    const ap = signature(a, 'APPRAISER');
    const r = s0.addRow([
      ...base(a), a.department_name, dash(a.position), STAFF_LEVEL_LABELS[a.staff_level] || a.staff_level,
      periodText(a), reportingPeriodText(a), STATUS_LABELS[a.status] || a.status, dash(a.supervisor_name),
      dash(a.reviewer_name), a.overall_reviewee_rating || '', a.overall_reviewer_rating || '', dash(a.overall_comment),
      a.submitted_at ? fmtDateTime(a.submitted_at) : '—', a.reviewed_at ? fmtDateTime(a.reviewed_at) : '—',
      a.filed_at ? fmtDateTime(a.filed_at) : '—',
      st ? fmtDate(st.signed_date) : '—', ap ? fmtDate(ap.signed_date) : '—',
    ]);
    tint(r.getCell(11), a.overall_reviewee_rating);
    tint(r.getCell(12), a.overall_reviewer_rating);
  });
  finish(s0);

  // Ratings matrix: competencies as columns, in template order.
  if (sections.has('competencies')) {
    const keys = [];
    const labels = new Map();
    list.forEach((a) => a.competencies.forEach((c) => {
      if (!labels.has(c.competency_key)) { keys.push(c.competency_key); labels.set(c.competency_key, c.label); }
    }));
    const s1 = sheet('Ratings', [
      ['Reference', 13], ['Staff member', 24],
      ...keys.flatMap((k) => [[`${labels.get(k)} (self)`, 14], [`${labels.get(k)} (reviewer)`, 14]]),
    ]);
    list.forEach((a) => {
      const byKey = new Map(a.competencies.map((c) => [c.competency_key, c]));
      const row = s1.addRow([...base(a), ...keys.flatMap((k) => {
        const c = byKey.get(k);
        if (!c || !c.applies) return ['n/a', 'n/a'];
        return [c.reviewee_rating || '', c.reviewer_rating || ''];
      })]);
      keys.forEach((k, i) => {
        const c = byKey.get(k);
        if (c && c.applies) { tint(row.getCell(3 + i * 2), c.reviewee_rating); tint(row.getCell(4 + i * 2), c.reviewer_rating); }
      });
    });
    finish(s1);
    s1.addRow([]);
    s1.addRow(['Ratings scale']).getCell(1).font = { bold: true, color: { argb: 'FF006064' } };
    scale.forEach((s) => s1.addRow([`${s.value}`, s.label]));
  }

  if (sections.has('objectives')) {
    const s2 = sheet('Objectives', [
      ['Reference', 13], ['Staff member', 24], ['No', 6], ['Performance objective', 40],
      ['Performance deliverable (indicators)', 36], ['Time frame', 16], ['Performance status', 20], ['Comments', 40],
    ]);
    list.forEach((a) => a.objectives.forEach((o, i) => s2.addRow([
      ...base(a), i + 1, dash(o.objective), dash(o.indicator), dash(o.time_frame), dash(o.performance_status), dash(o.comments),
    ])));
    finish(s2);
  }

  if (sections.has('questions')) {
    const s3 = sheet('Objectives & tasks', [
      ['Reference', 13], ['Staff member', 24], ['Question', 28], ['Staff comment', 50], ['Supervisor’s comment', 50],
    ]);
    list.forEach((a) => shownQuestions(a).forEach((q) => s3.addRow([
      ...base(a), q.label, dash(q.staff_comment), dash(q.supervisor_comment),
    ])));
    finish(s3);
  }

  if (sections.has('training')) {
    const s4 = sheet('Training plan', [
      ['Reference', 13], ['Staff member', 24], ['Department', 22], ['Training needed', 36], ['How it will be met', 36],
      ['Timing', 16], ['Benefit to you and the organisation', 40],
    ]);
    list.forEach((a) => a.training_plan.forEach((t) => s4.addRow([
      ...base(a), a.department_name, dash(t.training_needed), dash(t.how_met), dash(t.timing), dash(t.benefit),
    ])));
    finish(s4);
  }

  if (sections.has('trail')) {
    const s5 = sheet('Approval trail', [
      ['Reference', 13], ['Staff member', 24], ['Action', 20], ['By', 24], ['Date', 20], ['Comment', 50],
    ]);
    list.forEach((a) => a.audit.forEach((e) => s5.addRow([
      ...base(a), AUDIT_LABELS[e.action] || e.action, dash(e.actor_name), fmtDateTime(e.created_at), dash(e.comment),
    ])));
    finish(s5);
  }

  return wb.xlsx.writeBuffer();
}

module.exports = { buildPdf, buildPdfMany, buildExcel, buildExcelMany, fileBase, reference, SECTION_KEYS };
