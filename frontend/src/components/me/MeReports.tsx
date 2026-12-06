/**
 * M&E dashboards for one plan — read-only, every figure computed by the API
 * from the underlying rows (meReport.service.js); nothing here is stored.
 *
 *   Overview            headline tiles, planned vs implemented and target vs
 *                       reached by month, and the monthly overview table with
 *                       a cumulative row and one column per indicator category
 *   Budget register     per-activity budget, allocated, unallocated, spent, variance
 *   Scheduling required activities with no confirmed month, or schedules to confirm
 *   Pyramid roll-up     the plan and every plan beneath it, aggregated upwards
 *
 * Scope: by default each report covers the plan and all its child plans; "This
 * plan only" narrows it. Every activity belongs to exactly one plan, so the
 * wider scope never double-counts.
 *
 * Category columns are SUBSETS of participants reached; they are shown side by
 * side and never added together.
 *
 * Charts: two series per chart, categorical slots 1 and 2 of the reference
 * palette (validated on the white surface), one y-axis each, with the monthly
 * table below as the accessible table view.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip,
  CircularProgress, Alert, Tabs, Tab, ToggleButton, ToggleButtonGroup, Grid, Link, TextField, MenuItem,
  LinearProgress, IconButton,
} from '@mui/material';
import {
  ExpandMore as ExpandIcon, ChevronRight as CollapseIcon, Loop as ContinuousIcon,
} from '@mui/icons-material';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';

import {
  MeBudgetRegister, MeMonthlyOverview, MeMonthlyOverviewRow, MeReportScope, MeRollup, MeRollupNode,
  MeSchedulingRequired,
} from '../../types';
import {
  getMeBudgetRegister, getMeMonthlyOverview, getMeRollup, getMeSchedulingRequired, meErrorMessage,
} from '../../services/meService';
import {
  ACTIVITY_STATUS_META, PLAN_LEVEL_LABELS, PLAN_STATUS_META, formatMoney, formatMonth, formatPercent,
  monthKeyOf, monthsBetween,
} from './meShared';

// Reference palette, categorical slots 1 (blue) and 2 (orange). Validated with
// the dataviz validator against #ffffff: all checks pass.
const SERIES_1 = '#2a78d6';
const SERIES_2 = '#eb6834';
const GRID = '#e6e6e3';
const AXIS_INK = '#6b6b67';

type ReportTab = 'overview' | 'budget' | 'scheduling' | 'rollup';

const headCell = { fontWeight: 700, whiteSpace: 'nowrap' as const };

/** Load one report, re-fetching when its inputs change. */
function useReport<T>(fetcher: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetcher()
      .then((d) => { if (alive) setData(d); })
      .catch((err) => { if (alive) setError(meErrorMessage(err, 'Could not build this report')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, deps);
  return { data, loading, error };
}

const Loading = () => <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>;

/** Percent with a thin bar, so the column scans at a glance. */
const PercentCell: React.FC<{ value: number | null }> = ({ value }) => (
  <Box sx={{ minWidth: 70 }}>
    <Typography variant="body2" textAlign="right">{formatPercent(value)}</Typography>
    {value !== null && (
      <LinearProgress variant="determinate" value={Math.min(100, value)}
        sx={{ height: 3, borderRadius: 2, mt: 0.25, bgcolor: 'grey.200' }} />
    )}
  </Box>
);

const StatTile: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode }> = ({ label, value, sub }) => (
  <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="h5" fontWeight={600} sx={{ lineHeight: 1.25 }}>{value}</Typography>
    {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
  </Paper>
);

/** Value first and strong, series name secondary, keyed with a short line. */
const ChartTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;
  return (
    <Paper elevation={3} sx={{ px: 1.5, py: 1 }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      {payload.map((p) => (
        <Stack key={p.dataKey} direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 12, height: 2, bgcolor: p.color, flexShrink: 0 }} />
          <Typography variant="body2" fontWeight={700}>{Number(p.value).toLocaleString()}</Typography>
          <Typography variant="caption" color="text.secondary">{p.name}</Typography>
        </Stack>
      ))}
    </Paper>
  );
};

