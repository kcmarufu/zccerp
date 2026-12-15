/**
 * Performance Appraisals — landing page under HR, laid out like the float
 * requisition Approvals page: a header with counts, a filter panel, tabs with
 * badges, and a paginated table with the actions pinned on the right.
 *
 * Every member of staff sees "My Appraisals": start an appraisal for a period
 * (the 6-month review or the annual review, for a year), continue a draft, or
 * open past ones. Accounts with a zero leave-accrual rate may not be appraised.
 * Approvers (HOD, Lead, Super Admin) also get "Waiting for my review" — what the
 * API routes to them now — and "Reviewed by me". The HR Office (Super Admin,
 * Admin & HR HOD/Lead) gets "HR filing": approved appraisals to file, and the
 * filed ones. The tab is kept in the URL (?tab=) so Back returns to it.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Table, TableHead, TableBody, TableRow, TableCell, TableContainer, Chip,
  CircularProgress, Alert, Tabs, Tab, Badge, ToggleButton, ToggleButtonGroup, IconButton, Tooltip, Dialog,
  DialogTitle, DialogContent, DialogActions, TextField, MenuItem, Stack, Grid, Card, CardContent,
  InputAdornment, TablePagination, Checkbox,
} from '@mui/material';
import {
  Add as AddIcon, OpenInNew as OpenIcon, PictureAsPdf as PdfIcon, TableChart as ExcelIcon,
  Visibility as ViewIcon, RateReview as ReviewIcon, Edit as EditIcon, Inventory2 as FileIcon,
  FilterList as FilterIcon, Clear as ClearIcon, Search as SearchIcon, Info as InfoIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import { toast } from 'react-toastify';
import {
  listAppraisals, createAppraisal, getAppraisalContext, appraisalErrorMessage, downloadAppraisalPdf,
  downloadAppraisalExcel,
} from '../../services/appraisalService';
import { AppraisalContext, AppraisalSchedule, AppraisalStatus, AppraisalSummary } from '../../types';
import { hasFullHrAccess } from '../../utils/hrAccess';
import { formatDate } from '../../utils/datetime';
import { stickyActionCell, stickyActionHeadCell } from '../../utils/tableStyles';
import { useAuthStore } from '../../store/authStore';
import { STATUS_COLORS, STATUS_LABELS, RATING_COLORS } from '../../components/hr/appraisal/appraisalShared';
import AppraisalExportDialog from '../../components/hr/appraisal/AppraisalExportDialog';

type TabKey = 'mine' | 'queue' | 'reviewed' | 'filing';
const TABS: TabKey[] = ['mine', 'queue', 'reviewed', 'filing'];
type FilingFilter = 'APPROVED' | 'FILED' | 'ALL';

const reference = (r: AppraisalSummary) => `APR-${String(r.id).padStart(5, '0')}`;
/** Short form for the table: "Mid-year 2026" / "Annual 2026" (full label in the tooltip). */
const reviewShort = (r: AppraisalSummary) =>
  `${r.review_schedule === 'ANNUAL' ? 'Annual' : r.review_schedule === 'MID_YEAR' ? 'Mid-year' : '—'}${r.review_year ? ` ${r.review_year}` : ''}`;
/** Overall rating as a small chip in the form's rating colours. */
const ratingCell = (v: number | null) =>
  v ? <Chip size="small" label={`${v} / 5`} sx={{ bgcolor: RATING_COLORS[v]?.bg, color: '#fff', fontWeight: 600 }} /> : '—';

const AppraisalsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, hasPermission } = useAuthStore();
  const canReview = hasPermission('review_appraisal');
  const isHrOffice = hasFullHrAccess(user);
  const allowed = (t: TabKey) => t === 'mine' || (t === 'filing' ? isHrOffice : canReview);

  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab') as TabKey | null;
  const tab: TabKey = requested && TABS.includes(requested) && allowed(requested) ? requested : 'mine';

  const [lists, setLists] = useState<Record<TabKey, AppraisalSummary[]>>({ mine: [], queue: [], reviewed: [], filing: [] });
  const [context, setContext] = useState<AppraisalContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filingFilter, setFilingFilter] = useState<FilingFilter>('APPROVED');

  // Filters and paging (as on the Approvals page).
  const [filterSearch, setFilterSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterSchedule, setFilterSchedule] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // Ticked rows for export (kept per tab; cleared when the tab changes).
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [exportOpen, setExportOpen] = useState(false);

  const [startOpen, setStartOpen] = useState(false);
  const [schedule, setSchedule] = useState<AppraisalSchedule>('MID_YEAR');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [starting, setStarting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const none = Promise.resolve([] as AppraisalSummary[]);
      const [mine, queue, reviewed, filing, ctx] = await Promise.all([
        listAppraisals({ view: 'mine' }),
        canReview ? listAppraisals({ view: 'queue' }) : none,
        canReview ? listAppraisals({ view: 'reviewed' }) : none,
        isHrOffice ? listAppraisals({ view: 'filing' }) : none,
        // The start-eligibility check must not take the lists down with it.
        getAppraisalContext().catch((err) => {
          toast.error(appraisalErrorMessage(err, 'Could not check whether you can start an appraisal'));
          return null;
        }),
      ]);
      setLists({ mine, queue, reviewed, filing });
      setContext(ctx);
    } catch (err) {
      setError(appraisalErrorMessage(err, 'Could not load appraisals'));
    } finally {
      setLoading(false);
    }
  }, [canReview, isHrOffice]);

  useEffect(() => { load(); }, [load]);

  const setTab = (t: TabKey) => {
    setSearchParams(t === 'mine' ? {} : { tab: t }, { replace: true });
    setPage(0);
    setSelected(new Set());
  };

  // ── Counts for the header ──
  const toFile = lists.filing.filter((r) => r.status === 'APPROVED').length;
  const mineInProgress = lists.mine.filter((r) => r.status === 'DRAFT' || r.status === 'RETURNED').length;
  const mineWithReviewer = lists.mine.filter((r) => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW').length;
  const mineDone = lists.mine.filter((r) => r.status === 'APPROVED' || r.status === 'FILED').length;
  const stats: { label: string; value: number; color: string }[] = canReview || isHrOffice
    ? [
        { label: 'My Appraisals', value: lists.mine.length, color: 'primary.main' },
        ...(canReview ? [
          { label: 'Waiting for My Review', value: lists.queue.length, color: 'warning.main' },
          { label: 'Reviewed by Me', value: lists.reviewed.length, color: 'success.main' },
        ] : []),
        ...(isHrOffice ? [{ label: 'Waiting to Be Filed', value: toFile, color: 'secondary.main' }] : []),
      ]
    : [
        { label: 'In Progress', value: mineInProgress, color: 'warning.main' },
        { label: 'With Reviewer', value: mineWithReviewer, color: 'info.main' },
        { label: 'Approved / Filed', value: mineDone, color: 'success.main' },
        { label: 'Total', value: lists.mine.length, color: 'primary.main' },
      ];

  // ── Current tab, filtered ──
  const tabRows = useMemo(() => {
    const rows = lists[tab];
    if (tab !== 'filing' || filingFilter === 'ALL') return rows;
    return rows.filter((r) => r.status === filingFilter);
  }, [lists, tab, filingFilter]);

  const departments = useMemo(() => {
    const m = new Map<number, string>();
    tabRows.forEach((r) => m.set(r.department_id, r.department_name));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [tabRows]);
  const yearsInList = useMemo(
    () => Array.from(new Set(tabRows.map((r) => r.review_year).filter(Boolean) as number[])).sort((a, b) => b - a),
    [tabRows]
  );

  const hasFilters = Boolean(filterSearch || filterStatus || filterSchedule || filterYear || filterDept);
  const clearFilters = () => {
    setFilterSearch(''); setFilterStatus(''); setFilterSchedule(''); setFilterYear(''); setFilterDept(''); setPage(0);
  };

  const filtered = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    return tabRows.filter((r) => {
      if (filterStatus && r.status !== filterStatus) return false;
      if (filterSchedule && r.review_schedule !== filterSchedule) return false;
      if (filterYear && String(r.review_year) !== filterYear) return false;
      if (filterDept && String(r.department_id) !== filterDept) return false;
      if (q) {
        const hay = [reference(r), r.employee_name, r.department_name, r.department_code, r.position, r.reviewer_name, r.supervisor_name]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tabRows, filterSearch, filterStatus, filterSchedule, filterYear, filterDept]);

  // Keep the page in range when filters shrink the list.
  useEffect(() => {
    const last = Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1);
    if (page > last) setPage(last);
  }, [filtered.length, rowsPerPage, page]);

  const paged = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  // ── Ticking rows for export ──
  // Only rows still in the (filtered) list count as ticked.
  const selectedIds = filtered.filter((r) => selected.has(r.id)).map((r) => r.id);
  const allTicked = filtered.length > 0 && selectedIds.length === filtered.length;
  const toggleRow = (id: number) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setSelected(allTicked ? new Set() : new Set(filtered.map((r) => r.id)));

  // ── Actions ──
  const openRow = (r: AppraisalSummary) => navigate(`/hr/performance/${r.id}${tab === 'mine' ? '' : `?from=${tab}`}`);
  const download = (r: AppraisalSummary, kind: 'pdf' | 'excel') =>
    (kind === 'pdf' ? downloadAppraisalPdf(r.id) : downloadAppraisalExcel(r.id))
      .catch((err) => toast.error(appraisalErrorMessage(err, 'Could not download the appraisal')));

  const openStart = () => {
    if (!context) return;
    setSchedule(context.default_schedule);
    setYear(context.default_year);
    setStartOpen(true);
  };
  const startYears = useMemo(() => {
    const y = context?.default_year || new Date().getFullYear();
    return [y + 1, y, y - 1];
  }, [context]);
  /** Already used for this period and year? (a rejected one may be redone) */
  const takenNow = context?.taken.find((t) => t.review_schedule === schedule && Number(t.review_year) === Number(year));

  const start = async () => {
    setStarting(true);
    try {
      const a = await createAppraisal({ review_schedule: schedule, review_year: year });
      toast.success('Appraisal started');
      navigate(`/hr/performance/${a.id}`);
    } catch (err) {
      toast.error(appraisalErrorMessage(err, 'Could not start the appraisal'));
    } finally {
      setStarting(false);
    }
  };

  const open = context?.open_appraisal;
  const staffView = tab !== 'mine';
  const statusOptions: AppraisalStatus[] = tab === 'filing'
    ? ['APPROVED', 'FILED']
    : ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'APPROVED', 'REJECTED', 'FILED'];
  const colCount = staffView ? 12 : 11;

  const emptyText =
    tab === 'filing' ? (filingFilter === 'APPROVED' ? 'Nothing is waiting to be filed' : 'No filed appraisals yet')
      : tab === 'queue' ? 'Nothing is waiting for your review'
      : tab === 'reviewed' ? 'You have not reviewed any appraisals yet'
      : context?.blocked_reason ? 'No appraisals for this account'
      : 'You have no appraisals yet';

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      {context?.blocked_reason && <Alert severity="warning" sx={{ mb: 3 }}>{context.blocked_reason}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>{error}</Alert>}

      {/* Header with stats */}
      <Paper elevation={2} sx={{ p: 3, mb: 3 }}>
        <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={2} flexWrap="wrap" mb={2}>
          <Box>
            <Typography variant="h5" gutterBottom>Performance Appraisals</Typography>
            <Typography variant="body2" color="text.secondary">
              Staff are appraised every six months (mid-year) and every year. Complete the ZCC appraisal, submit it to
              your supervisor, and once approved HR files it.
            </Typography>
          </Box>
          {context && !context.blocked_reason && (
            open ? (
              <Button variant="contained" startIcon={<OpenIcon />} onClick={() => navigate(`/hr/performance/${open.id}`)}>
                {open.status === 'DRAFT' || open.status === 'RETURNED' ? 'Continue My Appraisal' : 'View My Appraisal'}
              </Button>
            ) : (
              <Button variant="contained" startIcon={<AddIcon />} onClick={openStart}>Start My Appraisal</Button>
            )
          )}
        </Box>
        <Grid container spacing={2}>
          {stats.map((s) => (
            <Grid item xs={6} sm={12 / stats.length} key={s.label}>
              <Card variant="outlined">
                <CardContent sx={{ py: 1.5, textAlign: 'center' }}>
                  <Typography variant="h4" color={s.color}>{s.value}</Typography>
                  <Typography variant="body2" color="text.secondary">{s.label}</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Paper>

      <Paper elevation={2} sx={{ p: 2 }}>
        {/* ── Filter panel ── */}
        <Paper elevation={0} variant="outlined" sx={{ p: 2, mb: 2, borderRadius: 2 }}>
          <Stack direction="row" alignItems="center" spacing={1} mb={1.5}>
            <FilterIcon fontSize="small" color="action" />
            <Typography variant="body2" fontWeight={600} color="text.secondary">Filters</Typography>
            {hasFilters && (
              <Button size="small" startIcon={<ClearIcon />} onClick={clearFilters} sx={{ ml: 'auto' }}>Clear All</Button>
            )}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} flexWrap="wrap" useFlexGap>
            <TextField
              size="small" placeholder="Search by reference, name, position..." sx={{ minWidth: 240, flex: 2 }}
              value={filterSearch} onChange={(e) => { setFilterSearch(e.target.value); setPage(0); }}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
            />
            {staffView && (
              <TextField select size="small" label="Department" sx={{ minWidth: 180, flex: 1 }}
                value={filterDept} onChange={(e) => { setFilterDept(e.target.value); setPage(0); }}>
                <MenuItem value="">All Departments</MenuItem>
                {departments.map(([id, name]) => <MenuItem key={id} value={String(id)}>{name}</MenuItem>)}
              </TextField>
            )}
            <TextField select size="small" label="Review" sx={{ minWidth: 170, flex: 1 }}
              value={filterSchedule} onChange={(e) => { setFilterSchedule(e.target.value); setPage(0); }}>
              <MenuItem value="">All Reviews</MenuItem>
              <MenuItem value="MID_YEAR">6-month review</MenuItem>
              <MenuItem value="ANNUAL">Annual review</MenuItem>
            </TextField>
            <TextField select size="small" label="Year" sx={{ minWidth: 120, flex: 1 }}
              value={filterYear} onChange={(e) => { setFilterYear(e.target.value); setPage(0); }}>
              <MenuItem value="">All Years</MenuItem>
              {yearsInList.map((y) => <MenuItem key={y} value={String(y)}>{y}</MenuItem>)}
            </TextField>
            <TextField select size="small" label="Status" sx={{ minWidth: 170, flex: 1 }}
              value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(0); }}>
              <MenuItem value="">All Statuses</MenuItem>
              {statusOptions.map((s) => <MenuItem key={s} value={s}>{STATUS_LABELS[s]}</MenuItem>)}
            </TextField>
          </Stack>
          {hasFilters && (
            <Typography variant="caption" color="text.secondary" mt={1} display="block">
              Filters active — results narrowed below
            </Typography>
          )}
        </Paper>

        {/* ── Tabs ── */}
        <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="mine" label={<Badge badgeContent={lists.mine.length} color="primary">My Appraisals</Badge>} />
          {canReview && (
            <Tab value="queue" label={<Badge badgeContent={lists.queue.length} color="warning">Waiting for My Review</Badge>} />
          )}
          {canReview && (
            <Tab value="reviewed" label={<Badge badgeContent={lists.reviewed.length} color="success">Reviewed by Me</Badge>} />
          )}
          {isHrOffice && (
            <Tab value="filing" label={<Badge badgeContent={toFile} color="secondary">HR Filing</Badge>} />
          )}
        </Tabs>

        {tab === 'filing' && (
          <ToggleButtonGroup exclusive size="small" value={filingFilter}
            onChange={(_, v) => { if (v) { setFilingFilter(v); setPage(0); } }} sx={{ mb: 2 }}>
            <ToggleButton value="APPROVED" sx={{ textTransform: 'none', px: 2 }}>
              To File <Chip label={toFile} size="small" color={toFile ? 'warning' : 'default'} sx={{ ml: 1, height: 20 }} />
            </ToggleButton>
            <ToggleButton value="FILED" sx={{ textTransform: 'none', px: 2 }}>
              Filed <Chip label={lists.filing.length - toFile} size="small" sx={{ ml: 1, height: 20 }} />
            </ToggleButton>
            <ToggleButton value="ALL" sx={{ textTransform: 'none', px: 2 }}>
              All <Chip label={lists.filing.length} size="small" sx={{ ml: 1, height: 20 }} />
            </ToggleButton>
          </ToggleButtonGroup>
        )}
        {tab === 'queue' && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Appraisals routed to you: your department’s staff (a Lead’s comes to their Head of Department; a Head of
            Department’s to the General Secretary). Opening one does not take it — saving or deciding does.
          </Alert>
        )}

        {/* ── Export bar ── */}
        <Box display="flex" alignItems="center" gap={1.5} mb={1.5} flexWrap="wrap">
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
            {selectedIds.length
              ? `${selectedIds.length} of ${filtered.length} ticked`
              : 'Tick appraisals to export them together, or export the whole list.'}
          </Typography>
          {selectedIds.length > 0 && (
            <Button size="small" onClick={() => setSelected(new Set())}>Clear ticks</Button>
          )}
          <Button variant="outlined" size="small" startIcon={<DownloadIcon />} disabled={!filtered.length}
            onClick={() => setExportOpen(true)}>
            {selectedIds.length ? `Export ticked (${selectedIds.length})` : `Export all (${filtered.length})`}
          </Button>
        </Box>

        {/* ── Table ── */}
        <TableContainer component={Paper} sx={{ overflowX: 'auto' }}>
          <Table sx={{ minWidth: 1000 }}>
            <TableHead>
              <TableRow sx={{ backgroundColor: 'grey.100' }}>
                <TableCell padding="checkbox">
                  <Tooltip title={allTicked ? 'Untick all' : `Tick all ${filtered.length} in this list`}>
                    <Checkbox size="small" checked={allTicked} disabled={!filtered.length}
                      indeterminate={selectedIds.length > 0 && !allTicked} onChange={toggleAll} />
                  </Tooltip>
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Reference</TableCell>
                {staffView && <TableCell sx={{ fontWeight: 'bold' }}>Staff Member</TableCell>}
                {staffView && <TableCell sx={{ fontWeight: 'bold' }}>Department</TableCell>}
                <TableCell sx={{ fontWeight: 'bold' }}>Review</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Reporting Period</TableCell>
                {!staffView && <TableCell sx={{ fontWeight: 'bold' }}>Position</TableCell>}
                <TableCell sx={{ fontWeight: 'bold' }}>{staffView ? 'Reviewer' : 'Supervisor'}</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 'bold', whiteSpace: 'nowrap' }} align="center">Self Rating</TableCell>
                <TableCell sx={{ fontWeight: 'bold', whiteSpace: 'nowrap' }} align="center">Reviewer Rating</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Submitted</TableCell>
                <TableCell sx={{ fontWeight: 'bold', ...stickyActionHeadCell('grey.100') }} align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={colCount} align="center" sx={{ py: 4 }}>
                    <InfoIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1, display: 'block', mx: 'auto' }} />
                    <Typography color="text.secondary">{hasFilters ? 'No appraisals match your filters' : emptyText}</Typography>
                    {hasFilters && <Button size="small" onClick={clearFilters} sx={{ mt: 1 }}>Clear Filters</Button>}
                  </TableCell>
                </TableRow>
              ) : paged.map((r) => {
                const editable = tab === 'mine' && (r.status === 'DRAFT' || r.status === 'RETURNED');
                return (
                  <TableRow key={r.id} hover selected={selected.has(r.id)}>
                    <TableCell padding="checkbox">
                      <Checkbox size="small" checked={selected.has(r.id)} onChange={() => toggleRow(r.id)}
                        inputProps={{ 'aria-label': `Tick ${reference(r)} for export` }} />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}><Typography fontWeight="medium">{reference(r)}</Typography></TableCell>
                    {staffView && <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.employee_name}</TableCell>}
                    {staffView && (
                      <TableCell>
                        <Tooltip title={r.department_name || ''}>
                          <Chip label={r.department_code || r.department_name} size="small" variant="outlined" />
                        </Tooltip>
                      </TableCell>
                    )}
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title={`${r.review_schedule_label || ''}${r.review_year ? ` ${r.review_year}` : ''}`}>
                        <span>{reviewShort(r)}</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {r.period_start && r.period_end ? `${formatDate(r.period_start)} – ${formatDate(r.period_end)}` : '—'}
                    </TableCell>
                    {!staffView && <TableCell>{r.position || '—'}</TableCell>}
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{staffView ? (r.reviewer_name || 'Not yet taken') : (r.reviewer_name || r.supervisor_name || '—')}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}><Chip label={STATUS_LABELS[r.status]} color={STATUS_COLORS[r.status]} size="small" /></TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>{ratingCell(r.overall_reviewee_rating)}</TableCell>
                    <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>{ratingCell(r.overall_reviewer_rating)}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.submitted_at ? formatDate(r.submitted_at) : '—'}</TableCell>
                    <TableCell align="center" sx={{ ...stickyActionCell(), whiteSpace: 'nowrap' }}>
                      {tab === 'queue' ? (
                        <Tooltip title="Review">
                          <IconButton size="small" color="primary" onClick={() => openRow(r)}><ReviewIcon /></IconButton>
                        </Tooltip>
                      ) : tab === 'filing' && r.status === 'APPROVED' ? (
                        <Tooltip title="Check and file">
                          <IconButton size="small" color="secondary" onClick={() => openRow(r)}><FileIcon /></IconButton>
                        </Tooltip>
                      ) : editable ? (
                        <Tooltip title="Continue">
                          <IconButton size="small" color="primary" onClick={() => openRow(r)}><EditIcon /></IconButton>
                        </Tooltip>
                      ) : (
                        <Tooltip title="View Details">
                          <IconButton size="small" onClick={() => openRow(r)}><ViewIcon /></IconButton>
                        </Tooltip>
                      )}
                      <Tooltip title="Download PDF">
                        <IconButton size="small" color="error" onClick={() => download(r, 'pdf')}><PdfIcon /></IconButton>
                      </Tooltip>
                      <Tooltip title="Export to Excel">
                        <IconButton size="small" color="success" onClick={() => download(r, 'excel')}><ExcelIcon /></IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={filtered.length}
          page={page}
          rowsPerPage={rowsPerPage}
          onPageChange={(_, p) => setPage(p)}
          onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
          rowsPerPageOptions={[10, 15, 25, 50]}
        />
      </Paper>

      <AppraisalExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        selectedIds={selectedIds}
        allIds={filtered.map((r) => r.id)}
      />

      {/* ── Start: choose the period ── */}
      <Dialog open={startOpen} onClose={() => !starting && setStartOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Start My Appraisal</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" mb={2}>
            Choose the review this appraisal is for. It cannot be changed once started; the reporting period dates can
            be adjusted on the form.
          </Typography>
          <Stack spacing={2}>
            <TextField select label="Performance review schedule" value={schedule}
              onChange={(e) => setSchedule(e.target.value as AppraisalSchedule)}>
              {(context?.schedules || []).map((s) => <MenuItem key={s.value} value={s.value}>{s.label}</MenuItem>)}
            </TextField>
            <TextField select label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {startYears.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
            </TextField>
            {takenNow && (
              <Alert severity="info">
                You already have this appraisal ({STATUS_LABELS[takenNow.status]}). Choose another period.
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStartOpen(false)} disabled={starting}>Cancel</Button>
          <Button variant="contained" onClick={start} disabled={starting || Boolean(takenNow)}>
            {starting ? 'Starting…' : 'Start'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AppraisalsPage;
