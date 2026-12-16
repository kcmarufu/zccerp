/**
 * API Routes
 * Defines all API endpoints with authentication and authorization
 */

const express = require('express');
const router = express.Router();

// Controllers
const authController = require('../controllers/auth.controller');
const requestController = require('../controllers/request.controller');
const approvalController = require('../controllers/approval.controller');
const budgetController = require('../controllers/budget.controller');
const exportController = require('../controllers/export.controller');
const donorController = require('../controllers/donor.controller');
const attachmentController = require('../controllers/attachment.controller');
const reconciliationController = require('../controllers/reconciliation.controller');
const adminController = require('../controllers/admin.controller');
const assetController = require('../controllers/asset.controller');
const hrController = require('../controllers/hr.controller');
const hrExportController = require('../controllers/hrExport.controller');
const perDiemController = require('../controllers/perdiem.controller');
const projectController = require('../controllers/project.controller');
const procurementController = require('../controllers/procurement.controller');
const timesheetController = require('../controllers/timesheet.controller');
const timesheetExportController = require('../controllers/timesheetExport.controller');
const insightsController = require('../controllers/insights.controller');
const meController = require('../controllers/me.controller');
const appraisalController = require('../controllers/appraisal.controller');
const notificationService = require('../services/notification.service');

// Middleware
const { authenticateToken, requireRole, requirePermission, requireSameDepartment, requireFinanceManager, requireDispatchAccess } = require('../middleware/auth.middleware');
const { uploadSingle, uploadMultiple, handleUploadError } = require('../middleware/upload.middleware');
const {
  createRequestValidator,
  updateRequestValidator,
  approvalValidator,
  budgetLineValidator,
  topUpBudgetValidator,
  paginationValidator,
  filterValidator
} = require('../middleware/validators');

// Role imports
const { ROLES, PERMISSIONS } = require('../config/roles');

// ============================================================================
// AUTH ROUTES (Public)
// ============================================================================

router.post('/auth/login', authController.login.bind(authController));
router.post('/auth/refresh', authController.refreshToken.bind(authController));

// Auth routes (Protected)
router.get('/auth/me', authenticateToken, authController.getCurrentUser.bind(authController));
router.post('/auth/change-password', authenticateToken, authController.changePassword.bind(authController));

// ============================================================================
// REQUEST ROUTES
// ============================================================================

router.post('/requests', authenticateToken, requirePermission(PERMISSIONS.CREATE_REQUEST), createRequestValidator, requestController.createRequest.bind(requestController));
router.get('/requests', authenticateToken, paginationValidator, filterValidator, requestController.getRequests.bind(requestController));
router.get('/requests/:requestId', authenticateToken, requireSameDepartment, requestController.getRequestById.bind(requestController));
router.put('/requests/:requestId', authenticateToken, requirePermission(PERMISSIONS.EDIT_REQUEST), updateRequestValidator, requestController.updateRequest.bind(requestController));
router.delete('/requests/:requestId', authenticateToken, requestController.deleteRequest.bind(requestController));
router.post('/requests/:requestId/comments', authenticateToken, requireSameDepartment, requestController.addComment.bind(requestController));
router.post('/requests/:requestId/submit', authenticateToken, requirePermission(PERMISSIONS.SUBMIT_REQUEST), requestController.submitRequest.bind(requestController));
router.get('/requests/:requestId/budget-impact', authenticateToken, requestController.getBudgetImpact.bind(requestController));

// ============================================================================
// APPROVAL ROUTES
// ============================================================================

router.get('/approvals/pending', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getPendingApprovals.bind(approvalController));
router.post('/approvals/:requestId/approve', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), requireSameDepartment, approvalValidator, approvalController.approveRequest.bind(approvalController));
router.post('/approvals/:requestId/reject', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), requireSameDepartment, approvalValidator, approvalController.rejectRequest.bind(approvalController));
router.get('/approvals/:requestId/trail', authenticateToken, approvalController.getApprovalTrail.bind(approvalController));
router.get('/approvals/:requestId/budget-impact', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getBudgetImpact.bind(approvalController));
router.post('/approvals/:requestId/reverse', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.reverseApproval.bind(approvalController));
router.get('/approvals/:requestId/can-reverse', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.canReverseApproval.bind(approvalController));
// Finance Lead/HOP (FOS dept) carry finance authority alongside the Finance Clerk, and the UI
// offers them this action. Admit those roles here; the controller then narrows it to finance
// managers so a non-finance department Lead still cannot force-reject.
router.post('/approvals/:requestId/finance-force-reject', authenticateToken, requireRole(ROLES.FINANCE_CLERK, ROLES.ADMIN, ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS), approvalController.financeForceReject.bind(approvalController));
router.get('/approvals/history', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getApprovalHistory.bind(approvalController));
router.get('/approvals/approved', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getApprovedRequests.bind(approvalController));
router.get('/approvals/rejected', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getRejectedRequests.bind(approvalController));
router.get('/approvals/stats', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), approvalController.getApproverStats.bind(approvalController));

// ============================================================================
// BUDGET ROUTES
// ============================================================================

router.get('/budgets', authenticateToken, requirePermission(PERMISSIONS.VIEW_BUDGET_LINES), budgetController.getBudgetLines.bind(budgetController));
router.get('/budgets/summary', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD, ROLES.FINANCE_CLERK), budgetController.getBudgetSummary.bind(budgetController));
router.get('/budgets/reports', authenticateToken, requirePermission(PERMISSIONS.VIEW_REPORTS), budgetController.getFinancialReports.bind(budgetController));
router.get('/budgets/reports/ageing', authenticateToken, requirePermission(PERMISSIONS.VIEW_REPORTS), budgetController.getRequestAgeing.bind(budgetController));
router.get('/budgets/:budgetLineId', authenticateToken, requirePermission(PERMISSIONS.VIEW_BUDGET_LINES), budgetController.getBudgetLineById.bind(budgetController));
router.get('/budgets/:budgetLineId/details', authenticateToken, requirePermission(PERMISSIONS.VIEW_BUDGET_LINES), budgetController.getBudgetLineDetails.bind(budgetController));
router.get('/budgets/:budgetLineId/requests', authenticateToken, requirePermission(PERMISSIONS.VIEW_BUDGET_LINES), budgetController.getBudgetLineRequests.bind(budgetController));
router.post('/budgets', authenticateToken, requireFinanceManager, budgetLineValidator, budgetController.createBudgetLine.bind(budgetController));
router.put('/budgets/:budgetLineId', authenticateToken, requireFinanceManager, budgetLineValidator, budgetController.updateBudgetLine.bind(budgetController));
router.post('/budgets/:budgetLineId/topup', authenticateToken, requireFinanceManager, topUpBudgetValidator, budgetController.topUpBudget.bind(budgetController));
router.delete('/budgets/:budgetLineId', authenticateToken, requireFinanceManager, budgetController.deleteBudgetLine.bind(budgetController));

