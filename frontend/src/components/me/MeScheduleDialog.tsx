/**
 * Schedule an activity at one location for one month: which weeks (W1–W5) or
 * which dates, the participant target and the budget allocated to it.
 *
 * Leaving the month empty records the schedule as "To confirm"; it then shows
 * on the Scheduling-required list until a month is chosen.
 */

import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Grid, Alert,
  CircularProgress, ToggleButton, ToggleButtonGroup, Typography, InputAdornment, Box,
} from '@mui/material';

import { MeActivity, MeSchedule, MeSchedulePayload, MeScheduleStatus } from '../../types';
import { createMeSchedule, updateMeSchedule, meErrorMessage } from '../../services/meService';
import { SCHEDULE_STATUS_META, WEEK_FLAGS, formatMonth, monthKeyOf, monthsBetween } from './meShared';

interface Props {
  open: boolean;
  activity: MeActivity;
  schedule?: MeSchedule | null;
  onClose: () => void;
  onSaved: () => void;
}

interface Form {
  location: string;
  monthKey: string;
  weeks: string[];
  planned_start_date: string;
  planned_end_date: string;
  participant_target: string;
  allocated_budget: string;
  schedule_status: MeScheduleStatus;
  notes: string;
}

const blank = (): Form => ({
  location: '', monthKey: '', weeks: [], planned_start_date: '', planned_end_date: '',
  participant_target: '', allocated_budget: '', schedule_status: 'SCHEDULED', notes: '',
});

const fromSchedule = (s: MeSchedule): Form => ({
  location: s.location || '',
  monthKey: monthKeyOf(s.scheduled_year, s.scheduled_month) || '',
  weeks: s.week_flags ? s.week_flags.split(',') : [],
  planned_start_date: s.planned_start_date || '',
  planned_end_date: s.planned_end_date || '',
  participant_target: s.participant_target ? String(s.participant_target) : '',
  allocated_budget: s.allocated_budget ? String(s.allocated_budget) : '',
  schedule_status: s.schedule_status,
  notes: s.notes || '',
});

