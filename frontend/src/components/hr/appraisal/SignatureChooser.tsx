/**
 * "Add my signature" block for the sign dialogs (submit as staff member,
 * approve as appraiser). Shows the saved signature image, lets the signer
 * upload or replace it (PNG/JPEG, up to 1 MB) or remove it, and whether to add
 * it to this appraisal. Optional: without an image the typed name is the
 * signature, as before.
 *
 * The saved image is kept on the server for next time; each signed appraisal
 * keeps its own copy, so replacing it later never changes a signed one.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Typography, Button, Checkbox, FormControlLabel, CircularProgress, Stack } from '@mui/material';
import { Upload as UploadIcon, Delete as DeleteIcon } from '@mui/icons-material';
import { toast } from 'react-toastify';
import { getMySignature, uploadMySignature, deleteMySignature, appraisalErrorMessage } from '../../../services/appraisalService';
import { MySignature } from '../../../types';

const MAX_BYTES = 1024 * 1024;

const SignatureChooser: React.FC<{
  use: boolean;
  onUseChange: (use: boolean) => void;
  disabled?: boolean;
}> = ({ use, onUseChange, disabled }) => {
  const [sig, setSig] = useState<MySignature | null>(null);
  const [busy, setBusy] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  // Held in a ref so the load below runs once per dialog opening, not on every render.
  const onUseChangeRef = useRef(onUseChange);
  onUseChangeRef.current = onUseChange;

  useEffect(() => {
    let live = true;
    getMySignature()
      .then((s) => { if (live) { setSig(s); onUseChangeRef.current(s.has_signature); } })
      .catch(() => { if (live) setSig({ has_signature: false, image: null, updated_at: null }); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, []);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) { toast.error('Choose a PNG or JPEG image'); return; }
    if (file.size > MAX_BYTES) { toast.error('The signature image must be 1 MB or smaller'); return; }
    setBusy(true);
    try {
      const s = await uploadMySignature(file);
      setSig(s);
      onUseChange(true);
      toast.success('Signature saved');
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not save your signature'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      setSig(await deleteMySignature());
      onUseChange(false);
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not remove your signature'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>
      <Typography variant="body2" color="text.secondary" gutterBottom>Signature image (optional)</Typography>
      {busy && !sig ? (
        <CircularProgress size={20} />
      ) : (
        <>
          {sig?.image ? (
            <Box sx={{ bgcolor: 'grey.50', border: 1, borderColor: 'divider', borderRadius: 1, p: 1, mb: 1, textAlign: 'center' }}>
              <img src={sig.image} alt="Your saved signature" style={{ maxHeight: 70, maxWidth: '100%' }} />
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary" mb={1}>
              You have no saved signature. Upload a clear photo or scan of your signature on white paper
              (PNG or JPEG, up to 1 MB) to have it shown on the PDF. It is kept for next time.
            </Typography>
          )}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            {sig?.has_signature && (
              <FormControlLabel
                sx={{ mr: 'auto' }}
                control={<Checkbox checked={use} disabled={disabled || busy} onChange={(e) => onUseChange(e.target.checked)} />}
                label="Add my signature to this appraisal"
              />
            )}
            <Button size="small" variant="outlined" startIcon={busy ? <CircularProgress size={14} /> : <UploadIcon />}
              disabled={disabled || busy} onClick={() => input.current?.click()}>
              {sig?.has_signature ? 'Replace' : 'Upload signature'}
            </Button>
            {sig?.has_signature && (
              <Button size="small" color="error" startIcon={<DeleteIcon />} disabled={disabled || busy} onClick={remove}>
                Remove
              </Button>
            )}
          </Stack>
          <input ref={input} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => upload(e.target.files?.[0])} />
        </>
      )}
    </Box>
  );
};

export default SignatureChooser;