// ============================================================================
// EXPORT ROUTES
// ============================================================================

router.get('/export/dispatch/:requestId/pdf', authenticateToken, requirePermission(PERMISSIONS.EXPORT_DATA), exportController.generateDispatchPDF.bind(exportController));
router.get('/export/reconciliation/:requestId/pdf', authenticateToken, exportController.generateReconciliationPDF.bind(exportController));
router.get('/export/dispatch/:requestId/excel', authenticateToken, requirePermission(PERMISSIONS.EXPORT_DATA), exportController.generateDispatchExcel.bind(exportController));
router.post('/export/bulk', authenticateToken, requirePermission(PERMISSIONS.EXPORT_DATA), exportController.generateBulkExport.bind(exportController));
router.post('/export/dispatch/:requestId/mark-dispatched', authenticateToken, requireDispatchAccess, exportController.markAsDispatched.bind(exportController));
router.post('/export/dispatch/:requestId/reverse-dispatch', authenticateToken, requireDispatchAccess, exportController.reverseDispatch.bind(exportController));

// ============================================================================
// DONOR ROUTES
// ============================================================================

router.get('/donors/next-code', authenticateToken, donorController.getNextDonorCode.bind(donorController));
router.get('/donors', authenticateToken, donorController.getAllDonors.bind(donorController));
router.get('/donors/:donorId/projects', authenticateToken, projectController.getProjectsByDonor.bind(projectController));
router.post('/donors/:donorId/projects', authenticateToken, requireFinanceManager, projectController.createProject.bind(projectController));
router.get('/donors/:id/stats', authenticateToken, donorController.getDonorStats.bind(donorController));
router.get('/donors/:id/transactions', authenticateToken, donorController.getDonorTransactions.bind(donorController));
router.get('/donors/:id/budget-lines', authenticateToken, donorController.getDonorBudgetLines.bind(donorController));
router.get('/donors/:id', authenticateToken, donorController.getDonorById.bind(donorController));
router.post('/donors', authenticateToken, requireFinanceManager, donorController.createDonor.bind(donorController));
router.put('/donors/:id', authenticateToken, requireFinanceManager, donorController.updateDonor.bind(donorController));
router.patch('/donors/:id/activate', authenticateToken, requireFinanceManager, donorController.activateDonor.bind(donorController));
router.patch('/donors/:id/deactivate', authenticateToken, requireFinanceManager, donorController.deactivateDonor.bind(donorController));
router.post('/donors/:id/add-funds', authenticateToken, requireFinanceManager, donorController.addFunds.bind(donorController));
router.post('/donors/:id/remove-funds', authenticateToken, requireFinanceManager, donorController.removeFunds.bind(donorController));
router.delete('/donors/:id', authenticateToken, requireRole(ROLES.ADMIN), donorController.deleteDonor.bind(donorController));

// ============================================================================
// PROJECT ROUTES
// ============================================================================

router.get('/projects', authenticateToken, projectController.getAllProjects.bind(projectController));
router.get('/projects/:id/budget-lines', authenticateToken, projectController.getProjectBudgetLines.bind(projectController));
router.get('/projects/:id/activity', authenticateToken, projectController.getProjectActivity.bind(projectController));
router.get('/projects/:id', authenticateToken, projectController.getProjectById.bind(projectController));
router.post('/projects', authenticateToken, requireFinanceManager, projectController.createProject.bind(projectController));
router.put('/projects/:id', authenticateToken, requireFinanceManager, projectController.updateProject.bind(projectController));
router.post('/projects/:id/add-funds', authenticateToken, requireFinanceManager, projectController.addProjectFunds.bind(projectController));
router.post('/projects/:id/deduct-funds', authenticateToken, requireFinanceManager, projectController.deductProjectFunds.bind(projectController));
router.delete('/projects/:id', authenticateToken, requireRole(ROLES.ADMIN), projectController.deleteProject.bind(projectController));

// ============================================================================
// RECONCILIATION ROUTES
// ============================================================================

router.get('/reconciliations/my-dispatched', authenticateToken, reconciliationController.getMyDispatchedRequests.bind(reconciliationController));
router.get('/reconciliations/my-reconciliations', authenticateToken, reconciliationController.getMyReconciliations.bind(reconciliationController));
router.get('/reconciliations/pending', authenticateToken, reconciliationController.getPendingReconciliations.bind(reconciliationController));
router.get('/reconciliations/pending-lead', authenticateToken, reconciliationController.getPendingLeadReconciliations.bind(reconciliationController));
router.get('/reconciliations/lead-approved', authenticateToken, reconciliationController.getLeadApprovedReconciliations.bind(reconciliationController));
router.get('/reconciliations/history', authenticateToken, reconciliationController.getReconciliationHistory.bind(reconciliationController));
router.get('/reconciliations/finance-review-history', authenticateToken, reconciliationController.getFinanceReviewHistory.bind(reconciliationController));
// Rejection insights: common mistakes, and hints while a request is drafted
router.get('/insights/rejections', authenticateToken, insightsController.getRejectionAnalysis.bind(insightsController));
router.post('/insights/request-hints', authenticateToken, insightsController.getRequestHints.bind(insightsController));

