/**
 * Finance changes what is paid on a purchase request. Prices move between the
 * quotation and the invoice, so Finance may revise each item's quantity and
 * unit price, add charges of its own (VAT, delivery, a price increase) and
 * remove lines. On saving, the payment requisition's items and total, the
 * amount payable and the budget reservation all follow; paying more than the
 * awarded quotation is recorded and shown as an overpayment.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography
} from '@mui/material';
import { AddCircleOutline as AddIcon, DeleteOutline as DeleteIcon } from '@mui/icons-material';
import { toast } from 'react-toastify';
import { ProcPaymentLine, ProcRequest } from '../../types';
import { adjustPayment, getPaymentLinesDraft } from '../../services/procurementService';

const money = (v: number | string | null | undefined) =>
  `$${Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cents = (v: number) => Math.round(v * 100);
/** The server's message; a 404 means the server is running code from before this feature. */
export const serverError = (e: any, fallback: string) =>
  e?.response?.status === 404 && /endpoint not found/i.test(e?.response?.data?.error || '')
    ? 'The server has not been updated for this feature yet - restart / update the backend and try again'
    : (e?.response?.data?.error || fallback);
const lineCents = (l: ProcPaymentLine) =>
  Math.round((cents(Number(l.quantity) || 0) * cents(Number(l.unit_price) || 0)) / 100);

interface Props {
  open: boolean;
  request: ProcRequest;
  onClose: () => void;
  onSaved: () => void;
}

