/**
 * The sections of the ZCC Performance Appraisal form, in template order:
 * appraisal information (header block), Section 1 objectives, Section 2
 * objectives and tasks, Section 3 ratings, Annual Training Plan, signatures,
 * and the activity trail.
 *
 * Laid out like the rest of the system (float requisitions): each section is a
 * Paper with an h6 title and a divider, labels in grey above their values,
 * plain tables with a grey header row.
 *
 * Each field is editable by one side only:
 *   ownerEdit  — the staff member, in DRAFT / RETURNED
 *   reviewEdit — the reviewer, in SUBMITTED / UNDER_REVIEW
 * The Annual Training Plan is completed jointly, so either side may edit it.
 */
import React from 'react';
import {
  Box, Paper, Typography, Grid, TextField, MenuItem, Table, TableHead, TableBody, TableRow,
  TableCell, TableContainer, IconButton, Button, ToggleButton, ToggleButtonGroup, Tooltip, Chip, Divider, Stack,
  Stepper, Step, StepLabel,
} from '@mui/material';
import {
  Add as AddIcon, Delete as DeleteIcon, CheckCircle as DoneIcon, RadioButtonUnchecked as TodoIcon,
} from '@mui/icons-material';
import {
  Appraisal, AppraisalObjective, AppraisalTrainingRow, AppraisalRatingScaleItem, AppraisalStaffLevel,
  AppraisalAuditEntry,
} from '../../../types';
import { formatDate, formatDateTime } from '../../../utils/datetime';
import JobTitleField from '../../common/JobTitleField';
import { appraisalApproverFor } from '../../../utils/jobTitles';
import {
  STAFF_LEVEL_LABELS, STAFF_LEVEL_ORDER, questionAppliesAt, TRAINING_PLAN_NOTE, AUDIT_LABELS, STATUS_LABELS,
  RATING_COLORS,
} from './appraisalShared';

type Patch = (fn: (draft: Appraisal) => Appraisal) => void;

const headRow = { backgroundColor: 'grey.100' } as const;
const headCell = { fontWeight: 'bold' } as const;
const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== '';
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

// ── What is still to fill in (shown in the action bar) ──────────────────────

/** Plain-language list of what the person editing has not filled in yet. */
export function appraisalTodo(form: Appraisal, mode: 'owner' | 'reviewer' | null): string[] {
  if (!mode) return [];
  const questions = form.questions.filter((q) => questionAppliesAt(q.min_staff_level, form.staff_level));
  const competencies = form.competencies.filter((c) => c.applies);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const todo: string[] = [];

  if (mode === 'owner') {
    if (!form.period_start || !form.period_end) todo.push('reporting period');
    if (!form.objectives.some((o) => filled(o.objective))) todo.push('an objective');
    const q = questions.filter((x) => !filled(x.staff_comment)).length;
    if (q) todo.push(plural(q, 'question', 'questions'));
    const r = competencies.filter((c) => c.reviewee_rating === null).length;
    if (r) todo.push(plural(r, 'rating', 'ratings'));
  } else {
    const q = questions.filter((x) => !filled(x.supervisor_comment)).length;
    if (q) todo.push(plural(q, 'supervisor comment', 'supervisor comments'));
    const r = competencies.filter((c) => c.reviewer_rating === null).length;
    if (r) todo.push(plural(r, 'rating', 'ratings'));
  }
  return todo;
}

// ── Approval progress (as on the float request page) ────────────────────────

const PROGRESS_STEPS = ['Draft', 'Submitted', 'Under review', 'Approved', 'Filed'];