router.get('/reconciliations/overdue-check', authenticateToken, reconciliationController.getOverdueCheck.bind(reconciliationController));
router.get('/reconciliations/lead-desk-backlog', authenticateToken, reconciliationController.getLeadDeskBacklog.bind(reconciliationController));
router.get('/reconciliations/finance-desk-backlog', authenticateToken, reconciliationController.getFinanceDeskBacklog.bind(reconciliationController));
router.get('/reconciliations/:requestId', authenticateToken, reconciliationController.getReconciliation.bind(reconciliationController));
router.post('/reconciliations', authenticateToken, reconciliationController.submitReconciliation.bind(reconciliationController));
router.put('/reconciliations/:requestId', authenticateToken, reconciliationController.updateReconciliation.bind(reconciliationController));
router.post('/reconciliations/:requestId/submit', authenticateToken, reconciliationController.submitReconciliation.bind(reconciliationController));
router.post('/reconciliations/:requestId/approve', authenticateToken, reconciliationController.approveReconciliation.bind(reconciliationController));
router.post('/reconciliations/:requestId/reject', authenticateToken, reconciliationController.rejectReconciliation.bind(reconciliationController));
router.post('/reconciliations/:requestId/lead-approve', authenticateToken, reconciliationController.approveReconciliationAsLead.bind(reconciliationController));
router.post('/reconciliations/:requestId/lead-reject', authenticateToken, reconciliationController.rejectReconciliationAsLead.bind(reconciliationController));
// Undo a reconciliation approval made in error. The service decides which stage
// (Lead/HOP or Finance) is being undone from the request's current status, and
// gates on the caller's desk; the role list here is only a coarse first filter.
router.post('/reconciliations/:requestId/reverse', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), reconciliationController.reverseReconciliation.bind(reconciliationController));
router.get('/reconciliations/:requestId/can-reverse', authenticateToken, requireRole(ROLES.PROGRAM_LEAD, ROLES.HEAD_OF_PROGRAMS, ROLES.FINANCE_CLERK, ROLES.ADMIN), reconciliationController.canReverseReconciliation.bind(reconciliationController));

// ============================================================================
// ATTACHMENT ROUTES
// ============================================================================

router.post('/attachments/upload', authenticateToken, uploadSingle, handleUploadError, attachmentController.uploadAttachment);
router.post('/attachments/upload-multiple', authenticateToken, uploadMultiple, handleUploadError, attachmentController.uploadMultipleAttachments);
router.get('/attachments/dl/:token', attachmentController.downloadByToken);
router.get('/attachments/:id/download-token', authenticateToken, attachmentController.generateDownloadToken);
router.get('/attachments/:id/download', authenticateToken, attachmentController.downloadAttachment);
router.get('/attachments/:id', authenticateToken, attachmentController.getAttachmentById);
router.get('/attachments', authenticateToken, attachmentController.getEntityAttachments);
router.delete('/attachments/:id/permanent', authenticateToken, attachmentController.permanentlyDeleteAttachment);
router.delete('/attachments/:id', authenticateToken, attachmentController.deleteAttachment);

// ============================================================================
// PROCUREMENT ROUTES
// ============================================================================

