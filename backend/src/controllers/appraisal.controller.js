/**
 * Performance Appraisal Controller (HR)
 *
 * Thin HTTP layer over appraisal.service. Route-level permissions
 * (requirePermission in routes/index.js) open the door; the service re-checks
 * ownership, review routing and the HR Office against the appraisal itself.
 */

const fs = require('fs');
const path = require('path');
const appraisalService = require('../services/appraisal.service');
const appraisalExport = require('../services/appraisalExport.service');
const { dirFor, resolveStoredPath } = require('../config/uploads');
const { AppraisalError } = appraisalService;

/** Load what the caller may see, plus the rating scale, for an export. */
const loadForExport = async (req) => {
  const a = await appraisalService.get(idOf(req), req.user); // checks access
  return { a, scale: appraisalService.RATING_SCALE };
};

const sendFile = (res, buffer, fileName, contentType) => {
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', buffer.length);
  res.end(buffer);
};

const sendError = (res, error, fallback) => {
  if (error instanceof AppraisalError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  if (error && error.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
    return res.status(400).json({ success: false, error: 'A rating is out of range (1 to 5)' });
  }
  if (error && error.code === 'ER_DATA_TOO_LONG') {
    return res.status(400).json({ success: false, error: 'A value is too long' });
  }
  console.error(`Appraisal error (${fallback}):`, error);
  return res.status(500).json({ success: false, error: fallback });
};

const handle = (fallback, fn, status = 200) => async (req, res) => {
  try {
    res.status(status).json({ success: true, data: await fn(req) });
  } catch (error) {
    sendError(res, error, fallback);
  }
};

const idOf = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppraisalError(400, 'Invalid appraisal id');
  return id;
};

