/**
 * Record one month's implementation of an activity: was it implemented, when,
 * how many people it reached, what it cost, a narrative, and how many of the
 * people reached fall into each indicator category.
 *
 * THE SUBSETS RULE (from the CPJS workbook)
 * Category counts are subsets of participants reached. One person can be a
 * woman, youth and a person with a disability at once, so the counts are
 * recorded independently and NEVER added up to make the total. Each count may
 * be at most the total; together they may exceed it. The API enforces the
 * same rule.
 *
 * For a continuous activity the month is recorded as a progress cell (Not
 * started / In progress / Complete) instead of an implemented yes/no.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, TextField, MenuItem, Grid, Alert,
  CircularProgress, FormControlLabel, Switch, Typography, InputAdornment, Divider, Box,
} from '@mui/material';
import { toast } from 'react-toastify';

import {
  MeActivity, MeImplementationBundle, MeImplementationPayload, MeImplementationRecord,
  MeIndicatorCategory, MeProgressStatus, MeSchedule,
} from '../../types';
import { deleteMeImplementation, saveMeImplementation, meErrorMessage } from '../../services/meService';
import { formatMonth, monthKeyOf } from './meShared';

export interface CaptureTarget {
  year: number;
  month: number;
  schedule?: MeSchedule | null;
  record?: MeImplementationRecord | null;
}

interface Props {
  open: boolean;
  activity: MeActivity;
  categories: MeIndicatorCategory[];
  target: CaptureTarget | null;
  /** Read-only view for people who may not record. */
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (bundle: MeImplementationBundle | null) => void;
}

export const PROGRESS_LABELS: Record<MeProgressStatus, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  COMPLETE: 'Complete',
};

const GROUP_LABELS = { DEMOGRAPHIC: 'Demographic', STAKEHOLDER: 'Stakeholder' };

