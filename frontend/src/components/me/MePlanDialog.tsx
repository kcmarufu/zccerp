/**
 * Create or edit an M&E plan.
 *
 * The pyramid rules are enforced by the API (a child must be a lower level
 * than its parent and sit inside its period); the dialog narrows the choices
 * to match so most mistakes never reach the server.
 *
 * Non-admin authors always plan for their own department, so they are shown
 * that department rather than offered a choice.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem,
  Grid, Alert, CircularProgress, Typography,
} from '@mui/material';
import { toast } from 'react-toastify';

import { MeContext, MePlan, MePlanLevel, MePlanPayload, MePlanStatus } from '../../types';
import { createMePlan, listMePlans, updateMePlan, meErrorMessage } from '../../services/meService';
import { PLAN_LEVELS, PLAN_LEVEL_LABELS, PLAN_STATUS_META, childLevelsOf, useMeLookups } from './meShared';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (plan: MePlan) => void;
  context: MeContext;
  /** Edit this plan; omit to create. */
  plan?: MePlan | null;
  /** Create a child under this plan. */
  parent?: MePlan | null;
}

interface FormState {
  title: string;
  plan_level: MePlanLevel | '';
  parent_plan_id: number | '';
  department_id: number | '';
  project_id: number | '';
  period_start_date: string;
  period_end_date: string;
  fiscal_year: string;
  status: MePlanStatus;
  description: string;
}

const emptyForm = (parent?: MePlan | null): FormState => ({
  title: '',
  plan_level: parent ? (childLevelsOf(parent.plan_level)[0] || '') : '',
  parent_plan_id: parent ? parent.id : '',
  department_id: parent && parent.department_id ? parent.department_id : '',
  project_id: parent && parent.project_id ? parent.project_id : '',
  period_start_date: parent ? parent.period_start_date : '',
  period_end_date: parent ? parent.period_end_date : '',
  fiscal_year: parent && parent.fiscal_year ? String(parent.fiscal_year) : '',
  status: 'DRAFT',
  description: '',
});

const fromPlan = (p: MePlan): FormState => ({
  title: p.title,
  plan_level: p.plan_level,
  parent_plan_id: p.parent_plan_id || '',
  department_id: p.department_id || '',
  project_id: p.project_id || '',
  period_start_date: p.period_start_date,
  period_end_date: p.period_end_date,
  fiscal_year: p.fiscal_year ? String(p.fiscal_year) : '',
  status: p.status,
  description: p.description || '',
});

