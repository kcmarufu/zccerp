/**
 * One M&E plan: where it sits in the pyramid, its details, its results
 * framework, and the child plans that feed it.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Stack, Chip, CircularProgress, Alert, Tabs, Tab, Breadcrumbs,
  Link, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Grid,
} from '@mui/material';
import {
  Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon, ArrowBack as BackIcon,
  TaskAlt as ImplIcon, Groups as ReachIcon, AccountBalanceWallet as BudgetIcon, Assignment as ActivitiesIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';

import { useAuthStore } from '../../store/authStore';
import { MePlan, MeRollupSummary } from '../../types';
import { deleteMePlan, getMePlan, getMeRollup, meErrorMessage } from '../../services/meService';
import { KpiRow } from '../../components/me/MeWidgets';
import MePlanDialog from '../../components/me/MePlanDialog';
import MeFrameworkPanel from '../../components/me/MeFrameworkPanel';
import MeReports from '../../components/me/MeReports';
import {
  PLAN_LEVEL_LABELS, PLAN_STATUS_META, childLevelsOf, formatMonth, formatPeriod, useMeContext,
} from '../../components/me/meShared';

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

type TabKey = 'framework' | 'children' | 'dashboards';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Box>
    <Typography variant="caption" color="text.secondary">{label}</Typography>
    <Typography variant="body2">{children}</Typography>
  </Box>
);

const MePlanDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const planId = Number(id);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuthStore();
  const context = useMeContext(user?.id);

  const [plan, setPlan] = useState<MePlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [childOpen, setChildOpen] = useState(false);
  const [summary, setSummary] = useState<MeRollupSummary | null>(null);

  const tabParam = searchParams.get('tab');
  const tab: TabKey = tabParam === 'children' || tabParam === 'dashboards' ? tabParam : 'framework';
  const setTab = (t: TabKey) => setSearchParams(t === 'framework' ? {} : { tab: t }, { replace: true });

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, r] = await Promise.all([getMePlan(planId), getMeRollup(planId, thisMonth()).catch(() => null)]);
      setPlan(p);
      setSummary(r ? r.tree.total : null);
    } catch (err) {
      setError(meErrorMessage(err, 'Could not load this plan'));
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const handleDelete = async () => {
    if (!plan) return;
    if (!window.confirm(`Delete the plan "${plan.title}"? This cannot be undone.`)) return;
    try {
      await deleteMePlan(plan.id);
      toast.success('Plan deleted');
      navigate(plan.parent_plan_id ? `/me/plans/${plan.parent_plan_id}?tab=children` : '/me/plans');
    } catch (err) {
      toast.error(meErrorMessage(err, 'Could not delete the plan'));
    }
  };

  if (loading) return <Box display="flex" justifyContent="center" py={8}><CircularProgress /></Box>;
  if (error || !plan) {
    return (
      <Box>
        <Button startIcon={<BackIcon />} onClick={() => navigate('/me/plans')} sx={{ mb: 2 }}>All plans</Button>
        <Alert severity="error">{error || 'Plan not found'}</Alert>
      </Box>
    );
  }

  const canAddChild = Boolean(context?.can_author_plans) && childLevelsOf(plan.plan_level).length > 0 && plan.status !== 'CLOSED';
  // Authors may build the framework under an organisation-wide plan, but only
  // the Super Admin changes that plan's own details (the API enforces this).
  const canEditDetails = plan.can_edit && (Boolean(context?.is_admin) || plan.department_id != null);
  const status = PLAN_STATUS_META[plan.status];
  const children = plan.children || [];

  return (
    <Box>
      <Breadcrumbs sx={{ mb: 1 }}>
        <Link component={RouterLink} to="/me/plans" underline="hover" color="inherit">Plans</Link>
        {(plan.ancestors || []).map((a) => (
          <Link key={a.id} component={RouterLink} to={`/me/plans/${a.id}`} underline="hover" color="inherit">
            {a.title}
          </Link>
        ))}
        <Typography color="text.primary">{plan.title}</Typography>
      </Breadcrumbs>

      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between"
        alignItems={{ md: 'flex-start' }} spacing={2} mb={2}>
        <Box>
          <Typography variant="overline" color="primary" fontWeight={700} letterSpacing={1}>
            {PLAN_LEVEL_LABELS[plan.plan_level]} plan{plan.department_code ? ` · ${plan.department_code}` : ' · Organisation-wide'}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h5" fontWeight={700}>{plan.title}</Typography>
            <Chip size="small" label={PLAN_LEVEL_LABELS[plan.plan_level]} color="primary" variant="outlined" />
            <Chip size="small" label={status.label} color={status.color} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {plan.department_name || 'Organisation-wide'} · {formatPeriod(plan.period_start_date, plan.period_end_date)}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {canAddChild && (
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setChildOpen(true)}>Add child plan</Button>
          )}
          {canEditDetails && (
            <Button variant="outlined" startIcon={<EditIcon />} onClick={() => setEditOpen(true)}>Edit</Button>
          )}
          {canEditDetails && (
            <Button variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={handleDelete}
              disabled={plan.child_count > 0 || plan.activity_count > 0}
              title={plan.child_count > 0 || plan.activity_count > 0 ? 'Remove its child plans and activities first' : ''}>
              Delete
            </Button>
          )}
        </Stack>
      </Stack>

      {summary && summary.activity_count > 0 && (
        <Box mb={2}>
          <KpiRow s={summary} asOfLabel={`by end of ${formatMonth(thisMonth())}`}
            icons={[<ImplIcon key="i" />, <ReachIcon key="r" />, <BudgetIcon key="b" />, <ActivitiesIcon key="a" />]} />
          {children.length > 0 && (
            <Typography variant="caption" color="text.secondary" display="block" mt={0.75}>
              Includes {children.length === 1 ? 'the child plan' : `all ${children.length} child plans`} beneath this one.
            </Typography>
          )}
        </Box>
      )}

      <Paper variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
        <Grid container spacing={2}>
          <Grid item xs={6} md={2}><Field label="Level">{PLAN_LEVEL_LABELS[plan.plan_level]}</Field></Grid>
          <Grid item xs={6} md={2}><Field label="Fiscal year">{plan.fiscal_year || '—'}</Field></Grid>
          <Grid item xs={6} md={3}>
            <Field label="Feeds into">
              {!plan.parent_plan_id ? 'Top level'
                : (plan.ancestors || []).some((a) => a.id === plan.parent_plan_id)
                  ? <Link component={RouterLink} to={`/me/plans/${plan.parent_plan_id}`}>{plan.parent_title}</Link>
                  : plan.parent_title}
            </Field>
          </Grid>
          <Grid item xs={6} md={3}>
            <Field label="Project">{plan.project_code ? `${plan.project_code} · ${plan.project_name}` : '—'}</Field>
          </Grid>
          <Grid item xs={12} md={2}><Field label="Created by">{plan.created_by_name || '—'}</Field></Grid>
          {plan.description && (
            <Grid item xs={12}><Field label="Description"><span style={{ whiteSpace: 'pre-wrap' }}>{plan.description}</span></Field></Grid>
          )}
        </Grid>
      </Paper>

      <Paper variant="outlined" sx={{ mb: 2, borderRadius: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ px: 1 }}>
          <Tab value="framework" label={`Results framework (${plan.activity_count} activities)`} />
          <Tab value="children" label={`Child plans (${children.length})`} />
          <Tab value="dashboards" label="Dashboards" />
        </Tabs>
      </Paper>

      {tab === 'framework' && <MeFrameworkPanel plan={plan} onChanged={load} />}

      {tab === 'dashboards' && (
        <MeReports key={plan.id} planId={plan.id} periodStart={plan.period_start_date}
          periodEnd={plan.period_end_date} hasChildren={children.length > 0} />
      )}

      {tab === 'children' && (
        <Paper variant="outlined">
          {children.length === 0 ? (
            <Box py={6} textAlign="center">
              <Typography color="text.secondary">No plans feed into this one yet.</Typography>
              {canAddChild && (
                <Button sx={{ mt: 2 }} variant="outlined" startIcon={<AddIcon />} onClick={() => setChildOpen(true)}>
                  Add child plan
                </Button>
              )}
            </Box>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: 'grey.100' }}>
                    <TableCell sx={{ fontWeight: 700 }}>Plan</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Level</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Department</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Period</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="center">Child plans</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="center">Activities</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {children.map((c) => (
                    <TableRow key={c.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/me/plans/${c.id}`)}>
                      <TableCell><Typography variant="body2" fontWeight={500}>{c.title}</Typography></TableCell>
                      <TableCell>{PLAN_LEVEL_LABELS[c.plan_level]}</TableCell>
                      <TableCell>{c.department_code || <em>Organisation-wide</em>}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatPeriod(c.period_start_date, c.period_end_date)}</TableCell>
                      <TableCell align="center">{c.child_count}</TableCell>
                      <TableCell align="center">{c.activity_count}</TableCell>
                      <TableCell>
                        <Chip size="small" label={PLAN_STATUS_META[c.status].label} color={PLAN_STATUS_META[c.status].color} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Paper>
      )}

      {context && (
        <>
          <MePlanDialog open={editOpen} context={context} plan={plan}
            onClose={() => setEditOpen(false)}
            onSaved={() => { setEditOpen(false); load(); }} />
          <MePlanDialog open={childOpen} context={context} parent={plan}
            onClose={() => setChildOpen(false)}
            onSaved={(p) => { setChildOpen(false); navigate(`/me/plans/${p.id}`); }} />
        </>
      )}
    </Box>
  );
};

export default MePlanDetailPage;
