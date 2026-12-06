/**
 * The results framework of one plan: outcomes -> outputs -> activities.
 *
 * Editors (plan's own-department HSD/CPJS HOP+Leads, Super Admin) add, edit
 * and remove items here. Everyone else sees it read-only. A closed plan is
 * read-only for everybody until it is reopened.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Stack, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Chip, IconButton, CircularProgress, Alert, Tooltip, Divider, Link,
} from '@mui/material';
import {
  Add as AddIcon, Edit as EditIcon, Delete as DeleteIcon, Loop as ContinuousIcon,
  ExpandMore as ExpandIcon, ChevronRight as CollapseIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';

import { MeActivity, MeFramework, MeOutcome, MeOutput, MePlan } from '../../types';
import {
  getMeFramework, createMeOutcome, updateMeOutcome, deleteMeOutcome, createMeOutput, updateMeOutput,
  deleteMeOutput, createMeActivity, updateMeActivity, deleteMeActivity, meErrorMessage,
} from '../../services/meService';
import { MeActivityDialog, MeFrameworkItemDialog } from './MeFrameworkDialogs';
import { ACTIVITY_STATUS_META, formatMoney, formatMonthRange } from './meShared';
import { PercentCellBar } from './MeWidgets';

type ItemDialog =
  | { kind: 'Outcome'; outcome?: MeOutcome }
  | { kind: 'Output'; outcome: MeOutcome; output?: MeOutput };

type ActivityDialogState = { output: MeOutput; activity?: MeActivity } | null;

interface Props {
  plan: MePlan;
  /** Called after any change, so the page can refresh its counts. */
  onChanged?: () => void;
}

const label = (code: string | null, title: string) => (code ? `${code} — ${title}` : title);

