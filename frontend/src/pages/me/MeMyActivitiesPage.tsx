/**
 * My M&E Activities — every activity the signed-in user is responsible for,
 * across all departments and plans. This is where an implementer from any
 * department (e.g. Finance on a CPJS activity) finds their work.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box, Paper, Typography, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Chip, CircularProgress, Alert, ToggleButton, ToggleButtonGroup, Tooltip,
} from '@mui/material';
import { Loop as ContinuousIcon } from '@mui/icons-material';

import { MeActivity } from '../../types';
import { listMeActivities, meErrorMessage } from '../../services/meService';
import { ACTIVITY_STATUS_META, formatMoney, formatMonthRange } from '../../components/me/meShared';
import { MePageHeader } from '../../components/me/MeWidgets';

type Filter = 'open' | 'all';

const MeMyActivitiesPage: React.FC = () => {
  const navigate = useNavigate();
  const [activities, setActivities] = useState<MeActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');

  useEffect(() => {
    listMeActivities({ responsible: 'me' })
      .then(setActivities)
      .catch((err) => setError(meErrorMessage(err, 'Could not load your activities')))
      .finally(() => setLoading(false));
  }, []);

  const shown = useMemo(() => activities.filter((a) =>
    filter === 'all' || !['COMPLETED', 'CANCELLED'].includes(a.status)), [activities, filter]);

  return (
    <Box>
      <MePageHeader
        title="My activities"
        subtitle="Activities you are responsible for, in any department. Open one to schedule it and record its progress."
        actions={(
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)} sx={{ bgcolor: 'background.paper' }}>
            <ToggleButton value="open">Open</ToggleButton>
            <ToggleButton value="all">All</ToggleButton>
          </ToggleButtonGroup>
        )}
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        {loading ? (
          <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
        ) : shown.length === 0 ? (
          <Typography color="text.secondary" textAlign="center" py={6}>
            {activities.length ? 'No open activities — switch to All to see completed ones.' : 'You are not responsible for any M&E activities.'}
          </Typography>
        ) : (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.100' }}>
                  <TableCell sx={{ fontWeight: 700 }}>Code</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Activity</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Plan</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Department</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Planned months</TableCell>
                  <TableCell sx={{ fontWeight: 700 }} align="right">Budget</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((a) => (
                  <TableRow key={a.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/me/activities/${a.id}`)}>
                    <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{a.activity_code}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <Typography variant="body2" fontWeight={500}>{a.title}</Typography>
                        {a.is_continuous && <Tooltip title="Continuous"><ContinuousIcon fontSize="small" color="action" /></Tooltip>}
                      </Stack>
                      <Typography variant="caption" color="text.secondary">{a.output_code ? `${a.output_code} · ` : ''}{a.output_title}</Typography>
                    </TableCell>
                    <TableCell>{a.plan_title}{a.plan_status === 'CLOSED' && <Chip size="small" label="Closed" sx={{ ml: 0.5 }} />}</TableCell>
                    <TableCell>{a.department_code || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatMonthRange(a.start_month, a.end_month)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{formatMoney(a.budget_amount)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={ACTIVITY_STATUS_META[a.status].label} color={ACTIVITY_STATUS_META[a.status].color} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    </Box>
  );
};

export default MeMyActivitiesPage;
