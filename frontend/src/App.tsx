/**
 * Main Application Component
 * ZCC ERP - Enterprise Resource Planning
 * Module-based routing with role-based access control
 */

import React, { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useParams } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// Components
import Navigation from './components/layout/Navigation';
import ProtectedRoute from './components/common/ProtectedRoute';
import { HrOfficeRoute, HrOversightRoute } from './components/common/HrRoutes';
import { TimesheetOfficeRoute, TimesheetOversightRoute } from './components/common/TimesheetRoutes';
import { TIMESHEETS_ENABLED } from './utils/timesheetAccess';
import { canViewVendorDatabase } from './utils/vendorAccess';
import { useAuthStore } from './store/authStore';
import InactivityTimer from './components/common/InactivityTimer';

// Pages
import LoginPage from './pages/LoginPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import DashboardPage from './pages/DashboardPage';
import RequestsListPage from './pages/RequestsListPage';
import RequestForm from './components/requests/RequestForm';
import RequestDetailPage from './pages/RequestDetailPage';
import ApprovalsPage from './pages/ApprovalsPage';
import BudgetListPage from './pages/BudgetListPage';
import BudgetManagement from './components/budgets/BudgetManagement';
import DonorManagementPage from './pages/DonorManagementPage';
import ProjectManagementPage from './pages/ProjectManagementPage';
import DispatchDesk from './components/dispatch/DispatchDesk';
import ReconciliationPage from './pages/ReconciliationPage';
import ComingSoonPage from './pages/ComingSoonPage';
import FinancialReportsPage from './pages/FinancialReportsPage';

// Procurement Module Pages
import ProcurementDashboard from './pages/procurement/ProcurementDashboard';
import PurchaseRequestList from './pages/procurement/PurchaseRequestList';
import PurchaseRequestForm from './pages/procurement/PurchaseRequestForm';
import PurchaseRequestDetail from './pages/procurement/PurchaseRequestDetail';
import VendorDatabase from './pages/procurement/VendorDatabase';
import ProcurementApprovalsPage from './pages/procurement/ProcurementApprovalsPage';
import ProcurementReportsPage from './pages/procurement/ProcurementReportsPage';
import RejectionInsightsPage from './pages/RejectionInsightsPage';
import { canViewRejectionInsights } from './utils/insightsAccess';

// Admin Pages (lazy load)
const UserManagementPage = React.lazy(() => import('./pages/admin/UserManagementPage'));
const AccessControlPage = React.lazy(() => import('./pages/admin/AccessControlPage'));
const OverallAdminPage = React.lazy(() => import('./pages/admin/OverallAdminPage'));
const DepartmentManagementPage = React.lazy(() => import('./pages/admin/DepartmentManagementPage'));
const SystemSettingsPage = React.lazy(() => import('./pages/admin/SystemSettingsPage'));

// HR Module Pages (lazy load)
const HRDashboardPage = React.lazy(() => import('./pages/hr/HRDashboardPage'));
const EmployeeDirectoryPage = React.lazy(() => import('./pages/hr/EmployeeDirectoryPage'));
const LeaveManagementPage = React.lazy(() => import('./pages/hr/LeaveManagementPage'));
const LeaveAnalyticsPage = React.lazy(() => import('./pages/hr/LeaveAnalyticsPage'));
const PerformanceReviewPage = React.lazy(() => import('./pages/hr/PerformanceReviewPage'));
const AppraisalsPage = React.lazy(() => import('./pages/hr/AppraisalsPage'));
const AppraisalFormPage = React.lazy(() => import('./pages/hr/AppraisalFormPage'));
const TrainingRecordsPage = React.lazy(() => import('./pages/hr/TrainingRecordsPage'));
const PayrollPage = React.lazy(() => import('./pages/hr/PayrollPage'));
const DisciplinaryRecordsPage = React.lazy(() => import('./pages/hr/DisciplinaryRecordsPage'));
const ExitClearancePage = React.lazy(() => import('./pages/hr/ExitClearancePage'));

