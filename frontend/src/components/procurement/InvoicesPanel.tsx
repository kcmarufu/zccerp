/**
 * Supplier invoices on a purchase request. The Procurement team and Finance
 * upload them (with the invoice number, date and amount), so what is paid can
 * be checked against them; everyone who can open the request can view them.
 */

import React, { useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Grid, IconButton,
  MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography
} from '@mui/material';
import {
  ReceiptLong as InvoiceIcon, CloudUpload as UploadIcon, Download as DownloadIcon, DeleteOutline as DeleteIcon
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import { ProcInvoice, ProcRequest } from '../../types';
import { deleteInvoice, downloadInvoice, uploadInvoice } from '../../services/procurementService';
import { formatDate } from '../../utils/datetime';

const money = (v: number | string | null | undefined, currency = 'USD') =>
  `${currency === 'USD' ? '$' : `${currency} `}${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const emptyForm = () => ({ invoice_number: '', invoice_date: '', amount: '', currency: 'USD', quotation_id: '' as number | '', notes: '' });

interface Props {
  request: ProcRequest;
  /** Procurement officers, Finance and the Super Admin may upload. */
  canUpload: boolean;
  /** The current user may remove an invoice they did not upload (Finance management, Super Admin). */
  canRemoveAny: boolean;
  currentUserId?: number;
  onChanged: () => void;
}

const InvoicesPanel: React.FC<Props> = ({ request, canUpload, canRemoveAny, currentUserId, onChanged }) => {
  const invoices: ProcInvoice[] = request.invoices || [];
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<ProcInvoice | null>(null);

  if (!invoices.length && !canUpload) return null;

  const selected = (request.quotations || []).filter(q => q.is_selected);
  const suppliers = selected.length ? selected : (request.quotations || []);
  const toPay = request.amount_to_pay != null ? Number(request.amount_to_pay) : null;
  const overInvoice = Number(request.over_invoice_amount || 0);

  const openUpload = () => {
    const f = emptyForm();
    if (selected.length === 1) f.quotation_id = selected[0].id;
    setForm(f);
    setFile(null);
    setOpen(true);
  };

  const save = async () => {
    if (!file) { toast.error('Attach the invoice document'); return; }
    if (form.amount !== '' && !(Number(form.amount) >= 0)) { toast.error('Enter the invoice amount as a number'); return; }
    setSaving(true);
    try {
      const res = await uploadInvoice(request.id, file, form);
      toast.success(res.message || 'Invoice uploaded');
      setOpen(false);
      onChanged();
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Could not upload the invoice');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setSaving(true);
    try {
      await deleteInvoice(request.id, removing.id);
      toast.success('Invoice removed');
      setRemoving(null);
      onChanged();
    } catch (e: any) {
      toast.error(e?.response?.data?.error || 'Could not remove the invoice');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper elevation={2} sx={{ p: 3, mb: 3 }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
        <Typography variant="h6" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <InvoiceIcon color="primary" /> Invoices {invoices.length > 0 ? `(${invoices.length})` : ''}
        </Typography>
        {canUpload && (
          <Button size="small" variant="outlined" startIcon={<UploadIcon />} onClick={openUpload}>
            Upload Invoice
          </Button>
        )}
      </Box>
      <Divider sx={{ my: 2 }} />

      {invoices.length === 0 ? (
        <Typography color="text.secondary" textAlign="center" py={2}>No invoice uploaded yet</Typography>
      ) : (
        <>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Invoice</TableCell>
                  <TableCell>Supplier</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>Uploaded by</TableCell>
                  <TableCell align="center">File</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoices.map(inv => (
                  <TableRow key={inv.id}>
                    <TableCell sx={{ maxWidth: 220 }}>
                      <Typography variant="body2" fontWeight={600}>{inv.invoice_number || '—'}</Typography>
                      {inv.notes && <Typography variant="caption" color="text.secondary" display="block">{inv.notes}</Typography>}
                    </TableCell>
                    <TableCell>{inv.vendor_name || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{inv.invoice_date ? formatDate(inv.invoice_date) : '—'}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {inv.amount != null ? money(inv.amount, inv.currency) : '—'}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{`${inv.uploaded_by_first_name} ${inv.uploaded_by_last_name}`.trim()}</Typography>
                      <Typography variant="caption" color="text.secondary">{formatDate(inv.created_at)}</Typography>
                    </TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title={`Download ${inv.file_name}`}>
                        <IconButton size="small" color="primary" onClick={async () => {
                          try { await downloadInvoice(request.id, inv.id, inv.file_name); }
                          catch (e: any) { toast.error(e?.message || 'Failed to download the invoice'); }
                        }}>
                          <DownloadIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {(canRemoveAny || Number(inv.uploaded_by) === Number(currentUserId)) && (
                        <Tooltip title="Remove">
                          <IconButton size="small" color="error" onClick={() => setRemoving(inv)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {request.invoice_total != null && (
            <Box display="flex" justifyContent="flex-end" gap={3} mt={1.5} flexWrap="wrap">
              <Typography variant="body2" color="text.secondary">
                Invoices total <strong>{money(request.invoice_total)}</strong>
              </Typography>
              {toPay != null && (
                <Typography variant="body2" color={overInvoice > 0 ? 'error.main' : 'text.secondary'}>
                  Amount to pay <strong>{money(toPay)}</strong>
                  {overInvoice > 0 ? ` — ${money(overInvoice)} more than invoiced` : ''}
                </Typography>
              )}
            </Box>
          )}
        </>
      )}

      <Dialog open={open} onClose={() => !saving && setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Upload Invoice — {request.request_code}</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth size="small" label="Invoice number" value={form.invoice_number}
                onChange={e => setForm({ ...form, invoice_number: e.target.value })} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth size="small" type="date" label="Invoice date" InputLabelProps={{ shrink: true }}
                value={form.invoice_date} onChange={e => setForm({ ...form, invoice_date: e.target.value })} />
            </Grid>
            <Grid item xs={8} sm={6}>
              <TextField fullWidth size="small" type="number" label="Invoice amount" inputProps={{ min: 0, step: '0.01' }}
                value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
            </Grid>
            <Grid item xs={4} sm={6}>
              <TextField fullWidth size="small" label="Currency" value={form.currency}
                onChange={e => setForm({ ...form, currency: e.target.value.toUpperCase().slice(0, 3) })} />
            </Grid>
            {suppliers.length > 0 && (
              <Grid item xs={12}>
                <TextField select fullWidth size="small" label="Supplier" value={form.quotation_id}
                  onChange={e => setForm({ ...form, quotation_id: e.target.value === '' ? '' : Number(e.target.value) })}>
                  <MenuItem value="">Not linked to a quotation</MenuItem>
                  {suppliers.map(q => <MenuItem key={q.id} value={q.id}>{q.vendor_name}{q.is_selected ? ' (awarded)' : ''}</MenuItem>)}
                </TextField>
              </Grid>
            )}
            <Grid item xs={12}>
              <TextField fullWidth size="small" multiline rows={2} label="Notes (optional)" value={form.notes}
                onChange={e => setForm({ ...form, notes: e.target.value })} />
            </Grid>
            <Grid item xs={12}>
              <Button fullWidth component="label" startIcon={<UploadIcon />} variant={file ? 'outlined' : 'contained'}
                color={file ? 'success' : 'primary'}>
                {file ? `✓ ${file.name} — change` : 'Attach the invoice (PDF, image, Word or Excel) *'}
                <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                  onChange={e => { setFile(e.target.files?.[0] || null); e.target.value = ''; }} />
              </Button>
            </Grid>
          </Grid>
          {toPay != null && form.amount !== '' && Number(form.amount) >= 0 && toPay > Number(form.amount) + 0.004 && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              The amount to pay ({money(toPay)}) is more than this invoice. If the supplier should be paid less, Finance
              can change the amount to pay on the Payments panel.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={saving || !file}
            startIcon={saving ? <CircularProgress size={16} /> : <UploadIcon />}>
            Upload
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(removing)} onClose={() => !saving && setRemoving(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Remove invoice?</DialogTitle>
        <DialogContent>
          <Typography>
            {removing?.invoice_number ? `Invoice ${removing.invoice_number}` : `"${removing?.file_name}"`} will be removed from this request.
            The removal is recorded on the approval trail.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRemoving(null)} disabled={saving}>Cancel</Button>
          <Button color="error" variant="contained" onClick={remove} disabled={saving}>Remove</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};

export default InvoicesPanel;
