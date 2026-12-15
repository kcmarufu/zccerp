/**
 * Performance Appraisal Service
 * API calls for HR performance appraisals (/api/hr/appraisals/...).
 *
 * The API is the authority on who may do what: every appraisal comes back with
 * `permissions` (can_edit, can_submit, can_review, can_file) for deciding what
 * to render.
 */
import api from './api';
import {
  Appraisal,
  AppraisalContext,
  AppraisalCreatePayload,
  AppraisalSummary,
  AppraisalTemplate,
  AppraisalAuditEntry,
  AppraisalOwnerPayload,
  AppraisalReviewPayload,
  AppraisalListView,
  AppraisalStatus,
  MySignature,
} from '../types';

export interface AppraisalListFilters {
  view?: AppraisalListView;
  status?: AppraisalStatus;
  /** HR Office views (filing / all) only. */
  department_id?: number;
}

/** Whether I may start an appraisal, and the periods to choose from. */
export const getAppraisalContext = async (): Promise<AppraisalContext> => {
  const res = await api.get('/hr/appraisals/context');
  return res.data.data;
};

/** Template wording, the 1-5 scale and staff levels, for building the form. */
export const getAppraisalTemplate = async (): Promise<AppraisalTemplate> => {
  const res = await api.get('/hr/appraisals/template');
  return res.data.data;
};

/** mine (default) | queue (waiting on me) | reviewed | filing / all (HR Office). */
export const listAppraisals = async (filters: AppraisalListFilters = {}): Promise<AppraisalSummary[]> => {
  const res = await api.get('/hr/appraisals', { params: filters });
  return res.data.data;
};

/** Start my appraisal for a period, pre-filled from my records and the template. */
export const createAppraisal = async (data: AppraisalCreatePayload): Promise<Appraisal> => {
  const res = await api.post('/hr/appraisals', data);
  return res.data.data;
};

export const getAppraisal = async (id: number): Promise<Appraisal> => {
  const res = await api.get(`/hr/appraisals/${id}`);
  return res.data.data;
};

export const getAppraisalAudit = async (id: number): Promise<AppraisalAuditEntry[]> => {
  const res = await api.get(`/hr/appraisals/${id}/audit`);
  return res.data.data;
};

/** Save my draft (DRAFT / RETURNED). */
export const updateAppraisal = async (id: number, data: AppraisalOwnerPayload): Promise<Appraisal> => {
  const res = await api.put(`/hr/appraisals/${id}`, data);
  return res.data.data;
};

/** Delete my draft (never submitted). */
export const deleteAppraisal = async (id: number): Promise<void> => {
  await api.delete(`/hr/appraisals/${id}`);
};

/** Submit to my reviewer; signs as the staff member, with my saved signature image if asked. */
export const submitAppraisal = async (id: number, signedName?: string, useSignature = false): Promise<Appraisal> => {
  const res = await api.post(`/hr/appraisals/${id}/submit`, {
    ...(signedName ? { signed_name: signedName } : {}),
    use_signature: useSignature,
  });
  return res.data.data;
};

// ── My saved signature image ────────────────────────────────────────────────

export const getMySignature = async (): Promise<MySignature> => {
  const res = await api.get('/hr/appraisals/my-signature');
  return res.data.data;
};

/** Upload (or replace) my signature image: PNG or JPEG, up to 1 MB. */
export const uploadMySignature = async (file: File): Promise<MySignature> => {
  const form = new FormData();
  form.append('file', file);
  const res = await api.post('/hr/appraisals/my-signature', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  return res.data.data;
};

export const deleteMySignature = async (): Promise<MySignature> => {
  const res = await api.delete('/hr/appraisals/my-signature');
  return res.data.data;
};

/** Reviewer: save ratings and comments without deciding (claims the appraisal). */
export const saveAppraisalReview = async (id: number, data: AppraisalReviewPayload): Promise<Appraisal> => {
  const res = await api.put(`/hr/appraisals/${id}/review`, data);
  return res.data.data;
};

/** Reviewer: approve (signs as appraiser). Any ratings/comments sent are saved first. */
export const approveAppraisal = async (id: number, data: AppraisalReviewPayload = {}): Promise<Appraisal> => {
  const res = await api.post(`/hr/appraisals/${id}/approve`, data);
  return res.data.data;
};

/** Reviewer: send back to the staff member for changes (comment required). */
export const returnAppraisal = async (id: number, data: AppraisalReviewPayload): Promise<Appraisal> => {
  const res = await api.post(`/hr/appraisals/${id}/return`, data);
  return res.data.data;
};

/** Reviewer: reject (reason required). Final. */
export const rejectAppraisal = async (id: number, data: AppraisalReviewPayload): Promise<Appraisal> => {
  const res = await api.post(`/hr/appraisals/${id}/reject`, data);
  return res.data.data;
};

/** HR Office: mark an APPROVED appraisal as FILED. */
export const fileAppraisal = async (id: number, comment?: string): Promise<Appraisal> => {
  const res = await api.post(`/hr/appraisals/${id}/file`, comment ? { comment } : {});
  return res.data.data;
};

/** The API's own message when it gave one (it explains refusals in plain words). */
export const appraisalErrorMessage = (err: any, fallback = 'Something went wrong'): string =>
  err?.response?.data?.error || err?.message || fallback;

// ── Exports (laid out like the ZCC template) ────────────────────────────────

/**
 * Fetch a file and save it. With responseType 'blob' the API's JSON errors
 * arrive as blobs too, so unwrap them into a readable Error.
 */
const downloadFile = async (url: string, fallbackName: string, body?: unknown): Promise<void> => {
  let res;
  try {
    res = body === undefined
      ? await api.get(url, { responseType: 'blob' })
      : await api.post(url, body, { responseType: 'blob' });
  } catch (err: any) {
    const data = err?.response?.data;
    if (data instanceof Blob) {
      let msg = 'Download failed';
      try { msg = JSON.parse(await data.text())?.error || msg; } catch { /* not JSON */ }
      throw new Error(msg);
    }
    throw err;
  }
  const disposition = (res.headers['content-disposition'] as string | undefined) || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName = match ? match[1] : fallbackName;
  const contentType = (res.headers['content-type'] as string | undefined) || 'application/octet-stream';
  const objectUrl = window.URL.createObjectURL(new Blob([res.data], { type: contentType }));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
};

/** The appraisal as a PDF (the stored filed copy once HR has filed it). */
export const downloadAppraisalPdf = async (id: number): Promise<void> =>
  downloadFile(`/hr/appraisals/${id}/pdf`, `appraisal-${id}.pdf`);

/** Parts of an appraisal an export may include (the summary is always included). */
export type AppraisalExportSection =
  'details' | 'objectives' | 'questions' | 'competencies' | 'training' | 'signatures' | 'trail';

/**
 * Several appraisals in one file: a PDF (contents page, then each appraisal)
 * or an Excel workbook (a row per appraisal / item). The API checks each one.
 */
export const exportAppraisals = async (
  ids: number[], format: 'pdf' | 'excel', sections: AppraisalExportSection[]
): Promise<void> =>
  downloadFile('/hr/appraisals/export', `appraisals.${format === 'excel' ? 'xlsx' : 'pdf'}`, { ids, format, sections });

/** The appraisal as an Excel workbook, one sheet per section. */
export const downloadAppraisalExcel = async (id: number): Promise<void> =>
  downloadFile(`/hr/appraisals/${id}/excel`, `appraisal-${id}.xlsx`);
