/**
 * M&E Plans — the pyramid.
 *
 * Tree view nests every plan under the plan it feeds (3-year strategic ->
 * annual -> 6-month -> quarterly -> monthly), with each plan's progress
 * rolled up from everything beneath it. List view is flat and filterable.
 *
 * Departmentalised: the Super Admin sees every department and can focus on
 * one; everyone else sees their own department plus organisation-wide plans.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Stack, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Chip, IconButton, CircularProgress, TextField, MenuItem, ToggleButton, ToggleButtonGroup,
  Alert, Tooltip, Link, InputAdornment,
} from '@mui/material';
import {
  Add as AddIcon, AccountTree as TreeIcon, ViewList as ListIcon, ExpandMore as ExpandIcon,
  ChevronRight as CollapseIcon, UnfoldMore as ExpandAllIcon, UnfoldLess as CollapseAllIcon, Search as SearchIcon,
} from '@mui/icons-material';

import { useAuthStore } from '../../store/authStore';
import { MePlan, MePlanLevel, MePlanStatus, MePlanTreeNode, MeRollupSummary } from '../../types';
import { getMeOverview, getMePlanTree, listMePlans, meErrorMessage } from '../../services/meService';
import MePlanDialog from '../../components/me/MePlanDialog';
import {
  PLAN_LEVELS, PLAN_LEVEL_LABELS, PLAN_STATUS_META, formatMoney, formatPeriod, useMeContext, useMeLookups,
} from '../../components/me/meShared';
import { DepartmentScope, MePageHeader, PercentCellBar } from '../../components/me/MeWidgets';

type ViewMode = 'tree' | 'list';

const VIEW_KEY = 'me.plans.view';
const DEPT_KEY = 'me.home.department';
const readView = (): ViewMode => {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tree'; } catch { return 'tree'; }
};
const readDept = (): number | '' => {
  try { return Number(localStorage.getItem(DEPT_KEY)) || ''; } catch { return ''; }
};

const LEVEL_TINT: Record<MePlanLevel, string> = {
  STRATEGIC_3YR: 'primary.dark', STRATEGIC_2YR: 'primary.dark', ANNUAL: 'primary.main',
  SIX_MONTH: 'info.main', QUARTERLY: 'info.light', MONTHLY: 'grey.500',
};

const PlanStatusChip: React.FC<{ status: MePlanStatus }> = ({ status }) => (
  <Chip size="small" label={PLAN_STATUS_META[status].label} color={PLAN_STATUS_META[status].color}
    variant={status === 'DRAFT' ? 'outlined' : 'filled'} />
);

const collectIds = (nodes: MePlanTreeNode[], out: number[] = []): number[] => {
  nodes.forEach((n) => { out.push(n.id); collectIds(n.children, out); });
  return out;
};

/** Keep only the given department's plans, re-rooting where a parent is filtered away. */
const filterTree = (nodes: MePlanTreeNode[], deptId: number): MePlanTreeNode[] =>
  nodes.flatMap((n) => {
    const kids = filterTree(n.children, deptId);
    return n.department_id === deptId ? [{ ...n, children: kids }] : kids;
  });

const ProgressCells: React.FC<{ s?: MeRollupSummary }> = ({ s }) => {
  if (!s || !s.activity_count) {
    return (
      <>
        <TableCell colSpan={3}><Typography variant="caption" color="text.disabled">No activities yet</Typography></TableCell>
      </>
    );
  }
  const over = s.budget > 0 && s.spent > s.budget;
  return (
    <>
      <TableCell><PercentCellBar value={s.implementation_percent} caption={`${s.implemented}/${s.planned}`} /></TableCell>
      <TableCell><PercentCellBar value={s.target ? s.reach_percent : null} caption={s.reached.toLocaleString()} /></TableCell>
      <TableCell><PercentCellBar value={s.budget ? s.utilisation_percent : null} over={over} caption={formatMoney(s.spent)} /></TableCell>
    </>
  );
};

const MePlansPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const context = useMeContext(user?.id);
  const lookups = useMeLookups();

  const [view, setView] = useState<ViewMode>(readView);
  const [department, setDepartment] = useState<number | ''>(readDept);
  const [tree, setTree] = useState<MePlanTreeNode[]>([]);
  const [plans, setPlans] = useState<MePlan[]>([]);
  const [progress, setProgress] = useState<Map<number, MeRollupSummary>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<number> | null>(null);

  const [level, setLevel] = useState<MePlanLevel | ''>('');
  const [status, setStatus] = useState<MePlanStatus | ''>('');
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  // "New plan" on the Overview page lands here with ?new=1.
  const [dialogOpen, setDialogOpen] = useState(searchParams.get('new') === '1');
  useEffect(() => {
    if (searchParams.get('new')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, p, o] = await Promise.all([getMePlanTree(), listMePlans(), getMeOverview()]);
      setTree(t);
      setPlans(p);
      setProgress(new Map(o.plans.map((x) => [x.id, x.total])));
      setExpanded((prev) => prev || new Set(collectIds(t)));
    } catch (err) {
      setError(meErrorMessage(err, 'Could not load plans'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const deptFilter = context?.can_view_all_departments && department ? department : null;

  const changeView = (v: ViewMode | null) => {
    if (!v) return;
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-viewer convenience only */ }
  };
  const changeDepartment = (id: number | '') => {
    setDepartment(id);
    try { localStorage.setItem(DEPT_KEY, id ? String(id) : ''); } catch { /* per-viewer convenience only */ }
  };

  const toggle = (id: number) => setExpanded((prev) => {
    const next = new Set(prev || []);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const shownTree = useMemo(() => (deptFilter ? filterTree(tree, deptFilter) : tree), [tree, deptFilter]);
  const deptsWithPlans = useMemo(() => Array.from(new Set(plans.map((p) => p.department_id).filter((x) => x != null))) as number[], [plans]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter((p) =>
      (!deptFilter || p.department_id === deptFilter) &&
      (!level || p.plan_level === level) &&
      (!status || p.status === status) &&
      (!q || p.title.toLowerCase().includes(q)));
  }, [plans, deptFilter, level, status, search]);

  const openPlan = (id: number) => navigate(`/me/plans/${id}`);

  const renderTreeRows = (nodes: MePlanTreeNode[], depth: number): React.ReactNode[] =>
    nodes.flatMap((n) => {
      const isOpen = Boolean(expanded && expanded.has(n.id));
      const row = (
        <TableRow key={n.id} hover>
          <TableCell sx={{ pl: 1 + depth * 3.5, minWidth: 380 }}>
            <Stack direction="row" alignItems="center" spacing={0.5}>
              {n.children.length ? (
                <IconButton size="small" onClick={() => toggle(n.id)} aria-label={isOpen ? 'Collapse' : 'Expand'}>
                  {isOpen ? <ExpandIcon fontSize="small" /> : <CollapseIcon fontSize="small" />}
                </IconButton>
              ) : <Box sx={{ width: 34 }} />}
              <Box sx={{ width: 4, alignSelf: 'stretch', borderRadius: 2, bgcolor: LEVEL_TINT[n.plan_level], mr: 1 }} />
              <Box>
                <Link component="button" underline="hover" onClick={() => openPlan(n.id)}
                  sx={{ fontWeight: depth === 0 ? 700 : 600, textAlign: 'left', color: 'text.primary' }}>
                  {n.title}
                </Link>
                <Typography variant="caption" color="text.secondary" display="block">
                  {PLAN_LEVEL_LABELS[n.plan_level]} · {formatPeriod(n.period_start_date, n.period_end_date)}
                </Typography>
              </Box>
            </Stack>
          </TableCell>
          <TableCell>{n.department_code ? <Chip size="small" variant="outlined" label={n.department_code} /> : <Typography variant="caption" color="text.secondary">Org-wide</Typography>}</TableCell>
          <TableCell align="right">{progress.get(n.id)?.activity_count ?? n.activity_count}</TableCell>
          <ProgressCells s={progress.get(n.id)} />
          <TableCell><PlanStatusChip status={n.status} /></TableCell>
        </TableRow>
      );
      return isOpen ? [row, ...renderTreeRows(n.children, depth + 1)] : [row];
    });

  const empty = view === 'tree' ? shownTree.length === 0 : filteredPlans.length === 0;

  return (
    <Box>
      <MePageHeader
        title="Plans & results"
        subtitle="Each plan feeds the one above it. Progress rolls up from every plan beneath, to the end of this month."
        actions={(
          <>
            <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => changeView(v)} sx={{ bgcolor: 'background.paper' }}>
              <ToggleButton value="tree"><TreeIcon fontSize="small" sx={{ mr: 0.5 }} />Pyramid</ToggleButton>
              <ToggleButton value="list"><ListIcon fontSize="small" sx={{ mr: 0.5 }} />List</ToggleButton>
            </ToggleButtonGroup>
            {context?.can_author_plans && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>New plan</Button>
            )}
          </>
        )}
      />

      <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderRadius: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} flexWrap="wrap" useFlexGap>
          <DepartmentScope context={context} lookups={lookups} value={department} onChange={changeDepartment} limitTo={deptsWithPlans} />
          {view === 'list' && (
            <>
              <TextField size="small" placeholder="Search plans" value={search} onChange={(e) => setSearch(e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
                sx={{ minWidth: 220 }} />
              <TextField select size="small" label="Level" value={level} sx={{ minWidth: 160 }}
                onChange={(e) => setLevel(e.target.value as MePlanLevel | '')}>
                <MenuItem value="">All levels</MenuItem>
                {PLAN_LEVELS.map((l) => <MenuItem key={l} value={l}>{PLAN_LEVEL_LABELS[l]}</MenuItem>)}
              </TextField>
              <TextField select size="small" label="Status" value={status} sx={{ minWidth: 140 }}
                onChange={(e) => setStatus(e.target.value as MePlanStatus | '')}>
                <MenuItem value="">Any status</MenuItem>
                {(Object.keys(PLAN_STATUS_META) as MePlanStatus[]).map((s) => (
                  <MenuItem key={s} value={s}>{PLAN_STATUS_META[s].label}</MenuItem>
                ))}
              </TextField>
            </>
          )}
          {view === 'tree' && !empty && (
            <Stack direction="row" spacing={0.5} sx={{ ml: { md: 'auto' } }}>
              <Tooltip title="Expand all"><IconButton size="small" onClick={() => setExpanded(new Set(collectIds(tree)))}><ExpandAllIcon fontSize="small" /></IconButton></Tooltip>
              <Tooltip title="Collapse all"><IconButton size="small" onClick={() => setExpanded(new Set())}><CollapseAllIcon fontSize="small" /></IconButton></Tooltip>
            </Stack>
          )}
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        {loading ? (
          <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
        ) : empty ? (
          <Box py={6} textAlign="center">
            <Typography color="text.secondary">{plans.length ? 'No plans match.' : 'No plans yet.'}</Typography>
            {!plans.length && context?.can_author_plans && (
              <Button sx={{ mt: 2 }} variant="outlined" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>Create the first plan</Button>
            )}
          </Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Plan</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Dept</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Activities</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 160 }}>Implementation</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 160 }}>Reach</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 170 }}>Budget used</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {view === 'tree' ? renderTreeRows(shownTree, 0) : filteredPlans.map((p) => (
                  <TableRow key={p.id} hover sx={{ cursor: 'pointer' }} onClick={() => openPlan(p.id)}>
                    <TableCell sx={{ minWidth: 300 }}>
                      <Typography variant="body2" fontWeight={600}>{p.title}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {PLAN_LEVEL_LABELS[p.plan_level]} · {formatPeriod(p.period_start_date, p.period_end_date)}
                        {p.parent_title ? ` · under ${p.parent_title}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell>{p.department_code ? <Chip size="small" variant="outlined" label={p.department_code} /> : <Typography variant="caption" color="text.secondary">Org-wide</Typography>}</TableCell>
                    <TableCell align="right">{progress.get(p.id)?.activity_count ?? p.activity_count}</TableCell>
                    <ProgressCells s={progress.get(p.id)} />
                    <TableCell><PlanStatusChip status={p.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
      <Typography variant="caption" color="text.secondary" display="block" mt={1}>
        Activities and progress include every plan beneath. Implementation counts what was due by the end of this month.
      </Typography>

      {context && (
        <MePlanDialog open={dialogOpen} context={context} onClose={() => setDialogOpen(false)}
          onSaved={(p) => { setDialogOpen(false); navigate(`/me/plans/${p.id}`); }} />
      )}
    </Box>
  );
};

export default MePlansPage;
