/**
 * Charts for the M&E Overview.
 *
 * Design rules (kept deliberately):
 *   - Two series at most per chart, from the validated palette: slot 1 blue
 *     #2a78d6 and slot 2 orange #eb6834 (checked with the dataviz validator on
 *     white — lightness, chroma, colour-blind separation and contrast all pass).
 *   - One y-axis per chart; different measures get different charts.
 *   - Thin bars with 4px rounded ends and a 2px gap; recessive grid and axes.
 *   - A legend whenever there are two series; values in text ink, never in
 *     the series colour.
 *   - Every chart has a hover tooltip and a table view, so no number depends
 *     on colour or on hovering.
 *   - Months after "now" are drawn lighter: they show what is planned, not
 *     what has happened.
 */

import React, { useState } from 'react';
import {
  Box, Paper, Typography, Stack, ToggleButton, ToggleButtonGroup, Table, TableBody, TableCell, TableHead,
  TableRow, Tooltip as MuiTooltip,
} from '@mui/material';
import { ShowChart as ChartIcon, TableRows as TableIcon } from '@mui/icons-material';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Cell,
} from 'recharts';

export const SERIES_1 = '#2a78d6';
export const SERIES_2 = '#eb6834';
const GRID = '#ebebe8';
const AXIS = '#6b6b67';

// ============================================================================
// Card + legend + tooltip
// ============================================================================

export const LegendKey: React.FC<{ items: { label: string; color: string; line?: boolean }[] }> = ({ items }) => (
  <Stack direction="row" spacing={2} alignItems="center">
    {items.map((i) => (
      <Stack key={i.label} direction="row" spacing={0.75} alignItems="center">
        <Box sx={i.line
          ? { width: 14, height: 2, bgcolor: i.color, borderRadius: 1 }
          : { width: 10, height: 10, bgcolor: i.color, borderRadius: '3px' }} />
        <Typography variant="caption" color="text.secondary">{i.label}</Typography>
      </Stack>
    ))}
  </Stack>
);

export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  legend?: React.ReactNode;
  /** Table view of the same numbers; when given, a Chart/Table toggle appears. */
  table?: React.ReactNode;
  children: React.ReactNode;
  minHeight?: number;
}> = ({ title, subtitle, legend, table, children, minHeight }) => {
  const [mode, setMode] = useState<'chart' | 'table'>('chart');
  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%', display: 'flex', flexDirection: 'column', minHeight }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} mb={1.5}>
        <Box>
          <Typography variant="subtitle1" fontWeight={600} sx={{ lineHeight: 1.3 }}>{title}</Typography>
          {subtitle && <Typography variant="caption" color="text.secondary">{subtitle}</Typography>}
        </Box>
        {table && (
          <ToggleButtonGroup size="small" exclusive value={mode} onChange={(_, v) => v && setMode(v)}
            sx={{ '& .MuiToggleButton-root': { px: 1, py: 0.25 } }}>
            <ToggleButton value="chart" aria-label="Chart view"><ChartIcon fontSize="small" /></ToggleButton>
            <ToggleButton value="table" aria-label="Table view"><TableIcon fontSize="small" /></ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>
      {mode === 'chart' && legend && <Box mb={1}>{legend}</Box>}
      <Box sx={{ flex: 1, minHeight: 0 }}>{mode === 'table' && table ? <Box sx={{ maxHeight: 300, overflow: 'auto' }}>{table}</Box> : children}</Box>
    </Paper>
  );
};

/** Tooltip: value first and strong, series name secondary, keyed with a short line. */
const ChartTooltip: React.FC<any> = ({ active, payload, label, format }) => {
  if (!active || !payload || !payload.length) return null;
  const future = payload[0] && payload[0].payload && payload[0].payload.is_future;
  return (
    <Paper elevation={3} sx={{ px: 1.5, py: 1, minWidth: 140 }}>
      <Typography variant="caption" color="text.secondary">{label}{future ? ' · planned' : ''}</Typography>
      {payload.filter((p) => p.value !== null && p.value !== undefined).map((p) => (
        <Stack key={p.dataKey} direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 12, height: 2, bgcolor: p.color || p.stroke || p.fill, flexShrink: 0 }} />
          <Typography variant="body2" fontWeight={700}>{format ? format(p.value) : Number(p.value).toLocaleString()}</Typography>
          <Typography variant="caption" color="text.secondary">{p.name}</Typography>
        </Stack>
      ))}
    </Paper>
  );
};