/** Horizontal stepper: where the appraisal is, and who did each step when. */
export const ApprovalProgress: React.FC<{ form: Appraisal }> = ({ form }) => {
  const last = (...actions: string[]) => [...form.audit].reverse().find((e) => actions.includes(e.action));
  const caption = (e?: AppraisalAuditEntry) =>
    e ? `${e.actor_name || ''}${e.actor_name ? ' · ' : ''}${formatDate(e.created_at)}` : '';
  const active: number = {
    DRAFT: 0, RETURNED: 0, SUBMITTED: 1, UNDER_REVIEW: 2, APPROVED: 3, REJECTED: 3, FILED: 5,
  }[form.status];
  const events = [
    last('CREATED'), last('SUBMITTED', 'RESUBMITTED'), last('REVIEW_STARTED', 'REVIEW_TAKEN_OVER'),
    last('APPROVED', 'REJECTED'), last('FILED'),
  ];
  return (
    <Paper elevation={2} sx={{ p: 3, mb: 3 }}>
      <Typography variant="h6" gutterBottom>Approval Progress</Typography>
      <Divider sx={{ mb: 2 }} />
      <Stepper activeStep={active} alternativeLabel>
        {PROGRESS_STEPS.map((label, i) => {
          const returned = i === 0 && form.status === 'RETURNED';
          const rejected = i === 3 && form.status === 'REJECTED';
          const done = i < active;
          return (
            <Step key={label} completed={done}>
              <StepLabel
                error={returned || rejected}
                optional={(
                  <Typography variant="caption" color={returned || rejected ? 'error' : 'text.secondary'} display="block">
                    {returned ? `Returned · ${caption(last('RETURNED'))}`
                      : rejected ? `Rejected · ${caption(last('REJECTED'))}`
                      : done || i === active ? caption(events[i]) || (i === active ? 'Current stage' : '') : ''}
                  </Typography>
                )}
              >
                {rejected ? 'Rejected' : returned ? 'Returned for changes' : label}
              </StepLabel>
            </Step>
          );
        })}
      </Stepper>
    </Paper>
  );
};

// ── Section bar: jump to a section, see what is complete ───────────────────

/**
 * Sticky bar under the header listing the sections, each ticked once complete
 * for whoever is filling it in. Clicking one scrolls to it.
 */
export const SectionNav: React.FC<{ form: Appraisal; mode: 'owner' | 'reviewer' | null }> = ({ form, mode }) => {
  const questions = form.questions.filter((q) => questionAppliesAt(q.min_staff_level, form.staff_level));
  const competencies = form.competencies.filter((c) => c.applies);
  const qSide = mode === 'reviewer' ? 'supervisor_comment' : 'staff_comment';
  const rSide = mode === 'reviewer' ? 'reviewer_rating' : 'reviewee_rating';
  const items: { id: string; label: string; done: boolean | null }[] = [
    { id: 'apr-info', label: 'Information', done: Boolean(form.period_start && form.period_end) },
    { id: 'apr-objectives', label: '1. Objectives', done: form.objectives.some((o) => filled(o.objective)) },
    { id: 'apr-questions', label: '2. Objectives & tasks', done: questions.every((q) => filled(q[qSide])) },
    { id: 'apr-ratings', label: '3. Ratings', done: competencies.every((c) => c[rSide] !== null) },
    { id: 'apr-training', label: 'Training plan', done: form.training_plan.length > 0 ? true : null },
    { id: 'apr-signatures', label: 'Signatures', done: form.signatures.length === 2 },
    { id: 'apr-history', label: 'History', done: null },
  ];
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <Paper
      elevation={2}
      sx={{ position: 'sticky', top: 64, zIndex: 3, px: 1.5, py: 1, mb: 3, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}
    >
      {items.map((it) => (
        <Button
          key={it.id} size="small" color="inherit" onClick={() => go(it.id)}
          sx={{ textTransform: 'none', fontWeight: 500 }}
          startIcon={it.done === null ? undefined : it.done
            ? <DoneIcon fontSize="small" color="success" />
            : <TodoIcon fontSize="small" sx={{ color: 'text.disabled' }} />}
        >
          {it.label}
        </Button>
      ))}
    </Paper>
  );
};

// ── Building blocks ─────────────────────────────────────────────────────────

/** A section of the form: Paper, h6 title, divider — as on the float request page. */
export const Section: React.FC<{
  id?: string; title: string; subtitle?: string; action?: React.ReactNode; status?: React.ReactNode; children: React.ReactNode;
}> = ({ id, title, subtitle, action, status, children }) => (
  // scrollMarginTop: land below the app bar and the sticky section bar.
  <Paper id={id} elevation={2} sx={{ p: 3, mb: 3, scrollMarginTop: 130 }}>
    <Box display="flex" alignItems="flex-start" gap={2}>
      <Box flex={1}>
        <Box display="flex" alignItems="center" gap={1} flexWrap="wrap">
          <Typography variant="h6">{title}</Typography>
          {status}
        </Box>
        {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
      </Box>
      {action}
    </Box>
    <Divider sx={{ mt: 1, mb: 2 }} />
    {children}
  </Paper>
);

/** "3 of 8 answered" beside a section title; green once complete. */
const Progress: React.FC<{ done: number; total: number; word: string }> = ({ done, total, word }) =>
  total ? (
    <Chip size="small" variant="outlined" color={done >= total ? 'success' : 'default'}
      label={`${done} of ${total} ${word}`} />
  ) : null;

/** Kept for other screens that want a plain section heading. */
export const SectionTitle: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => (
  <Box mb={1.5}>
    <Typography variant="h6">{title}</Typography>
    {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
  </Box>
);

/** Label above value. */
const Info: React.FC<{ label: string; children: React.ReactNode; empty?: boolean }> = ({ label, children, empty }) => (
  <Box>
    <Typography variant="body2" color="text.secondary">{label}</Typography>
    <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }} color={empty ? 'text.disabled' : 'text.primary'}>
      {empty ? '—' : children}
    </Typography>
  </Box>
);

