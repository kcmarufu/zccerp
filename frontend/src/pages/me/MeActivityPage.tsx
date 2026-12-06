/**
 * One M&E activity: its schedule (where and when it runs) and its monthly
 * implementation record.
 *
 * The responsible person — in any department — schedules it and records its
 * progress here, as do editors of its plan. Everyone else sees it read-only.
 *
 * A regular activity is recorded once per schedule (location-month). A
 * continuous activity is tracked as one activity across its months, with a
 * progress cell per month and an overall status.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Stack, Chip, CircularProgress, Alert, Tabs, Tab, Breadcrumbs, Link,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Grid, IconButton, Tooltip,
  TextField, MenuItem, Card, CardActionArea, CardContent,
} from '@mui/material';
import {
  Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon, PlayArrow as StartIcon,
  CheckCircle as DoneIcon, Loop as ContinuousIcon, EditNote as RecordIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';

import {
  MeActivityStatus, MeImplementationBundle, MeImplementationRecord, MePlan, MeSchedule,
} from '../../types';
import {
  deleteMeSchedule, getMeImplementation, setMeActivityStatus, updateMeActivity, meErrorMessage,
} from '../../services/meService';
import MeScheduleDialog from '../../components/me/MeScheduleDialog';
import MeCaptureDialog, { CaptureTarget, PROGRESS_LABELS } from '../../components/me/MeCaptureDialog';
import { MeActivityDialog } from '../../components/me/MeFrameworkDialogs';
import {
  ACTIVITY_STATUS_META, SCHEDULE_STATUS_META, formatMoney, formatMonth, formatMonthRange, monthKeyOf,
  monthsBetween,
} from '../../components/me/meShared';
import { formatDate } from '../../utils/datetime';

type TabKey = 'schedule' | 'implementation';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Box>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="body2" component="div">{children}</Typography>
  </Box>
);

const Stat: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'error' | 'warning' }> = ({ label, value, sub, tone }) => (
  <Paper variant="outlined" sx={{ p: 1.5, height: '100%' }}>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="h6" color={tone ? `${tone}.main` : 'text.primary'} sx={{ lineHeight: 1.3 }}>{value}</Typography>
    {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
  </Paper>
);

const weeksOrDates = (s: MeSchedule) => {
  if (s.planned_start_date) {
    return s.planned_end_date && s.planned_end_date !== s.planned_start_date
      ? `${formatDate(s.planned_start_date, { omitYear: true })} – ${formatDate(s.planned_end_date, { omitYear: true })}`
      : formatDate(s.planned_start_date, { omitYear: true });
  }
  return s.week_flags ? s.week_flags.replace(/,/g, ', ') : '—';
};

const MeActivityPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const activityId = Number(id);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [bundle, setBundle] = useState<MeImplementationBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scheduleDialog, setScheduleDialog] = useState<{ schedule?: MeSchedule } | null>(null);
  const [capture, setCapture] = useState<CaptureTarget | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [unscheduledMonth, setUnscheduledMonth] = useState('');

  const tab: TabKey = searchParams.get('tab') === 'schedule' ? 'schedule' : 'implementation';
  const setTab = (t: TabKey) => setSearchParams(t === 'implementation' ? {} : { tab: t }, { replace: true });

  const load = useCallback(async () => {
    setError(null);
    try {
      setBundle(await getMeImplementation(activityId));
    } catch (err) {
      setError(meErrorMessage(err, 'Could not load this activity'));
    } finally {
      setLoading(false);
    }
  }, [activityId]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const totals = useMemo(() => {
    if (!bundle) return null;
    const allocated = bundle.schedules.reduce((s, x) => s + Number(x.allocated_budget || 0), 0);
    const target = bundle.schedules.reduce((s, x) => s + Number(x.participant_target || 0), 0);
    const spent = bundle.records.reduce((s, r) => s + Number(r.spent_amount || 0), 0);
    const reached = bundle.records.reduce((s, r) => s + Number(r.participants_reached || 0), 0);
    const implemented = bundle.records.filter((r) => r.was_implemented).length;
    return { allocated, target, spent, reached, implemented };
  }, [bundle]);

  if (loading) return <Box display="flex" justifyContent="center" py={8}><CircularProgress /></Box>;
  if (error || !bundle || !totals) {
    return (
      <Box>
        <Button onClick={() => navigate(-1)} sx={{ mb: 2 }}>Back</Button>
        <Alert severity="error">{error || 'Activity not found'}</Alert>
      </Box>
    );
  }

  const { activity, schedules, records, categories } = bundle;
  const planClosed = activity.plan_status === 'CLOSED';
  const cancelled = activity.status === 'CANCELLED';
  const canRecord = activity.can_record && !planClosed && !cancelled;
  const isContinuous = Boolean(activity.is_continuous);
  const status = ACTIVITY_STATUS_META[activity.status];
  const budget = Number(activity.budget_amount || 0);
  const planMonths = monthsBetween(activity.plan_period_start, activity.plan_period_end);
  // Planned months: set on the activity, or else the span of its confirmed schedules.
  const scheduledKeys = schedules.map((x) => monthKeyOf(x.scheduled_year, x.scheduled_month)).filter(Boolean).sort() as string[];
  const plannedMonths = activity.start_month || activity.end_month
    ? formatMonthRange(activity.start_month, activity.end_month)
    : scheduledKeys.length ? formatMonthRange(scheduledKeys[0], scheduledKeys[scheduledKeys.length - 1]) : 'Not scheduled yet';

  const recordFor = (scheduleId: number | null, year: number, month: number): MeImplementationRecord | null =>
    records.find((r) => (r.schedule_id || null) === scheduleId && r.year === year && r.month === month) || null;

  const changeStatus = async (next: MeActivityStatus) => {
    try {
      await setMeActivityStatus(activity.id, next);
      toast.success(`Marked ${ACTIVITY_STATUS_META[next].label.toLowerCase()}`);
      load();
    } catch (err) {
      toast.error(meErrorMessage(err, 'Could not change the status'));
    }
  };

  const removeSchedule = async (s: MeSchedule) => {
    if (!window.confirm(`Remove the ${s.location || 'unnamed'} schedule${s.scheduled_month ? ` for ${formatMonth(monthKeyOf(s.scheduled_year, s.scheduled_month))}` : ''}?`)) return;
    try {
      await deleteMeSchedule(s.id);
      toast.success('Schedule removed');
      load();
    } catch (err) {
      toast.error(meErrorMessage(err, 'Could not remove the schedule'));
    }
  };

  // A minimal MePlan for the edit dialog: it needs only the period and defaults.
  const planForDialog = {
    id: activity.plan_id, title: activity.plan_title, period_start_date: activity.plan_period_start,
    period_end_date: activity.plan_period_end, department_id: activity.plan_department_id, project_id: null,
  } as unknown as MePlan;

  // ---- Overall status for a continuous activity --------------------------
  const continuousMonths = isContinuous ? monthsBetween(activity.start_month, activity.end_month) : [];
  const overallProgress = activity.status === 'COMPLETED'
    ? 'Complete'
    : records.some((r) => r.was_implemented) ? 'In progress' : 'Not started';

  const scheduledForCapture = schedules.filter((s) => s.scheduled_month != null);
  const toConfirm = schedules.filter((s) => s.scheduled_month == null);
  const unscheduledRecords = records.filter((r) => !r.schedule_id && !isContinuous);

  return (
    <Box>
      <Breadcrumbs sx={{ mb: 1 }}>
        {activity.can_view_plan
          ? <Link component={RouterLink} to="/me/plans" underline="hover" color="inherit">Plans</Link>
          : <Link component={RouterLink} to="/me/my-activities" underline="hover" color="inherit">My Activities</Link>}
        {activity.can_view_plan
          ? <Link component={RouterLink} to={`/me/plans/${activity.plan_id}`} underline="hover" color="inherit">{activity.plan_title}</Link>
          : <Typography color="text.secondary">{activity.plan_title}</Typography>}
        <Typography color="text.primary">{activity.activity_code}</Typography>
      </Breadcrumbs>

      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'flex-start' }} spacing={2} mb={2}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h5" fontWeight={600}>{activity.activity_code} — {activity.title}</Typography>
            <Chip size="small" label={status.label} color={status.color} />
            {isContinuous && <Chip size="small" icon={<ContinuousIcon />} label="Continuous" variant="outlined" />}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {activity.outcome_code ? `${activity.outcome_code} · ` : ''}{activity.outcome_title}
            {' → '}
            {activity.output_code ? `${activity.output_code} · ` : ''}{activity.output_title}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {canRecord && !['IN_PROGRESS', 'COMPLETED'].includes(activity.status) && (
            <Button variant="outlined" startIcon={<StartIcon />} onClick={() => changeStatus('IN_PROGRESS')}>Mark in progress</Button>
          )}
          {canRecord && activity.status !== 'COMPLETED' && (
            <Button variant="outlined" color="success" startIcon={<DoneIcon />} onClick={() => changeStatus('COMPLETED')}>Mark completed</Button>
          )}
          {canRecord && activity.status === 'COMPLETED' && (
            <Button variant="outlined" onClick={() => changeStatus('IN_PROGRESS')}>Reopen</Button>
          )}
          {activity.can_edit && !planClosed && (
            <Button variant="outlined" startIcon={<EditIcon />} onClick={() => setEditOpen(true)}>Edit</Button>
          )}
        </Stack>
      </Stack>

      {planClosed && <Alert severity="info" sx={{ mb: 2 }}>This activity's plan is closed, so nothing here can change.</Alert>}
      {cancelled && !planClosed && <Alert severity="warning" sx={{ mb: 2 }}>This activity is cancelled.</Alert>}
      {!activity.can_record && !planClosed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          You can view this activity. Its responsible person and the editors of its plan record its progress.
        </Alert>
      )}

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={2}>
          <Grid item xs={6} md={3}>
            <Field label="Responsible">
              {activity.responsible_name
                ? `${activity.responsible_name}${activity.responsible_department_code ? ` (${activity.responsible_department_code})` : ''}`
                : activity.responsible_text || '—'}
            </Field>
          </Grid>
          <Grid item xs={6} md={2}><Field label="Department">{activity.department_code || '—'}</Field></Grid>
          <Grid item xs={6} md={3}><Field label="Project">{activity.project_code ? `${activity.project_code} · ${activity.project_name}` : '—'}</Field></Grid>
          <Grid item xs={6} md={4}><Field label="Planned months">{plannedMonths}</Field></Grid>
          {activity.description && (
            <Grid item xs={12}><Field label="Description"><span style={{ whiteSpace: 'pre-wrap' }}>{activity.description}</span></Field></Grid>
          )}
        </Grid>
      </Paper>

      <Grid container spacing={2} mb={2}>
        <Grid item xs={6} md={2.4}><Stat label="Budget" value={formatMoney(budget)} /></Grid>
        <Grid item xs={6} md={2.4}>
          <Stat label="Allocated to schedules" value={formatMoney(totals.allocated)}
            tone={totals.allocated > budget ? 'warning' : undefined}
            sub={totals.allocated > budget ? `${formatMoney(totals.allocated - budget)} over budget` : `${formatMoney(budget - totals.allocated)} unallocated`} />
        </Grid>
        <Grid item xs={6} md={2.4}>
          <Stat label="Spent" value={formatMoney(totals.spent)} tone={totals.spent > budget ? 'error' : undefined}
            sub={budget ? `${Math.round((totals.spent / budget) * 1000) / 10}% of budget` : undefined} />
        </Grid>
        <Grid item xs={6} md={2.4}>
          <Stat label="Participants reached" value={totals.reached}
            sub={totals.target ? `of ${totals.target} targeted (${Math.round((totals.reached / totals.target) * 1000) / 10}%)` : 'No target set'} />
        </Grid>
        <Grid item xs={12} md={2.4}>
          <Stat label={isContinuous ? 'Overall progress' : 'Times implemented'}
            value={isContinuous ? overallProgress : totals.implemented}
            sub={isContinuous ? `${continuousMonths.length} planned months` : `of ${scheduledForCapture.length} scheduled`} />
        </Grid>
      </Grid>

      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }}>
          <Tab value="implementation" label="Implementation" />
          <Tab value="schedule" label={`Schedule (${schedules.length}${toConfirm.length ? `, ${toConfirm.length} to confirm` : ''})`} />
        </Tabs>
      </Paper>

      {/* ================================================================ SCHEDULE */}
      {tab === 'schedule' && (
        <Paper variant="outlined">
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 2 }}>
            <Typography variant="body2" color="text.secondary">
              Where and when this activity runs: one row per location and month.
            </Typography>
            {canRecord && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => setScheduleDialog({})}>Add schedule</Button>
            )}
          </Stack>
          {schedules.length === 0 ? (
            <Typography color="text.secondary" sx={{ px: 2, pb: 3 }}>Not scheduled yet.</Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'grey.100' }}>
                    <TableCell sx={{ fontWeight: 700 }}>Month</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Location</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Weeks / dates</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Target</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Allocated</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Notes</TableCell>
                    {canRecord && <TableCell sx={{ fontWeight: 700, width: 90 }} align="center">Actions</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {schedules.map((s) => (
                    <TableRow key={s.id} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {s.scheduled_month ? formatMonth(monthKeyOf(s.scheduled_year, s.scheduled_month)) : <em>To be confirmed</em>}
                      </TableCell>
                      <TableCell>{s.location || '—'}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{weeksOrDates(s)}</TableCell>
                      <TableCell align="right">{s.participant_target}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(s.allocated_budget)}</TableCell>
                      <TableCell>
                        <Chip size="small" label={SCHEDULE_STATUS_META[s.schedule_status].label} color={SCHEDULE_STATUS_META[s.schedule_status].color} />
                      </TableCell>
                      <TableCell sx={{ maxWidth: 260 }}><Typography variant="body2" noWrap title={s.notes || ''}>{s.notes || ''}</Typography></TableCell>
                      {canRecord && (
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="Edit schedule">
                            <IconButton size="small" onClick={() => setScheduleDialog({ schedule: s })}><EditIcon fontSize="small" /></IconButton>
                          </Tooltip>
                          <Tooltip title={s.record_count ? 'Implementation recorded — cannot remove' : 'Remove schedule'}>
                            <span>
                              <IconButton size="small" color="error" disabled={Boolean(s.record_count)} onClick={() => removeSchedule(s)}>
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}

      {/* ========================================================== IMPLEMENTATION */}
      {tab === 'implementation' && isContinuous && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography variant="body2" color="text.secondary" mb={2}>
            A continuous activity is tracked as one activity. Record its progress for each month it runs.
          </Typography>
          {continuousMonths.length === 0 ? (
            <Alert severity="warning">Set the activity's start and end months to track it month by month.</Alert>
          ) : (
            <Grid container spacing={1.5}>
              {continuousMonths.map((m) => {
                const r = recordFor(null, m.year, m.month);
                const p = r?.progress_status || null;
                const color = p === 'COMPLETE' ? 'success' : p === 'IN_PROGRESS' ? 'primary' : 'default';
                return (
                  <Grid item xs={6} sm={4} md={2} key={m.key}>
                    <Card variant="outlined" sx={{ borderColor: r ? `${color === 'default' ? 'grey' : color}.main` : undefined }}>
                      <CardActionArea disabled={!canRecord && !r}
                        onClick={() => setCapture({ year: m.year, month: m.month, record: r })}>
                        <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                          <Typography variant="subtitle2">{formatMonth(m.key)}</Typography>
                          <Chip size="small" sx={{ mt: 0.5 }} color={color as any} variant={r ? 'filled' : 'outlined'}
                            label={p ? PROGRESS_LABELS[p] : 'Not recorded'} />
                          {r && r.was_implemented && (
                            <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                              {r.participants_reached} reached
                            </Typography>
                          )}
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
          )}
        </Paper>
      )}

      {tab === 'implementation' && !isContinuous && (
        <Paper variant="outlined">
          {toConfirm.length > 0 && (
            <Alert severity="warning" sx={{ m: 2, mb: 0 }}>
              {toConfirm.length} schedule{toConfirm.length === 1 ? ' has' : 's have'} no month yet. Confirm the month on
              the Schedule tab to record implementation against {toConfirm.length === 1 ? 'it' : 'them'}.
            </Alert>
          )}
          {scheduledForCapture.length === 0 && unscheduledRecords.length === 0 ? (
            <Box p={3}>
              <Typography color="text.secondary">
                Nothing to record yet: schedule this activity for a month first.
              </Typography>
              {canRecord && <Button sx={{ mt: 1 }} onClick={() => setTab('schedule')}>Go to Schedule</Button>}
            </Box>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'grey.100' }}>
                    <TableCell sx={{ fontWeight: 700 }}>Month</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Location</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Implemented</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Target</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Reached</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">Spent</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Recorded by</TableCell>
                    <TableCell sx={{ fontWeight: 700, width: 110 }} align="center" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {scheduledForCapture.map((s) => {
                    const r = recordFor(s.id, s.scheduled_year as number, s.scheduled_month as number);
                    return (
                      <TableRow key={`s${s.id}`} hover>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatMonth(monthKeyOf(s.scheduled_year, s.scheduled_month))}</TableCell>
                        <TableCell>{s.location || '—'}</TableCell>
                        <TableCell>
                          {!r ? <Typography variant="body2" color="text.disabled">Not recorded</Typography>
                            : r.was_implemented
                              ? <Chip size="small" color="success" label={r.implemented_date ? formatDate(r.implemented_date) : 'Yes'} />
                              : <Chip size="small" label="No" />}
                        </TableCell>
                        <TableCell align="right">{s.participant_target}</TableCell>
                        <TableCell align="right">{r ? r.participants_reached : '—'}</TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{r ? formatMoney(r.spent_amount) : '—'}</TableCell>
                        <TableCell>{r?.recorded_by_name || ''}</TableCell>
                        <TableCell align="center">
                          {(canRecord || r) && (
                            <Button size="small" startIcon={canRecord ? <RecordIcon /> : undefined}
                              variant={!r && canRecord ? 'contained' : 'text'}
                              onClick={() => setCapture({ year: s.scheduled_year as number, month: s.scheduled_month as number, schedule: s, record: r })}>
                              {!canRecord ? 'View' : r ? 'Edit' : 'Record'}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {unscheduledRecords.map((r) => (
                    <TableRow key={`r${r.id}`} hover>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatMonth(monthKeyOf(r.year, r.month))}</TableCell>
                      <TableCell><em>Unscheduled</em></TableCell>
                      <TableCell>{r.was_implemented ? <Chip size="small" color="success" label={r.implemented_date ? formatDate(r.implemented_date) : 'Yes'} /> : <Chip size="small" label="No" />}</TableCell>
                      <TableCell align="right">—</TableCell>
                      <TableCell align="right">{r.participants_reached}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(r.spent_amount)}</TableCell>
                      <TableCell>{r.recorded_by_name || ''}</TableCell>
                      <TableCell align="center">
                        <Button size="small" onClick={() => setCapture({ year: r.year, month: r.month, record: r })}>
                          {canRecord ? 'Edit' : 'View'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {canRecord && (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ p: 2, borderTop: 1, borderColor: 'divider' }}>
              <Typography variant="body2" color="text.secondary">Implemented in a month it wasn't scheduled for?</Typography>
              <TextField select size="small" label="Month" value={unscheduledMonth} sx={{ minWidth: 150 }}
                onChange={(e) => setUnscheduledMonth(e.target.value)}>
                {planMonths.map((m) => <MenuItem key={m.key} value={m.key}>{formatMonth(m.key)}</MenuItem>)}
              </TextField>
              <Button size="small" disabled={!unscheduledMonth}
                onClick={() => {
                  const y = Number(unscheduledMonth.slice(0, 4));
                  const mo = Number(unscheduledMonth.slice(5, 7));
                  setCapture({ year: y, month: mo, record: recordFor(null, y, mo) });
                }}>
                Record
              </Button>
            </Stack>
          )}
        </Paper>
      )}

      {scheduleDialog && (
        <MeScheduleDialog open activity={activity} schedule={scheduleDialog.schedule || null}
          onClose={() => setScheduleDialog(null)}
          onSaved={() => { setScheduleDialog(null); toast.success('Schedule saved'); load(); }} />
      )}
      <MeCaptureDialog open={Boolean(capture)} activity={activity} categories={categories} target={capture}
        readOnly={!canRecord}
        onClose={() => setCapture(null)}
        onSaved={(b) => { setCapture(null); if (b) setBundle(b); else load(); }} />
      <MeActivityDialog open={editOpen} plan={planForDialog} activity={activity}
        onClose={() => setEditOpen(false)}
        onSave={async (payload) => { await updateMeActivity(activity.id, payload); toast.success('Activity updated'); setEditOpen(false); load(); }} />
    </Box>
  );
};

export default MeActivityPage;
