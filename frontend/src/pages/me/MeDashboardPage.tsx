/**
 * M&E Home — everything the user may see, at a glance.
 *
 *   Super Admin   every department, with a switcher (All / CPJS / HSD / ...)
 *                 and a side-by-side comparison of departments
 *   Everyone else their own department plus organisation-wide plans
 *
 * Figures run to the end of the current month, so "implementation" means
 * "of what should have happened by now". Each plan's full dashboards (monthly
 * overview, budget register, scheduling list, roll-up) are on its own page.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip,
  CircularProgress, Alert, Button, Link, Divider, List, ListItemButton, ListItemText, Tabs, Tab,
} from '@mui/material';
import {
  TaskAlt as ImplIcon, Groups as ReachIcon, AccountBalanceWallet as BudgetIcon, Assignment as ActivitiesIcon,
  WarningAmber as OverdueIcon, EventBusy as ScheduleIcon, ArrowForward as ArrowIcon, Add as AddIcon,
} from '@mui/icons-material';

import { useAuthStore } from '../../store/authStore';
import { MeOverview, MeOverviewPlan } from '../../types';
import { getMeOverview, meErrorMessage } from '../../services/meService';
import {
  PLAN_LEVELS, PLAN_LEVEL_LABELS, PLAN_STATUS_META, formatMoney, formatMonth, formatPeriod, useMeContext, useMeLookups,
} from '../../components/me/meShared';
import { DepartmentScope, KpiRow, MePageHeader, PercentCellBar } from '../../components/me/MeWidgets';
import MeOverviewAnalysis from '../../components/me/MeOverviewAnalysis';

const DEPT_KEY = 'me.home.department';
const readDept = (): number | '' => {
  try { return Number(localStorage.getItem(DEPT_KEY)) || ''; } catch { return ''; }
};

/** Plans where the work actually happens: they own activities. */
const workPlans = (plans: MeOverviewPlan[]) => plans
  .filter((p) => p.own.activity_count > 0)
  .sort((a, b) => PLAN_LEVELS.indexOf(a.plan_level) - PLAN_LEVELS.indexOf(b.plan_level)
    || b.period_start_date.localeCompare(a.period_start_date));

const PlanCard: React.FC<{ p: MeOverviewPlan; onOpen: () => void }> = ({ p, onOpen }) => {
  const t = p.total;
  const over = t.budget > 0 && t.spent > t.budget;
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, height: '100%', cursor: 'pointer', transition: 'box-shadow .15s, border-color .15s',
      '&:hover': { borderColor: 'primary.main', boxShadow: 2 } }} onClick={onOpen}>
      <Stack direction="row" spacing={1} alignItems="center" mb={0.5} flexWrap="wrap" useFlexGap>
        <Chip size="small" label={p.department_code || 'Org-wide'} color="primary" variant="outlined" />
        <Chip size="small" label={PLAN_LEVEL_LABELS[p.plan_level]} variant="outlined" />
        <Chip size="small" label={PLAN_STATUS_META[p.status].label} color={PLAN_STATUS_META[p.status].color} />
      </Stack>
      <Typography variant="subtitle1" fontWeight={600} sx={{ lineHeight: 1.3 }}>{p.title}</Typography>
      <Typography variant="caption" color="text.secondary">{formatPeriod(p.period_start_date, p.period_end_date)} · {t.activity_count} activities</Typography>
      <Stack spacing={1.25} mt={1.5}>
        <PercentCellBar value={t.implementation_percent} caption={`${t.implemented}/${t.planned} implemented`} />
        <PercentCellBar value={t.target ? t.reach_percent : null} caption={t.target ? `${t.reached.toLocaleString()} reached` : 'no targets'} />
        <PercentCellBar value={t.budget ? t.utilisation_percent : null} over={over}
          caption={t.budget ? `${formatMoney(t.spent)} of ${formatMoney(t.budget)}` : 'no budget'} />
      </Stack>
    </Paper>
  );
};

const MeDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const context = useMeContext(user?.id);
  const lookups = useMeLookups();

  const [department, setDepartment] = useState<number | ''>(readDept);
  const [data, setData] = useState<MeOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deptsWithPlans, setDeptsWithPlans] = useState<(number | null)[] | undefined>(undefined);
  const [attentionTab, setAttentionTab] = useState<'overdue' | 'scheduling'>('overdue');

  useEffect(() => {
    if (!context) return;
    const dept = context.can_view_all_departments ? department : '';
    setLoading(true);
    setError(null);
    getMeOverview(dept || null)
      .then((d) => {
        setData(d);
        if (d.departments) setDeptsWithPlans(d.departments.map((x) => x.department_id));
      })
      .catch((err) => setError(meErrorMessage(err, 'Could not load the M&E overview')))
      .finally(() => setLoading(false));
  }, [context, department]);

  const changeDepartment = (id: number | '') => {
    setDepartment(id);
    try { localStorage.setItem(DEPT_KEY, id ? String(id) : ''); } catch { /* per-viewer convenience only */ }
  };

  const plans = useMemo(() => (data ? workPlans(data.plans) : []), [data]);
  const asOfLabel = data ? `by end of ${formatMonth(data.as_of)}` : '';
  const scopeName = !context ? '' : context.can_view_all_departments
    ? (department ? (lookups?.departments.find((d) => d.id === department)?.department_name || 'Department') : 'All departments')
    : 'Your department';

  const icons = [<ImplIcon key="i" />, <ReachIcon key="r" />, <BudgetIcon key="b" />, <ActivitiesIcon key="a" />];

  return (
    <Box>
      <MePageHeader
        title="Overview"
        subtitle={data ? `${scopeName} · ${data.plan_count} plans · figures ${asOfLabel}` : scopeName}
        actions={(
          <>
            <DepartmentScope context={context} lookups={lookups} value={department} onChange={changeDepartment}
              limitTo={deptsWithPlans ? (deptsWithPlans.filter((x) => x != null) as number[]) : undefined} />
            {context?.can_author_plans && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/me/plans?new=1')}>New plan</Button>
            )}
          </>
        )}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading || !data ? (
        <Box display="flex" justifyContent="center" py={8}><CircularProgress /></Box>
      ) : data.plan_count === 0 ? (
        <Paper variant="outlined" sx={{ py: 8, textAlign: 'center', borderRadius: 2 }}>
          <Typography variant="h6" fontWeight={600}>No M&amp;E plans yet</Typography>
          <Typography color="text.secondary" mt={1}>
            {context?.can_author_plans ? 'Start by creating a plan.' : 'Plans created by your department will appear here.'}
          </Typography>
          {context?.can_author_plans && (
            <Button sx={{ mt: 2 }} variant="contained" onClick={() => navigate('/me/plans')}>Go to plans</Button>
          )}
        </Paper>
      ) : (
        <Stack spacing={3}>
          <KpiRow s={data.kpis} asOfLabel={asOfLabel} icons={icons} />

          <MeOverviewAnalysis data={data} />

          {data.departments && data.departments.length > 0 && (
            <Paper variant="outlined" sx={{ borderRadius: 2 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 2, pt: 2, pb: 1 }}>
                <Typography variant="subtitle1" fontWeight={600}>By department</Typography>
                <Typography variant="caption" color="text.secondary">Click a department to focus on it</Typography>
              </Stack>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'grey.100' }}>
                      <TableCell sx={{ fontWeight: 700 }}>Department</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">Plans</TableCell>
                      <TableCell sx={{ fontWeight: 700 }} align="right">Activities</TableCell>
                      <TableCell sx={{ fontWeight: 700, width: 200 }}>Implementation</TableCell>
                      <TableCell sx={{ fontWeight: 700, width: 200 }}>Reach</TableCell>
                      <TableCell sx={{ fontWeight: 700, width: 220 }}>Budget used</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.departments.map((d) => {
                      const s = d.summary;
                      return (
                        <TableRow key={d.department_id ?? 'org'} hover sx={{ cursor: d.department_id ? 'pointer' : 'default' }}
                          onClick={() => d.department_id && changeDepartment(d.department_id)}>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{d.department_name}</Typography>
                            {d.department_code && <Typography variant="caption" color="text.secondary">{d.department_code}</Typography>}
                          </TableCell>
                          <TableCell align="right">{d.plan_count}</TableCell>
                          <TableCell align="right">{s.activity_count}</TableCell>
                          <TableCell><PercentCellBar value={s.implementation_percent} caption={`${s.implemented}/${s.planned}`} /></TableCell>
                          <TableCell><PercentCellBar value={s.target ? s.reach_percent : null} caption={s.reached.toLocaleString()} /></TableCell>
                          <TableCell>
                            <PercentCellBar value={s.budget ? s.utilisation_percent : null} over={s.budget > 0 && s.spent > s.budget}
                              caption={`${formatMoney(s.spent)} / ${formatMoney(s.budget)}`} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          )}

          <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(0, 1fr)' } }}>
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                <Typography variant="subtitle1" fontWeight={600}>Work plans</Typography>
                <Button component={RouterLink} to="/me/plans" endIcon={<ArrowIcon />} size="small">Full pyramid</Button>
              </Stack>
              {plans.length === 0 ? (
                <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderRadius: 2 }}>
                  <Typography color="text.secondary">No plan has activities yet.</Typography>
                </Paper>
              ) : (
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
                  {plans.map((p) => <PlanCard key={p.id} p={p} onOpen={() => navigate(`/me/plans/${p.id}?tab=dashboards`)} />)}
                </Box>
              )}
            </Box>

            <Box>
              <Typography variant="subtitle1" fontWeight={600} mb={1.5}>Needs attention</Typography>
              <Paper variant="outlined" sx={{ borderRadius: 2 }}>
                <Tabs value={attentionTab} onChange={(_, v) => setAttentionTab(v)} variant="fullWidth">
                  <Tab value="overdue" icon={<OverdueIcon fontSize="small" />} iconPosition="start"
                    label={`Not recorded (${data.attention.overdue_activity_count})`} sx={{ minHeight: 48, textTransform: 'none' }} />
                  <Tab value="scheduling" icon={<ScheduleIcon fontSize="small" />} iconPosition="start"
                    label={`To schedule (${data.attention.scheduling_count})`} sx={{ minHeight: 48, textTransform: 'none' }} />
                </Tabs>
                <Divider />
                {attentionTab === 'overdue' && (
                  data.attention.overdue.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Every past month has been recorded.</Typography>
                  ) : (
                    <>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ px: 2, pt: 1.5 }}>
                        {data.attention.overdue_count} past location-month{data.attention.overdue_count === 1 ? '' : 's'} with nothing recorded, across {data.attention.overdue_activity_count} activit{data.attention.overdue_activity_count === 1 ? 'y' : 'ies'}
                      </Typography>
                      <List dense disablePadding sx={{ maxHeight: 460, overflow: 'auto' }}>
                        {data.attention.overdue.map((o, i) => (
                          <ListItemButton key={`${o.activity_id}-${o.month}-${i}`} onClick={() => navigate(`/me/activities/${o.activity_id}`)}>
                            <ListItemText
                              primary={<><Box component="span" sx={{ fontFamily: 'monospace', mr: 1 }}>{o.activity_code}</Box>{o.title}</>}
                              secondary={`${o.missing} not recorded · ${formatMonth(o.month)}${o.last_month && o.last_month !== o.month ? ` – ${formatMonth(o.last_month)}` : ''}${o.location_count ? ` · ${o.location_count} location${o.location_count === 1 ? '' : 's'}` : ''}${o.kind === 'CONTINUOUS' ? ' · monthly progress' : ''} · ${o.responsible || 'unassigned'}`}
                              primaryTypographyProps={{ variant: 'body2', noWrap: true }}
                              secondaryTypographyProps={{ variant: 'caption', noWrap: true }} />
                          </ListItemButton>
                        ))}
                      </List>
                      {data.attention.overdue_activity_count > data.attention.overdue.length && (
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ px: 2, pb: 1.5 }}>
                          and {data.attention.overdue_activity_count - data.attention.overdue.length} more activities
                        </Typography>
                      )}
                    </>
                  )
                )}
                {attentionTab === 'scheduling' && (
                  data.attention.scheduling.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>Every open activity has a confirmed month.</Typography>
                  ) : (
                    <>
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ px: 2, pt: 1.5 }}>
                        Activities with no confirmed month, or a schedule still to confirm
                      </Typography>
                      <List dense disablePadding>
                        {data.attention.scheduling.map((o) => (
                          <ListItemButton key={o.activity_id} onClick={() => navigate(`/me/activities/${o.activity_id}?tab=schedule`)}>
                            <ListItemText
                              primary={<><Box component="span" sx={{ fontFamily: 'monospace', mr: 1 }}>{o.activity_code}</Box>{o.title}</>}
                              secondary={`${o.plan_title} · ${o.responsible || 'unassigned'}`}
                              primaryTypographyProps={{ variant: 'body2', noWrap: true }}
                              secondaryTypographyProps={{ variant: 'caption', noWrap: true }} />
                          </ListItemButton>
                        ))}
                      </List>
                    </>
                  )
                )}
              </Paper>
              <Typography variant="caption" color="text.secondary" display="block" mt={1.5}>
                Your own activities in any department are under{' '}
                <Link component={RouterLink} to="/me/my-activities">My Activities</Link>.
              </Typography>
            </Box>
          </Box>
        </Stack>
      )}
    </Box>
  );
};

export default MeDashboardPage;
