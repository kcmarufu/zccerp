/**
 * Dialogs for the results framework: an outcome or output (code, title,
 * description), and an activity.
 *
 * An activity's responsible person can be anyone in any department: whoever
 * is named may schedule it and record its implementation.
 */

import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Grid,
  Alert, CircularProgress, Autocomplete, FormControlLabel, Switch, Typography, InputAdornment,
} from '@mui/material';

import { MeActivity, MeActivityPayload, MeActivityStatus, MeFrameworkPayload, MePlan } from '../../types';
import { meErrorMessage } from '../../services/meService';
import { ACTIVITY_STATUS_META, toMonthInput, useMeLookups } from './meShared';

// ============================================================================
// OUTCOME / OUTPUT
// ============================================================================

interface ItemDialogProps {
  open: boolean;
  kind: 'Outcome' | 'Output';
  /** Shown under the title, e.g. the outcome an output sits under. */
  subtitle?: string;
  initial?: { code: string | null; title: string; description: string | null } | null;
  onClose: () => void;
  onSave: (payload: MeFrameworkPayload) => Promise<void>;
}

export const MeFrameworkItemDialog: React.FC<ItemDialogProps> = ({ open, kind, subtitle, initial, onClose, onSave }) => {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCode(initial?.code || '');
    setTitle(initial?.title || '');
    setDescription(initial?.description || '');
    setError(null);
  }, [open, initial]);

  const handleSave = async () => {
    if (!title.trim()) { setError('Title is required'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave({ code: code.trim() || null, title: title.trim(), description: description.trim() || null });
    } catch (err) {
      setError(meErrorMessage(err, `Could not save the ${kind.toLowerCase()}`));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {initial ? `Edit ${kind.toLowerCase()}` : `New ${kind.toLowerCase()}`}
        {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <TextField fullWidth label="Code" value={code} placeholder={kind === 'Outcome' ? 'e.g. OC1' : 'e.g. OP1.1'}
              onChange={(e) => setCode(e.target.value)} inputProps={{ maxLength: 50 }} />
          </Grid>
          <Grid item xs={12} sm={8}>
            <TextField fullWidth required label="Title" value={title}
              onChange={(e) => setTitle(e.target.value)} inputProps={{ maxLength: 500 }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={3} label="Description" value={description}
              onChange={(e) => setDescription(e.target.value)} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ============================================================================
// ACTIVITY
// ============================================================================

interface ActivityDialogProps {
  open: boolean;
  plan: MePlan;
  /** Output the new activity goes under (create) — shown in the title. */
  outputLabel?: string;
  activity?: MeActivity | null;
  onClose: () => void;
  onSave: (payload: MeActivityPayload) => Promise<void>;
}

interface ActivityForm {
  activity_code: string;
  title: string;
  description: string;
  responsible_user_id: number | null;
  responsible_text: string;
  department_id: number | '';
  project_id: number | '';
  budget_amount: string;
  is_continuous: boolean;
  start_month: string;
  end_month: string;
  status: MeActivityStatus | '';
}

const blankActivity = (plan: MePlan): ActivityForm => ({
  activity_code: '',
  title: '',
  description: '',
  responsible_user_id: null,
  responsible_text: '',
  department_id: plan.department_id || '',
  project_id: plan.project_id || '',
  budget_amount: '',
  is_continuous: false,
  start_month: '',
  end_month: '',
  status: '',
});

const fromActivity = (a: MeActivity): ActivityForm => ({
  activity_code: a.activity_code,
  title: a.title,
  description: a.description || '',
  responsible_user_id: a.responsible_user_id,
  responsible_text: a.responsible_text || '',
  department_id: a.department_id || '',
  project_id: a.project_id || '',
  budget_amount: a.budget_amount ? String(a.budget_amount) : '',
  is_continuous: Boolean(a.is_continuous),
  start_month: toMonthInput(a.start_month),
  end_month: toMonthInput(a.end_month),
  status: a.status,
});

export const MeActivityDialog: React.FC<ActivityDialogProps> = ({ open, plan, outputLabel, activity, onClose, onSave }) => {
  const lookups = useMeLookups();
  const [form, setForm] = useState<ActivityForm>(blankActivity(plan));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(activity);

  useEffect(() => {
    if (!open) return;
    setForm(activity ? fromActivity(activity) : blankActivity(plan));
    setError(null);
  }, [open, activity, plan]);

  const set = <K extends keyof ActivityForm>(key: K, value: ActivityForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  const minMonth = plan.period_start_date.slice(0, 7);
  const maxMonth = plan.period_end_date.slice(0, 7);
  const users = lookups?.users || [];
  const selectedUser = users.find((u) => u.id === form.responsible_user_id) || null;

  const handleSave = async () => {
    setError(null);
    if (!form.title.trim()) { setError('Title is required'); return; }
    if (form.is_continuous && (!form.start_month || !form.end_month)) {
      setError('A continuous activity needs a start and an end month'); return;
    }
    if (form.start_month && form.end_month && form.end_month < form.start_month) {
      setError('End month must be on or after the start month'); return;
    }
    const budget = form.budget_amount === '' ? 0 : Number(form.budget_amount);
    if (!Number.isFinite(budget) || budget < 0) { setError('Budget must be an amount of 0 or more'); return; }

    const payload: MeActivityPayload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      responsible_user_id: form.responsible_user_id,
      responsible_text: form.responsible_text.trim() || null,
      department_id: form.department_id || null,
      project_id: form.project_id || null,
      budget_amount: budget,
      is_continuous: form.is_continuous,
      start_month: form.start_month || null,
      end_month: form.end_month || null,
    };
    if (isEdit) payload.activity_code = form.activity_code.trim();
    else if (form.activity_code.trim()) payload.activity_code = form.activity_code.trim();
    if (isEdit && form.status && form.status !== activity!.status) payload.status = form.status as MeActivityStatus;

    setSaving(true);
    try {
      await onSave(payload);
    } catch (err) {
      setError(meErrorMessage(err, 'Could not save the activity'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {isEdit ? `Edit activity ${activity!.activity_code}` : 'New activity'}
        {outputLabel && <Typography variant="body2" color="text.secondary">Under output: {outputLabel}</Typography>}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <TextField fullWidth label="Activity code" value={form.activity_code} required={isEdit}
              placeholder={isEdit ? '' : 'Auto, e.g. CPJS-003'}
              helperText={isEdit ? ' ' : 'Leave blank to number it automatically'}
              onChange={(e) => set('activity_code', e.target.value)} inputProps={{ maxLength: 50 }} />
          </Grid>
          <Grid item xs={12} sm={8}>
            <TextField fullWidth required label="Title" value={form.title}
              onChange={(e) => set('title', e.target.value)} inputProps={{ maxLength: 500 }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={2} label="Description" value={form.description}
              onChange={(e) => set('description', e.target.value)} />
          </Grid>

          <Grid item xs={12} md={6}>
            <Autocomplete
              options={users}
              value={selectedUser}
              loading={!lookups}
              onChange={(_, u) => set('responsible_user_id', u ? u.id : null)}
              getOptionLabel={(u) => `${u.full_name}${u.department_code ? ` (${u.department_code})` : ''}`}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              renderInput={(params) => (
                <TextField {...params} label="Responsible person"
                  helperText="Any department. They can schedule this activity and record its progress." />
              )}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField fullWidth label="Responsible (text)" value={form.responsible_text}
              placeholder="e.g. CPJS team, Programme Officer"
              helperText="Optional, shown when no person is named"
              onChange={(e) => set('responsible_text', e.target.value)} inputProps={{ maxLength: 255 }} />
          </Grid>

          <Grid item xs={12} sm={6} md={4}>
            <TextField select fullWidth label="Department" value={form.department_id}
              onChange={(e) => set('department_id', e.target.value === '' ? '' : Number(e.target.value))}>
              <MenuItem value="">Same as plan</MenuItem>
              {(lookups?.departments || []).map((d) => (
                <MenuItem key={d.id} value={d.id}>{d.department_name}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField select fullWidth label="Project" value={form.project_id}
              onChange={(e) => set('project_id', e.target.value === '' ? '' : Number(e.target.value))}>
              <MenuItem value="">None</MenuItem>
              {(lookups?.projects || []).map((p) => (
                <MenuItem key={p.id} value={p.id}>{p.project_code} · {p.project_name}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth type="number" label="Budget" value={form.budget_amount}
              onChange={(e) => set('budget_amount', e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
              inputProps={{ min: 0, step: '0.01' }} />
          </Grid>

          <Grid item xs={12}>
            <FormControlLabel
              control={<Switch checked={form.is_continuous} onChange={(e) => set('is_continuous', e.target.checked)} />}
              label="Continuous activity"
            />
            <Typography variant="caption" color="text.secondary" display="block">
              A multi-month activity tracked as one, with progress recorded each month, rather than
              scheduled separately each month.
            </Typography>
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth type="month" label="Start month" InputLabelProps={{ shrink: true }}
              required={form.is_continuous} value={form.start_month}
              inputProps={{ min: minMonth, max: maxMonth }}
              onChange={(e) => set('start_month', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6} md={4}>
            <TextField fullWidth type="month" label="End month" InputLabelProps={{ shrink: true }}
              required={form.is_continuous} value={form.end_month}
              inputProps={{ min: form.start_month || minMonth, max: maxMonth }}
              onChange={(e) => set('end_month', e.target.value)} />
          </Grid>
          {isEdit && (
            <Grid item xs={12} sm={6} md={4}>
              <TextField select fullWidth label="Status" value={form.status}
                helperText="Scheduled / In progress also update automatically"
                onChange={(e) => set('status', e.target.value as MeActivityStatus)}>
                {(Object.keys(ACTIVITY_STATUS_META) as MeActivityStatus[]).map((s) => (
                  <MenuItem key={s} value={s}>{ACTIVITY_STATUS_META[s].label}</MenuItem>
                ))}
              </TextField>
            </Grid>
          )}
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {isEdit ? 'Save changes' : 'Add activity'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