class AppraisalController {
  constructor() {
    this.getContext = handle('Failed to load appraisal context', async (req) => appraisalService.getContext(req.user));
    this.getTemplate = handle('Failed to load the appraisal template', async () => appraisalService.getTemplate());
    this.list = handle('Failed to load appraisals', async (req) => appraisalService.list(req.query, req.user));
    this.create = handle('Failed to start the appraisal', async (req) => appraisalService.create(req.body || {}, req.user), 201);
    this.get = handle('Failed to load the appraisal', async (req) => appraisalService.get(idOf(req), req.user));
    this.update = handle('Failed to save the appraisal', async (req) => appraisalService.update(idOf(req), req.body || {}, req.user));
    this.remove = handle('Failed to delete the appraisal', async (req) => appraisalService.remove(idOf(req), req.user));
    this.submit = handle('Failed to submit the appraisal', async (req) => appraisalService.submit(idOf(req), req.user, req.body || {}));
    this.saveReview = handle('Failed to save the review', async (req) => appraisalService.saveReview(idOf(req), req.body || {}, req.user));
    this.approve = handle('Failed to approve the appraisal', async (req) => appraisalService.decide(idOf(req), 'approve', req.body || {}, req.user));
    this.returnToStaff = handle('Failed to return the appraisal', async (req) => appraisalService.decide(idOf(req), 'return', req.body || {}, req.user));
    this.reject = handle('Failed to reject the appraisal', async (req) => appraisalService.decide(idOf(req), 'reject', req.body || {}, req.user));
    /**
     * HR Office files it: mark FILED, then generate the PDF from the filed
     * record and store it under uploads/appraisals. If storing fails the
     * appraisal is still filed — the PDF endpoint regenerates it on demand.
     */
    this.file = handle('Failed to file the appraisal', async (req) => {
      const id = idOf(req);
      const filed = await appraisalService.file(id, req.user, { comment: (req.body || {}).comment });
      try {
        const pdf = await appraisalExport.buildPdf(filed, appraisalService.RATING_SCALE);
        const dir = dirFor('APPRAISAL');
        fs.mkdirSync(dir, { recursive: true });
        const target = path.join(dir, `${appraisalExport.fileBase(filed)}-${Date.now()}.pdf`);
        fs.writeFileSync(target, pdf);
        await appraisalService.setFiledDocument(id, target);
        return appraisalService.get(id, req.user);
      } catch (err) {
        console.error('Appraisal filed but its PDF could not be stored:', err);
        return filed;
      }
    });

    /** PDF: the stored filed copy when there is one, otherwise generated now. */
    this.downloadPdf = async (req, res) => {
      try {
        const { a, scale } = await loadForExport(req);
        const name = `${appraisalExport.fileBase(a)}.pdf`;
        const stored = a.status === 'FILED' ? resolveStoredPath(a.filed_document_path) : null;
        if (stored && fs.existsSync(stored)) {
          return sendFile(res, fs.readFileSync(stored), name, 'application/pdf');
        }
        return sendFile(res, await appraisalExport.buildPdf(a, scale), name, 'application/pdf');
      } catch (error) {
        return sendError(res, error, 'Failed to generate the appraisal PDF');
      }
    };

    this.downloadExcel = async (req, res) => {
      try {
        const { a, scale } = await loadForExport(req);
        const buffer = Buffer.from(await appraisalExport.buildExcel(a, scale));
        return sendFile(res, buffer, `${appraisalExport.fileBase(a)}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (error) {
        return sendError(res, error, 'Failed to generate the appraisal Excel file');
      }
    };
    /**
     * Bulk export: body { ids: [...], format: 'pdf' | 'excel', sections: [...] }.
     * Every id is loaded through get(), which checks the caller may see it;
     * one they may not makes the whole export fail, naming the reference.
     * PDF: one file, a contents page then each appraisal (generated fresh).
     * Excel: one workbook, a row per appraisal / item.
     */
    this.exportMany = async (req, res) => {
      try {
        const body = req.body || {};
        const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(Number))]
          .filter((n) => Number.isInteger(n) && n > 0);
        if (!ids.length) throw new AppraisalError(400, 'Choose at least one appraisal to export');
        if (ids.length > 300) throw new AppraisalError(400, 'Export at most 300 appraisals at a time');
        const format = body.format === 'excel' ? 'excel' : 'pdf';
        const sections = Array.isArray(body.sections) ? body.sections.map(String) : undefined;
        if (sections && !sections.some((s) => appraisalExport.SECTION_KEYS.includes(s))) {
          throw new AppraisalError(400, 'Choose at least one section to include');
        }

        const list = [];
        for (const id of ids) {
          try {
            list.push(await appraisalService.get(id, req.user));
          } catch (err) {
            if (err instanceof AppraisalError && err.status === 403) {
              throw new AppraisalError(403, `You do not have access to APR-${String(id).padStart(5, '0')}`);
            }
            throw err;
          }
        }
        const stamp = new Date().toISOString().slice(0, 10);
        if (format === 'excel') {
          const buffer = Buffer.from(await appraisalExport.buildExcelMany(list, appraisalService.RATING_SCALE, { sections }));
          return sendFile(res, buffer, `appraisals-${stamp}.xlsx`,
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        }
        const pdf = await appraisalExport.buildPdfMany(list, appraisalService.RATING_SCALE, { sections });
        return sendFile(res, pdf, list.length === 1 ? `${appraisalExport.fileBase(list[0])}.pdf` : `appraisals-${stamp}.pdf`,
          'application/pdf');
      } catch (error) {
        return sendError(res, error, 'Failed to export the appraisals');
      }
    };

    // My saved signature image (reused when signing appraisals).
    this.getMySignature = handle('Failed to load your signature', async (req) => appraisalService.getMySignature(req.user));
    this.saveMySignature = handle('Failed to save your signature', async (req) => appraisalService.saveMySignature(req.user, req.file));
    this.deleteMySignature = handle('Failed to remove your signature', async (req) => appraisalService.deleteMySignature(req.user));

    this.getAudit = handle('Failed to load the appraisal trail', async (req) => appraisalService.getAudit(idOf(req), req.user));
  }
}

module.exports = new AppraisalController();
