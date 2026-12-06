/**
 * M&E Settings — the indicator categories used to disaggregate participants
 * (Women/girls, Youth, Local Ecumenical Fellowship Leadership, ...).
 * Super Admin only.
 *
 * Categories are never deleted once used: deactivate one to stop offering it.
 * Counts already recorded against it are kept and still reported.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, CircularProgress, Alert, Dialog, DialogTitle, DialogContent, DialogActions, TextField, MenuItem,
  Grid, Switch, IconButton, Tooltip,
} from '@mui/material';
import { Add as AddIcon, Edit as EditIcon } from '@mui/icons-material';
import { toast } from 'react-toastify';

import { MeCategoryGroup, MeIndicatorCategory } from '../../types';
import { createMeCategory, listMeCategories, updateMeCategory, meErrorMessage } from '../../services/meService';
import { MePageHeader } from '../../components/me/MeWidgets';

const GROUPS: { value: MeCategoryGroup; label: string }[] = [
  { value: 'DEMOGRAPHIC', label: 'Demographic' },
  { value: 'STAKEHOLDER', label: 'Stakeholder' },
];

const MeSettingsPage: React.FC = () => {
  const [categories, setCategories] = useState<MeIndicatorCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<MeIndicatorCategory> | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCategories(await listMeCategories(true));
    } catch (err) {
      setError(meErrorMessage(err, 'Could not load categories'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleActive = async (c: MeIndicatorCategory) => {
    try {
      await updateMeCategory(c.id, { is_active: !c.is_active });
      load();
    } catch (err) {
      toast.error(meErrorMessage(err, 'Could not update'));
    }
  };

  const save = async () => {
    if (!editing) return;
    if (!editing.name || !editing.name.trim()) { setDialogError('Name is required'); return; }
    setSaving(true);
    setDialogError(null);
    const payload = {
      name: editing.name.trim(),
      category_group: (editing.category_group || 'DEMOGRAPHIC') as MeCategoryGroup,
      sort_order: Number(editing.sort_order) || 0,
    };
    try {
      if (editing.id) await updateMeCategory(editing.id, payload);
      else await createMeCategory({ ...payload, is_active: true });
      toast.success('Category saved');
      setEditing(null);
      load();
    } catch (err) {
      setDialogError(meErrorMessage(err, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <MePageHeader
        title="Settings"
        subtitle="Indicator categories used to disaggregate participants reached"
        actions={(
          <Button variant="contained" startIcon={<AddIcon />}
            onClick={() => { setDialogError(null); setEditing({ category_group: 'STAKEHOLDER', sort_order: 0 }); }}>
            Add category
          </Button>
        )}
      />

      <Alert severity="info" sx={{ mb: 2 }}>
        Categories are subsets of participants reached: one person may count in several. They are reported side by
        side and never added up to make the total.
      </Alert>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined">
        {loading ? (
          <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Name</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Group</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Sort order</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>In use</TableCell>
                  <TableCell sx={{ fontWeight: 700, width: 60 }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {categories.map((c) => (
                  <TableRow key={c.id} hover sx={{ opacity: c.is_active ? 1 : 0.6 }}>
                    <TableCell>{c.name}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={c.category_group === 'DEMOGRAPHIC' ? 'Demographic' : 'Stakeholder'} />
                    </TableCell>
                    <TableCell align="right">{c.sort_order}</TableCell>
                    <TableCell>
                      <Switch size="small" checked={Boolean(c.is_active)} onChange={() => toggleActive(c)} />
                    </TableCell>
                    <TableCell>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => { setDialogError(null); setEditing(c); }}><EditIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Dialog open={Boolean(editing)} onClose={saving ? undefined : () => setEditing(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{editing?.id ? 'Edit category' : 'New category'}</DialogTitle>
        <DialogContent dividers>
          {dialogError && <Alert severity="error" sx={{ mb: 2 }}>{dialogError}</Alert>}
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField fullWidth required label="Name" value={editing?.name || ''}
                onChange={(e) => setEditing((p) => ({ ...p, name: e.target.value }))} inputProps={{ maxLength: 150 }} />
            </Grid>
            <Grid item xs={8}>
              <TextField select fullWidth label="Group" value={editing?.category_group || 'DEMOGRAPHIC'}
                onChange={(e) => setEditing((p) => ({ ...p, category_group: e.target.value as MeCategoryGroup }))}>
                {GROUPS.map((g) => <MenuItem key={g.value} value={g.value}>{g.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={4}>
              <TextField fullWidth type="number" label="Sort order" value={editing?.sort_order ?? 0}
                onChange={(e) => setEditing((p) => ({ ...p, sort_order: Number(e.target.value) }))} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={saving}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MeSettingsPage;