router.get('/procurement/dashboard', authenticateToken, procurementController.getDashboardStats.bind(procurementController));
// Procurement reports & analytics. Same permission gate as the financial reports
// (/budgets/reports); the per-role data scoping happens inside the service.
// Declared before '/procurement/requests/:id' so 'reports' is never taken as an id.
router.get('/procurement/reports', authenticateToken, requirePermission(PERMISSIONS.VIEW_REPORTS), procurementController.getProcurementReports.bind(procurementController));
// Declared before '/procurement/requests/:id' so 'open-for-project' is never taken as an id.
router.get('/procurement/requests/open-for-project', authenticateToken, procurementController.getOpenRequestsForProject.bind(procurementController));
router.get('/procurement/requests', authenticateToken, procurementController.getPurchaseRequests.bind(procurementController));
// Proof-of-payment deadlines of the signed-in Finance user (5 working days after approval).
router.get('/procurement/pop-obligations', authenticateToken, procurementController.getPopObligations.bind(procurementController));
router.post('/procurement/requests', authenticateToken, procurementController.createPurchaseRequest.bind(procurementController));
router.get('/procurement/requests/:id', authenticateToken, procurementController.getPurchaseRequestById.bind(procurementController));
router.put('/procurement/requests/:id', authenticateToken, procurementController.updatePurchaseRequest.bind(procurementController));
router.delete('/procurement/requests/:id', authenticateToken, procurementController.deletePurchaseRequest.bind(procurementController));
router.post('/procurement/requests/:id/comments', authenticateToken, procurementController.addComment.bind(procurementController));
router.post('/procurement/requests/:id/submit', authenticateToken, procurementController.submitPurchaseRequest.bind(procurementController));
router.post('/procurement/requests/:id/approve', authenticateToken, procurementController.approveDeptLevel.bind(procurementController));
// Backward-compatibility alias for cached browsers that call the old approve-dept endpoint
router.post('/procurement/requests/:id/approve-dept', authenticateToken, procurementController.approveDeptLevel.bind(procurementController));
router.post('/procurement/requests/:id/reject', authenticateToken, procurementController.rejectRequest.bind(procurementController));
router.post('/procurement/requests/:id/reverse-dept-approval', authenticateToken, procurementController.reverseDeptApproval.bind(procurementController));
router.post('/procurement/requests/:id/finance-approve', authenticateToken, procurementController.approveFinanceLevel.bind(procurementController));
router.post('/procurement/requests/:id/submit-committee', authenticateToken, procurementController.submitToCommittee.bind(procurementController));
router.post('/procurement/requests/:id/resubmit-committee', authenticateToken, procurementController.resubmitToCommittee.bind(procurementController));
// Procurement takes a request back from the Committee, the high-value approvers
// or Finance to amend the quotations or the award, then submits it again.
router.post('/procurement/requests/:id/recall', authenticateToken, procurementController.recallToProcurement.bind(procurementController));
router.post('/procurement/requests/:id/committee-decision', authenticateToken, procurementController.committeeDecision.bind(procurementController));
// High-value requests (selected quotation >= USD 5,000) need the Super Admin and
// the owning department's Lead/HOP to approve, independently, before Finance.
router.post('/procurement/requests/:id/high-value-decision', authenticateToken, procurementController.highValueDecision.bind(procurementController));
router.get('/procurement/requests/:id/high-value-approvals', authenticateToken, procurementController.getHighValueApprovals.bind(procurementController));
// Payments are often settled in batches, so final approval accepts several POP
// documents at once and further batches can be attached afterwards.
router.post('/procurement/requests/:id/final-approve', authenticateToken, uploadMultiple, handleUploadError, procurementController.finalFinanceApproval.bind(procurementController));
router.post('/procurement/requests/:id/confirm-dept', authenticateToken, procurementController.confirmDepartment.bind(procurementController));
router.post('/procurement/requests/:id/resubmit-from-procurement', authenticateToken, procurementController.resubmitFromProcurement.bind(procurementController));
router.get('/procurement/requests/:id/supplier-ratings', authenticateToken, procurementController.getSupplierRatings.bind(procurementController));
router.post('/procurement/requests/:id/supplier-ratings/:vendorId', authenticateToken, procurementController.rateSupplier.bind(procurementController));
router.get('/procurement/requests/:id/payments', authenticateToken, procurementController.getPaymentBatches.bind(procurementController));
router.post('/procurement/requests/:id/payments', authenticateToken, uploadMultiple, handleUploadError, procurementController.recordPaymentBatch.bind(procurementController));
router.post('/procurement/requests/:id/payments/:batchId/reverse', authenticateToken, procurementController.reversePaymentBatch.bind(procurementController));
router.get('/procurement/requests/:id/payment-lines', authenticateToken, procurementController.getPaymentLinesDraft.bind(procurementController));
router.put('/procurement/requests/:id/payment-lines', authenticateToken, procurementController.adjustPayment.bind(procurementController));
router.delete('/procurement/requests/:id/payment-lines', authenticateToken, procurementController.resetPaymentAdjustment.bind(procurementController));
router.get('/procurement/requests/:id/invoices', authenticateToken, procurementController.getInvoices.bind(procurementController));
router.post('/procurement/requests/:id/invoices', authenticateToken, uploadSingle, handleUploadError, procurementController.uploadInvoice.bind(procurementController));
router.get('/procurement/requests/:id/invoices/:invoiceId/download', authenticateToken, procurementController.downloadInvoice.bind(procurementController));
router.delete('/procurement/requests/:id/invoices/:invoiceId', authenticateToken, procurementController.deleteInvoice.bind(procurementController));
router.get('/procurement/requests/:id/pops', authenticateToken, procurementController.getProofOfPayments.bind(procurementController));
router.post('/procurement/requests/:id/pops', authenticateToken, uploadMultiple, handleUploadError, procurementController.addProofOfPayment.bind(procurementController));
router.get('/procurement/requests/:id/pops/:popId/download', authenticateToken, procurementController.downloadProofOfPayment.bind(procurementController));
router.delete('/procurement/requests/:id/pops/:popId', authenticateToken, procurementController.deleteProofOfPayment.bind(procurementController));
router.post('/procurement/requests/:id/reverse-final-approval', authenticateToken, procurementController.reverseFinalApproval.bind(procurementController));
router.get('/procurement/requests/:id/approval-trail', authenticateToken, procurementController.getApprovalTrail.bind(procurementController));
router.get('/procurement/requests/:id/committee-votes', authenticateToken, procurementController.getCommitteeVotes.bind(procurementController));
router.get('/procurement/requests/:id/committee-reviews', authenticateToken, procurementController.getCommitteeReviews.bind(procurementController));
router.get('/procurement/requests/:id/attachments', authenticateToken, procurementController.getRequestAttachments.bind(procurementController));
router.post('/procurement/requests/:id/attachments', authenticateToken, uploadSingle, handleUploadError, procurementController.uploadRequestAttachment.bind(procurementController));
router.delete('/procurement/requests/:id/attachments/:attachmentId', authenticateToken, procurementController.deleteRequestAttachment.bind(procurementController));
router.get('/procurement/requests/:id/attachments/:attachmentId/download', authenticateToken, procurementController.downloadRequestAttachment.bind(procurementController));
// Alias used by frontend procurementService.downloadRequestAttachment (no requestId in URL)
router.get('/procurement/attachments/:attachmentId/download', authenticateToken, procurementController.downloadRequestAttachment.bind(procurementController));
router.get('/procurement/requests/:id/quotations', authenticateToken, procurementController.getQuotations.bind(procurementController));
router.post('/procurement/requests/:id/quotations', authenticateToken, uploadSingle, handleUploadError, procurementController.uploadQuotation.bind(procurementController));
router.put('/procurement/requests/:id/quotations/:quotationId', authenticateToken, uploadSingle, handleUploadError, procurementController.updateQuotation.bind(procurementController));
router.delete('/procurement/requests/:id/quotations/:quotationId', authenticateToken, procurementController.deleteQuotation.bind(procurementController));
router.get('/procurement/requests/:id/quotations/:quotationId/download', authenticateToken, procurementController.downloadQuotation.bind(procurementController));
router.get('/procurement/requests/:id/pop/download', authenticateToken, procurementController.downloadPOP.bind(procurementController));
router.get('/procurement/vendors', authenticateToken, procurementController.getVendors.bind(procurementController));
router.get('/procurement/vendors/:id', authenticateToken, procurementController.getVendorById.bind(procurementController));
router.post('/procurement/vendors', authenticateToken, procurementController.createVendor.bind(procurementController));
router.put('/procurement/vendors/:id', authenticateToken, procurementController.updateVendor.bind(procurementController));
router.delete('/procurement/vendors/:id', authenticateToken, procurementController.deleteVendor.bind(procurementController));

// ============================================================================
// PER DIEM ROUTES
// ============================================================================

router.get('/per-diem/rates', authenticateToken, perDiemController.getRates.bind(perDiemController));
router.get('/requests/:requestId/per-diem', authenticateToken, perDiemController.getClaim.bind(perDiemController));
router.post('/requests/:requestId/per-diem', authenticateToken, perDiemController.upsertClaim.bind(perDiemController));
router.put('/requests/:requestId/per-diem', authenticateToken, perDiemController.upsertClaim.bind(perDiemController));
router.delete('/requests/:requestId/per-diem', authenticateToken, perDiemController.deleteClaim.bind(perDiemController));

// ============================================================================
// NOTIFICATION ROUTES
// ============================================================================

router.get('/notifications', authenticateToken, async (req, res) => {
  try {
    const notifications = await notificationService.getForUser(req.user.id);
    res.json({ success: true, data: notifications });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
  }
});

router.get('/notifications/count', authenticateToken, async (req, res) => {
  try {
    const count = await notificationService.getUnreadCount(req.user.id);
    res.json({ success: true, data: { count } });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch notification count' });
  }
});