const MeFrameworkPanel: React.FC<Props> = ({ plan, onChanged }) => {
  const [framework, setFramework] = useState<MeFramework | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [itemDialog, setItemDialog] = useState<ItemDialog | null>(null);
  const [activityDialog, setActivityDialog] = useState<ActivityDialogState>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const toggleOutcome = (id: number) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const editable = plan.can_edit && plan.status !== 'CLOSED';

  const load = useCallback(async () => {
    setError(null);
    try {
      setFramework(await getMeFramework(plan.id));
    } catch (err) {
      setError(meErrorMessage(err, 'Could not load the results framework'));
    } finally {
      setLoading(false);
    }
  }, [plan.id]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const changed = async () => { await load(); if (onChanged) onChanged(); };

  const confirmDelete = async (what: string, fn: () => Promise<void>) => {
    if (!window.confirm(`Delete ${what}? This cannot be undone.`)) return;
    try {
      await fn();
      toast.success('Deleted');
      await changed();
    } catch (err) {
      toast.error(meErrorMessage(err, 'Could not delete'));
    }
  };

  const saveItem = async (payload) => {
    if (!itemDialog) return;
    if (itemDialog.kind === 'Outcome') {
      if (itemDialog.outcome) await updateMeOutcome(itemDialog.outcome.id, payload);
      else await createMeOutcome(plan.id, payload);
    } else if (itemDialog.output) {
      await updateMeOutput(itemDialog.output.id, payload);
    } else {
      await createMeOutput(itemDialog.outcome.id, payload);
    }
    toast.success(`${itemDialog.kind} saved`);
    setItemDialog(null);
    await changed();
  };

  const saveActivity = async (payload) => {
    if (!activityDialog) return;
    if (activityDialog.activity) {
      await updateMeActivity(activityDialog.activity.id, payload);
      toast.success('Activity updated');
    } else {
      const created = await createMeActivity(activityDialog.output.id, payload);
      toast.success(`Activity ${created.activity_code} added`);
    }
    setActivityDialog(null);
    await changed();
  };

  if (loading) return <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!framework) return null;

  const { outcomes } = framework;

  return (
    <Box>
      {plan.status === 'CLOSED' && plan.can_edit && (
        <Alert severity="info" sx={{ mb: 2 }}>This plan is closed. Reopen it (Edit → Status) to change its framework.</Alert>
      )}

      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
        <Typography variant="body2" color="text.secondary">
          {outcomes.length} outcome{outcomes.length === 1 ? '' : 's'} ·{' '}
          {outcomes.reduce((n, oc) => n + oc.outputs.length, 0)} outputs ·{' '}
          {outcomes.reduce((n, oc) => n + oc.outputs.reduce((m, o) => m + o.activities.length, 0), 0)} activities
        </Typography>
        {editable && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setItemDialog({ kind: 'Outcome' })}>
            Add outcome
          </Button>
        )}
      </Stack>

      {outcomes.length === 0 && (
        <Paper variant="outlined" sx={{ py: 6, textAlign: 'center' }}>
          <Typography color="text.secondary">
            No outcomes yet.{editable ? ' Start the results framework by adding an outcome.' : ''}
          </Typography>
        </Paper>
      )}

      <Stack spacing={2}>
        {outcomes.map((oc) => (
          <Paper key={oc.id} variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
            <Stack direction="row" alignItems="flex-start" justifyContent="space-between"
              sx={{ px: 2, py: 1.5, bgcolor: 'primary.light', borderLeft: 4, borderColor: 'primary.main' }}>
              <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ cursor: 'pointer', flex: 1 }} onClick={() => toggleOutcome(oc.id)}>
                <IconButton size="small" sx={{ mt: 0.5 }} aria-label={collapsed.has(oc.id) ? 'Expand' : 'Collapse'}>
                  {collapsed.has(oc.id) ? <CollapseIcon fontSize="small" /> : <ExpandIcon fontSize="small" />}
                </IconButton>
                <Box>
                  <Typography variant="overline" color="primary.dark" lineHeight={1.5}>Outcome</Typography>
                  <Typography variant="subtitle1" fontWeight={600}>{label(oc.code, oc.title)}</Typography>
                  {oc.description && <Typography variant="body2" color="text.secondary">{oc.description}</Typography>}
                  <Typography variant="caption" color="text.secondary">
                    {oc.outputs.length} output{oc.outputs.length === 1 ? '' : 's'} ·{' '}
                    {oc.outputs.reduce((n, o) => n + o.activities.length, 0)} activities · budget{' '}
                    {formatMoney(oc.outputs.reduce((n, o) => n + o.activities.reduce((m, a) => m + Number(a.budget_amount || 0), 0), 0))}
                  </Typography>
                </Box>
              </Stack>
              {editable && (
                <Stack direction="row" spacing={0.5} flexShrink={0}>
                  <Button size="small" startIcon={<AddIcon />} onClick={() => setItemDialog({ kind: 'Output', outcome: oc })}>
                    Output
                  </Button>
                  <Tooltip title="Edit outcome">
                    <IconButton size="small" onClick={() => setItemDialog({ kind: 'Outcome', outcome: oc })}><EditIcon fontSize="small" /></IconButton>
                  </Tooltip>
                  <Tooltip title="Delete outcome">
                    <IconButton size="small" color="error"
                      onClick={() => confirmDelete(`outcome "${oc.title}" and its outputs`, () => deleteMeOutcome(oc.id))}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              )}
            </Stack>

            {!collapsed.has(oc.id) && (<>
            {oc.outputs.length === 0 && (
              <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 2 }}>No outputs under this outcome yet.</Typography>
            )}

            {oc.outputs.map((op, i) => {
              const budget = op.activities.reduce((s, a) => s + Number(a.budget_amount || 0), 0);
              return (
                <Box key={op.id}>
                  {i > 0 && <Divider />}
                  <Stack direction="row" alignItems="flex-start" justifyContent="space-between" sx={{ px: 2, pt: 1.5, pb: 1 }}>
                    <Box>
                      <Typography variant="overline" color="text.secondary" lineHeight={1.5}>Output</Typography>
                      <Typography variant="subtitle2" fontWeight={600}>{label(op.code, op.title)}</Typography>
                      {op.description && <Typography variant="body2" color="text.secondary">{op.description}</Typography>}
                    </Box>
                    {editable && (
                      <Stack direction="row" spacing={0.5} flexShrink={0}>
                        <Button size="small" startIcon={<AddIcon />} onClick={() => setActivityDialog({ output: op })}>
                          Activity
                        </Button>
                        <Tooltip title="Edit output">
                          <IconButton size="small" onClick={() => setItemDialog({ kind: 'Output', outcome: oc, output: op })}><EditIcon fontSize="small" /></IconButton>
                        </Tooltip>
                        <Tooltip title="Delete output">
                          <IconButton size="small" color="error"
                            onClick={() => confirmDelete(`output "${op.title}"`, () => deleteMeOutput(op.id))}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    )}
                  </Stack>

                  {op.activities.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 2 }}>No activities yet.</Typography>
                  ) : (
                    <TableContainer sx={{ px: 1, pb: 1 }}>
                      <Table size="small">
                        <TableHead>
                          <TableRow sx={{ bgcolor: 'grey.100' }}>
                            <TableCell sx={{ fontWeight: 700, width: 110 }}>Code</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Activity</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Responsible</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>When</TableCell>
                            <TableCell sx={{ fontWeight: 700, width: 170 }}>Progress</TableCell>
                            <TableCell sx={{ fontWeight: 700 }} align="right">Budget</TableCell>
                            <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                            {editable && <TableCell sx={{ fontWeight: 700, width: 90 }} align="center">Actions</TableCell>}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {op.activities.map((a) => (
                            <TableRow key={a.id} hover>
                              <TableCell sx={{ whiteSpace: 'nowrap', fontFamily: 'monospace' }}>
                                <Link component={RouterLink} to={`/me/activities/${a.id}`} underline="hover">{a.activity_code}</Link>
                              </TableCell>
                              <TableCell>
                                <Stack direction="row" spacing={0.5} alignItems="center">
                                  <Link component={RouterLink} to={`/me/activities/${a.id}`} underline="hover" color="inherit" variant="body2">{a.title}</Link>
                                  {a.is_continuous && (
                                    <Tooltip title="Continuous: tracked as one activity across its months">
                                      <ContinuousIcon fontSize="small" color="action" />
                                    </Tooltip>
                                  )}
                                </Stack>
                              </TableCell>
                              <TableCell>
                                {a.responsible_name ? (
                                  <>
                                    {a.responsible_name}
                                    {a.responsible_department_code && a.responsible_department_code !== a.department_code && (
                                      <Chip size="small" label={a.responsible_department_code} sx={{ ml: 0.5, height: 18, fontSize: 11 }} />
                                    )}
                                  </>
                                ) : (a.responsible_text || <Typography component="span" variant="body2" color="text.disabled">Not assigned</Typography>)}
                              </TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                {a.is_continuous
                                  ? formatMonthRange(a.start_month, a.end_month)
                                  : a.schedule_count
                                    ? `${a.schedule_count} schedule${a.schedule_count === 1 ? '' : 's'}`
                                    : <Typography component="span" variant="body2" color="text.disabled">Not scheduled</Typography>}
                                {a.to_confirm_count ? (
                                  <Tooltip title={`${a.to_confirm_count} still to confirm`}>
                                    <Chip size="small" color="warning" label={`${a.to_confirm_count} TBC`} sx={{ ml: 0.5, height: 18, fontSize: 11 }} />
                                  </Tooltip>
                                ) : null}
                              </TableCell>
                              <TableCell>
                                {(() => {
                                  const confirmed = (a.schedule_count || 0) - (a.to_confirm_count || 0);
                                  const reached = `${(a.reached_total || 0).toLocaleString()} reached`;
                                  if (a.is_continuous) {
                                    return <Typography variant="body2">{a.implemented_count || 0} month{a.implemented_count === 1 ? '' : 's'} <Typography component="span" variant="caption" color="text.secondary">· {reached}</Typography></Typography>;
                                  }
                                  if (!confirmed) return <Typography variant="caption" color="text.disabled">—</Typography>;
                                  const pct = Math.round(((a.implemented_count || 0) / confirmed) * 1000) / 10;
                                  return <PercentCellBar value={Math.min(pct, 100)} caption={`${a.implemented_count || 0}/${confirmed} · ${reached}`} />;
                                })()}
                              </TableCell>
                              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(a.budget_amount)}</TableCell>
                              <TableCell>
                                <Chip size="small" label={ACTIVITY_STATUS_META[a.status].label} color={ACTIVITY_STATUS_META[a.status].color} />
                              </TableCell>
                              {editable && (
                                <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                                  <Tooltip title="Edit activity">
                                    <IconButton size="small" onClick={() => setActivityDialog({ output: op, activity: a })}><EditIcon fontSize="small" /></IconButton>
                                  </Tooltip>
                                  <Tooltip title={a.implemented_count ? 'Has implementation recorded — cancel it instead' : 'Delete activity'}>
                                    <span>
                                      <IconButton size="small" color="error" disabled={Boolean(a.implemented_count)}
                                        onClick={() => confirmDelete(`activity ${a.activity_code}`, () => deleteMeActivity(a.id))}>
                                        <DeleteIcon fontSize="small" />
                                      </IconButton>
                                    </span>
                                  </Tooltip>
                                </TableCell>
                              )}
                            </TableRow>
                          ))}
                          <TableRow>
                            <TableCell colSpan={5} align="right"><Typography variant="caption" color="text.secondary">Output budget</Typography></TableCell>
                            <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatMoney(budget)}</TableCell>
                            <TableCell colSpan={editable ? 2 : 1} />
                          </TableRow>
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </Box>
              );
            })}
            </>)}
          </Paper>
        ))}
      </Stack>

      <MeFrameworkItemDialog
        open={Boolean(itemDialog)}
        kind={itemDialog ? itemDialog.kind : 'Outcome'}
        subtitle={itemDialog && itemDialog.kind === 'Output' ? `Under outcome: ${label(itemDialog.outcome.code, itemDialog.outcome.title)}` : undefined}
        initial={itemDialog ? (itemDialog.kind === 'Outcome' ? itemDialog.outcome : itemDialog.output) || null : null}
        onClose={() => setItemDialog(null)}
        onSave={saveItem}
      />
      <MeActivityDialog
        open={Boolean(activityDialog)}
        plan={plan}
        outputLabel={activityDialog ? label(activityDialog.output.code, activityDialog.output.title) : undefined}
        activity={activityDialog?.activity || null}
        onClose={() => setActivityDialog(null)}
        onSave={saveActivity}
      />
    </Box>
  );
};

export default MeFrameworkPanel;