const MePlanDialog: React.FC<Props> = ({ open, onClose, onSaved, context, plan, parent }) => {
  const lookups = useMeLookups();
  const [form, setForm] = useState<FormState>(emptyForm(parent));
  const [allPlans, setAllPlans] = useState<MePlan[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = Boolean(plan);

  useEffect(() => {
    if (!open) return;
    setForm(plan ? fromPlan(plan) : emptyForm(parent));
    setError(null);
    listMePlans().then(setAllPlans).catch(() => setAllPlans([]));
  }, [open, plan, parent]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const selectedParent = useMemo(
    () => allPlans.find((p) => p.id === form.parent_plan_id) || (parent && parent.id === form.parent_plan_id ? parent : null),
    [allPlans, form.parent_plan_id, parent]
  );

  // A plan may hang under anything of a higher level (and never under itself).
  const parentOptions = useMemo(() => allPlans.filter((p) => {
    if (plan && p.id === plan.id) return false;
    return p.plan_level !== 'MONTHLY';
  }), [allPlans, plan]);

  const levelOptions = selectedParent ? childLevelsOf(selectedParent.plan_level) : PLAN_LEVELS;

  const handleParentChange = (value: number | '') => {
    const p = allPlans.find((x) => x.id === value) || null;
    setForm((f) => {
      const next = { ...f, parent_plan_id: value };
      if (p) {
        const allowed = childLevelsOf(p.plan_level);
        if (!f.plan_level || !allowed.includes(f.plan_level as MePlanLevel)) next.plan_level = allowed[0] || '';
        if (!f.period_start_date) next.period_start_date = p.period_start_date;
        if (!f.period_end_date) next.period_end_date = p.period_end_date;
        if (!f.fiscal_year && p.fiscal_year) next.fiscal_year = String(p.fiscal_year);
      }
      return next;
    });
  };

  const ownDepartment = lookups?.departments.find((d) => d.id === context.department_id);

  const handleSave = async () => {
    setError(null);
    if (!form.title.trim()) { setError('Title is required'); return; }
    if (!form.plan_level) { setError('Choose a plan level'); return; }
    if (!form.period_start_date || !form.period_end_date) { setError('Period start and end dates are required'); return; }
    if (form.period_end_date < form.period_start_date) { setError('Period end must be on or after its start'); return; }

    const payload: MePlanPayload = {
      title: form.title.trim(),
      plan_level: form.plan_level as MePlanLevel,
      parent_plan_id: form.parent_plan_id || null,
      project_id: form.project_id || null,
      period_start_date: form.period_start_date,
      period_end_date: form.period_end_date,
      fiscal_year: form.fiscal_year ? Number(form.fiscal_year) : null,
      status: form.status,
      description: form.description.trim() || null,
    };
    if (context.is_admin) payload.department_id = form.department_id || null;

    setSaving(true);
    try {
      const saved = isEdit ? await updateMePlan(plan!.id, payload) : await createMePlan(payload);
      toast.success(isEdit ? 'Plan updated' : 'Plan created');
      onSaved(saved);
    } catch (err) {
      setError(meErrorMessage(err, 'Could not save the plan'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>{isEdit ? 'Edit plan' : parent ? `New plan under "${parent.title}"` : 'New plan'}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12}>
            <TextField fullWidth required label="Title" value={form.title}
              onChange={(e) => set('title', e.target.value)} inputProps={{ maxLength: 255 }} />
          </Grid>

          <Grid item xs={12} md={6}>
            <TextField select fullWidth label="Parent plan" value={form.parent_plan_id}
              disabled={Boolean(parent)}
              helperText="The plan this one feeds into. Leave empty for a top-level plan."
              onChange={(e) => handleParentChange(e.target.value === '' ? '' : Number(e.target.value))}>
              <MenuItem value="">None (top level)</MenuItem>
              {parentOptions.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {PLAN_LEVEL_LABELS[p.plan_level]} · {p.title}
                </MenuItem>
              ))}
              {parent && !parentOptions.some((p) => p.id === parent.id) && (
                <MenuItem value={parent.id}>{PLAN_LEVEL_LABELS[parent.plan_level]} · {parent.title}</MenuItem>
              )}
            </TextField>
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField select fullWidth required label="Plan level" value={form.plan_level}
              helperText={selectedParent ? `Must be below ${PLAN_LEVEL_LABELS[selectedParent.plan_level]}` : ' '}
              onChange={(e) => set('plan_level', e.target.value as MePlanLevel)}>
              {levelOptions.map((l) => <MenuItem key={l} value={l}>{PLAN_LEVEL_LABELS[l]}</MenuItem>)}
            </TextField>
          </Grid>

          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth required type="date" label="Period start" InputLabelProps={{ shrink: true }}
              value={form.period_start_date} onChange={(e) => set('period_start_date', e.target.value)}
              inputProps={selectedParent ? { min: selectedParent.period_start_date, max: selectedParent.period_end_date } : {}} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth required type="date" label="Period end" InputLabelProps={{ shrink: true }}
              value={form.period_end_date} onChange={(e) => set('period_end_date', e.target.value)}
              inputProps={selectedParent ? { min: selectedParent.period_start_date, max: selectedParent.period_end_date } : {}} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth type="number" label="Fiscal year" value={form.fiscal_year}
              onChange={(e) => set('fiscal_year', e.target.value)} inputProps={{ min: 2000, max: 2100 }} />
          </Grid>

          <Grid item xs={12} sm={6} md={4}>
            {context.is_admin ? (
              <TextField select fullWidth label="Department" value={form.department_id}
                onChange={(e) => set('department_id', e.target.value === '' ? '' : Number(e.target.value))}>
                <MenuItem value="">Organisation-wide</MenuItem>
                {(lookups?.departments || []).map((d) => (
                  <MenuItem key={d.id} value={d.id}>{d.department_name}</MenuItem>
                ))}
              </TextField>
            ) : (
              <TextField fullWidth label="Department" value={ownDepartment ? ownDepartment.department_name : context.department_code}
                disabled helperText="Plans you create belong to your department" />
            )}
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField select fullWidth label="Project (optional)" value={form.project_id}
              onChange={(e) => set('project_id', e.target.value === '' ? '' : Number(e.target.value))}>
              <MenuItem value="">None</MenuItem>
              {(lookups?.projects || []).map((p) => (
                <MenuItem key={p.id} value={p.id}>{p.project_code} · {p.project_name}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField select fullWidth label="Status" value={form.status}
              helperText={form.status === 'CLOSED' ? 'A closed plan is frozen' : ' '}
              onChange={(e) => set('status', e.target.value as MePlanStatus)}>
              {(Object.keys(PLAN_STATUS_META) as MePlanStatus[]).map((s) => (
                <MenuItem key={s} value={s}>{PLAN_STATUS_META[s].label}</MenuItem>
              ))}
            </TextField>
          </Grid>

          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={2} label="Description" value={form.description}
              onChange={(e) => set('description', e.target.value)} />
          </Grid>
          {!lookups && (
            <Grid item xs={12}>
              <Typography variant="caption" color="text.secondary">Loading departments and projects…</Typography>
            </Grid>
          )}
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {isEdit ? 'Save changes' : 'Create plan'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default MePlanDialog;