/** A text box when editable, otherwise label and text. */
const Field: React.FC<{
  label: string; value: string | null | undefined; editable: boolean; onChange: (v: string) => void;
  multiline?: boolean; minRows?: number; placeholder?: string; maxLength?: number;
}> = ({ label, value, editable, onChange, multiline = false, minRows = 3, placeholder, maxLength }) =>
  editable ? (
    <TextField
      fullWidth size="small" label={label} multiline={multiline} minRows={multiline ? minRows : undefined}
      value={value ?? ''} placeholder={placeholder}
      inputProps={maxLength ? { maxLength } : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <Info label={label} empty={!filled(value)}>{value}</Info>
  );

/** A table cell: an input when editable, plain text otherwise. */
const Cell: React.FC<{
  value: string | null | undefined; editable: boolean; onChange: (v: string) => void;
  multiline?: boolean; placeholder?: string; maxLength?: number;
}> = ({ value, editable, onChange, multiline = true, placeholder, maxLength }) =>
  editable ? (
    <TextField
      fullWidth size="small" multiline={multiline} minRows={multiline ? 2 : undefined}
      value={value ?? ''} placeholder={placeholder}
      inputProps={maxLength ? { maxLength } : undefined}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }} color={value ? 'text.primary' : 'text.disabled'}>
      {value || '—'}
    </Typography>
  );

// ── Appraisal information (header block) ────────────────────────────────────

export const HeaderSection: React.FC<{ form: Appraisal; patch: Patch; ownerEdit: boolean }> = ({ form, patch, ownerEdit }) => {
  const set = (key: keyof Appraisal) => (v: string) => patch((d) => ({ ...d, [key]: v }));
  const start = dateOnly(form.period_start);
  const end = dateOnly(form.period_end);
  const periodError = start && end && end < start ? 'Must be on or after the start date' : '';

  const dateField = (label: string, key: 'review_date' | 'period_start' | 'period_end', error = '') =>
    ownerEdit ? (
      <TextField
        fullWidth size="small" type="date" label={label} InputLabelProps={{ shrink: true }}
        value={dateOnly(form[key])} error={Boolean(error)} helperText={error || undefined}
        onChange={(e) => set(key)(e.target.value)}
      />
    ) : (
      <Info label={label} empty={!form[key]}>{formatDate(form[key] as string)}</Info>
    );

  return (
    <Section id="apr-info" title="Appraisal Information">
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6} md={3}><Info label="Name">{form.employee_name}</Info></Grid>
        <Grid item xs={12} sm={6} md={3}><Info label="Department">{form.department_name}</Info></Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Info label="Performance review schedule" empty={!form.review_schedule_label}>
            {form.review_schedule_label}{form.review_year ? ` ${form.review_year}` : ''}
          </Info>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Info label="Employee number" empty={!form.employee_number}>{form.employee_number}</Info>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>{dateField('Reporting period from', 'period_start')}</Grid>
        <Grid item xs={12} sm={6} md={3}>{dateField('Reporting period to', 'period_end', periodError)}</Grid>
        <Grid item xs={12} sm={6} md={3}>{dateField('Date of review', 'review_date')}</Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Field label="Length of time in post" value={form.length_in_post} editable={ownerEdit} maxLength={100}
            placeholder="e.g. 3 years" onChange={set('length_in_post')} />
        </Grid>

        <Grid item xs={12} sm={6} md={4}>
          {ownerEdit ? (
            <JobTitleField label="Position" value={form.position} onChange={set('position')}
              helperText={`Reviewed by ${appraisalApproverFor(form.position, form.employee_role)}`} />
          ) : (
            <Info label="Position" empty={!filled(form.position)}>{form.position}</Info>
          )}
        </Grid>
        <Grid item xs={12} sm={6} md={4}>
          <Field label="Supervisor" value={form.supervisor_name} editable={ownerEdit} maxLength={255} onChange={set('supervisor_name')} />
        </Grid>
        <Grid item xs={12} sm={6} md={4}>
          {ownerEdit ? (
            <TextField
              select fullWidth size="small" label="Staff level" value={form.staff_level}
              helperText="Decides which questions in Section 2 apply to you"
              onChange={(e) => patch((d) => ({ ...d, staff_level: e.target.value as AppraisalStaffLevel }))}
            >
              {STAFF_LEVEL_ORDER.map((l) => <MenuItem key={l} value={l}>{STAFF_LEVEL_LABELS[l]}</MenuItem>)}
            </TextField>
          ) : (
            <Info label="Staff level">{STAFF_LEVEL_LABELS[form.staff_level]}</Info>
          )}
        </Grid>

        <Grid item xs={12}>
          <Field
            label="Overall performance deliverables" value={form.overall_deliverables} editable={ownerEdit} multiline
            onChange={set('overall_deliverables')}
          />
        </Grid>
      </Grid>
    </Section>
  );
};