// Timesheet Module Pages (lazy load)
const MyTimesheetsPage = React.lazy(() => import('./pages/timesheets/MyTimesheetsPage'));
const TimesheetGridPage = React.lazy(() => import('./pages/timesheets/TimesheetGridPage'));
const TimesheetTrackerPage = React.lazy(() => import('./pages/timesheets/TimesheetTrackerPage'));
const TimesheetApprovalsPage = React.lazy(() => import('./pages/timesheets/TimesheetApprovalsPage'));
const LoeManagementPage = React.lazy(() => import('./pages/timesheets/LoeManagementPage'));
const TimesheetReportsPage = React.lazy(() => import('./pages/timesheets/TimesheetReportsPage'));
const TimesheetSettingsPage = React.lazy(() => import('./pages/timesheets/TimesheetSettingsPage'));

// M&E Module Pages (lazy load)
const MePlansPage = React.lazy(() => import('./pages/me/MePlansPage'));
const MePlanDetailPage = React.lazy(() => import('./pages/me/MePlanDetailPage'));
const MeActivityPage = React.lazy(() => import('./pages/me/MeActivityPage'));
const MeMyActivitiesPage = React.lazy(() => import('./pages/me/MeMyActivitiesPage'));
const MeSettingsPage = React.lazy(() => import('./pages/me/MeSettingsPage'));
const MeDashboardPage = React.lazy(() => import('./pages/me/MeDashboardPage'));

// Types
import { UserRole } from './types';

// Create theme
const theme = createTheme({
  palette: {
    primary: {
      main: '#1976d2',
      light: '#e3f2fd',
      dark: '#1565c0'
    },
    secondary: {
      main: '#9c27b0'
    },
    success: {
      main: '#2e7d32',
      light: '#e8f5e9'
    },
    error: {
      main: '#d32f2f',
      light: '#ffebee'
    },
    warning: {
      main: '#ed6c02',
      light: '#fff3e0'
    },
    background: {
      default: '#f5f5f5'
    }
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    h5: { fontWeight: 600 },
    h6: { fontWeight: 600 }
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { textTransform: 'none', borderRadius: 8 }
      }
    },
    MuiPaper: {
      styleOverrides: {
        root: { borderRadius: 8 }
      }
    },
    MuiCard: {
      styleOverrides: {
        root: { borderRadius: 8 }
      }
    }
  }
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false
    }
  }
});

const APPROVER_ROLES: UserRole[] = ['PROGRAM_LEAD', 'HEAD_OF_PROGRAMS', 'FINANCE_CLERK', 'ADMIN'];
const FINANCE_ROLES: UserRole[] = ['FINANCE_CLERK'];
const ADMIN_ROLES: UserRole[] = ['ADMIN'];
const FINANCE_MANAGERS: UserRole[] = ['ADMIN', 'HEAD_OF_PROGRAMS', 'PROGRAM_LEAD'];
const ALL_FINANCE_ROLES: UserRole[] = ['ADMIN', 'HEAD_OF_PROGRAMS', 'PROGRAM_LEAD', 'FINANCE_CLERK'];
// HR oversight: Super Admin plus department heads/leads. Record-level scoping
// (own vs department vs organisation) is enforced by the API, not here.
const HR_MANAGERS: UserRole[] = ['ADMIN', 'HEAD_OF_PROGRAMS', 'PROGRAM_LEAD'];
const HR_APPROVERS: UserRole[] = ['ADMIN', 'HEAD_OF_PROGRAMS'];

/**
 * The request form is reachable from two routes and for any request id. React
 * reuses a component instance when only the route params change, so without a
 * key the form would carry the previous request's state — including its travel
 * claim — into the next one. Keying on the id guarantees a fresh form.
 */
/** The vendor database is closed to the HOP/Lead of CPJS and HSD. */
const VendorRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = useAuthStore((state) => state.user);
  return canViewVendorDatabase(user) ? <>{children}</> : <Navigate to="/unauthorized" replace />;
};

/**
 * Procurement Committee logins are review accounts, not staff accounts: the
 * members apply for leave from their own staff login, so the HR module is
 * closed to them (the API refuses their leave requests too).
 */
const NoCommitteeRoute: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  return user?.role === 'PROCUREMENT_COMMITTEE' ? <Navigate to="/unauthorized" replace /> : <Outlet />;
};

/** Rejection Insights: Super Admin, and the HOD and Lead of Finance, HSD, CPJS and Admin & HR. */
const InsightsRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = useAuthStore((state) => state.user);
  return canViewRejectionInsights(user) ? <>{children}</> : <Navigate to="/unauthorized" replace />;
};