const shortMonth = (label: string) => {
  const [m, y] = label.split(' ');
  return m === 'Jan' ? `${m} ’${y.slice(2)}` : m;
};

const money = (v: number) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });

// ============================================================================
// Two-series monthly bars
// ============================================================================

export interface MonthlyPoint {
  label: string;
  is_future: boolean;
  [k: string]: any;
}

export const MonthlyBars: React.FC<{
  data: MonthlyPoint[];
  a: { key: string; name: string };
  b: { key: string; name: string };
  height?: number;
}> = ({ data, a, b, height = 250 }) => (
  <Box sx={{ height }}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={2} barCategoryGap="26%" margin={{ top: 6, right: 4, left: -14, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tickFormatter={shortMonth} tick={{ fontSize: 12, fill: AXIS }} axisLine={{ stroke: GRID }} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: AXIS }} axisLine={false} tickLine={false} width={48} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
        <Bar dataKey={a.key} name={a.name} fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false}>
          {data.map((d) => <Cell key={d.label} fillOpacity={d.is_future ? 0.4 : 1} />)}
        </Bar>
        <Bar dataKey={b.key} name={b.name} fill={SERIES_2} radius={[4, 4, 0, 0]} maxBarSize={20} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  </Box>
);

/** Table view for any monthly series. */
export const MonthlyTable: React.FC<{ data: MonthlyPoint[]; cols: { key: string; name: string; money?: boolean }[] }> = ({ data, cols }) => (
  <Table size="small" stickyHeader>
    <TableHead>
      <TableRow>
        <TableCell sx={{ fontWeight: 700 }}>Month</TableCell>
        {cols.map((c) => <TableCell key={c.key} align="right" sx={{ fontWeight: 700 }}>{c.name}</TableCell>)}
      </TableRow>
    </TableHead>
    <TableBody>
      {data.map((d) => (
        <TableRow key={d.label} sx={{ opacity: d.is_future ? 0.6 : 1 }}>
          <TableCell>{d.label}{d.is_future ? ' (planned)' : ''}</TableCell>
          {cols.map((c) => (
            <TableCell key={c.key} align="right">
              {d[c.key] === null || d[c.key] === undefined ? '—' : c.money ? money(d[c.key]) : Number(d[c.key]).toLocaleString()}
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

// ============================================================================
// Cumulative money lines
// ============================================================================

export const CumulativeLines: React.FC<{ data: MonthlyPoint[]; height?: number }> = ({ data, height = 250 }) => (
  <Box sx={{ height }}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 6, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tickFormatter={shortMonth} tick={{ fontSize: 12, fill: AXIS }} axisLine={{ stroke: GRID }} tickLine={false} />
        <YAxis tick={{ fontSize: 12, fill: AXIS }} axisLine={false} tickLine={false} width={56}
          tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
        <Tooltip content={<ChartTooltip format={money} />} cursor={{ stroke: '#bdbdb8', strokeWidth: 1 }} />
        <Line type="monotone" dataKey="cumulative_allocated" name="Allocated to schedules" stroke={SERIES_1} strokeWidth={2}
          dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} />
        <Line type="monotone" dataKey="cumulative_spent" name="Spent" stroke={SERIES_2} strokeWidth={2}
          dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </Box>
);

// ============================================================================
// Labelled horizontal bars (HTML — crisp labels, no axis needed)
// ============================================================================

export interface HBarItem {
  key: string | number;
  label: string;
  value: number;
  /** Bar length as a percent (0–100). */
  percent: number;
  /** Text at the end of the row, e.g. "62.9% · 1,119". */
  display: string;
  hint?: string;
  group?: string;
}

export const HBarList: React.FC<{ items: HBarItem[]; color?: string; empty?: string }> = ({ items, color = SERIES_1, empty }) => {
  if (!items.length) return <Typography variant="body2" color="text.secondary">{empty || 'Nothing to show yet.'}</Typography>;
  return (
    <Stack spacing={1}>
      {items.map((i, idx) => {
        const header = i.group && (idx === 0 || items[idx - 1].group !== i.group) ? i.group : null;
        return (
          <React.Fragment key={i.key}>
            {header && (
              <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.6, pt: idx > 0 ? 1 : 0 }}>
                {header}
              </Typography>
            )}
            <MuiTooltip title={i.hint || ''} placement="top" disableHoverListener={!i.hint} arrow>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 46%) 1fr auto', alignItems: 'center', gap: 1.5,
                '&:hover .bar': { filter: 'brightness(1.08)' } }}>
                <Typography variant="body2" noWrap title={i.label}>{i.label}</Typography>
                <Box sx={{ height: 10, bgcolor: 'grey.100', borderRadius: 1 }}>
                  <Box className="bar" sx={{ height: '100%', width: `${Math.max(i.value > 0 ? 1.5 : 0, Math.min(100, i.percent))}%`, bgcolor: color, borderRadius: 1 }} />
                </Box>
                <Typography variant="body2" fontWeight={600} sx={{ minWidth: 92, textAlign: 'right' }}>{i.display}</Typography>
              </Box>
            </MuiTooltip>
          </React.Fragment>
        );
      })}
    </Stack>
  );
};

/**
 * Budget per project: the track is the project's budget (scaled to the
 * largest budget), the fill is what has been spent of it.
 */
export const BudgetBars: React.FC<{
  items: { key: string | number; label: string; sub?: string; budget: number; spent: number; percent: number | null }[];
}> = ({ items }) => {
  if (!items.length) return <Typography variant="body2" color="text.secondary">No budgets yet.</Typography>;
  const max = Math.max(...items.map((i) => i.budget), 1);
  return (
    <Stack spacing={1.5}>
      {items.map((i) => {
        const over = i.budget > 0 && i.spent > i.budget;
        return (
          <MuiTooltip key={i.key} arrow placement="top"
            title={`${i.label}: ${money(i.spent)} spent of ${money(i.budget)}${i.percent !== null ? ` (${i.percent}%)` : ''}`}>
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                <Typography variant="body2" noWrap title={i.label} sx={{ maxWidth: '60%' }}>
                  {i.label}{i.sub && <Typography component="span" variant="caption" color="text.secondary"> · {i.sub}</Typography>}
                </Typography>
                <Typography variant="caption" color={over ? 'error.main' : 'text.secondary'} noWrap>
                  <Box component="span" sx={{ fontWeight: 700, color: over ? 'error.main' : 'text.primary' }}>{money(i.spent)}</Box>
                  {' '}of {money(i.budget)}{i.percent !== null ? ` · ${i.percent}%` : ''}{over ? ' · over' : ''}
                </Typography>
              </Stack>
              <Box sx={{ mt: 0.5, height: 10, width: `${Math.max(4, (i.budget / max) * 100)}%`, bgcolor: 'grey.200', borderRadius: 1, overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${i.budget ? Math.min(100, (i.spent / i.budget) * 100) : 0}%`, bgcolor: over ? 'error.main' : SERIES_2, borderRadius: 1 }} />
              </Box>
            </Box>
          </MuiTooltip>
        );
      })}
    </Stack>
  );
};