const PairedBarChart: React.FC<{
  title: string; rows: MeMonthlyOverviewRow[];
  a: { key: keyof MeMonthlyOverviewRow; name: string }; b: { key: keyof MeMonthlyOverviewRow; name: string };
}> = ({ title, rows, a, b }) => (
  <Paper variant="outlined" sx={{ p: 2, height: '100%' }}>
    <Typography variant="subtitle2" fontWeight={600} mb={1}>{title}</Typography>
    <Box sx={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tickFormatter={(l: string) => l.slice(0, 3)} tick={{ fontSize: 12, fill: AXIS_INK }}
            axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: AXIS_INK }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
          <Legend iconType="rect" iconSize={10} wrapperStyle={{ fontSize: 12, color: '#444' }} />
          <Bar dataKey={a.key as string} name={a.name} fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey={b.key as string} name={b.name} fill={SERIES_2} radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </Box>
  </Paper>
);

// ============================================================================
// OVERVIEW
// ============================================================================

const OverviewReport: React.FC<{ planId: number; scope: MeReportScope }> = ({ planId, scope }) => {
  const { data, loading, error } = useReport<MeMonthlyOverview>(() => getMeMonthlyOverview(planId, scope), [planId, scope]);
  if (loading) return <Loading />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;

  const { rows, cumulative: c, categories } = data;
  const groups = (['DEMOGRAPHIC', 'STAKEHOLDER'] as const)
    .map((g) => ({ g, cats: categories.filter((x) => x.category_group === g) }))
    .filter((x) => x.cats.length);

  const renderRow = (r: MeMonthlyOverviewRow, total = false) => (
    <TableRow key={r.month || 'cumulative'} hover={!total}
      sx={total ? { bgcolor: 'grey.50', '& td': { fontWeight: 700, borderTop: 2, borderColor: 'divider' } } : undefined}>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.label}</TableCell>
      <TableCell align="right">{r.planned}</TableCell>
      <TableCell align="right">{r.implemented}</TableCell>
      <TableCell><PercentCell value={r.implementation_percent} /></TableCell>
      <TableCell align="right">{r.target}</TableCell>
      <TableCell align="right">{r.reached}</TableCell>
      <TableCell><PercentCell value={r.reach_percent} /></TableCell>
      {groups.flatMap(({ cats }) => cats.map((cat) => (
        <TableCell key={cat.id} align="right" sx={{ color: 'text.secondary' }}>{r.categories[cat.id] || 0}</TableCell>
      )))}
      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(r.spent)}</TableCell>
    </TableRow>
  );

  return (
    <Box>
      <Grid container spacing={2} mb={2}>
        <Grid item xs={6} md={3}>
          <StatTile label="Activities implemented" value={`${c.implemented} / ${c.planned}`}
            sub={c.implementation_percent !== null ? `${c.implementation_percent}% of planned` : 'Nothing planned yet'} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatTile label="Participants reached" value={c.reached.toLocaleString()}
            sub={c.target ? `${formatPercent(c.reach_percent)} of ${c.target.toLocaleString()} targeted` : 'No targets set'} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatTile label="Spent" value={formatMoney(c.spent)}
            sub={`${formatMoney(c.allocated_in_period)} allocated to confirmed schedules`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatTile label="In scope" value={`${data.plan.activity_count} activities`}
            sub={`${data.plan.plan_count} plan${data.plan.plan_count === 1 ? '' : 's'}`} />
        </Grid>
      </Grid>

      {rows.length > 0 && (
        <Grid container spacing={2} mb={2}>
          <Grid item xs={12} md={6}>
            <PairedBarChart title="Activities planned vs implemented, by month" rows={rows}
              a={{ key: 'planned', name: 'Planned' }} b={{ key: 'implemented', name: 'Implemented' }} />
          </Grid>
          <Grid item xs={12} md={6}>
            <PairedBarChart title="Participants targeted vs reached, by month" rows={rows}
              a={{ key: 'target', name: 'Target' }} b={{ key: 'reached', name: 'Reached' }} />
          </Grid>
        </Grid>
      )}

      <Paper variant="outlined">
        <Typography variant="subtitle2" fontWeight={600} sx={{ px: 2, pt: 2 }}>Monthly overview</Typography>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell rowSpan={2} sx={headCell}>Month</TableCell>
                <TableCell colSpan={3} align="center" sx={headCell}>Activities</TableCell>
                <TableCell colSpan={3} align="center" sx={headCell}>Participants</TableCell>
                {groups.map(({ g, cats }) => (
                  <TableCell key={g} colSpan={cats.length} align="center" sx={{ ...headCell, color: 'text.secondary' }}>
                    {g === 'DEMOGRAPHIC' ? 'Of whom (demographic)' : 'Of whom (stakeholder)'}
                  </TableCell>
                ))}
                <TableCell rowSpan={2} align="right" sx={headCell}>Spent</TableCell>
              </TableRow>
              <TableRow sx={{ bgcolor: 'grey.100' }}>
                <TableCell align="right" sx={headCell}>Planned</TableCell>
                <TableCell align="right" sx={headCell}>Implemented</TableCell>
                <TableCell align="right" sx={headCell}>%</TableCell>
                <TableCell align="right" sx={headCell}>Target</TableCell>
                <TableCell align="right" sx={headCell}>Reached</TableCell>
                <TableCell align="right" sx={headCell}>%</TableCell>
                {groups.flatMap(({ cats }) => cats.map((cat) => (
                  <TableCell key={cat.id} align="right" sx={{ fontWeight: 600, fontSize: 12, minWidth: 80 }}>{cat.name}</TableCell>
                )))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => renderRow(r))}
              {renderRow(c, true)}
            </TableBody>
          </Table>
        </TableContainer>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ px: 2, py: 1.5 }}>
          "Of whom" columns are subsets of participants reached — one person can count in several — so they are not
          added together and need not sum to the total. A continuous activity counts once per month it runs.
        </Typography>
      </Paper>
    </Box>
  );
};