router.put('/notifications/:id/read', authenticateToken, async (req, res) => {
  try {
    await notificationService.markRead(req.params.id, req.user.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to mark notification as read' });
  }
});

router.put('/notifications/read-all', authenticateToken, async (req, res) => {
  try {
    await notificationService.markAllRead(req.user.id);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to mark all notifications as read' });
  }
});

// ============================================================================
// ADMIN ROUTES
// ============================================================================

router.get('/admin/overview', authenticateToken, requireRole(ROLES.ADMIN), adminController.getOverallOverview.bind(adminController));
router.get('/admin/users', authenticateToken, requireRole(ROLES.ADMIN), adminController.getAllUsers.bind(adminController));
router.post('/admin/users', authenticateToken, requireRole(ROLES.ADMIN), adminController.createUser.bind(adminController));
router.get('/admin/users/:id', authenticateToken, requireRole(ROLES.ADMIN), adminController.getUserById.bind(adminController));
router.put('/admin/users/:id', authenticateToken, requireRole(ROLES.ADMIN), adminController.updateUser.bind(adminController));
router.delete('/admin/users/:id', authenticateToken, requireRole(ROLES.ADMIN), adminController.deleteUser.bind(adminController));
router.post('/admin/users/:id/reset-password', authenticateToken, requireRole(ROLES.ADMIN), adminController.resetPassword.bind(adminController));
router.post('/admin/users/:id/restore', authenticateToken, requireRole(ROLES.ADMIN), adminController.restoreUser.bind(adminController));
router.patch('/admin/users/:id/toggle-active', authenticateToken, requireRole(ROLES.ADMIN), adminController.toggleActive.bind(adminController));
router.get('/admin/users/:id/login-history', authenticateToken, requireRole(ROLES.ADMIN), adminController.getLoginHistory.bind(adminController));
router.get('/admin/departments', authenticateToken, requireRole(ROLES.ADMIN), adminController.getDepartments.bind(adminController));
router.post('/admin/departments', authenticateToken, requireRole(ROLES.ADMIN), adminController.createDepartment.bind(adminController));
router.put('/admin/departments/:id', authenticateToken, requireRole(ROLES.ADMIN), adminController.updateDepartment.bind(adminController));
router.delete('/admin/departments/:id', authenticateToken, requireRole(ROLES.ADMIN), adminController.deleteDepartment.bind(adminController));

const path = require('path');
const fs = require('fs');
const SETTINGS_PATH = path.join(__dirname, '../../settings.json');

router.get('/admin/settings', authenticateToken, requireRole(ROLES.ADMIN), (req, res) => {
  try {
    const settings = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    res.json({ success: true, data: settings });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to load settings' });
  }
});

router.put('/admin/settings', authenticateToken, requireRole(ROLES.ADMIN), (req, res) => {
  try {
    const current = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
    const updated = { ...current, ...req.body };
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(updated, null, 2));
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to save settings' });
  }
});

// ============================================================================
// HR MODULE ROUTES
// ----------------------------------------------------------------------------
// Record-level scoping (own / department / organisation) is enforced inside
// hr.controller.js, because it depends on the caller's employee record rather
// than on the role alone. The guards here are the coarse role gate only.
// ============================================================================

// --- Dashboard --------------------------------------------------------------
router.get('/hr/dashboard', authenticateToken, hrController.getDashboardStats.bind(hrController));

// --- Employees --------------------------------------------------------------
router.get('/hr/employees', authenticateToken, hrController.getEmployees.bind(hrController));
router.post('/hr/employees', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.createEmployee.bind(hrController));
router.get('/hr/employees/:id', authenticateToken, hrController.getEmployeeById.bind(hrController));
router.put('/hr/employees/:id', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.updateEmployee.bind(hrController));

// --- Contracts --------------------------------------------------------------
router.get('/hr/employees/:employeeId/contracts', authenticateToken, hrController.getContracts.bind(hrController));
router.post('/hr/contracts', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.createContract.bind(hrController));
router.post('/hr/contracts/:contractId/renew', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.renewContract.bind(hrController));

// --- Leave types ------------------------------------------------------------
// Deductibility and the monthly accrual target are configured here, so only
// Super Admin may change them.
router.get('/hr/leave-types', authenticateToken, hrController.getLeaveTypes.bind(hrController));
router.put('/hr/leave-types/:id', authenticateToken, requireRole(ROLES.ADMIN), hrController.updateLeaveType.bind(hrController));

// --- Leave requests ---------------------------------------------------------
// NOTE: the literal '/hr/leave-requests/analytics'-style paths must not collide
// with ':leaveId'; analytics lives under its own /hr/leave-analytics path.
router.get('/hr/leave-requests', authenticateToken, hrController.getLeaveRequests.bind(hrController));
router.post('/hr/leave-requests', authenticateToken, uploadMultiple, handleUploadError, hrController.createLeaveRequest.bind(hrController));
router.get('/hr/leave-requests/:leaveId', authenticateToken, hrController.getLeaveRequestById.bind(hrController));
router.get('/hr/leave-requests/:leaveId/audit', authenticateToken, hrController.getLeaveAuditTrail.bind(hrController));
// Edit a pending request, or resubmit a rejected one (owner, or HR Office).
router.put('/hr/leave-requests/:leaveId', authenticateToken, uploadMultiple, handleUploadError, hrController.updateLeaveRequest.bind(hrController));
// PROGRAM_LEAD is allowed through the role gate because the Admin & HR Lead is
// part of the HR Office; leaveApproval.service enforces the real routing.
router.put('/hr/leave-requests/:leaveId/approve', authenticateToken, requireRole(ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD, ROLES.ADMIN), hrController.approveLeaveRequest.bind(hrController));

// --- Leave balances & accrual ----------------------------------------------
router.get('/hr/my-leave-balances', authenticateToken, hrController.getMyLeaveBalances.bind(hrController));
router.get('/hr/employees/:employeeId/leave-balances', authenticateToken, hrController.getLeaveBalances.bind(hrController));
router.post('/hr/leave-accrual/run', authenticateToken, requireRole(ROLES.ADMIN), hrController.runLeaveAccrual.bind(hrController));

// --- Leave analytics (HR Office / Super Admin; HOP sees own department) -----
router.get('/hr/leave-analytics', authenticateToken, hrController.getLeaveAnalytics.bind(hrController));

// --- Accrual history (own, or an individual you can already see) -----------
router.get('/hr/my-accruals', authenticateToken, hrController.getMyAccrualHistory.bind(hrController));
router.get('/hr/employees/:employeeId/accruals', authenticateToken, hrController.getEmployeeAccrualHistory.bind(hrController));
// Full leave picture for one employee: balances, accruals, adjustments, requests.
router.get('/hr/employees/:employeeId/leave-statement', authenticateToken, hrController.getEmployeeLeaveStatement.bind(hrController));
// Who accrues, and how fast — HR Office / Super Admin only.
router.put('/hr/employees/:employeeId/accrual-settings', authenticateToken, hrController.updateAccrualSettings.bind(hrController));

// --- Leave supporting documents --------------------------------------------
router.get('/hr/leave-requests/:leaveId/attachments', authenticateToken, hrController.getLeaveAttachments.bind(hrController));
router.post('/hr/leave-requests/:leaveId/attachments', authenticateToken, uploadSingle, handleUploadError, hrController.uploadLeaveAttachment.bind(hrController));
router.get('/hr/leave-attachments/:attachmentId/download', authenticateToken, hrController.downloadLeaveAttachment.bind(hrController));
router.delete('/hr/leave-attachments/:attachmentId', authenticateToken, hrController.deleteLeaveAttachment.bind(hrController));