const PaymentAdjustDialog: React.FC<Props> = ({ open, request, onClose, onSaved }) => {
  const [lines, setLines] = useState<ProcPaymentLine[]>([]);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // The request's budget lines are the only ones a payment line may charge.
  const budgetLines = useMemo(() => {
    const seen = new Map<number, string>();
    (request.items || []).forEach(it => {
      if (it.budget_line_id && !seen.has(Number(it.budget_line_id))) {
        seen.set(Number(it.budget_line_id), [it.budget_code, it.budget_name].filter(Boolean).join(' — ') || `Budget line ${it.budget_line_id}`);
      }
    });
    return Array.from(seen.entries()).map(([id, label]) => ({ id, label }));
  }, [request.items]);

  useEffect(() => {
    if (!open) return;
    setReason(request.payment_adjusted ? (request.payment_adjustment_reason || '') : '');
    setLoading(true);
    getPaymentLinesDraft(request.id)
      .then(setLines)
      .catch((e: any) => toast.error(serverError(e, 'Could not load the payment lines')))
      .finally(() => setLoading(false));
  }, [open, request.id, request.payment_adjusted, request.payment_adjustment_reason]);

  const quoted = Number(request.selected_quotation_amount || 0);
  const paid = Number(request.paid_amount || 0);
  const totalCents = lines.reduce((s, l) => s + lineCents(l), 0);
  const total = totalCents / 100;
  const diff = (totalCents - cents(quoted)) / 100;
  const invoiceTotal = request.invoice_total != null ? Number(request.invoice_total) : null;

  const set = (i: number, patch: Partial<ProcPaymentLine>) =>
    setLines(prev => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const addCharge = () => setLines(prev => [...prev, {
    request_item_id: null, quotation_id: null, description: '', quantity: 1, unit_of_measure: 'lot',
    unit_price: '', budget_line_id: budgetLines[0]?.id as number
  }]);

  const problem = (() => {
    if (!lines.length) return 'Add at least one line';
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!String(l.description || '').trim()) return `Line ${i + 1}: describe what is being paid for`;
      if (!(Number(l.quantity) > 0)) return `Line ${i + 1}: enter a quantity above 0`;
      if (l.unit_price === '' || !(Number(l.unit_price) >= 0)) return `Line ${i + 1}: enter a unit price`;
      if (!l.budget_line_id) return `Line ${i + 1}: choose a budget line`;
    }
    if (totalCents <= 0) return 'The amount to pay must be more than $0.00';
    if (totalCents < cents(paid)) return `${money(paid)} has already been paid; the total cannot be less than that`;
    if (!reason.trim()) return 'Say why the amount differs from the quotation';
    return null;
  })();

  const save = async () => {
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    try {
      const res = await adjustPayment(request.id, lines.map(l => ({
        ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price)
      })), reason.trim());
      toast.success(res.message || 'Payment figures saved');
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(serverError(e, 'Could not save the payment figures'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} maxWidth="lg" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>
        Change Amount to Pay
        <Typography variant="body2" color="text.secondary">
          {request.request_code} · awarded quotation {money(quoted)}
          {invoiceTotal != null ? ` · invoices ${money(invoiceTotal)}` : ''}
          {paid > 0 ? ` · already paid ${money(paid)}` : ''}
        </Typography>
      </DialogTitle>
      <DialogContent dividers>
        <Alert severity="info" sx={{ mb: 2 }}>
          Enter what the supplier is actually being paid for — the quantity and unit price of each item, and any extra
          charge. The payment requisition ({request.float_request?.request_code || 'generated for this request'}) is
          updated to these items and this total, and the budget is reserved and charged for them.
        </Alert>

        {loading ? (
          <Box display="flex" justifyContent="center" py={4}><CircularProgress /></Box>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: '34%' }}>Item / charge</TableCell>
                  <TableCell sx={{ width: '10%' }} align="right">Quantity</TableCell>
                  <TableCell sx={{ width: '9%' }}>Unit</TableCell>
                  <TableCell sx={{ width: '13%' }} align="right">Unit price ($)</TableCell>
                  <TableCell sx={{ width: '12%' }} align="right">Total</TableCell>
                  <TableCell sx={{ width: '18%' }}>Budget line</TableCell>
                  <TableCell sx={{ width: '4%' }} />
                </TableRow>
              </TableHead>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <TextField size="small" fullWidth value={l.description} placeholder="e.g. Price increase, VAT, delivery"
                        onChange={e => set(i, { description: e.target.value })} />
                      <Typography variant="caption" color="text.secondary">
                        {l.request_item_id ? 'Requested item' : 'Additional charge'}{l.vendor_name ? ` · ${l.vendor_name}` : ''}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <TextField size="small" type="number" value={l.quantity} inputProps={{ min: 0, step: 'any', style: { textAlign: 'right' } }}
                        onChange={e => set(i, { quantity: e.target.value })} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" value={l.unit_of_measure || ''} onChange={e => set(i, { unit_of_measure: e.target.value })} />
                    </TableCell>
                    <TableCell align="right">
                      <TextField size="small" type="number" value={l.unit_price} inputProps={{ min: 0, step: '0.01', style: { textAlign: 'right' } }}
                        onChange={e => set(i, { unit_price: e.target.value })} />
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{money(lineCents(l) / 100)}</TableCell>
                    <TableCell>
                      <TextField select size="small" fullWidth value={l.budget_line_id || ''}
                        onChange={e => set(i, { budget_line_id: Number(e.target.value) })}>
                        {budgetLines.map(b => <MenuItem key={b.id} value={b.id}>{b.label}</MenuItem>)}
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <Tooltip title="Remove this line">
                        <span>
                          <IconButton size="small" color="error" disabled={lines.length === 1}
                            onClick={() => setLines(prev => prev.filter((_, idx) => idx !== i))}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell colSpan={4}>
                    <Button size="small" startIcon={<AddIcon />} onClick={addCharge} disabled={!budgetLines.length}>
                      Add a charge (VAT, delivery, price increase…)
                    </Button>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{money(total)}</TableCell>
                  <TableCell colSpan={2} />
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {!loading && diff > 0 && (
          <Alert severity="warning" sx={{ mt: 2 }}>
            <strong>Overpayment:</strong> {money(diff)} more than the awarded quotation ({money(quoted)}).
            {invoiceTotal != null && totalCents > cents(invoiceTotal) && ` ${money((totalCents - cents(invoiceTotal)) / 100)} more than the invoices (${money(invoiceTotal)}).`}
            {' '}It is recorded on the request and shown to everyone who opens it.
          </Alert>
        )}
        {!loading && diff < 0 && (
          <Alert severity="success" sx={{ mt: 2 }}>{money(-diff)} less than the awarded quotation ({money(quoted)}).</Alert>
        )}

        <TextField fullWidth multiline rows={2} sx={{ mt: 2 }} label="Why does the amount differ from the quotation? *"
          placeholder="e.g. The supplier's invoice reflects a price increase since the quotation"
          value={reason} onChange={e => setReason(e.target.value)} />
      </DialogContent>
      <DialogActions>
        <Typography variant="caption" color="error" sx={{ flex: 1, pl: 2 }}>{!loading && problem && lines.length ? problem : ''}</Typography>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving || loading || Boolean(problem)}
          startIcon={saving ? <CircularProgress size={16} /> : undefined}>
          Save — Pay {money(total)}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PaymentAdjustDialog;