const MeCaptureDialog: React.FC<Props> = ({ open, activity, categories, target, readOnly, onClose, onSaved }) => {
  const isContinuous = Boolean(activity.is_continuous);
  const record = target?.record || null;

  const [implemented, setImplemented] = useState(false);
  const [progress, setProgress] = useState<MeProgressStatus>('NOT_STARTED');
  const [date, setDate] = useState('');
  const [reached, setReached] = useState('');
  const [spent, setSpent] = useState('');
  const [narrative, setNarrative] = useState('');
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    const r = target.record;
    setImplemented(r ? Boolean(r.was_implemented) : true);
    setProgress(r?.progress_status || 'IN_PROGRESS');
    setDate(r?.implemented_date || target.schedule?.planned_start_date || '');
    setReached(r ? String(r.participants_reached) : '');
    setSpent(r && r.spent_amount ? String(r.spent_amount) : '');
    setNarrative(r?.narrative || '');
    const c: Record<number, string> = {};
    (r?.breakdown || []).forEach((b) => { c[b.indicator_category_id] = String(b.count); });
    setCounts(c);
    setError(null);
  }, [open, target]);

  // Active categories, plus any retired one that already holds a count here.
  const shownCategories = useMemo(() => categories.filter((c) =>
    Boolean(c.is_active) || (record?.breakdown || []).some((b) => b.indicator_category_id === c.id)), [categories, record]);

  const took_place = isContinuous ? progress !== 'NOT_STARTED' : implemented;
  const reachedNum = reached === '' ? 0 : Number(reached);

  const countError = (catId: number): string | null => {
    const v = counts[catId];
    if (v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) return 'Whole number, 0 or more';
    if (n > reachedNum) return `Cannot exceed ${reachedNum} reached`;
    return null;
  };

  if (!target) return null;
  const monthLabel = formatMonth(monthKeyOf(target.year, target.month));

  const handleSave = async () => {
    setError(null);
    if (took_place) {
      if (!Number.isInteger(reachedNum) || reachedNum < 0) { setError('Participants reached must be a whole number of 0 or more'); return; }
      const bad = shownCategories.find((c) => countError(c.id));
      if (bad) { setError(`${bad.name}: ${countError(bad.id)}`); return; }
    }
    const spentNum = spent === '' ? 0 : Number(spent);
    if (!Number.isFinite(spentNum) || spentNum < 0) { setError('Amount spent must be 0 or more'); return; }

    const payload: MeImplementationPayload = {
      id: record?.id,
      schedule_id: target.schedule ? target.schedule.id : null,
      year: target.year,
      month: target.month,
      implemented_date: took_place && date ? date : null,
      participants_reached: took_place ? reachedNum : 0,
      spent_amount: spentNum,
      narrative: narrative.trim() || null,
      breakdown: took_place
        ? shownCategories.map((c) => ({
          indicator_category_id: c.id,
          count: counts[c.id] === undefined || counts[c.id] === '' ? null : Number(counts[c.id]),
        }))
        : [],
    };
    if (isContinuous) payload.progress_status = progress;
    else payload.was_implemented = implemented;

    setSaving(true);
    try {
      const bundle = await saveMeImplementation(activity.id, payload);
      toast.success(`${monthLabel} saved`);
      onSaved(bundle);
    } catch (err) {
      setError(meErrorMessage(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!record || !window.confirm(`Remove the record for ${monthLabel}?`)) return;
    setSaving(true);
    try {
      await deleteMeImplementation(record.id);
      toast.success('Record removed');
      onSaved(null);
    } catch (err) {
      setError(meErrorMessage(err, 'Could not remove the record'));
    } finally {
      setSaving(false);
    }
  };

  const groups = (['DEMOGRAPHIC', 'STAKEHOLDER'] as const)
    .map((g) => ({ group: g, items: shownCategories.filter((c) => c.category_group === g) }))
    .filter((g) => g.items.length);

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        {readOnly ? 'Implementation' : 'Record implementation'} — {monthLabel}
        <Typography variant="body2" color="text.secondary">
          {activity.activity_code} — {activity.title}
          {target.schedule?.location ? ` · ${target.schedule.location}` : ''}
          {target.schedule?.participant_target ? ` · target ${target.schedule.participant_target}` : ''}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            {isContinuous ? (
              <TextField select fullWidth label="Progress this month" value={progress} disabled={readOnly}
                onChange={(e) => setProgress(e.target.value as MeProgressStatus)}>
                {(Object.keys(PROGRESS_LABELS) as MeProgressStatus[]).map((p) => (
                  <MenuItem key={p} value={p}>{PROGRESS_LABELS[p]}</MenuItem>
                ))}
              </TextField>
            ) : (
              <FormControlLabel
                control={<Switch checked={implemented} disabled={readOnly} onChange={(e) => setImplemented(e.target.checked)} />}
                label={implemented ? 'Implemented' : 'Not implemented'}
              />
            )}
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="date" label="Date implemented" InputLabelProps={{ shrink: true }}
              value={date} disabled={readOnly || !took_place} onChange={(e) => setDate(e.target.value)} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="number" label="Participants reached (total)" value={took_place ? reached : '0'}
              disabled={readOnly || !took_place} onChange={(e) => setReached(e.target.value)}
              inputProps={{ min: 0, step: 1 }}
              helperText={took_place ? 'Everyone reached, counted once' : 'Not implemented this month'} />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField fullWidth type="number" label="Amount spent" value={spent} disabled={readOnly}
              onChange={(e) => setSpent(e.target.value)} inputProps={{ min: 0, step: '0.01' }}
              InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} />
          </Grid>
          <Grid item xs={12}>
            <TextField fullWidth multiline minRows={3} label="Narrative" value={narrative} disabled={readOnly}
              placeholder="What was done, what changed, challenges, follow-up"
              onChange={(e) => setNarrative(e.target.value)} />
          </Grid>
        </Grid>

        {took_place && groups.length > 0 && (
          <>
            <Divider sx={{ my: 2 }} />
            <Typography variant="subtitle2" fontWeight={600}>Of the {reachedNum} reached, how many were…</Typography>
            <Alert severity="info" icon={false} sx={{ my: 1, py: 0.5 }}>
              These are <strong>subsets</strong> of participants reached, not a breakdown that adds up to it.
              One person can count in several categories. Each figure may be at most {reachedNum}; they are
              never summed into the total. Leave blank if not recorded.
            </Alert>
            {groups.map(({ group, items }) => (
              <Box key={group} mt={1.5}>
                <Typography variant="caption" color="text.secondary" fontWeight={600}>{GROUP_LABELS[group]}</Typography>
                <Grid container spacing={2} mt={0}>
                  {items.map((c) => {
                    const err = countError(c.id);
                    return (
                      <Grid item xs={12} sm={6} md={4} key={c.id}>
                        <TextField fullWidth size="small" type="number" label={c.name}
                          value={counts[c.id] ?? ''} disabled={readOnly}
                          error={Boolean(err)} helperText={err || (c.is_active ? ' ' : 'No longer in use')}
                          onChange={(e) => setCounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          inputProps={{ min: 0, max: reachedNum, step: 1 }} />
                      </Grid>
                    );
                  })}
                </Grid>
              </Box>
            ))}
          </>
        )}

        {record && (
          <Typography variant="caption" color="text.secondary" display="block" mt={2}>
            Recorded by {record.recorded_by_name || 'unknown'}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        {record && !readOnly && (
          <Button color="error" onClick={handleDelete} disabled={saving} sx={{ mr: 'auto' }}>Remove record</Button>
        )}
        <Button onClick={onClose} disabled={saving}>{readOnly ? 'Close' : 'Cancel'}</Button>
        {!readOnly && (
          <Button variant="contained" onClick={handleSave} disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}>
            Save
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default MeCaptureDialog;
