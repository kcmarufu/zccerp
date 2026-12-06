/**
 * Small presentational pieces shared by the M&E pages: a percent bar, a KPI
 * tile, a page header, and the department switcher.
 *
 * Progress bars use one hue (the brand blue) — they show magnitude, not
 * status. Only an overspend turns red, and it always says so in words too.
 */

import React from 'react';
import {
  Box, Paper, Typography, LinearProgress, Stack, ToggleButton, ToggleButtonGroup, Chip, Avatar,
} from '@mui/material';
import { MeContext, MeLookups, MeRollupSummary } from '../../types';
import { formatMoney, formatPercent } from './meShared';

/** A thin bar under a percentage. `over` marks an overspend (shown in words too). */
export const PercentBar: React.FC<{ value: number | null; over?: boolean; width?: number | string }> = ({ value, over, width = '100%' }) => (
  <Box sx={{ width }}>
    <LinearProgress
      variant="determinate"
      value={value === null ? 0 : Math.min(100, Math.max(0, value))}
      color={over ? 'error' : 'primary'}
      sx={{ height: 6, borderRadius: 3, bgcolor: 'grey.200', '& .MuiLinearProgress-bar': { borderRadius: 3 } }}
    />
  </Box>
);

/** Percentage over its bar, compact enough for a table cell. */
export const PercentCellBar: React.FC<{ value: number | null; caption?: React.ReactNode; over?: boolean }> = ({ value, caption, over }) => (
  <Box sx={{ minWidth: 96 }}>
    <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
      <Typography variant="body2" fontWeight={600} color={over ? 'error.main' : 'text.primary'}>{formatPercent(value)}</Typography>
      {caption && <Typography variant="caption" color="text.secondary" noWrap>{caption}</Typography>}
    </Stack>
    <PercentBar value={value} over={over} />
  </Box>
);

export const KpiTile: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  percent?: number | null;
  over?: boolean;
}> = ({ icon, label, value, sub, percent, over }) => (
  <Paper variant="outlined" sx={{ p: 2, height: '100%', borderRadius: 2 }}>
    <Stack direction="row" spacing={1.5} alignItems="center" mb={1}>
      <Avatar variant="rounded" sx={{ bgcolor: 'primary.light', color: 'primary.dark', width: 36, height: 36 }}>{icon}</Avatar>
      <Typography variant="body2" color="text.secondary" fontWeight={500}>{label}</Typography>
    </Stack>
    <Typography variant="h5" fontWeight={700} sx={{ lineHeight: 1.2 }}>{value}</Typography>
    {percent !== undefined && <Box mt={1}><PercentBar value={percent} over={over} /></Box>}
    {sub && <Typography variant="caption" color={over ? 'error.main' : 'text.secondary'} display="block" mt={0.75}>{sub}</Typography>}
  </Paper>
);

/** The four headline tiles every M&E summary uses. */
export const KpiRow: React.FC<{ s: MeRollupSummary; asOfLabel?: string; icons: React.ReactNode[] }> = ({ s, asOfLabel, icons }) => {
  const over = s.budget > 0 && s.spent > s.budget;
  const done = s.status_counts.COMPLETED || 0;
  const running = s.status_counts.IN_PROGRESS || 0;
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(4, 1fr)' } }}>
      <KpiTile icon={icons[0]} label="Implementation" value={formatPercent(s.implementation_percent)}
        percent={s.implementation_percent}
        sub={s.planned ? `${s.implemented} of ${s.planned} planned${asOfLabel ? ` ${asOfLabel}` : ''}` : 'Nothing planned yet'} />
      <KpiTile icon={icons[1]} label="Participants reached" value={s.reached.toLocaleString()}
        percent={s.target ? s.reach_percent : undefined}
        sub={s.target ? `${formatPercent(s.reach_percent)} of ${s.target.toLocaleString()} targeted` : 'No targets set'} />
      <KpiTile icon={icons[2]} label="Budget used" value={formatMoney(s.spent)}
        percent={s.budget ? s.utilisation_percent : undefined} over={over}
        sub={s.budget ? `${formatPercent(s.utilisation_percent)} of ${formatMoney(s.budget)}${over ? ' — over budget' : ''}` : 'No budget set'} />
      <KpiTile icon={icons[3]} label="Activities" value={s.activity_count}
        sub={`${done} completed · ${running} in progress · ${s.status_counts.NOT_SCHEDULED || 0} not scheduled`} />
    </Box>
  );
};

/** Page title row used across the M&E pages. */
export const MePageHeader: React.FC<{ title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }> = ({ title, subtitle, actions }) => (
  <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'flex-end' }} spacing={2} mb={3}>
    <Box>
      <Typography variant="overline" color="primary" fontWeight={700} letterSpacing={1}>Monitoring &amp; Evaluation</Typography>
      <Typography variant="h5" fontWeight={700} sx={{ lineHeight: 1.2 }}>{title}</Typography>
      {subtitle && <Typography variant="body2" color="text.secondary" mt={0.5}>{subtitle}</Typography>}
    </Box>
    {actions && <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>{actions}</Stack>}
  </Stack>
);

/**
 * Which department's M&E the page shows. The Super Admin switches between
 * All and each department; everyone else is fixed to their own (the API
 * enforces this regardless).
 */
export const DepartmentScope: React.FC<{
  context: MeContext | null;
  lookups: MeLookups | null;
  value: number | '';
  onChange: (id: number | '') => void;
  /** Only offer departments that have M&E plans, when known. */
  limitTo?: (number | null)[];
}> = ({ context, lookups, value, onChange, limitTo }) => {
  if (!context) return null;
  if (!context.can_view_all_departments) {
    const own = lookups?.departments.find((d) => d.id === context.department_id);
    return <Chip color="primary" variant="outlined" label={`${own ? own.department_name : context.department_code} + organisation-wide`} />;
  }
  const departments = (lookups?.departments || []).filter((d) => !limitTo || limitTo.includes(d.id));
  return (
    <ToggleButtonGroup size="small" exclusive value={value} onChange={(_, v) => { if (v !== null) onChange(v); }}
      sx={{ bgcolor: 'background.paper', flexWrap: 'wrap' }}>
      <ToggleButton value="" sx={{ px: 2 }}>All departments</ToggleButton>
      {departments.map((d) => (
        <ToggleButton key={d.id} value={d.id} sx={{ px: 2 }} title={d.department_name}>{d.department_code}</ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
};
