/**
 * The analysis section of the M&E Overview: six charts, each answering one
 * question the M&E team asks, all computed by the API for exactly what the
 * viewer may see (their department, or every department for the Super Admin).
 */

import React from 'react';
import { Box, Typography, Stack } from '@mui/material';

import { MeActivityStatus, MeOverview } from '../../types';
import { ACTIVITY_STATUS_META, formatMonth } from './meShared';
import {
  BudgetBars, ChartCard, CumulativeLines, HBarList, LegendKey, MonthlyBars, MonthlyTable, SERIES_1, SERIES_2,
} from './MeCharts';

const STATUS_ORDER: MeActivityStatus[] = ['NOT_SCHEDULED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

const MeOverviewAnalysis: React.FC<{ data: MeOverview }> = ({ data }) => {
  const { analytics: a, kpis } = data;
  if (!a || !a.monthly.length) return null;

  const future = a.monthly.some((m) => m.is_future);
  const futureNote = future ? ` Lighter bars are months still ahead (end of ${formatMonth(data.as_of)} onwards).` : '';

  const statusItems = STATUS_ORDER.map((s) => {
    const n = kpis.status_counts[s] || 0;
    const p = kpis.activity_count ? Math.round((n / kpis.activity_count) * 1000) / 10 : 0;
    return { key: s, label: ACTIVITY_STATUS_META[s].label, value: n, percent: p, display: `${n} · ${p}%` };
  });

  const catItems = a.categories.map((c) => ({
    key: c.id,
    label: c.name,
    value: c.count,
    percent: c.percent_of_reached || 0,
    display: `${c.percent_of_reached ?? 0}% · ${c.count.toLocaleString()}`,
    hint: `${c.count.toLocaleString()} of ${a.reached_to_date.toLocaleString()} people reached`,
    group: c.category_group === 'DEMOGRAPHIC' ? 'Demographic' : 'Stakeholder',
  }));

  const projects = a.projects.slice(0, 8).map((p) => ({
    key: p.project_id ?? 0,
    label: p.project_name,
    sub: p.project_code || undefined,
    budget: p.budget,
    spent: p.spent,
    percent: p.utilisation_percent,
  }));

  return (
    <Box>
      <Stack direction="row" alignItems="baseline" spacing={1.5} mb={1.5}>
        <Typography variant="subtitle1" fontWeight={700}>Analysis</Typography>
        <Typography variant="caption" color="text.secondary">Hover any chart for exact figures, or switch it to a table.</Typography>
      </Stack>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,2fr) minmax(0,1fr)' }, mb: 2 }}>
        <ChartCard
          title="Implementation by month"
          subtitle={`Planned activities against those implemented.${futureNote}`}
          legend={<LegendKey items={[{ label: 'Planned', color: SERIES_1 }, { label: 'Implemented', color: SERIES_2 }]} />}
          table={<MonthlyTable data={a.monthly} cols={[{ key: 'planned', name: 'Planned' }, { key: 'implemented', name: 'Implemented' }]} />}
        >
          <MonthlyBars data={a.monthly} a={{ key: 'planned', name: 'Planned' }} b={{ key: 'implemented', name: 'Implemented' }} />
        </ChartCard>
        <ChartCard title="Activities by status" subtitle={`${kpis.activity_count} activities in scope`}>
          <HBarList items={statusItems} />
        </ChartCard>
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) minmax(0,1fr)' }, mb: 2 }}>
        <ChartCard
          title="Participants: target vs reached"
          subtitle="Targets set on schedules against people reached each month."
          legend={<LegendKey items={[{ label: 'Target', color: SERIES_1 }, { label: 'Reached', color: SERIES_2 }]} />}
          table={<MonthlyTable data={a.monthly} cols={[{ key: 'target', name: 'Target' }, { key: 'reached', name: 'Reached' }]} />}
        >
          <MonthlyBars data={a.monthly} a={{ key: 'target', name: 'Target' }} b={{ key: 'reached', name: 'Reached' }} />
        </ChartCard>
        <ChartCard
          title="Who was reached"
          subtitle={`Share of the ${a.reached_to_date.toLocaleString()} people reached. Categories overlap — one person can be a woman, youth and a leader — so shares do not add up to 100%.`}
        >
          <HBarList items={catItems} empty="No participants recorded yet." />
        </ChartCard>
      </Box>

      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'minmax(0,1fr) minmax(0,1fr)' } }}>
        <ChartCard
          title="Budget burn: allocated vs spent"
          subtitle="Running totals. Allocated = budget given to scheduled months; spent = recorded spend."
          legend={<LegendKey items={[{ label: 'Allocated to schedules', color: SERIES_1, line: true }, { label: 'Spent', color: SERIES_2, line: true }]} />}
          table={<MonthlyTable data={a.monthly} cols={[
            { key: 'allocated', name: 'Allocated', money: true }, { key: 'spent', name: 'Spent', money: true },
            { key: 'cumulative_allocated', name: 'Cum. allocated', money: true }, { key: 'cumulative_spent', name: 'Cum. spent', money: true },
          ]} />}
        >
          <CumulativeLines data={a.monthly} />
        </ChartCard>
        <ChartCard
          title="Budget by project"
          subtitle="Bar length is the project's activity budget; the fill is what has been spent."
        >
          <BudgetBars items={projects} />
          {a.projects.length > 8 && (
            <Typography variant="caption" color="text.secondary" display="block" mt={1}>
              Showing the 8 largest of {a.projects.length} projects.
            </Typography>
          )}
        </ChartCard>
      </Box>
    </Box>
  );
};

export default MeOverviewAnalysis;
