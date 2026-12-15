/**
 * Performance Appraisal form — the ZCC template on screen.
 *
 * The staff member fills it in (DRAFT / RETURNED), saves as they go, and
 * submits it to their reviewer, which signs it as theirs. Once submitted it is
 * read-only to them.
 *
 * The reviewer (SUBMITTED / UNDER_REVIEW, when the API routes it to them) adds
 * their ratings, the supervisor's comments, objective status and the training
 * plan, then approves (signing as appraiser), returns it for changes, or
 * rejects it. Saving or deciding takes the appraisal; merely opening it does not.
 * The HR Office files an approved appraisal (the server stores its PDF). Anyone
 * who may open it can download it as PDF or Excel, laid out like the template.
 * The API decides who may do what — this page follows the `permissions` it returns.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Chip, Stack, Alert, CircularProgress, Dialog, DialogTitle,
  DialogContent, DialogActions, TextField, Collapse, IconButton, Tooltip, Grid,
} from '@mui/material';
import {
  ArrowBack as BackIcon, Save as SaveIcon, Send as SendIcon, Delete as DeleteIcon,
  ExpandMore as ExpandIcon, ExpandLess as CollapseIcon,
  CheckCircle as ApproveIcon, Undo as ReturnIcon, Cancel as RejectIcon,
  PictureAsPdf as PdfIcon, TableChart as ExcelIcon, Inventory2 as FileIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import {
  getAppraisal, getAppraisalTemplate, updateAppraisal, submitAppraisal, deleteAppraisal, appraisalErrorMessage,
  saveAppraisalReview, approveAppraisal, returnAppraisal, rejectAppraisal,
  fileAppraisal, downloadAppraisalPdf, downloadAppraisalExcel,
} from '../../services/appraisalService';
import { Appraisal, AppraisalOwnerPayload, AppraisalReviewPayload, AppraisalRatingScaleItem } from '../../types';
import { formatDateTime } from '../../utils/datetime';
import {
  HeaderSection, ObjectivesSection, QuestionsSection, CompetenciesSection, TrainingSection,
  SignaturesSection, TrailSection, appraisalTodo, ApprovalProgress, SectionNav,
} from '../../components/hr/appraisal/AppraisalSections';
import { STATUS_COLORS, STATUS_LABELS, TRACK_LABELS, TEMPLATE_INTRODUCTION } from '../../components/hr/appraisal/appraisalShared';
import SignatureChooser from '../../components/hr/appraisal/SignatureChooser';

/** Label above value, for the summary panel. */
const SummaryItem: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Box>
    <Typography variant="body2" color="text.secondary">{label}</Typography>
    <Typography variant="body1">{children}</Typography>
  </Box>
);

/** What the staff member may change, from the local form. */
const ownerPayload = (f: Appraisal): AppraisalOwnerPayload => ({
  review_date: f.review_date ? String(f.review_date).slice(0, 10) : null,
  length_in_post: f.length_in_post,
  supervisor_name: f.supervisor_name,
  position: f.position,
  period_start: f.period_start ? String(f.period_start).slice(0, 10) : null,
  period_end: f.period_end ? String(f.period_end).slice(0, 10) : null,
  overall_deliverables: f.overall_deliverables,
  staff_level: f.staff_level,
  objectives: f.objectives,
  questions: f.questions.map((q) => ({ question_key: q.question_key, staff_comment: q.staff_comment })),
  competencies: f.competencies.map((c) => ({
    competency_key: c.competency_key, reviewee_rating: c.reviewee_rating, comment: c.comment,
  })),
  training_plan: f.training_plan,
});

/** What the reviewer may change, from the local form. */
const reviewPayload = (f: Appraisal): AppraisalReviewPayload => ({
  objectives: f.objectives
    .filter((o) => o.id)
    .map((o) => ({ id: o.id as number, performance_status: o.performance_status, comments: o.comments })),
  questions: f.questions.map((q) => ({ question_key: q.question_key, supervisor_comment: q.supervisor_comment })),
  competencies: f.competencies.map((c) => ({
    competency_key: c.competency_key, reviewer_rating: c.reviewer_rating, comment: c.comment,
  })),
  training_plan: f.training_plan,
});