const KeyedRequestForm: React.FC = () => {
  const { requestId } = useParams<{ requestId: string }>();
  return <RequestForm key={requestId || 'new'} />;
};

const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <InactivityTimer />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
            <Route
              path="/*"
              element={
                <ProtectedRoute>
                  <Navigation>
                    <Routes>
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/" element={<Navigate to="/dashboard" replace />} />

                      <Route path="/finance/requests" element={<ProtectedRoute requiredPermission="view_own_requests"><RequestsListPage /></ProtectedRoute>} />
                      <Route path="/finance/requests/create" element={<ProtectedRoute requiredPermission="create_request"><KeyedRequestForm /></ProtectedRoute>} />
                      <Route path="/finance/requests/:requestId/edit" element={<ProtectedRoute requiredPermission="create_request"><KeyedRequestForm /></ProtectedRoute>} />
                      <Route path="/finance/requests/:requestId" element={<RequestDetailPage />} />
                      <Route path="/finance/approvals" element={<ProtectedRoute allowedRoles={APPROVER_ROLES}><ApprovalsPage /></ProtectedRoute>} />
                      <Route path="/finance/reconciliation" element={<ReconciliationPage />} />
                      <Route path="/finance/dispatch" element={<ProtectedRoute allowedRoles={['FINANCE_CLERK', 'ADMIN', 'HEAD_OF_PROGRAMS', 'PROGRAM_LEAD'] as UserRole[]}><DispatchDesk /></ProtectedRoute>} />
                      <Route path="/finance/budgets" element={<ProtectedRoute requiredPermission="view_budget_lines"><BudgetListPage /></ProtectedRoute>} />
                      <Route path="/finance/budgets/manage" element={<ProtectedRoute allowedRoles={FINANCE_MANAGERS}><BudgetManagement /></ProtectedRoute>} />
                      <Route path="/finance/donors" element={<ProtectedRoute allowedRoles={ALL_FINANCE_ROLES}><DonorManagementPage /></ProtectedRoute>} />
                      <Route path="/finance/projects" element={<ProtectedRoute allowedRoles={ALL_FINANCE_ROLES}><ProjectManagementPage /></ProtectedRoute>} />

                      <Route path="/assets" element={<ComingSoonPage module="Asset Management" />} />
                      <Route path="/assets/*" element={<ComingSoonPage module="Asset Management" />} />

                      {/* HR MODULE — closed to Procurement Committee accounts */}
                      <Route element={<NoCommitteeRoute />}>
                      <Route path="/hr" element={<Suspense fallback={<div>Loading...</div>}><HRDashboardPage /></Suspense>} />
                      <Route path="/hr/dashboard" element={<Suspense fallback={<div>Loading...</div>}><HRDashboardPage /></Suspense>} />
                      {/* Every user reaches Leave — the page itself shows "My Leave" to
                          general users and adds the approval queue for HOP/Admin. */}
                      <Route path="/hr/leave" element={<Suspense fallback={<div>Loading...</div>}><LeaveManagementPage /></Suspense>} />
                      <Route path="/hr/leave-analytics" element={<HrOversightRoute><Suspense fallback={<div>Loading...</div>}><LeaveAnalyticsPage /></Suspense></HrOversightRoute>} />
                      {/* Reserved for the HR Office (Super Admin, or Admin & HR HOP/Lead).
                          HrOfficeRoute sends anyone else to /unauthorized rather than
                          letting them load a page the API will refuse. */}
                      <Route path="/hr/employees" element={<HrOfficeRoute><Suspense fallback={<div>Loading...</div>}><EmployeeDirectoryPage /></Suspense></HrOfficeRoute>} />
                      <Route path="/hr/exit-clearance" element={<HrOfficeRoute><Suspense fallback={<div>Loading...</div>}><ExitClearancePage /></Suspense></HrOfficeRoute>} />
                      <Route path="/hr/payroll" element={<ComingSoonPage module="Payroll" />} />

                      {/* The Timesheet module has its own section; keep the old HR
                          link working rather than leaving a dead path behind. */}
                      <Route path="/hr/timesheets" element={<Navigate to="/timesheets" replace />} />

                      {/* Performance appraisals: every member of staff appraises themselves on
                          the ZCC template; the API scopes who sees and acts on each one. */}
                      <Route path="/hr/performance" element={<Suspense fallback={<div>Loading...</div>}><AppraisalsPage /></Suspense>} />
                      <Route path="/hr/performance/:id" element={<Suspense fallback={<div>Loading...</div>}><AppraisalFormPage /></Suspense>} />

                      {/* Not built out yet — shown as Coming Soon rather than half-working. */}
                      <Route path="/hr/training" element={<ComingSoonPage module="Training & Development" />} />
                      <Route path="/hr/disciplinary" element={<ComingSoonPage module="Disciplinary Records" />} />
                      <Route path="/hr/*" element={<Navigate to="/hr/dashboard" replace />} />
                      </Route>

                      {/* TIMESHEET MODULE
                          Everyone reaches My Timesheets and their own grid; the API
                          decides whose sheet they may open. Team, Organisation, LOE,
                          Reports and Settings are gated on the access level, not the
                          role, because a HOP of Admin & HR is the HR Office while a
                          HOP of another department is not. */}
                      {TIMESHEETS_ENABLED ? (
                        <>
                        <Route path="/timesheets" element={<Suspense fallback={<div>Loading...</div>}><MyTimesheetsPage /></Suspense>} />
                        <Route path="/timesheets/my" element={<Navigate to="/timesheets" replace />} />
                        <Route path="/timesheets/period/:year/:month" element={<Suspense fallback={<div>Loading...</div>}><TimesheetGridPage /></Suspense>} />
                        <Route path="/timesheets/approvals" element={<TimesheetOversightRoute><Suspense fallback={<div>Loading...</div>}><TimesheetApprovalsPage /></Suspense></TimesheetOversightRoute>} />
                        <Route path="/timesheets/team" element={<TimesheetOversightRoute><Suspense fallback={<div>Loading...</div>}><TimesheetTrackerPage scope="team" /></Suspense></TimesheetOversightRoute>} />
                        <Route path="/timesheets/organisation" element={<TimesheetOfficeRoute><Suspense fallback={<div>Loading...</div>}><TimesheetTrackerPage scope="organisation" /></Suspense></TimesheetOfficeRoute>} />
                        <Route path="/timesheets/loe" element={<TimesheetOversightRoute><Suspense fallback={<div>Loading...</div>}><LoeManagementPage /></Suspense></TimesheetOversightRoute>} />
                        <Route path="/timesheets/reports" element={<TimesheetOversightRoute><Suspense fallback={<div>Loading...</div>}><TimesheetReportsPage /></Suspense></TimesheetOversightRoute>} />
                        <Route path="/timesheets/settings" element={<TimesheetOfficeRoute><Suspense fallback={<div>Loading...</div>}><TimesheetSettingsPage /></Suspense></TimesheetOfficeRoute>} />
                        {/* Declared last so the literal segments above win the match. */}
                        <Route path="/timesheets/:id" element={<Suspense fallback={<div>Loading...</div>}><TimesheetGridPage /></Suspense>} />
                        </>
                      ) : (
                        <Route path="/timesheets/*" element={<ComingSoonPage module="Timesheets" />} />
                      )}

                      <Route path="/reports/finance" element={<FinancialReportsPage />} />
                      <Route path="/reports/budgets" element={<FinancialReportsPage />} />

                      <Route path="/projects" element={<ComingSoonPage module="Projects & Programs" />} />
                      <Route path="/projects/*" element={<ComingSoonPage module="Projects & Programs" />} />

                      <Route path="/procurement" element={<ProcurementDashboard />} />
                      <Route path="/procurement/requests" element={<PurchaseRequestList />} />
                      <Route path="/procurement/requests/create" element={<ProtectedRoute requiredPermission="create_purchase_request"><PurchaseRequestForm /></ProtectedRoute>} />
                      <Route path="/procurement/requests/:id" element={<PurchaseRequestDetail />} />
                      <Route path="/procurement/requests/:id/edit" element={<PurchaseRequestForm />} />
                      <Route path="/procurement/approvals" element={<ProcurementApprovalsPage />} />
                      {/* Procurement reports carry the same permission as the financial
                          reports; the server narrows the figures per role. */}
                      <Route path="/procurement/reports" element={<ProcurementReportsPage />} />
                      <Route path="/reports/procurement" element={<ProcurementReportsPage />} />
                      <Route path="/reports/rejection-insights" element={<InsightsRoute><RejectionInsightsPage /></InsightsRoute>} />
                      <Route path="/procurement/rejection-insights" element={<Navigate to="/reports/rejection-insights" replace />} />
                      <Route path="/procurement/vendors" element={<ProtectedRoute allowedRoles={['PROCUREMENT_OFFICER', 'ADMIN', 'HEAD_OF_PROGRAMS', 'PROGRAM_LEAD', 'FINANCE_CLERK'] as UserRole[]}><VendorRoute><VendorDatabase /></VendorRoute></ProtectedRoute>} />

                      <Route path="/grants" element={<ComingSoonPage module="Grants & Partners" />} />
                      <Route path="/grants/*" element={<ComingSoonPage module="Grants & Partners" />} />
                      <Route path="/compliance" element={<ComingSoonPage module="Compliance & Audit" />} />
                      <Route path="/compliance/*" element={<ComingSoonPage module="Compliance & Audit" />} />
                      {/* M&E MODULE — every signed-in user views (view_me); the API
                          decides who may change each plan and activity. */}
                      <Route path="/me" element={<Navigate to="/me/dashboard" replace />} />
                      <Route path="/me/dashboard" element={<ProtectedRoute requiredPermission="view_me"><Suspense fallback={<div>Loading...</div>}><MeDashboardPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/plans" element={<ProtectedRoute requiredPermission="view_me"><Suspense fallback={<div>Loading...</div>}><MePlansPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/plans/:id" element={<ProtectedRoute requiredPermission="view_me"><Suspense fallback={<div>Loading...</div>}><MePlanDetailPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/activities/:id" element={<ProtectedRoute requiredPermission="view_me"><Suspense fallback={<div>Loading...</div>}><MeActivityPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/my-activities" element={<ProtectedRoute requiredPermission="view_me"><Suspense fallback={<div>Loading...</div>}><MeMyActivitiesPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/settings" element={<ProtectedRoute requiredPermission="manage_me_settings"><Suspense fallback={<div>Loading...</div>}><MeSettingsPage /></Suspense></ProtectedRoute>} />
                      <Route path="/me/*" element={<Navigate to="/me/plans" replace />} />

                      <Route path="/admin/overview" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><Suspense fallback={<div>Loading...</div>}><OverallAdminPage /></Suspense></ProtectedRoute>} />
                      <Route path="/admin/users" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><Suspense fallback={<div>Loading...</div>}><UserManagementPage /></Suspense></ProtectedRoute>} />
                      <Route path="/admin/access-control" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><Suspense fallback={<div>Loading...</div>}><AccessControlPage /></Suspense></ProtectedRoute>} />
                      <Route path="/admin/departments" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><Suspense fallback={<div>Loading...</div>}><DepartmentManagementPage /></Suspense></ProtectedRoute>} />
                      <Route path="/admin/settings" element={<ProtectedRoute allowedRoles={ADMIN_ROLES}><Suspense fallback={<div>Loading...</div>}><SystemSettingsPage /></Suspense></ProtectedRoute>} />
                      <Route path="/admin" element={<Navigate to="/admin/overview" replace />} />

                      <Route path="/requests" element={<Navigate to="/finance/requests" replace />} />
                      <Route path="/requests/create" element={<Navigate to="/finance/requests/create" replace />} />
                      <Route path="/approvals" element={<Navigate to="/finance/approvals" replace />} />
                      <Route path="/budgets" element={<Navigate to="/finance/budgets" replace />} />
                      <Route path="/budgets/manage" element={<Navigate to="/finance/budgets/manage" replace />} />
                      <Route path="/donors" element={<Navigate to="/finance/donors" replace />} />
                      <Route path="/dispatch" element={<Navigate to="/finance/dispatch" replace />} />

                      <Route path="*" element={<Navigate to="/dashboard" replace />} />
                    </Routes>
                  </Navigation>
                </ProtectedRoute>
              }
            />
          </Routes>
        </BrowserRouter>
        <ToastContainer
          position="top-right"
          autoClose={5000}
          hideProgressBar={false}
          newestOnTop
          closeOnClick
          rtl={false}
          pauseOnFocusLoss
          draggable
          pauseOnHover
          theme="light"
        />
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