// --- Manual balance adjustments (HR / Admin / HOP / Lead) -------------------
router.post('/hr/leave-adjustments', authenticateToken, hrController.adjustLeaveBalance.bind(hrController));
router.get('/hr/leave-adjustments', authenticateToken, hrController.getLeaveAdjustments.bind(hrController));

// --- Leave register & accrual reporting ------------------------------------
router.get('/hr/leave-register', authenticateToken, hrController.getLeaveRegister.bind(hrController));
router.get('/hr/reports/accruals', authenticateToken, hrController.getAccrualReport.bind(hrController));

// --- Leave exports ----------------------------------------------------------
router.get('/hr/leave-requests/:leaveId/export/pdf', authenticateToken, hrExportController.generateLeaveRequestPDF.bind(hrExportController));
router.get('/hr/exports/leave-register/pdf', authenticateToken, hrExportController.generateLeaveRegisterPDF.bind(hrExportController));
router.get('/hr/exports/leave-report/excel', authenticateToken, hrExportController.generateLeaveExcel.bind(hrExportController));

// --- Timesheets -------------------------------------------------------------
router.get('/hr/timesheets', authenticateToken, hrController.getTimesheets.bind(hrController));
router.post('/hr/timesheets', authenticateToken, hrController.createTimesheet.bind(hrController));
router.get('/hr/timesheets/:id', authenticateToken, hrController.getTimesheetById.bind(hrController));
router.put('/hr/timesheets/:id/submit', authenticateToken, hrController.submitTimesheet.bind(hrController));
router.put('/hr/timesheets/:id/approve', authenticateToken, requireRole(ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD, ROLES.ADMIN), hrController.approveTimesheet.bind(hrController));

// --- Payroll ----------------------------------------------------------------
router.get('/hr/payroll-periods', authenticateToken, requireRole(ROLES.ADMIN, ROLES.FINANCE_CLERK), hrController.getPayrollPeriods.bind(hrController));
router.get('/hr/payroll-periods/:periodId/records', authenticateToken, requireRole(ROLES.ADMIN, ROLES.FINANCE_CLERK), hrController.getPayrollRecords.bind(hrController));

// --- Performance reviews ----------------------------------------------------
router.get('/hr/performance-reviews', authenticateToken, hrController.getPerformanceReviews.bind(hrController));
router.post('/hr/performance-reviews', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD), hrController.createPerformanceReview.bind(hrController));
router.put('/hr/performance-reviews/:id', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD), hrController.updatePerformanceReview.bind(hrController));

// --- Training ---------------------------------------------------------------
router.get('/hr/training-records', authenticateToken, hrController.getTrainingRecords.bind(hrController));
router.post('/hr/training-records', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.createTrainingRecord.bind(hrController));

// --- Disciplinary (restricted) ---------------------------------------------
router.get('/hr/disciplinary-records', authenticateToken, hrController.getDisciplinaryRecords.bind(hrController));
router.post('/hr/disciplinary-records', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.createDisciplinaryRecord.bind(hrController));

// --- Exit clearance ---------------------------------------------------------
router.get('/hr/exit-clearances', authenticateToken, hrController.getExitClearances.bind(hrController));
router.post('/hr/exit-clearances', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD), hrController.initiateExitClearance.bind(hrController));
router.put('/hr/exit-clearances/:id', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS, ROLES.PROGRAM_LEAD), hrController.updateExitClearance.bind(hrController));
router.get('/hr/exit-clearances/:id/attachments', authenticateToken, hrController.getExitAttachments.bind(hrController));
router.post('/hr/exit-clearances/:id/attachments', authenticateToken, uploadSingle, handleUploadError, hrController.uploadExitAttachment.bind(hrController));

// --- Employee documents -----------------------------------------------------
router.get('/hr/employees/:employeeId/documents', authenticateToken, hrController.getDocuments.bind(hrController));
router.post('/hr/documents', authenticateToken, uploadSingle, handleUploadError, hrController.createDocument.bind(hrController));
router.get('/hr/documents/:documentId/download', authenticateToken, hrController.downloadEmployeeDocument.bind(hrController));
router.delete('/hr/documents/:documentId', authenticateToken, requireRole(ROLES.ADMIN, ROLES.HEAD_OF_PROGRAMS), hrController.deleteDocument.bind(hrController));


// ============================================================================
// TIMESHEET MODULE
// ============================================================================
// Every route is behind authenticateToken; who may see or change what is
// decided per-endpoint by the TIMESHEET_ACCESS ladder in config/roles.js,
// because the answer depends on the caller's department as well as their role.

// The module is built but switched off until the organisation is ready to use
// it. While off, every timesheet endpoint answers 403 instead of running, so
// nothing can be created or changed through it. Set to true to open it.
const TIMESHEETS_ENABLED = false;
router.use('/timesheets', (req, res, next) => {
  if (TIMESHEETS_ENABLED) return next();
  return res.status(403).json({ success: false, error: 'The Timesheet module is not available yet.' });
});

// Reference data — projects and partners come from the Float Requisition
// registers, so nothing here is a second copy.
router.get('/timesheets/projects', authenticateToken, timesheetController.getProjects.bind(timesheetController));
router.get('/timesheets/partners', authenticateToken, timesheetController.getPartners.bind(timesheetController));
router.get('/timesheets/context', authenticateToken, timesheetController.getMyContext.bind(timesheetController));
router.get('/timesheets/employees', authenticateToken, timesheetController.getEmployees.bind(timesheetController));

// Settings and public holidays — HR Office / Super Admin write, everyone reads.
router.get('/timesheets/settings', authenticateToken, timesheetController.getSettings.bind(timesheetController));
router.put('/timesheets/settings', authenticateToken, timesheetController.updateSettings.bind(timesheetController));
router.get('/timesheets/holidays', authenticateToken, timesheetController.getHolidays.bind(timesheetController));
router.post('/timesheets/holidays', authenticateToken, timesheetController.createHoliday.bind(timesheetController));
router.put('/timesheets/holidays/:id', authenticateToken, timesheetController.updateHoliday.bind(timesheetController));
router.delete('/timesheets/holidays/:id', authenticateToken, timesheetController.deleteHoliday.bind(timesheetController));