// ============================================================================
// BUDGET REGISTER
// ============================================================================

const BudgetReport: React.FC<{ planId: number; scope: MeReportScope }> = ({ planId, scope }) => {
  const { data, loading, error } = useReport<MeBudgetRegister>(() => getMeBudgetRegister(planId, scope), [planId, scope]);
  if (loading) return <Loading />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;
  const { rows, totals } = data;
  const multiPlan = new Set(rows.map((r) => r.plan_id)).size > 1;

  // Group rows under their output, with the output's plan and outcome as context.
  const groups: { key: string; heading: string; rows: typeof rows }[] = [];
  rows.forEach((r) => {
    const key = `${r.plan_id}-${r.output_id}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = {
        key,
        heading: `${multiPlan ? `${r.plan_title} · ` : ''}${r.outcome_code ? `${r.outcome_code} ` : ''}› ${r.output_code ? `${r.output_code} ` : ''}${r.output_title}`,
        rows: [],
      };
      groups.push(g);
    }
    g.rows.push(r);
  });

  const money = (v: number, flag = false) => (
    <Typography variant="body2" textAlign="right" color={flag && v < 0 ? 'error.main' : 'text.primary'} sx={{ whiteSpace: 'nowrap' }}>
      {formatMoney(v)}
    </Typography>
  );

  return (
    <Box>
      <Grid container spacing={2} mb={2}>
        <Grid item xs={6} md={3}><StatTile label="Budget" value={formatMoney(totals.budget)} /></Grid>
        <Grid item xs={6} md={3}><StatTile label="Allocated to schedules" value={formatMoney(totals.allocated)} sub={`${formatMoney(totals.unallocated)} unallocated`} /></Grid>
        <Grid item xs={6} md={3}><StatTile label="Spent" value={formatMoney(totals.spent)} sub={`${formatPercent(totals.utilisation_percent)} of budget`} /></Grid>
        <Grid item xs={6} md={3}>
          <StatTile label="Variance" value={<Box component="span" sx={{ color: totals.variance < 0 ? 'error.main' : 'inherit' }}>{formatMoney(totals.variance)}</Box>}
            sub={totals.variance < 0 ? 'Overspent' : 'Budget less spent'} />
        </Grid>
      </Grid>

      <Paper variant="outlined">
        {rows.length === 0 ? (
          <Typography color="text.secondary" textAlign="center" py={6}>No activities in scope.</Typography>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={headCell}>Code</TableCell>
                  <TableCell sx={headCell}>Activity</TableCell>
                  <TableCell sx={headCell}>Responsible</TableCell>
                  <TableCell sx={headCell}>Status</TableCell>
                  <TableCell sx={headCell} align="right">Budget</TableCell>
                  <TableCell sx={headCell} align="right">Allocated</TableCell>
                  <TableCell sx={headCell} align="right">Unallocated</TableCell>
                  <TableCell sx={headCell} align="right">Spent</TableCell>
                  <TableCell sx={headCell} align="right">Variance</TableCell>
                  <TableCell sx={headCell} align="right">Used</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {groups.map((g) => (
                  <React.Fragment key={g.key}>
                    <TableRow>
                      <TableCell colSpan={10} sx={{ bgcolor: 'grey.50', py: 0.75 }}>
                        <Typography variant="caption" fontWeight={600} color="text.secondary">{g.heading}</Typography>
                      </TableCell>
                    </TableRow>
                    {g.rows.map((r) => (
                      <TableRow key={r.activity_id} hover sx={{ opacity: r.status === 'CANCELLED' ? 0.6 : 1 }}>
                        <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                          <Link component={RouterLink} to={`/me/activities/${r.activity_id}`} underline="hover">{r.activity_code}</Link>
                        </TableCell>
                        <TableCell>
                          {r.title}
                          {r.is_continuous && <ContinuousIcon fontSize="inherit" color="action" sx={{ ml: 0.5, verticalAlign: 'middle' }} />}
                        </TableCell>
                        <TableCell>{r.responsible || '—'}</TableCell>
                        <TableCell><Chip size="small" label={ACTIVITY_STATUS_META[r.status].label} color={ACTIVITY_STATUS_META[r.status].color} /></TableCell>
                        <TableCell>{money(r.budget)}</TableCell>
                        <TableCell>{money(r.allocated)}</TableCell>
                        <TableCell>{money(r.unallocated, true)}</TableCell>
                        <TableCell>{money(r.spent)}</TableCell>
                        <TableCell>{money(r.variance, true)}</TableCell>
                        <TableCell><PercentCell value={r.utilisation_percent} /></TableCell>
                      </TableRow>
                    ))}
                  </React.Fragment>
                ))}
                <TableRow sx={{ '& td': { fontWeight: 700, borderTop: 2, borderColor: 'divider' } }}>
                  <TableCell colSpan={4}>Total</TableCell>
                  <TableCell>{money(totals.budget)}</TableCell>
                  <TableCell>{money(totals.allocated)}</TableCell>
                  <TableCell>{money(totals.unallocated, true)}</TableCell>
                  <TableCell>{money(totals.spent)}</TableCell>
                  <TableCell>{money(totals.variance, true)}</TableCell>
                  <TableCell><PercentCell value={totals.utilisation_percent} /></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        )}
        <Typography variant="caption" color="text.secondary" display="block" sx={{ px: 2, py: 1.5 }}>
          Allocated = sum of schedule allocations. Spent = sum of recorded spend. Variance = budget − spent (negative
          means overspent). A negative unallocated figure means schedules have been given more than the budget.
        </Typography>
      </Paper>
    </Box>
  );
};

// ============================================================================
// SCHEDULING REQUIRED
// ============================================================================

const SchedulingReport: React.FC<{ planId: number; scope: MeReportScope }> = ({ planId, scope }) => {
  const { data, loading, error } = useReport<MeSchedulingRequired>(() => getMeSchedulingRequired(planId, scope), [planId, scope]);
  if (loading) return <Loading />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;
  const multiPlan = new Set(data.rows.map((r) => r.plan_id)).size > 1;

  return (
    <Paper variant="outlined">
      {data.rows.length === 0 ? (
        <Alert severity="success" sx={{ m: 2 }}>Every open activity in scope has a confirmed schedule.</Alert>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 2 }}>
            {data.rows.length} activit{data.rows.length === 1 ? 'y needs' : 'ies need'} a confirmed month before
            {data.rows.length === 1 ? ' it' : ' they'} can be implemented and reported.
          </Typography>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={headCell}>Code</TableCell>
                  <TableCell sx={headCell}>Activity</TableCell>
                  {multiPlan && <TableCell sx={headCell}>Plan</TableCell>}
                  <TableCell sx={headCell}>Responsible</TableCell>
                  <TableCell sx={headCell}>Why</TableCell>
                  <TableCell sx={headCell}>To confirm</TableCell>
                  <TableCell sx={headCell} align="right">Budget</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.rows.map((r) => (
                  <TableRow key={r.activity_id} hover>
                    <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                      <Link component={RouterLink} to={`/me/activities/${r.activity_id}?tab=schedule`} underline="hover">{r.activity_code}</Link>
                    </TableCell>
                    <TableCell>
                      {r.title}
                      <Typography variant="caption" color="text.secondary" display="block">{r.output_code ? `${r.output_code} · ` : ''}{r.output_title}</Typography>
                    </TableCell>
                    {multiPlan && <TableCell>{r.plan_title}</TableCell>}
                    <TableCell>{r.responsible || <Typography component="span" variant="body2" color="text.disabled">Not assigned</Typography>}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {r.reasons.map((x) => <Chip key={x} size="small" variant="outlined" color="warning" label={x} />)}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      {r.to_confirm.length ? r.to_confirm.map((s) => (
                        <Typography key={s.id} variant="body2">
                          {s.location || 'No location'}
                          {s.scheduled_month ? ` (tentative ${formatMonth(monthKeyOf(s.scheduled_year, s.scheduled_month))})` : ''}
                        </Typography>
                      )) : '—'}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(r.budget)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Paper>
  );
};

// ============================================================================
// PYRAMID ROLL-UP
// ============================================================================

const collectIds = (n: MeRollupNode, out: number[] = []) => { out.push(n.id); n.children.forEach((c) => collectIds(c, out)); return out; };

const RollupReport: React.FC<{ planId: number; periodStart: string; periodEnd: string }> = ({ planId, periodStart, periodEnd }) => {
  const [asOf, setAsOf] = useState('');
  const { data, loading, error } = useReport<MeRollup>(() => getMeRollup(planId, asOf || undefined), [planId, asOf]);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const months = useMemo(() => monthsBetween(periodStart, periodEnd), [periodStart, periodEnd]);

  const toggle = (id: number) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const renderNode = (n: MeRollupNode, depth: number): React.ReactNode[] => {
    const t = n.total;
    const open = !collapsed.has(n.id);
    const row = (
      <TableRow key={n.id} hover>
        <TableCell sx={{ pl: 1 + depth * 3 }}>
          <Stack direction="row" alignItems="center" spacing={0.5}>
            {n.children.length ? (
              <IconButton size="small" onClick={() => toggle(n.id)}>{open ? <ExpandIcon fontSize="small" /> : <CollapseIcon fontSize="small" />}</IconButton>
            ) : <Box sx={{ width: 34 }} />}
            <Box>
              <Link component={RouterLink} to={`/me/plans/${n.id}`} underline="hover" fontWeight={depth === 0 ? 700 : 500}>{n.title}</Link>
              <Typography variant="caption" color="text.secondary" display="block">
                {PLAN_LEVEL_LABELS[n.plan_level]} · {PLAN_STATUS_META[n.status].label}
                {n.children.length ? ` · own activities ${n.own.activity_count}` : ''}
              </Typography>
            </Box>
          </Stack>
        </TableCell>
        <TableCell align="right">{t.activity_count}</TableCell>
        <TableCell align="right">{t.status_counts.COMPLETED || 0}</TableCell>
        <TableCell align="right">{t.implemented} / {t.planned}</TableCell>
        <TableCell><PercentCell value={t.implementation_percent} /></TableCell>
        <TableCell align="right">{t.reached.toLocaleString()} / {t.target.toLocaleString()}</TableCell>
        <TableCell><PercentCell value={t.reach_percent} /></TableCell>
        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(t.budget)}</TableCell>
        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(t.spent)}</TableCell>
        <TableCell><PercentCell value={t.utilisation_percent} /></TableCell>
      </TableRow>
    );
    return open ? [row, ...n.children.flatMap((c) => renderNode(c, depth + 1))] : [row];
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} mb={2}>
        <TextField select size="small" label="Figures up to" value={asOf} sx={{ minWidth: 200 }}
          onChange={(e) => setAsOf(e.target.value)}>
          <MenuItem value="">Whole period</MenuItem>
          {months.map((m) => <MenuItem key={m.key} value={m.key}>End of {formatMonth(m.key)}</MenuItem>)}
        </TextField>
        <Typography variant="body2" color="text.secondary">
          Each row totals its own activities and every plan beneath it.
          {asOf ? ' Planned, implemented, reach and spend count only months up to the one chosen.' : ''}
        </Typography>
        {data && (
          <Stack direction="row" spacing={0.5} sx={{ ml: { sm: 'auto' } }}>
            <Link component="button" variant="body2" onClick={() => setCollapsed(new Set())}>Expand all</Link>
            <Typography variant="body2" color="text.disabled">·</Typography>
            <Link component="button" variant="body2" onClick={() => setCollapsed(new Set(collectIds(data.tree)))}>Collapse all</Link>
          </Stack>
        )}
      </Stack>
      {loading ? <Loading /> : error ? <Alert severity="error">{error}</Alert> : data && (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={{ ...headCell, minWidth: 300 }}>Plan</TableCell>
                  <TableCell sx={headCell} align="right">Activities</TableCell>
                  <TableCell sx={headCell} align="right">Completed</TableCell>
                  <TableCell sx={headCell} align="right">Implemented / planned</TableCell>
                  <TableCell sx={headCell} align="right">%</TableCell>
                  <TableCell sx={headCell} align="right">Reached / target</TableCell>
                  <TableCell sx={headCell} align="right">%</TableCell>
                  <TableCell sx={headCell} align="right">Budget</TableCell>
                  <TableCell sx={headCell} align="right">Spent</TableCell>
                  <TableCell sx={headCell} align="right">Used</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>{renderNode(data.tree, 0)}</TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
};

// ============================================================================
// PANEL
// ============================================================================

interface PanelProps {
  planId: number;
  periodStart: string;
  periodEnd: string;
  /** Whether the plan has child plans (the scope toggle only matters then). */
  hasChildren: boolean;
}

const TAB_KEY = 'me.reports.tab';
const readTab = (): ReportTab => {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return t === 'budget' || t === 'scheduling' || t === 'rollup' ? t : 'overview';
  } catch { return 'overview'; }
};

const MeReports: React.FC<PanelProps> = ({ planId, periodStart, periodEnd, hasChildren }) => {
  const [tab, setTab] = useState<ReportTab>(readTab);
  const [scope, setScope] = useState<MeReportScope>('tree');

  const changeTab = (t: ReportTab) => {
    setTab(t);
    try { localStorage.setItem(TAB_KEY, t); } catch { /* per-viewer convenience only */ }
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1} mb={2}>
        <Tabs value={tab} onChange={(_, v) => changeTab(v)} variant="scrollable" allowScrollButtonsMobile>
          <Tab value="overview" label="Monthly overview" />
          <Tab value="budget" label="Activity & budget register" />
          <Tab value="scheduling" label="Scheduling required" />
          <Tab value="rollup" label="Pyramid roll-up" />
        </Tabs>
        {hasChildren && tab !== 'rollup' && (
          <ToggleButtonGroup size="small" exclusive value={scope} onChange={(_, v) => v && setScope(v)}>
            <ToggleButton value="tree">Include child plans</ToggleButton>
            <ToggleButton value="self">This plan only</ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>

      {tab === 'overview' && <OverviewReport planId={planId} scope={scope} />}
      {tab === 'budget' && <BudgetReport planId={planId} scope={scope} />}
      {tab === 'scheduling' && <SchedulingReport planId={planId} scope={scope} />}
      {tab === 'rollup' && <RollupReport planId={planId} periodStart={periodStart} periodEnd={periodEnd} />}
    </Box>
  );
};

export default MeReports;