const MeScheduleDialog: React.FC<Props> = ({ open, activity, schedule, onClose, onSaved }) => {
  const [form, setForm] = useState<Form>(blank());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(schedule);
  const locked = Boolean(schedule && schedule.record_count);

  useEffect(() => {
    if (!open) return;
    setForm(schedule ? fromSchedule(schedule) : blank());
    setError(null);
  }, [open, schedule]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const months = monthsBetween(activity.plan_period_start, activity.plan_period_end);

  const handleSave = async () => {
    setError(null);
    if (form.planned_start_date && form.planned_end_date && form.planned_end_date < form.planned_start_date) {
      setError('Planned end date must be on or after the start date'); return;
    }
    if (form.monthKey && form.planned_start_date && form.planned_start_date.slice(0, 7) !== form.monthKey) {
      setError(`The planned start date must fall in ${formatMonth(form.monthKey)}`); return;
    }
    const target = form.participant_target === '' ? 0 : Number(form.participant_target);
    if (!Number.isInteger(target) || target < 0) { setError('Participant target must be a whole number of 0 or more'); return; }
    const budget = form.allocated_budget === '' ? 0 : Number(form.allocated_budget);
    if (!Number.isFinite(budget) || budget < 0) { setError('Allocated budget must be an amount of 0 or more'); return; }

    // A start date with no month lets the server take the month from the date.
    const monthKey = form.monthKey || (form.planned_start_date ? form.planned_start_date.slice(0, 7) : '');
    const payload: MeSchedulePayload = {
      location: form.location.trim() || null,
      scheduled_year: monthKey ? Number(monthKey.slice(0, 4)) : null,
      scheduled_month: monthKey ? Number(monthKey.slice(5, 7)) : null,
      week_flags: form.weeks.length ? form.weeks : null,
      planned_start_date: form.planned_start_date || null,
      planned_end_date: form.planned_end_date || null,
      participant_target: target,
      allocated_budget: budget,
      schedule_status: monthKey ? form.schedule_status : 'TO_CONFIRM',
      notes: form.notes.trim() || null,
    };

    setSaving(true);
    try {
      if (isEdit) await updateMeSchedule(schedule!.id, payload);
      else await createMeSchedule(activity.id, payload);
      onSaved();
    } catch (err) {
      setError(meErrorMessage(err, 'Could not save the schedule'));
    } finally {
      setSaving(false);
    }
  };

  const dateBounds = form.monthKey
    ? { min: `${form.monthKey}-01`, max: `${form.monthKey}-31` }
    : { min: activity.plan_period_start, max: activity.plan_period_end };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle>
        {isEdit ? 'Edit schedule' : 'Schedule activity'}
        <Typography variant="body2" color="text.secondary">{activity.activity_code} — {activity.title}</Typography>
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {locked && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Implementation has been recorded for this schedule, so its month can no longer change.
          </Alert>
        )}
        <Grid container spacing={2}>
          <Grid item xs={12}>
            <TextField fullWidth label="Location" value={form.location} placeholder="e.g. Harare, Bulawayo"
              onChange={(e) => set('location', e.target.value)} inputProps={{ maxLength: 255 }} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField select fullWidth label="Month" value={form.monthKey} disabled={locked}
              helperText={form.monthKey ? ' ' : 'Empty = to be confirmed'}
              onChange={(e) => set('monthKey', e.target.value)}>
              <MenuItem value="">To be confirmed</MenuItem>
              {months.map((m) => <MenuItem key={m.key} value={m.key}>{formatMonth(m.key)}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField select fullWidth label="Status" value={form.monthKey ? form.schedule_status : 'TO_CONFIRM'}
              disabled={!form.monthKey}
              helperText={form.monthKey ? 'Done is set automatically once implemented' : ' '}
              onChange={(e) => set('schedule_status', e.target.value as MeScheduleStatus)}>
              {(Object.keys(SCHEDULE_STATUS_META) as MeScheduleStatus[]).map((s) => (
                <MenuItem key={s} value={s}>{SCHEDULE_STATUS_META[s].label}</MenuItem>
              ))}
            </TextField>
          </Grid>

          <Grid item xs={12}>
            <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>Weeks of the month</Typography>
            <ToggleButtonGroup size="small" value={form.weeks}
              onChange={(_, v: string[]) => set('weeks', WEEK_FLAGS.filter((w) => v.includes(w)))}>
              {WEEK_FLAGS.map((w) => <ToggleButton key={w} value={w} sx={{ px: 2 }}>{w}</ToggleButton>)}
            </ToggleButtonGroup>
            <Box component="span" sx={{ ml: 1 }}>
              <Typography variant="caption" color="text.secondary">or give dates below</Typography>
            </Box>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="date" label="Planned start" InputLabelProps={{ shrink: true }}
              value={form.planned_start_date} inputProps={dateBounds}
              onChange={(e) => set('planned_start_date', e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="date" label="Planned end" InputLabelProps={{ shrink: true }}
              value={form.planned_end_date} inputProps={{ min: form.planned_start_date || dateBounds.min, max: activity.plan_period_end }}
              onChange={(e) => set('planned_end_date', e.target.value)} />
          </Grid>

          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="number" label="Participant target" value={form.participant_target}
              onChange={(e) => set('participant_target', e.target.value)} inputProps={{ min: 0, step: 1 }} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="number" label="Allocated budget" value={form.allocated_budget}
              onChange={(e) => set('allocated_budget', e.target.value)} inputProps={{ min: 0, step: '0.01' }}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={2} label="Notes" value={form.notes}
              onChange={(e) => set('notes', e.target.value)} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={saving}
          startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {isEdit ? 'Save changes' : 'Add schedule'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default MeScheduleDialog;