// Level of effort — read by any manager, written only by the HR Office.
router.get('/timesheets/loe', authenticateToken, timesheetController.getLoeRegister.bind(timesheetController));
router.get('/timesheets/loe/:employeeId', authenticateToken, timesheetController.getEmployeeLoe.bind(timesheetController));
router.put('/timesheets/loe/:employeeId', authenticateToken, timesheetController.saveEmployeeLoe.bind(timesheetController));
router.post('/timesheets/loe/copy-year', authenticateToken, timesheetController.copyLoeYear.bind(timesheetController));

// My Timesheets.
router.get('/timesheets/my/year', authenticateToken, timesheetController.getMyYear.bind(timesheetController));
router.get('/timesheets/my/:year/:month', authenticateToken, timesheetController.openMyTimesheet.bind(timesheetController));

// Team and Organisation trackers, approval queue and reports.
router.get('/timesheets/tracker', authenticateToken, timesheetController.getPeriodTracker.bind(timesheetController));
router.get('/timesheets/stats', authenticateToken, timesheetController.getPeriodStats.bind(timesheetController));
router.get('/timesheets/approvals', authenticateToken, timesheetController.getApprovalQueue.bind(timesheetController));
router.get('/timesheets/project-summary', authenticateToken, timesheetController.getProjectSummary.bind(timesheetController));
router.get('/timesheets/employee/:employeeId/year', authenticateToken, timesheetController.getEmployeeYear.bind(timesheetController));
router.get('/timesheets', authenticateToken, timesheetController.listTimesheets.bind(timesheetController));

// Exports. Declared before /timesheets/:id so the literal segments win.
router.get('/timesheets/report/excel', authenticateToken, timesheetExportController.generateReportExcel.bind(timesheetExportController));
router.get('/timesheets/:id/export/pdf', authenticateToken, timesheetExportController.generateTimesheetPDF.bind(timesheetExportController));
router.get('/timesheets/:id/export/excel', authenticateToken, timesheetExportController.generateTimesheetExcel.bind(timesheetExportController));

// One timesheet, and the actions on it.
router.get('/timesheets/:id/audit', authenticateToken, timesheetController.getAuditTrail.bind(timesheetController));
router.get('/timesheets/:id', authenticateToken, timesheetController.getTimesheet.bind(timesheetController));
router.put('/timesheets/:id', authenticateToken, timesheetController.saveTimesheet.bind(timesheetController));
router.post('/timesheets/:id/submit', authenticateToken, timesheetController.submitTimesheet.bind(timesheetController));
router.post('/timesheets/:id/action', authenticateToken, timesheetController.actOnTimesheet.bind(timesheetController));
router.post('/timesheets/:id/reopen', authenticateToken, timesheetController.reopenTimesheet.bind(timesheetController));

// ============================================================================
// HR — PERFORMANCE APPRAISALS
// ============================================================================
// Staff appraise themselves on the ZCC template; their department's HOD/Lead
// (a Lead: their HOD; a HOD or GS-routed staff: the General Secretary) reviews;
// the HR Office files. These permissions are the route-level gate only —
// appraisal.service re-checks ownership, routing and the HR Office per row.
// :id matches digits only, so a literal segment (/context, /template) can never
// be read as an appraisal id, whatever the declaration order.

const APPRAISAL_CREATE = requirePermission(PERMISSIONS.CREATE_APPRAISAL);
const APPRAISAL_REVIEW = requirePermission(PERMISSIONS.REVIEW_APPRAISAL);
const APPRAISAL_FILE = requirePermission(PERMISSIONS.FILE_APPRAISAL);

// May I start one, and for which period (6-month / annual)? Zero-accrual accounts may not.
router.get('/hr/appraisals/context', authenticateToken, APPRAISAL_CREATE, appraisalController.getContext);
router.get('/hr/appraisals/template', authenticateToken, APPRAISAL_CREATE, appraisalController.getTemplate);
// My saved signature image (PNG/JPEG, 1 MB), offered when signing. Held in
// memory and checked by its bytes in the service, then written to uploads/signatures.
const signatureMulter = require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 1024 * 1024 } }).single('file');
const signatureUpload = (req, res, next) => signatureMulter(req, res, (err) => {
  if (!err) return next();
  const error = err.code === 'LIMIT_FILE_SIZE' ? 'The signature image must be 1 MB or smaller' : err.message;
  return res.status(400).json({ success: false, error });
});
router.get('/hr/appraisals/my-signature', authenticateToken, APPRAISAL_CREATE, appraisalController.getMySignature);
router.post('/hr/appraisals/my-signature', authenticateToken, APPRAISAL_CREATE, signatureUpload, appraisalController.saveMySignature);
router.delete('/hr/appraisals/my-signature', authenticateToken, APPRAISAL_CREATE, appraisalController.deleteMySignature);
// ?view=mine (default) | queue | reviewed | filing | all — the service scopes each.
router.get('/hr/appraisals', authenticateToken, APPRAISAL_CREATE, appraisalController.list);
router.post('/hr/appraisals', authenticateToken, APPRAISAL_CREATE, appraisalController.create);
router.get('/hr/appraisals/:id(\\d+)', authenticateToken, APPRAISAL_CREATE, appraisalController.get);
router.get('/hr/appraisals/:id(\\d+)/audit', authenticateToken, APPRAISAL_CREATE, appraisalController.getAudit);
// The appraisee (DRAFT / RETURNED)
router.put('/hr/appraisals/:id(\\d+)', authenticateToken, APPRAISAL_CREATE, appraisalController.update);
router.delete('/hr/appraisals/:id(\\d+)', authenticateToken, APPRAISAL_CREATE, appraisalController.remove);
router.post('/hr/appraisals/:id(\\d+)/submit', authenticateToken, APPRAISAL_CREATE, appraisalController.submit);
// The reviewer (SUBMITTED / UNDER_REVIEW)
router.put('/hr/appraisals/:id(\\d+)/review', authenticateToken, APPRAISAL_REVIEW, appraisalController.saveReview);
router.post('/hr/appraisals/:id(\\d+)/approve', authenticateToken, APPRAISAL_REVIEW, appraisalController.approve);
router.post('/hr/appraisals/:id(\\d+)/return', authenticateToken, APPRAISAL_REVIEW, appraisalController.returnToStaff);
router.post('/hr/appraisals/:id(\\d+)/reject', authenticateToken, APPRAISAL_REVIEW, appraisalController.reject);
// Exports, laid out like the template: anyone who may open the appraisal.
router.get('/hr/appraisals/:id(\\d+)/pdf', authenticateToken, APPRAISAL_CREATE, appraisalController.downloadPdf);
router.get('/hr/appraisals/:id(\\d+)/excel', authenticateToken, APPRAISAL_CREATE, appraisalController.downloadExcel);
// Bulk export of the ticked appraisals (one PDF or one Excel workbook); each is access-checked.
router.post('/hr/appraisals/export', authenticateToken, APPRAISAL_CREATE, appraisalController.exportMany);
// The HR Office (APPROVED → FILED; stores the PDF)
router.post('/hr/appraisals/:id(\\d+)/file', authenticateToken, APPRAISAL_FILE, appraisalController.file);

