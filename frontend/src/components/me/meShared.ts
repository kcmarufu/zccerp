/**
 * Shared M&E helpers: labels, status colours, formatting, and the cached
 * context/lookups every M&E page needs.
 *
 * The API decides who may change what; pages use MeContext and the
 * can_edit / can_record flags on each row only to decide what to render.
 */

import { useEffect, useState } from 'react';
import {
  MeContext, MeLookups, MePlanLevel, MePlanStatus, MeActivityStatus, MeScheduleStatus,
} from '../../types';
import { getMeContext, getMeLookups } from '../../services/meService';
import { formatDate } from '../../utils/datetime';

type ChipColor = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

export const PLAN_LEVELS: MePlanLevel[] = ['STRATEGIC_3YR', 'STRATEGIC_2YR', 'ANNUAL', 'SIX_MONTH', 'QUARTERLY', 'MONTHLY'];

export const PLAN_LEVEL_LABELS: Record<MePlanLevel, string> = {
  STRATEGIC_3YR: '3-Year Strategic',
  STRATEGIC_2YR: '2-Year Strategic',
  ANNUAL: 'Annual',
  SIX_MONTH: '6-Month',
  QUARTERLY: 'Quarterly',
  MONTHLY: 'Monthly',
};

/** Levels that may sit beneath the given one (strictly lower). */
export const childLevelsOf = (level: MePlanLevel | null | undefined): MePlanLevel[] =>
  level ? PLAN_LEVELS.slice(PLAN_LEVELS.indexOf(level) + 1) : PLAN_LEVELS;

export const PLAN_STATUS_META: Record<MePlanStatus, { label: string; color: ChipColor }> = {
  DRAFT: { label: 'Draft', color: 'default' },
  ACTIVE: { label: 'Active', color: 'success' },
  CLOSED: { label: 'Closed', color: 'secondary' },
};

export const ACTIVITY_STATUS_META: Record<MeActivityStatus, { label: string; color: ChipColor }> = {
  NOT_SCHEDULED: { label: 'Not scheduled', color: 'warning' },
  SCHEDULED: { label: 'Scheduled', color: 'info' },
  IN_PROGRESS: { label: 'In progress', color: 'primary' },
  COMPLETED: { label: 'Completed', color: 'success' },
  CANCELLED: { label: 'Cancelled', color: 'default' },
};

export const SCHEDULE_STATUS_META: Record<MeScheduleStatus, { label: string; color: ChipColor }> = {
  TO_CONFIRM: { label: 'To confirm', color: 'warning' },
  SCHEDULED: { label: 'Scheduled', color: 'info' },
  DONE: { label: 'Done', color: 'success' },
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-07-01' or '2026-07' -> 'Jul 2026'. */
export const formatMonth = (value: string | null | undefined): string => {
  if (!value) return '—';
  const m = /^(\d{4})-(\d{2})/.exec(value);
  return m ? `${MONTHS_SHORT[Number(m[2]) - 1]} ${m[1]}` : value;
};

export const formatMonthRange = (from: string | null | undefined, to: string | null | undefined): string => {
  if (!from && !to) return '—';
  if (from && to && from.slice(0, 7) === to.slice(0, 7)) return formatMonth(from);
  return `${formatMonth(from)} – ${formatMonth(to)}`;
};

export const formatPeriod = (start: string, end: string): string =>
  `${formatDate(start)} – ${formatDate(end)}`;

export const formatMoney = (value: number | string | null | undefined): string => {
  const n = Number(value || 0);
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const formatPercent = (value: number | null | undefined): string =>
  value === null || value === undefined ? '—' : `${value}%`;

/** Every month from one date to another, inclusive, as { year, month, key: 'YYYY-MM' }. */
export const monthsBetween = (from: string | null | undefined, to: string | null | undefined) => {
  const out: { year: number; month: number; key: string }[] = [];
  if (!from || !to) return out;
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  while (y < ty || (y === ty && m <= tm)) {
    out.push({ year: y, month: m, key: `${y}-${String(m).padStart(2, '0')}` });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

export const monthKeyOf = (year: number | null | undefined, month: number | null | undefined): string | null =>
  year && month ? `${year}-${String(month).padStart(2, '0')}` : null;

export const WEEK_FLAGS = ['W1', 'W2', 'W3', 'W4', 'W5'];

/** <input type="month"> value from a stored first-of-month date. */
export const toMonthInput = (value: string | null | undefined): string => (value ? value.slice(0, 7) : '');

// ============================================================================
// CACHED CONTEXT AND LOOKUPS
// ============================================================================
// Both change rarely within a session; one request each is shared by every
// M&E page. refreshMeLookups() drops the cache (e.g. after adding a project).

let contextPromise: Promise<MeContext> | null = null;
let lookupsPromise: Promise<MeLookups> | null = null;

export const refreshMeLookups = () => { lookupsPromise = null; };

/** Clear on logout/user switch so one user's rights never leak to the next. */
export const resetMeCache = () => { contextPromise = null; lookupsPromise = null; };

export const useMeContext = (userId: number | undefined) => {
  const [ctx, setCtx] = useState<MeContext | null>(null);
  useEffect(() => {
    if (!userId) return;
    if (!contextPromise) contextPromise = getMeContext();
    let alive = true;
    contextPromise
      .then((c) => {
        // A cached context from a previous login in this tab must not be reused.
        if (c.user_id !== userId) {
          contextPromise = getMeContext();
          return contextPromise;
        }
        return c;
      })
      .then((c) => { if (alive) setCtx(c); })
      .catch(() => { contextPromise = null; });
    return () => { alive = false; };
  }, [userId]);
  return ctx;
};

export const useMeLookups = () => {
  const [lookups, setLookups] = useState<MeLookups | null>(null);
  useEffect(() => {
    if (!lookupsPromise) lookupsPromise = getMeLookups();
    let alive = true;
    lookupsPromise
      .then((l) => { if (alive) setLookups(l); })
      .catch(() => { lookupsPromise = null; });
    return () => { alive = false; };
  }, []);
  return lookups;
};