type Decision = 'approve' | 'return' | 'reject';

const DECISION_TEXT: Record<Decision, { title: string; button: string; commentLabel: string; required: boolean }> = {
  approve: {
    title: 'Approve this appraisal',
    button: 'Sign and approve',
    commentLabel: 'Comment (optional)',
    required: false,
  },
  return: {
    title: 'Return for changes',
    button: 'Return to staff member',
    commentLabel: 'What needs changing? (required)',
    required: true,
  },
  reject: {
    title: 'Reject this appraisal',
    button: 'Reject',
    commentLabel: 'Reason for rejecting (required)',
    required: true,
  },
};

const AppraisalFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const appraisalId = Number(id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const from = searchParams.get('from'); // the list tab we came from
  const listPath = `/hr/performance${from ? `?tab=${from}` : ''}`;

  const [appraisal, setAppraisal] = useState<Appraisal | null>(null);
  const [form, setForm] = useState<Appraisal | null>(null);
  const [scale, setScale] = useState<AppraisalRatingScaleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [signedName, setSignedName] = useState('');
  const [useSignature, setUseSignature] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [decisionComment, setDecisionComment] = useState('');
  const [appraiserName, setAppraiserName] = useState('');
  const [fileOpen, setFileOpen] = useState(false);
  const [fileComment, setFileComment] = useState('');
  const [downloading, setDownloading] = useState<'pdf' | 'excel' | null>(null);

  const accept = (a: Appraisal) => {
    setAppraisal(a);
    setForm(a);
    setDirty(false);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, t] = await Promise.all([getAppraisal(appraisalId), getAppraisalTemplate()]);
      accept(a);
      setScale(t.rating_scale);
    } catch (err) {
      setError(appraisalErrorMessage(err, 'Could not load this appraisal'));
    } finally {
      setLoading(false);
    }
  }, [appraisalId]);

  useEffect(() => { load(); }, [load]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const patch = useCallback((fn: (d: Appraisal) => Appraisal) => {
    setForm((d) => (d ? fn(d) : d));
    setDirty(true);
  }, []);

  const perms = appraisal?.permissions;
  const ownerEdit = Boolean(perms?.can_edit);
  const reviewEdit = Boolean(perms?.can_review);
  const editMode: 'owner' | 'reviewer' | null = ownerEdit ? 'owner' : reviewEdit ? 'reviewer' : null;
  const todo = useMemo(() => (form ? appraisalTodo(form, editMode) : []), [form, editMode]);
  const todoText = todo.length ? `Still to fill in: ${todo.join(', ')}` : 'Everything is filled in';

  /** The latest reviewer comment that sent it back or rejected it. */
  const lastDecision = useMemo(() => {
    if (!appraisal) return null;
    const wanted = appraisal.status === 'RETURNED' ? 'RETURNED' : appraisal.status === 'REJECTED' ? 'REJECTED' : null;
    if (!wanted) return null;
    return [...appraisal.audit].reverse().find((e) => e.action === wanted) || null;
  }, [appraisal]);

  const save = async (quiet = false): Promise<boolean> => {
    if (!form) return false;
    setSaving(true);
    try {
      accept(await updateAppraisal(form.id, ownerPayload(form)));
      if (!quiet) toast.success('Draft saved');
      return true;
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not save the appraisal'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openSubmit = () => {
    setSignedName(appraisal?.employee_name || '');
    setSubmitOpen(true);
  };

  const submit = async () => {
    if (!form) return;
    if (dirty && !(await save(true))) return;
    setSaving(true);
    try {
      accept(await submitAppraisal(form.id, signedName.trim() || undefined, useSignature));
      setSubmitOpen(false);
      toast.success('Appraisal submitted to your reviewer');
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not submit the appraisal'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!appraisal) return;
    setSaving(true);
    try {
      await deleteAppraisal(appraisal.id);
      setDirty(false);
      toast.success('Draft deleted');
      navigate('/hr/performance');
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not delete the draft'));
    } finally {
      setSaving(false);
      setDeleteOpen(false);
    }
  };

  const back = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) return;
    navigate(listPath);
  };

  // ── Exports and filing ──
  const download = async (kind: 'pdf' | 'excel') => {
    if (!appraisal) return;
    if (dirty) toast.info('Unsaved changes are not in the download — save first to include them.');
    setDownloading(kind);
    try {
      await (kind === 'pdf' ? downloadAppraisalPdf(appraisal.id) : downloadAppraisalExcel(appraisal.id));
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not download the appraisal'));
    } finally {
      setDownloading(null);
    }
  };

  const file = async () => {
    if (!appraisal) return;
    setSaving(true);
    try {
      accept(await fileAppraisal(appraisal.id, fileComment.trim() || undefined));
      setFileOpen(false);
      toast.success('Appraisal filed. Its PDF is stored with the record.');
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not file the appraisal'));
    } finally {
      setSaving(false);
    }
  };

  // ── Reviewer ──
  const saveReview = async () => {
    if (!form) return;
    setSaving(true);
    try {
      accept(await saveAppraisalReview(form.id, reviewPayload(form)));
      toast.success('Review saved');
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not save the review'));
    } finally {
      setSaving(false);
    }
  };

  const openDecision = (d: Decision) => {
    setDecision(d);
    setDecisionComment('');
    setAppraiserName('');
  };

  const decide = async () => {
    if (!form || !decision) return;
    const body: AppraisalReviewPayload = { ...reviewPayload(form), comment: decisionComment.trim() || undefined };
    if (decision === 'approve' && appraiserName.trim()) body.signed_name = appraiserName.trim();
    if (decision === 'approve') body.use_signature = useSignature;
    setSaving(true);
    try {
      const fn = decision === 'approve' ? approveAppraisal : decision === 'return' ? returnAppraisal : rejectAppraisal;
      accept(await fn(form.id, body));
      toast.success(decision === 'approve' ? 'Appraisal approved — it now goes to HR for filing'
        : decision === 'return' ? 'Returned to the staff member' : 'Appraisal rejected');
      setDecision(null);
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not record your decision'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Box p={6} display="flex" justifyContent="center"><CircularProgress /></Box>;
  }
  if (error || !appraisal || !form) {
    return (
      <Box>
        <Button startIcon={<BackIcon />} onClick={() => navigate(listPath)} sx={{ mb: 2 }}>Back</Button>
        <Alert severity="error">{error || 'Appraisal not found'}</Alert>
      </Box>
    );
  }

  return (
    <Box pb={ownerEdit || reviewEdit ? 10 : 0}>
      {/* ── Header (as on the float request page) ── */}
      <Box display="flex" alignItems="center" gap={2} flexWrap="wrap">
        <Tooltip title={from === 'queue' ? 'Back to Waiting for my review' : from === 'reviewed' ? 'Back to Reviewed by me'
          : from === 'filing' ? 'Back to HR filing' : 'Back to Performance Appraisals'}>
          <IconButton onClick={back}><BackIcon /></IconButton>
        </Tooltip>
        <Typography variant="h5" sx={{ flex: 1 }}>
          Performance Appraisal — APR-{String(appraisal.id).padStart(5, '0')}
        </Typography>
        <Chip label={STATUS_LABELS[appraisal.status]} color={STATUS_COLORS[appraisal.status]} size="medium" />
        {perms?.can_file && (
          <Button variant="contained" color="secondary" startIcon={<FileIcon />} disabled={saving}
            onClick={() => { setFileComment(''); setFileOpen(true); }}>
            File
          </Button>
        )}
        <Tooltip title="Download PDF">
          <span>
            <IconButton color="error" disabled={Boolean(downloading)} onClick={() => download('pdf')}>
              {downloading === 'pdf' ? <CircularProgress size={20} /> : <PdfIcon />}
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="Export to Excel">
          <span>
            <IconButton color="success" disabled={Boolean(downloading)} onClick={() => download('excel')}>
              {downloading === 'excel' ? <CircularProgress size={20} /> : <ExcelIcon />}
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      {/* ── Summary (who, which review, where it is) ── */}
      <Paper elevation={2} sx={{ p: 2, mb: 3, mt: 2 }}>
        <Grid container spacing={2}>
          <Grid item xs={6} md={3}><SummaryItem label="Staff member">{appraisal.employee_name}</SummaryItem></Grid>
          <Grid item xs={6} md={3}><SummaryItem label="Department">{appraisal.department_name}</SummaryItem></Grid>
          <Grid item xs={6} md={3}>
            <SummaryItem label="Review">
              {appraisal.review_schedule_label || '—'}{appraisal.review_year ? ` ${appraisal.review_year}` : ''}
            </SummaryItem>
          </Grid>
          <Grid item xs={6} md={3}>
            <SummaryItem label="Reviewed by">
              {appraisal.reviewer_name || {
                GS: 'General Secretary', HOD: 'Head of Department', DEPARTMENT: 'Department Lead or Head of Department',
              }[appraisal.review_track]}
            </SummaryItem>
          </Grid>
          <Grid item xs={6} md={3}><SummaryItem label="Position">{appraisal.position || '—'}</SummaryItem></Grid>
          <Grid item xs={6} md={3}>
            <SummaryItem label="Submitted">{appraisal.submitted_at ? formatDateTime(appraisal.submitted_at) : 'Not yet'}</SummaryItem>
          </Grid>
          <Grid item xs={6} md={3}>
            <SummaryItem label="Overall self rating">
              {appraisal.overall_reviewee_rating
                ? `${appraisal.overall_reviewee_rating} / 5 – ${scale.find((s) => s.value === appraisal.overall_reviewee_rating)?.label || ''}`
                : '—'}
            </SummaryItem>
          </Grid>
          <Grid item xs={6} md={3}>
            <SummaryItem label="Overall reviewer rating">
              {appraisal.overall_reviewer_rating
                ? `${appraisal.overall_reviewer_rating} / 5 – ${scale.find((s) => s.value === appraisal.overall_reviewer_rating)?.label || ''}`
                : '—'}
            </SummaryItem>
          </Grid>
        </Grid>
      </Paper>

      <ApprovalProgress form={appraisal} />

      {/* ── Status notices ── */}
      {appraisal.status === 'RETURNED' && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <strong>Returned for changes{lastDecision?.actor_name ? ` by ${lastDecision.actor_name}` : ''}.</strong>{' '}
          {lastDecision?.comment ? `“${lastDecision.comment}” ` : ''}
          {perms?.is_owner ? 'Make the changes, then submit it again.' : `Waiting for ${appraisal.employee_name} to resubmit.`}
        </Alert>
      )}
      {appraisal.status === 'REJECTED' && (
        <Alert severity="error" sx={{ mb: 2 }}>
          <strong>Rejected{lastDecision?.actor_name ? ` by ${lastDecision.actor_name}` : ''}.</strong>{' '}
          {lastDecision?.comment ? `“${lastDecision.comment}”` : ''}
          {perms?.is_owner ? ' You may start a new appraisal for this period from Performance Appraisals.' : ''}
        </Alert>
      )}
      {perms?.is_owner && ['SUBMITTED', 'UNDER_REVIEW'].includes(appraisal.status) && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Submitted and waiting on your reviewer. You can no longer change it unless it is returned to you.
        </Alert>
      )}
      {reviewEdit && (
        <Alert severity="info" sx={{ mb: 2 }}>
          <strong>Routed to you for review.</strong> Give your rating on each competency (Section 3), your comments in
          Section 2, and update the objectives’ status and the training plan as needed. Then approve it (this signs it
          as appraiser and sends it to HR for filing), return it for changes, or reject it.
          {appraisal.status === 'SUBMITTED' && ' Saving or deciding takes it from the shared queue.'}
          {appraisal.status === 'UNDER_REVIEW' && appraisal.reviewer_name && ` Being reviewed by ${appraisal.reviewer_name}.`}
        </Alert>
      )}
      {appraisal.status === 'APPROVED' && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Approved{appraisal.reviewer_name ? ` by ${appraisal.reviewer_name}` : ''}
          {appraisal.reviewed_at ? ` on ${formatDateTime(appraisal.reviewed_at)}` : ''}.{' '}
          {perms?.can_file ? 'Check it, then use File to file it with HR.' : 'Waiting for HR to file it.'}
        </Alert>
      )}
      {appraisal.status === 'FILED' && (
        <Alert severity="success" icon={<FileIcon />} sx={{ mb: 2 }}>
          Filed by HR{appraisal.filed_by_name ? ` (${appraisal.filed_by_name})` : ''}
          {appraisal.filed_at ? ` on ${formatDateTime(appraisal.filed_at)}` : ''}. The PDF download is the filed copy.
        </Alert>
      )}
      {ownerEdit && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Fill in the details and reporting period, your objectives (Section 1), your comments (Section 2) and rate
          yourself on each competency (Section 3). Save as you go; submit when complete — submitting signs it as yours. To submit you need the reporting
          period, at least one objective and your rating on every competency.
        </Alert>
      )}

      {/* ── Introduction (template) ── */}
      <Paper elevation={2} sx={{ px: 2, py: 1, mb: 3 }}>
        <Button size="small" onClick={() => setShowIntro((s) => !s)} endIcon={showIntro ? <CollapseIcon /> : <ExpandIcon />}>
          Introduction
        </Button>
        <Collapse in={showIntro}>
          <Typography variant="body2" color="text.secondary" mt={1}>{TEMPLATE_INTRODUCTION}</Typography>
        </Collapse>
      </Paper>

      <SectionNav form={form} mode={editMode} />
      <HeaderSection form={form} patch={patch} ownerEdit={ownerEdit} />
      <ObjectivesSection form={form} patch={patch} ownerEdit={ownerEdit} reviewEdit={reviewEdit} />
      <QuestionsSection form={form} patch={patch} ownerEdit={ownerEdit} reviewEdit={reviewEdit} />
      <CompetenciesSection form={form} patch={patch} ownerEdit={ownerEdit} reviewEdit={reviewEdit} scale={scale} />
      <TrainingSection form={form} patch={patch} editable={ownerEdit || reviewEdit} />
      <SignaturesSection form={appraisal} />
      <TrailSection audit={appraisal.audit} />

      {/* ── Action bar (staff member, while editable) ── */}
      {ownerEdit && (
        <Paper
          elevation={6}
          sx={{
            position: 'fixed', bottom: 0, left: { xs: 0, md: 280 }, right: 0, zIndex: (t) => t.zIndex.appBar,
            px: 3, py: 1.5, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 1.5,
          }}
        >
          <Typography variant="body2" color={dirty ? 'warning.main' : 'text.secondary'} noWrap title={todoText} sx={{ mr: 'auto', flex: 1, minWidth: 0 }}>
            {dirty ? 'Unsaved changes' : 'All changes saved'}
            <Typography component="span" variant="body2" color="text.secondary"> · {todoText}</Typography>
          </Typography>
          {perms?.can_delete && (
            <Button color="error" startIcon={<DeleteIcon />} disabled={saving} onClick={() => setDeleteOpen(true)}>
              Delete draft
            </Button>
          )}
          <Button variant="outlined" startIcon={<SaveIcon />} disabled={saving || !dirty} onClick={() => save()}>
            Save draft
          </Button>
          <Button variant="contained" startIcon={<SendIcon />} disabled={saving} onClick={openSubmit}>
            Submit
          </Button>
        </Paper>
      )}

      {/* ── Action bar (reviewer) ── */}
      {reviewEdit && (
        <Paper
          elevation={6}
          sx={{
            position: 'fixed', bottom: 0, left: { xs: 0, md: 280 }, right: 0, zIndex: (t) => t.zIndex.appBar,
            px: 3, py: 1.5, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 1.5,
          }}
        >
          <Typography variant="body2" color={dirty ? 'warning.main' : 'text.secondary'} noWrap title={todoText} sx={{ mr: 'auto', flex: 1, minWidth: 0 }}>
            Reviewing {appraisal.employee_name} · {dirty ? 'Unsaved changes' : 'All changes saved'}
            <Typography component="span" variant="body2" color="text.secondary"> · {todoText}</Typography>
          </Typography>
          <Button variant="outlined" startIcon={<SaveIcon />} disabled={saving || !dirty} onClick={saveReview}>
            Save review
          </Button>
          <Button color="warning" variant="outlined" startIcon={<ReturnIcon />} disabled={saving} onClick={() => openDecision('return')}>
            Return
          </Button>
          <Button color="error" variant="outlined" startIcon={<RejectIcon />} disabled={saving} onClick={() => openDecision('reject')}>
            Reject
          </Button>
          <Button color="success" variant="contained" startIcon={<ApproveIcon />} disabled={saving} onClick={() => openDecision('approve')}>
            Approve
          </Button>
        </Paper>
      )}

      {/* ── Reviewer decision ── */}
      <Dialog open={Boolean(decision)} onClose={() => !saving && setDecision(null)} maxWidth="sm" fullWidth>
        {decision && (
          <>
            <DialogTitle>{DECISION_TEXT[decision].title}</DialogTitle>
            <DialogContent>
              <Typography variant="body2" mb={2}>
                {decision === 'approve'
                  ? `Your ratings and comments are saved with it. Approving signs it as appraiser, dated today, and sends it to HR for filing.`
                  : decision === 'return'
                  ? `${appraisal.employee_name} will be able to change it and submit it again. Your ratings and comments so far are kept.`
                  : `Rejecting ends this appraisal. ${appraisal.employee_name} may start a new one for the same period.`}
              </Typography>
              <Stack spacing={2}>
                {decision === 'approve' && (
                  <TextField
                    fullWidth label="Appraiser’s signature (your full name)" value={appraiserName}
                    helperText="Leave blank to sign with your account name"
                    onChange={(e) => setAppraiserName(e.target.value)} inputProps={{ maxLength: 255 }}
                  />
                )}
                {decision === 'approve' && (
                  <SignatureChooser use={useSignature} onUseChange={setUseSignature} disabled={saving} />
                )}
                <TextField
                  fullWidth multiline minRows={3} label={DECISION_TEXT[decision].commentLabel}
                  value={decisionComment} onChange={(e) => setDecisionComment(e.target.value)}
                />
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDecision(null)} disabled={saving}>Cancel</Button>
              <Button
                variant="contained"
                color={decision === 'approve' ? 'success' : decision === 'return' ? 'warning' : 'error'}
                onClick={decide}
                disabled={saving || (DECISION_TEXT[decision].required && !decisionComment.trim())}
              >
                {saving ? 'Saving…' : DECISION_TEXT[decision].button}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* ── HR filing ── */}
      <Dialog open={fileOpen} onClose={() => !saving && setFileOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>File this appraisal</DialogTitle>
        <DialogContent>
          <Typography variant="body2" mb={2}>
            Filing closes the appraisal of {appraisal.employee_name} ({appraisal.review_schedule_label}
            {appraisal.review_year ? ` ${appraisal.review_year}` : ''}). A PDF laid out like the template is generated
            and stored with the record; it cannot be changed afterwards.
          </Typography>
          <TextField
            fullWidth multiline minRows={2} label="Filing note (optional)" value={fileComment}
            onChange={(e) => setFileComment(e.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFileOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" color="secondary" onClick={file} disabled={saving} startIcon={<FileIcon />}>
            {saving ? 'Filing…' : 'File appraisal'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Submit (sign) ── */}
      <Dialog open={submitOpen} onClose={() => !saving && setSubmitOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Submit your appraisal</DialogTitle>
        <DialogContent>
          <Typography variant="body2" mb={2}>
            It goes to {TRACK_LABELS[appraisal.review_track]} for review. You will not be able to change it unless
            it is returned to you. Submitting signs it as yours, dated today.
          </Typography>
          <Stack spacing={2}>
            <TextField
              fullWidth label="Staff member’s signature (your full name)" value={signedName}
              onChange={(e) => setSignedName(e.target.value)} inputProps={{ maxLength: 255 }}
            />
            {submitOpen && <SignatureChooser use={useSignature} onUseChange={setUseSignature} disabled={saving} />}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSubmitOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={submit} disabled={saving || !signedName.trim()} startIcon={<SendIcon />}>
            {saving ? 'Submitting…' : 'Sign and submit'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete draft ── */}
      <Dialog open={deleteOpen} onClose={() => !saving && setDeleteOpen(false)}>
        <DialogTitle>Delete this draft?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">Everything you have entered will be removed. This cannot be undone.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteOpen(false)} disabled={saving}>Cancel</Button>
          <Button color="error" variant="contained" onClick={remove} disabled={saving}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AppraisalFormPage;