// ============================================================================
// MONITORING & EVALUATION (M&E)
// ============================================================================
// Departmentalised: the Super Admin sees every department; everyone else sees
// their own department and organisation-wide plans, plus any activity they are
// personally responsible for (VIEW_ME). These permissions are the route-level gate only — me.service re-checks the
// department (HSD/CPJS authors) and ownership (the activity's responsible
// person, in any department) against the row being changed.
// Literal segments (/plans/tree) are declared before /plans/:id.

const ME_VIEW = requirePermission(PERMISSIONS.VIEW_ME);
const ME_CREATE = requirePermission(PERMISSIONS.CREATE_ME_PLAN);
const ME_EDIT = requirePermission(PERMISSIONS.EDIT_ME_PLAN);
const ME_RECORD = requirePermission(PERMISSIONS.RECORD_ME_IMPLEMENTATION);
const ME_SETTINGS = requirePermission(PERMISSIONS.MANAGE_ME_SETTINGS);

router.get('/me/context', authenticateToken, ME_VIEW, meController.getContext);
router.get('/me/lookups', authenticateToken, ME_VIEW, meController.getLookups);
// Home overview: Super Admin sees every department (optionally ?department_id=), others their own.
router.get('/me/overview', authenticateToken, ME_VIEW, meController.overview);

// Plans — the pyramid
router.get('/me/plans', authenticateToken, ME_VIEW, meController.listPlans);
router.get('/me/plans/tree', authenticateToken, ME_VIEW, meController.getPlanTree);
router.post('/me/plans', authenticateToken, ME_CREATE, meController.createPlan);
router.get('/me/plans/:id', authenticateToken, ME_VIEW, meController.getPlan);
router.put('/me/plans/:id', authenticateToken, ME_EDIT, meController.updatePlan);
router.delete('/me/plans/:id', authenticateToken, ME_EDIT, meController.deletePlan);

// Results framework: plan -> outcomes -> outputs -> activities
router.get('/me/plans/:id/framework', authenticateToken, ME_VIEW, meController.getFramework);
router.post('/me/plans/:id/outcomes', authenticateToken, ME_EDIT, meController.createOutcome);
router.put('/me/outcomes/:id', authenticateToken, ME_EDIT, meController.updateOutcome);
router.delete('/me/outcomes/:id', authenticateToken, ME_EDIT, meController.deleteOutcome);
router.post('/me/outcomes/:id/outputs', authenticateToken, ME_EDIT, meController.createOutput);
router.put('/me/outputs/:id', authenticateToken, ME_EDIT, meController.updateOutput);
router.delete('/me/outputs/:id', authenticateToken, ME_EDIT, meController.deleteOutput);
router.post('/me/outputs/:id/activities', authenticateToken, ME_EDIT, meController.createActivity);

// Activities
router.get('/me/activities', authenticateToken, ME_VIEW, meController.listActivities);
router.get('/me/activities/:id', authenticateToken, ME_VIEW, meController.getActivity);
router.put('/me/activities/:id', authenticateToken, ME_EDIT, meController.updateActivity);
router.put('/me/activities/:id/status', authenticateToken, ME_RECORD, meController.setActivityStatus);
router.delete('/me/activities/:id', authenticateToken, ME_EDIT, meController.deleteActivity);

// Schedules — the responsible person may schedule their own activity
router.get('/me/activities/:id/schedules', authenticateToken, ME_VIEW, meController.getSchedules);
router.post('/me/activities/:id/schedules', authenticateToken, ME_RECORD, meController.createSchedule);
router.put('/me/schedules/:id', authenticateToken, ME_RECORD, meController.updateSchedule);
router.delete('/me/schedules/:id', authenticateToken, ME_RECORD, meController.deleteSchedule);

// Implementation (monthly actuals + participant breakdown)
router.get('/me/activities/:id/implementation', authenticateToken, ME_VIEW, meController.getImplementation);
router.put('/me/activities/:id/implementation', authenticateToken, ME_RECORD, meController.saveImplementation);
router.delete('/me/implementation/:id', authenticateToken, ME_RECORD, meController.deleteImplementation);

// Indicator categories (disaggregation buckets) — Super Admin edits
router.get('/me/indicator-categories', authenticateToken, ME_VIEW, meController.listCategories);
router.post('/me/indicator-categories', authenticateToken, ME_SETTINGS, meController.createCategory);
router.put('/me/indicator-categories/:id', authenticateToken, ME_SETTINGS, meController.updateCategory);

// Reports — derived on request, never stored. ?scope=self|tree (default tree)
router.get('/me/plans/:id/reports/monthly-overview', authenticateToken, ME_VIEW, meController.monthlyOverview);
router.get('/me/plans/:id/reports/budget-register', authenticateToken, ME_VIEW, meController.budgetRegister);
router.get('/me/plans/:id/reports/scheduling-required', authenticateToken, ME_VIEW, meController.schedulingRequired);
router.get('/me/plans/:id/reports/rollup', authenticateToken, ME_VIEW, meController.rollup);

// ============================================================================
// LOOKUP ROUTES
// ============================================================================

const { query: lookupQuery } = require('../config/database');

router.get('/users/list', authenticateToken, async (req, res) => {
  try {
    const users = await lookupQuery('SELECT id, first_name, last_name, email FROM users WHERE is_active = TRUE ORDER BY first_name, last_name');
    res.json({ success: true, data: users });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch users' });
  }
});

router.get('/departments', authenticateToken, async (req, res) => {
  try {
    const departments = await lookupQuery('SELECT id, department_name, department_code FROM departments WHERE is_active = TRUE ORDER BY department_name');
    res.json({ success: true, data: departments });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch departments' });
  }
});

router.get('/roles', authenticateToken, async (req, res) => {
  try {
    const roles = await lookupQuery('SELECT id, role_name, role_description FROM roles');
    res.json({ success: true, data: roles });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch roles' });
  }
});

module.exports = router;