// ── Section 1: performance objectives ───────────────────────────────────────

const blankObjective = (): AppraisalObjective => ({
  objective: '', indicator: '', time_frame: '', performance_status: '', comments: '',
});

export const ObjectivesSection: React.FC<{ form: Appraisal; patch: Patch; ownerEdit: boolean; reviewEdit: boolean }> = ({
  form, patch, ownerEdit, reviewEdit,
}) => {
  const rows = form.objectives;
  const setRow = (i: number, key: keyof AppraisalObjective, v: string) =>
    patch((d) => ({ ...d, objectives: d.objectives.map((r, j) => (j === i ? { ...r, [key]: v } : r)) }));
  // The staff member writes the objectives; the reviewer may update status and comments.
  const statusEditable = (r: AppraisalObjective) => ownerEdit || (reviewEdit && Boolean(r.id));

  return (
    <Section
      id="apr-objectives"
      title="Section 1: Performance Objectives"
      status={<Chip size="small" variant="outlined" label={`${rows.filter((r) => filled(r.objective)).length} objective${rows.filter((r) => filled(r.objective)).length === 1 ? '' : 's'}`} />}
      action={ownerEdit && (
        <Button size="small" variant="outlined" startIcon={<AddIcon />}
          onClick={() => patch((d) => ({ ...d, objectives: [...d.objectives, blankObjective()] }))}>
          Add Objective
        </Button>
      )}
    >
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ minWidth: 900 }}>
          <TableHead>
            <TableRow sx={headRow}>
              <TableCell sx={{ ...headCell, width: 40 }}>No</TableCell>
              <TableCell sx={{ ...headCell, width: '22%' }}>Performance Objectives</TableCell>
              <TableCell sx={{ ...headCell, width: '22%' }}>Performance Deliverable (Indicators)</TableCell>
              <TableCell sx={{ ...headCell, width: 130 }}>Time Frame</TableCell>
              <TableCell sx={{ ...headCell, width: 150 }}>Performance Status</TableCell>
              <TableCell sx={headCell}>Comments</TableCell>
              {ownerEdit && <TableCell sx={{ ...headCell, width: 48 }} />}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={ownerEdit ? 7 : 6} align="center" sx={{ py: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    {ownerEdit ? 'No objectives yet. Add at least one before submitting.' : 'No objectives recorded.'}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
            {rows.map((r, i) => (
              <TableRow key={r.id ?? `new-${i}`} sx={{ verticalAlign: 'top' }}>
                <TableCell>{i + 1}</TableCell>
                <TableCell><Cell value={r.objective} editable={ownerEdit} onChange={(v) => setRow(i, 'objective', v)} /></TableCell>
                <TableCell><Cell value={r.indicator} editable={ownerEdit} onChange={(v) => setRow(i, 'indicator', v)} /></TableCell>
                <TableCell><Cell value={r.time_frame} editable={ownerEdit} multiline={false} maxLength={100} onChange={(v) => setRow(i, 'time_frame', v)} /></TableCell>
                <TableCell><Cell value={r.performance_status} editable={statusEditable(r)} multiline={false} maxLength={100} onChange={(v) => setRow(i, 'performance_status', v)} /></TableCell>
                <TableCell><Cell value={r.comments} editable={statusEditable(r)} onChange={(v) => setRow(i, 'comments', v)} /></TableCell>
                {ownerEdit && (
                  <TableCell>
                    <Tooltip title="Remove">
                      <IconButton size="small" color="error"
                        onClick={() => patch((d) => ({ ...d, objectives: d.objectives.filter((_, j) => j !== i) }))}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Section>
  );
};

// ── Section 2: objectives and tasks ─────────────────────────────────────────

export const QuestionsSection: React.FC<{ form: Appraisal; patch: Patch; ownerEdit: boolean; reviewEdit: boolean }> = ({
  form, patch, ownerEdit, reviewEdit,
}) => {
  const setQ = (key: string, field: 'staff_comment' | 'supervisor_comment', v: string) =>
    patch((d) => ({ ...d, questions: d.questions.map((q) => (q.question_key === key ? { ...q, [field]: v } : q)) }));
  const shown = form.questions.filter((q) => questionAppliesAt(q.min_staff_level, form.staff_level));
  const side = ownerEdit ? 'staff_comment' : reviewEdit ? 'supervisor_comment' : null;

  return (
    <Section
      id="apr-questions"
      title="Section 2: Objectives and Tasks"
      status={side && <Progress done={shown.filter((q) => filled(q[side])).length} total={shown.length} word="answered" />}
    >
      <Stack divider={<Divider flexItem />} spacing={2.5}>
        {shown.map((q, i) => (
          <Box key={q.question_key}>
            <Typography variant="subtitle2" color="primary">{i + 1}. {q.label}</Typography>
            <Typography variant="body2" color="text.secondary" mb={1.5}>{q.prompt}</Typography>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <Field label="Staff comment" value={q.staff_comment} editable={ownerEdit} multiline minRows={4}
                  onChange={(v) => setQ(q.question_key, 'staff_comment', v)} />
              </Grid>
              <Grid item xs={12} md={6}>
                <Field label="Supervisor’s comment" value={q.supervisor_comment} editable={reviewEdit} multiline minRows={4}
                  onChange={(v) => setQ(q.question_key, 'supervisor_comment', v)} />
              </Grid>
            </Grid>
          </Box>
        ))}
      </Stack>
    </Section>
  );
};

// ── Section 3: ratings ──────────────────────────────────────────────────────


const RatingPicker: React.FC<{
  value: number | null; editable: boolean; scale: AppraisalRatingScaleItem[]; onChange: (v: number | null) => void;
}> = ({ value, editable, scale, onChange }) => {
  const labelOf = (v: number) => scale.find((s) => s.value === v)?.label || '';
  if (!editable) {
    return value ? (
      <Chip size="small" label={`${value} - ${labelOf(value)}`} sx={{ bgcolor: RATING_COLORS[value]?.bg, color: '#fff' }} />
    ) : (
      <Typography variant="body2" color="text.disabled">Not rated</Typography>
    );
  }
  return (
    <Box>
      <ToggleButtonGroup exclusive size="small" value={value} onChange={(_, v) => onChange(v === null ? null : Number(v))}>
        {[1, 2, 3, 4, 5].map((v) => (
          <Tooltip key={v} title={labelOf(v)}>
            <ToggleButton
              value={v}
              sx={{
                px: 1.5, fontWeight: 'bold',
                '&.Mui-selected': {
                  bgcolor: RATING_COLORS[v].bg, color: '#fff', borderColor: RATING_COLORS[v].bg,
                  '&:hover': { bgcolor: RATING_COLORS[v].hover },
                },
              }}
            >
              {v}
            </ToggleButton>
          </Tooltip>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption" display="block" mt={0.5}
        sx={{ color: value ? RATING_COLORS[value]?.bg : 'text.disabled', fontWeight: value ? 600 : 400 }}>
        {value ? labelOf(value) : 'Not rated yet'}
      </Typography>
    </Box>
  );
};

export const RatingScaleLegend: React.FC<{ scale: AppraisalRatingScaleItem[] }> = ({ scale }) => (
  <Box sx={{ px: 2, py: 1.5, mb: 2, borderRadius: 1, bgcolor: 'action.hover' }}>
    <Typography variant="body2" fontWeight="medium" gutterBottom>Ratings scale used</Typography>
    {scale.map((s) => (
      <Typography key={s.value} variant="body2" color="text.secondary">
        <strong>{s.value}. {s.label}:</strong> {s.description}
      </Typography>
    ))}
  </Box>
);

export const CompetenciesSection: React.FC<{
  form: Appraisal; patch: Patch; ownerEdit: boolean; reviewEdit: boolean; scale: AppraisalRatingScaleItem[];
}> = ({ form, patch, ownerEdit, reviewEdit, scale }) => {
  const setC = (key: string, field: 'reviewee_rating' | 'reviewer_rating' | 'comment', v: any) =>
    patch((d) => ({ ...d, competencies: d.competencies.map((c) => (c.competency_key === key ? { ...c, [field]: v } : c)) }));
  const shown = form.competencies.filter((c) => c.applies);
  const side = ownerEdit ? 'reviewee_rating' : reviewEdit ? 'reviewer_rating' : null;
  let n = 0;

  return (
    <Section
      id="apr-ratings"
      title="Section 3: Competency Ratings"
      status={side && <Progress done={shown.filter((c) => c[side] !== null).length} total={shown.length} word="rated" />}
    >
      <RatingScaleLegend scale={scale} />
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ minWidth: 980 }}>
          <TableHead>
            <TableRow sx={headRow}>
              <TableCell sx={{ ...headCell, width: '32%' }}>Competency</TableCell>
              <TableCell sx={{ ...headCell, width: 210 }}>Reviewee’s Rating</TableCell>
              <TableCell sx={{ ...headCell, width: 210 }}>Reviewer’s Rating</TableCell>
              <TableCell sx={headCell}>Reason for Rating / Comment</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((c) => {
              if (!c.is_overall) n += 1;
              return (
                <TableRow key={c.competency_key} sx={{ verticalAlign: 'top', ...(c.is_overall ? { bgcolor: 'grey.50' } : {}) }}>
                  <TableCell>
                    <Typography variant="body2" fontWeight={c.is_overall ? 'bold' : 'medium'}>
                      {c.is_overall ? c.label : `${n}. ${c.label}`}
                    </Typography>
                    {c.description && <Typography variant="caption" color="text.secondary">{c.description}</Typography>}
                  </TableCell>
                  <TableCell>
                    <RatingPicker value={c.reviewee_rating} editable={ownerEdit} scale={scale}
                      onChange={(v) => setC(c.competency_key, 'reviewee_rating', v)} />
                  </TableCell>
                  <TableCell>
                    <RatingPicker value={c.reviewer_rating} editable={reviewEdit} scale={scale}
                      onChange={(v) => setC(c.competency_key, 'reviewer_rating', v)} />
                  </TableCell>
                  <TableCell>
                    <Cell value={c.comment} editable={ownerEdit || reviewEdit} onChange={(v) => setC(c.competency_key, 'comment', v)} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Section>
  );
};

// ── Annual Training Plan ────────────────────────────────────────────────────

const blankTraining = (): AppraisalTrainingRow => ({ training_needed: '', how_met: '', timing: '', benefit: '' });

export const TrainingSection: React.FC<{ form: Appraisal; patch: Patch; editable: boolean }> = ({ form, patch, editable }) => {
  const setRow = (i: number, key: keyof AppraisalTrainingRow, v: string) =>
    patch((d) => ({ ...d, training_plan: d.training_plan.map((r, j) => (j === i ? { ...r, [key]: v } : r)) }));
  return (
    <Section
      id="apr-training"
      title="Annual Training Plan"
      subtitle="To be completed jointly by staff member and reviewer"
      action={editable && (
        <Button size="small" variant="outlined" startIcon={<AddIcon />}
          onClick={() => patch((d) => ({ ...d, training_plan: [...d.training_plan, blankTraining()] }))}>
          Add Training Need
        </Button>
      )}
    >
      <Typography variant="body2" color="text.secondary" mb={2}>{TRAINING_PLAN_NOTE}</Typography>
      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ minWidth: 800 }}>
          <TableHead>
            <TableRow sx={headRow}>
              <TableCell sx={headCell}>Training Needed</TableCell>
              <TableCell sx={headCell}>How It Will Be Met</TableCell>
              <TableCell sx={{ ...headCell, width: 130 }}>Timing</TableCell>
              <TableCell sx={headCell}>Benefit to You and the Organisation</TableCell>
              {editable && <TableCell sx={{ ...headCell, width: 48 }} />}
            </TableRow>
          </TableHead>
          <TableBody>
            {form.training_plan.length === 0 && (
              <TableRow>
                <TableCell colSpan={editable ? 5 : 4} align="center" sx={{ py: 3 }}>
                  <Typography variant="body2" color="text.secondary">No training needs recorded.</Typography>
                </TableCell>
              </TableRow>
            )}
            {form.training_plan.map((r, i) => (
              <TableRow key={r.id ?? `new-${i}`} sx={{ verticalAlign: 'top' }}>
                <TableCell><Cell value={r.training_needed} editable={editable} onChange={(v) => setRow(i, 'training_needed', v)} /></TableCell>
                <TableCell><Cell value={r.how_met} editable={editable} onChange={(v) => setRow(i, 'how_met', v)} /></TableCell>
                <TableCell><Cell value={r.timing} editable={editable} multiline={false} maxLength={100} onChange={(v) => setRow(i, 'timing', v)} /></TableCell>
                <TableCell><Cell value={r.benefit} editable={editable} onChange={(v) => setRow(i, 'benefit', v)} /></TableCell>
                {editable && (
                  <TableCell>
                    <Tooltip title="Remove">
                      <IconButton size="small" color="error"
                        onClick={() => patch((d) => ({ ...d, training_plan: d.training_plan.filter((_, j) => j !== i) }))}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Section>
  );
};

// ── Signatures ──────────────────────────────────────────────────────────────

export const SignaturesSection: React.FC<{ form: Appraisal }> = ({ form }) => {
  const line = (label: string, role: 'STAFF' | 'APPRAISER', pending: string) => {
    const s = form.signatures.find((x) => x.role === role);
    return (
      <Grid item xs={12} sm={6}>
        <Box display="flex" alignItems="center" gap={1} mb={0.5}>
          <Typography variant="body2" color="text.secondary">{label}</Typography>
          <Chip size="small" variant="outlined" color={s ? 'success' : 'default'} label={s ? 'Signed' : 'Not signed yet'} />
        </Box>
        {s ? (
          <Box sx={{ borderBottom: 1, borderColor: 'divider', pb: 0.5, maxWidth: 360 }}>
            {s.image ? (
              <>
                <img src={s.image} alt={`Signature of ${s.signed_name}`} style={{ maxHeight: 70, maxWidth: '100%', display: 'block' }} />
                <Typography variant="body2">{s.signed_name}</Typography>
              </>
            ) : (
              <Typography sx={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 20 }}>{s.signed_name}</Typography>
            )}
          </Box>
        ) : (
          <Typography variant="body2" color="text.disabled">{pending}</Typography>
        )}
        {s && <Typography variant="body2" color="text.secondary" mt={0.5}>Date: {formatDate(s.signed_date)}</Typography>}
      </Grid>
    );
  };
  return (
    <Section id="apr-signatures" title="Signatures" subtitle="A signature image, when the signer adds one, also appears on the PDF">
      <Grid container spacing={2}>
        {line('Staff member’s signature', 'STAFF', 'Signed when the staff member submits')}
        {line('Appraiser’s signature', 'APPRAISER', 'Signed when the appraiser approves')}
      </Grid>
    </Section>
  );
};

// ── Trail ───────────────────────────────────────────────────────────────────

export const TrailSection: React.FC<{ audit: AppraisalAuditEntry[] }> = ({ audit }) => (
  <Section id="apr-history" title="Approval History">
    {audit.length === 0 ? (
      <Typography variant="body2" color="text.secondary">No activity yet.</Typography>
    ) : (
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow sx={headRow}>
              <TableCell sx={headCell}>Action</TableCell>
              <TableCell sx={headCell}>By</TableCell>
              <TableCell sx={headCell}>Status</TableCell>
              <TableCell sx={headCell}>Date</TableCell>
              <TableCell sx={headCell}>Comment</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {audit.map((e) => (
              <TableRow key={e.id} sx={{ verticalAlign: 'top' }}>
                <TableCell>{AUDIT_LABELS[e.action] || e.action}</TableCell>
                <TableCell>{e.actor_name || '—'}</TableCell>
                <TableCell>{e.to_status ? STATUS_LABELS[e.to_status] || e.to_status : '—'}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateTime(e.created_at)}</TableCell>
                <TableCell sx={{ whiteSpace: 'pre-wrap' }}>{e.comment || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )}
  </Section>
);
