/**
 * Export appraisals: choose which (the ticked ones, or everything in the list
 * as filtered), the format (one PDF, or one Excel workbook) and which sections
 * to include. The status, reviewer and overall ratings are always included.
 */
import React, { useEffect, useState } from 'react';
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, RadioGroup, Radio, FormControlLabel,
  Checkbox, FormControl, FormLabel, Grid, Box, CircularProgress,
} from '@mui/material';
import { Download as DownloadIcon } from '@mui/icons-material';
import { toast } from 'react-toastify';
import { exportAppraisals, appraisalErrorMessage, AppraisalExportSection } from '../../../services/appraisalService';

const SECTIONS: { key: AppraisalExportSection; label: string }[] = [
  { key: 'details', label: 'Appraisal information' },
  { key: 'objectives', label: 'Section 1: Objectives' },
  { key: 'questions', label: 'Section 2: Objectives and tasks' },
  { key: 'competencies', label: 'Section 3: Competency ratings' },
  { key: 'training', label: 'Annual Training Plan' },
  { key: 'signatures', label: 'Signatures' },
  { key: 'trail', label: 'Approval history' },
];
const ALL = SECTIONS.map((s) => s.key);
/** Excel has no separate details or signatures sheets: those are columns on its Summary sheet. */
const EXCEL_SHEETS: AppraisalExportSection[] = ['objectives', 'questions', 'competencies', 'training', 'trail'];

const MAX = 300;

const AppraisalExportDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  /** Ticked rows, in list order. */
  selectedIds: number[];
  /** Every row in the current list, after filters. */
  allIds: number[];
}> = ({ open, onClose, selectedIds, allIds }) => {
  const [which, setWhich] = useState<'selected' | 'all'>('selected');
  const [format, setFormat] = useState<'pdf' | 'excel'>('pdf');
  const [sections, setSections] = useState<AppraisalExportSection[]>(ALL);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setWhich(selectedIds.length ? 'selected' : 'all');
  }, [open, selectedIds.length]);

  const ids = which === 'selected' ? selectedIds : allIds;
  const available = format === 'excel' ? SECTIONS.filter((s) => EXCEL_SHEETS.includes(s.key)) : SECTIONS;
  const chosen = sections.filter((s) => available.some((a) => a.key === s));
  const toggle = (k: AppraisalExportSection) =>
    setSections((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const run = async () => {
    setBusy(true);
    try {
      // Excel always has its Summary sheet, so no ticked sheet is fine there.
      await exportAppraisals(ids, format, format === 'excel' && !chosen.length ? ['details'] : chosen);
      toast.success(`Exported ${ids.length} appraisal${ids.length === 1 ? '' : 's'}`);
      onClose();
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not export the appraisals'));
    } finally {
      setBusy(false);
    }
  };

  const tooMany = ids.length > MAX;
  const noSection = format === 'pdf' && !chosen.length;

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} maxWidth="sm" fullWidth>
      <DialogTitle>Export appraisals</DialogTitle>
      <DialogContent>
        <FormControl sx={{ mb: 2 }}>
          <FormLabel>Which appraisals</FormLabel>
          <RadioGroup value={which} onChange={(e) => setWhich(e.target.value as 'selected' | 'all')}>
            <FormControlLabel value="selected" disabled={!selectedIds.length} control={<Radio size="small" />}
              label={`Ticked appraisals (${selectedIds.length})`} />
            <FormControlLabel value="all" control={<Radio size="small" />}
              label={`All appraisals in this list (${allIds.length}, as filtered)`} />
          </RadioGroup>
        </FormControl>

        <FormControl sx={{ mb: 2, display: 'block' }}>
          <FormLabel>Format</FormLabel>
          <RadioGroup value={format} onChange={(e) => setFormat(e.target.value as 'pdf' | 'excel')}>
            <FormControlLabel value="pdf" control={<Radio size="small" />}
              label="PDF — one file: a contents page, then each appraisal laid out like the template" />
            <FormControlLabel value="excel" control={<Radio size="small" />}
              label="Excel — one workbook: a summary row per appraisal, plus a sheet per section" />
          </RadioGroup>
        </FormControl>

        <FormControl sx={{ display: 'block' }}>
          <Box display="flex" alignItems="center" gap={1}>
            <FormLabel sx={{ flex: 1 }}>{format === 'pdf' ? 'Sections to include' : 'Sheets to include'}</FormLabel>
            <Button size="small" onClick={() => setSections(ALL)}>All</Button>
            <Button size="small" onClick={() => setSections([])}>None</Button>
          </Box>
          <Grid container>
            {available.map((s) => (
              <Grid item xs={12} sm={6} key={s.key}>
                <FormControlLabel
                  control={<Checkbox size="small" checked={sections.includes(s.key)} onChange={() => toggle(s.key)} />}
                  label={<Typography variant="body2">{s.label}</Typography>}
                />
              </Grid>
            ))}
          </Grid>
          <Typography variant="caption" color="text.secondary">
            {format === 'pdf'
              ? 'The status, reviewer and overall ratings are always shown at the top of each appraisal.'
              : 'The Summary sheet (one row per appraisal, with overall ratings and signature dates) is always included.'}
          </Typography>
        </FormControl>
        {tooMany && (
          <Typography variant="body2" color="error" mt={2}>
            Export at most {MAX} appraisals at a time — narrow the list with the filters or tick fewer.
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={run} disabled={busy || !ids.length || tooMany || noSection}
          startIcon={busy ? <CircularProgress size={16} /> : <DownloadIcon />}>
          {busy ? 'Preparing…' : `Export ${ids.length}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AppraisalExportDialog;
