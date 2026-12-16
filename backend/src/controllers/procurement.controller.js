/**
 * Procurement Controller
 * HTTP request handlers for the Procurement Module
 */

const { validationResult } = require('express-validator');
const procurementService = require('../services/procurement.service');
const { ROLES, canViewVendorDatabase, canManageVendors } = require('../config/roles');
const { query } = require('../config/database');
const path = require('path');
const fs = require('fs');
const { resolveStoredPath } = require('../config/uploads');

class ProcurementController {

  // ===== DASHBOARD =====

  async getDashboardStats(req, res) {
    try {
      const stats = await procurementService.getDashboardStats(req.user);
      res.json({ success: true, data: stats });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== PURCHASE REQUESTS =====

  async createPurchaseRequest(req, res) {
    try {
      // The Super Admin approves purchase requests; raising them is for staff
      // and Heads of Department.
      if (req.user.role === ROLES.ADMIN) {
        return res.status(403).json({ success: false, error: 'The System Admin cannot raise purchase requests.' });
      }
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }
      const result = await procurementService.createPurchaseRequest(req.body, req.user);
      res.status(201).json({ success: true, data: result, message: 'Purchase request created successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async getPurchaseRequests(req, res) {
    try {
      const filters = {
        status: req.query.status,
        priority: req.query.priority,
        search: req.query.search,
        limit: req.query.limit || 50,
        offset: req.query.offset || 0
      };
      const requests = await procurementService.getPurchaseRequests(req.user, filters);
      res.json({ success: true, data: requests });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async getPurchaseRequestById(req, res) {
    try {
      const request = await procurementService.getPurchaseRequestById(req.params.id);
      if (!request) return res.status(404).json({ success: false, error: 'Request not found' });
      res.json({ success: true, data: request });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async updatePurchaseRequest(req, res) {
    try {
      const result = await procurementService.updatePurchaseRequest(req.params.id, req.body, req.user);
      res.json({ success: true, data: result, message: 'Purchase request updated successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async submitPurchaseRequest(req, res) {
    try {
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 2000) : '';
      const result = await procurementService.submitPurchaseRequest(req.params.id, req.user, comment || null);
      res.json({ success: true, data: result, message: 'Purchase request submitted for approval' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async addComment(req, res) {
    try {
      await procurementService.addComment(req.params.id, req.user, req.body?.comment);
      res.status(201).json({ success: true, message: 'Comment added' });
    } catch (err) {
      res.status(err.status || 500).json({ success: false, error: err.message || 'Failed to add comment' });
    }
  }

  async deletePurchaseRequest(req, res) {
    try {
      const rows = await query('SELECT * FROM proc_requests WHERE id = ?', [req.params.id]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Request not found' });
      const req_ = rows[0];
      if (req_.status !== 'DRAFT') {
        return res.status(400).json({ success: false, error: 'Only DRAFT requests can be deleted' });
      }
      if (req_.requester_id !== req.user.id && req.user.role !== 'ADMIN') {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
      await query('DELETE FROM proc_requests WHERE id = ?', [req.params.id]);
      res.json({ success: true, message: 'Purchase request deleted' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== APPROVALS =====

  async approveDeptLevel(req, res) {
    try {
      const result = await procurementService.approveDeptLevel(
        req.params.id, req.user, req.body.comments || ''
      );
      res.json({ success: true, data: result, message: 'Request approved at department level' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async approveFinanceLevel(req, res) {
    try {
      const result = await procurementService.approveFinanceLevel(
        req.params.id, req.user, req.body.comments || ''
      );
      res.json({ success: true, data: result, message: 'Request approved by finance – forwarded to procurement team' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async reverseDeptApproval(req, res) {
    try {
      const result = await procurementService.reverseDeptApproval(req.params.id, req.user);
      res.json({ success: true, data: result, message: 'Department approval reversed. Request returned to Pending Department Approval.' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async rejectRequest(req, res) {
    try {
      if (!req.body.comments) {
        return res.status(400).json({ success: false, error: 'Rejection reason is required' });
      }
      const result = await procurementService.rejectRequest(
        req.params.id, req.user, req.body.comments, req.body.return_to || null
      );
      res.json({ success: true, data: result, message: result.message || 'Request rejected' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async submitToCommittee(req, res) {
    try {
      const result = await procurementService.submitToCommittee(
        req.params.id, req.body.selected_quotation_id || null, req.user, req.body.comments || '',
        req.body.awards || null
      );
      res.json({ success: true, data: result, message: 'Submitted to procurement committee' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async resubmitToCommittee(req, res) {
    try {
      const result = await procurementService.resubmitToCommittee(
        req.params.id, req.body.selected_quotation_id || null, req.user, req.body.comments || '',
        req.body.awards || null
      );
      res.json({ success: true, data: result, message: 'Quotations amended and resubmitted to the Procurement Committee' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async recallToProcurement(req, res) {
    try {
      const result = await procurementService.recallToProcurement(
        req.params.id, req.user, req.body.reason || ''
      );
      res.json({ success: true, data: result, message: 'Request recalled to Procurement for amendment' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async committeeDecision(req, res) {
    try {
      const { decision, selected_quotation_id, justification } = req.body;
      if (!decision) {
        return res.status(400).json({ success: false, error: 'Decision is required' });
      }
      const result = await procurementService.committeeDecision(
        req.params.id, decision, selected_quotation_id || null, req.user, justification || ''
      );
      res.json({ success: true, data: result, message: `Committee decision: ${decision}` });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async finalFinanceApproval(req, res) {
    try {
      // Accepts one or many POP documents (uploadMultiple sets req.files; the
      // single-file field is still honoured so older clients keep working).
      const popFiles = req.files && req.files.length ? req.files : (req.file ? [req.file] : []);
      const result = await procurementService.finalFinanceApproval(
        req.params.id, req.user, req.body.comments || '', popFiles,
        {
          payment_mode: req.body.payment_mode,
          amount: req.body.amount,
          payment_date: req.body.payment_date,
          payment_reference: req.body.payment_reference,
          payment_method: req.body.payment_method,
          bank_name: req.body.bank_name
        }
      );
      const day = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const message = result && result.float_request_code
        ? (result.completed
            ? `Approved and paid in full. Float requisition ${result.float_request_code} generated.`
            : result.batch_no
              ? `Approved. Float requisition ${result.float_request_code} generated — $${Number(result.outstanding_amount).toFixed(2)} still to be paid.`
              : `Approved for payment. Funds reserved until ${day(result.reserved_until)}; attach the proof of payment by ${day(result.pop_due_at)}.`)
        : 'Final finance approval granted. Procurement completed.';
      res.json({ success: true, data: result, message });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  // ===== WORKFLOW V2 =====

  async confirmDepartment(req, res) {
    try {
      const result = await procurementService.confirmDepartment(req.params.id, req.user, req.body.comments || '');
      res.json({ success: true, data: result, message: 'Award confirmed — forwarded to Finance' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async resubmitFromProcurement(req, res) {
    try {
      const result = await procurementService.resubmitFromProcurement(
        req.params.id, req.body.selected_quotation_id || null, req.user, req.body.comments || '',
        req.body.awards || null
      );
      res.json({ success: true, data: result, message: result.message });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  // ===== SUPPLIER RATINGS =====

  async getSupplierRatings(req, res) {
    try {
      res.json({ success: true, data: await procurementService.getSupplierRatings(req.params.id, req.user) });
    } catch (err) {
      res.status(err.message === 'Request not found' ? 404 : 500).json({ success: false, error: err.message });
    }
  }

  async rateSupplier(req, res) {
    try {
      const data = await procurementService.rateSupplier(req.params.id, req.params.vendorId, req.body || {}, req.user);
      res.json({ success: true, data, message: 'Thank you — your rating has been saved' });
    } catch (err) {
      res.status(err.message === 'Request not found' ? 404 : 400).json({ success: false, error: err.message });
    }
  }

  async getPaymentBatches(req, res) {
    try {
      res.json({ success: true, data: await procurementService.getPaymentBatches(req.params.id) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async recordPaymentBatch(req, res) {
    try {
      const popFiles = req.files && req.files.length ? req.files : (req.file ? [req.file] : []);
      const result = await procurementService.recordPaymentBatch(req.params.id, req.user, {
        amount: req.body.amount,
        payment_date: req.body.payment_date,
        payment_reference: req.body.payment_reference,
        payment_method: req.body.payment_method,
        bank_name: req.body.bank_name,
        notes: req.body.notes
      }, popFiles);
      res.json({
        success: true, data: result,
        message: result.completed
          ? 'Payment recorded — the request is paid in full'
          : `Payment recorded — $${Number(result.outstanding_amount).toFixed(2)} still to be paid`
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async reversePaymentBatch(req, res) {
    try {
      const result = await procurementService.reversePaymentBatch(
        req.params.id, req.params.batchId, req.user, req.body.reason || ''
      );
      res.json({
        success: true, data: result,
        message: `Payment batch ${result.batch_no} reversed — $${Number(result.amount).toFixed(2)} returned to the budget`
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async getOpenRequestsForProject(req, res) {
    try {
      const rows = await procurementService.getOpenRequestsForProject(req.user, Number(req.query.project_id) || null);
      res.json({ success: true, data: rows });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== HIGH-VALUE DUAL APPROVAL =====

  async highValueDecision(req, res) {
    try {
      const result = await procurementService.highValueDecision(
        req.params.id, req.body.decision, req.user, req.body.comments || '', req.body.return_to || null
      );
      res.json({ success: true, data: result, message: result.message });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async getHighValueApprovals(req, res) {
    try {
      const approvals = await procurementService.getHighValueApprovals(req.params.id);
      res.json({ success: true, data: approvals });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== PAYMENT FIGURES (Finance pays a different amount from the quotation) =====

  async getPaymentLinesDraft(req, res) {
    try {
      const lines = await procurementService.getPaymentLinesDraft(req.params.id);
      res.json({ success: true, data: lines });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async adjustPayment(req, res) {
    try {
      const result = await procurementService.adjustPayment(req.params.id, req.user, {
        lines: req.body.lines, reason: req.body.reason
      });
      res.json({
        success: true, data: result,
        message: result.overpaid_amount > 0
          ? `Payment figures saved — $${Number(result.payable_amount).toFixed(2)} to pay, an overpayment of $${Number(result.overpaid_amount).toFixed(2)} on the quotation`
          : `Payment figures saved — $${Number(result.payable_amount).toFixed(2)} to pay`
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async resetPaymentAdjustment(req, res) {
    try {
      const result = await procurementService.resetPaymentAdjustment(req.params.id, req.user);
      res.json({ success: true, data: result, message: `Payment put back to the awarded amount ($${Number(result.payable_amount).toFixed(2)})` });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  // ===== SUPPLIER INVOICES =====

  async getInvoices(req, res) {
    try {
      res.json({ success: true, data: await procurementService.getInvoices(req.params.id) });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async uploadInvoice(req, res) {
    try {
      const result = await procurementService.addInvoice(req.params.id, req.user, req.body, req.file || null);
      res.status(201).json({ success: true, data: result, message: 'Invoice uploaded' });
    } catch (err) {
      // A refused upload must not leave its file behind.
      if (req.file && req.file.path) fs.unlink(req.file.path, () => {});
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async downloadInvoice(req, res) {
    try {
      const row = await procurementService.getInvoiceFile(req.params.id, req.params.invoiceId);
      if (!row) return res.status(404).json({ success: false, error: 'Invoice not found' });
      const filePath = resolveStoredPath(row.file_path);
      if (!filePath) return res.status(404).json({ success: false, error: 'Invoice file not found on server' });
      res.download(filePath, row.file_name || 'invoice');
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async deleteInvoice(req, res) {
    try {
      const { file_path: stored } = await procurementService.deleteInvoice(req.params.id, req.params.invoiceId, req.user);
      const filePath = resolveStoredPath(stored);
      if (filePath) fs.unlink(filePath, () => {});
      res.json({ success: true, message: 'Invoice removed' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  // ===== PROOF OF PAYMENT =====

  async getProofOfPayments(req, res) {
    try {
      const pops = await procurementService.getProofOfPayments(req.params.id);
      res.json({ success: true, data: pops });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  /** The signed-in user's proof-of-payment deadlines, and whether they block approvals. */
  async getPopObligations(req, res) {
    try {
      const data = await procurementService.getPopObligations(req.user);
      res.json({ success: true, data });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async addProofOfPayment(req, res) {
    try {
      const files = req.files && req.files.length ? req.files : (req.file ? [req.file] : []);
      const result = await procurementService.addProofOfPayment(
        req.params.id, req.user, files, req.body.note, req.body.batch_id || null
      );
      res.json({
        success: true, data: result,
        message: `${result.added} proof of payment document(s) attached`
      });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async deleteProofOfPayment(req, res) {
    try {
      const result = await procurementService.deleteProofOfPayment(req.params.id, req.params.popId, req.user);
      res.json({ success: true, data: result, message: 'Proof of payment removed' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async downloadProofOfPayment(req, res) {
    try {
      const rows = await query(
        'SELECT * FROM proc_request_pops WHERE id = ? AND request_id = ?',
        [req.params.popId, req.params.id]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Proof of payment not found' });
      const filePath = resolveStoredPath(rows[0].file_path);
      if (!filePath) return res.status(404).json({ success: false, error: 'POP file not found on server' });
      res.download(filePath, rows[0].file_name || 'proof-of-payment');
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async reverseFinalApproval(req, res) {
    try {
      const result = await procurementService.reverseFinalApproval(req.params.id, req.user, req.body.reason || '');
      res.json({ success: true, data: result, message: 'Final approval reversed. Request returned to pending final approval.' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  // ===== QUOTATIONS =====

  async uploadQuotation(req, res) {
    try {
      const requestId = req.params.id;
      const data = { ...req.body };

      // If file was uploaded via multer
      if (req.file) {
        data.file_path = req.file.path;
        data.file_name = req.file.originalname;
        data.file_size = req.file.size;
      }

      if (!data.vendor_id) {
        return res.status(400).json({ success: false, error: 'Choose the supplier from the vendor list' });
      }
      // A quotation priced line by line derives its total from those lines, so
      // a header figure is only required when no breakdown was sent.
      const hasItems = Boolean(data.items) && data.items !== '[]';
      if (!hasItems) {
        if (!data.total_amount || isNaN(parseFloat(data.total_amount))) {
          return res.status(400).json({ success: false, error: 'Valid total amount is required' });
        }
        data.total_amount = parseFloat(data.total_amount);
      }
      const result = await procurementService.addQuotation(requestId, data, req.user);
      res.status(201).json({ success: true, data: result, message: 'Quotation uploaded successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async getQuotations(req, res) {
    try {
      const quotations = await procurementService.getQuotations(req.params.id);
      res.json({ success: true, data: quotations });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async deleteQuotation(req, res) {
    try {
      const result = await procurementService.deleteQuotation(req.params.quotationId, req.user);
      res.json({ success: true, data: result, message: 'Quotation deleted' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async updateQuotation(req, res) {
    try {
      const data = { ...req.body };
      // If a replacement file was uploaded via multer, include file fields
      if (req.file) {
        data.file_path = req.file.path;
        data.file_name = req.file.originalname;
        data.file_size = req.file.size;
      }
      const result = await procurementService.updateQuotation(req.params.quotationId, data, req.user);
      res.json({ success: true, data: result, message: 'Quotation updated successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async downloadQuotation(req, res) {
    try {
      const rows = await query('SELECT * FROM proc_quotations WHERE id = ?', [req.params.quotationId]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Quotation not found' });
      const quot = rows[0];
      if (!quot.file_path) return res.status(404).json({ success: false, error: 'No file attached' });

      const filePath = resolveStoredPath(quot.file_path);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File not found on server' });
      }
      res.download(filePath, quot.file_name || 'quotation');
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== VENDORS =====

  async getVendors(req, res) {
    try {
      if (!canViewVendorDatabase(req.user)) {
        return res.status(403).json({ success: false, error: 'You do not have access to the vendor database' });
      }
      const vendors = await procurementService.getVendors(req.query);
      res.json({ success: true, data: vendors });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async getVendorById(req, res) {
    try {
      if (!canViewVendorDatabase(req.user)) {
        return res.status(403).json({ success: false, error: 'You do not have access to the vendor database' });
      }
      const vendor = await procurementService.getVendorById(req.params.id);
      if (!vendor) return res.status(404).json({ success: false, error: 'Vendor not found' });
      res.json({ success: true, data: vendor });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async createVendor(req, res) {
    try {
      if (!canManageVendors(req.user)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to manage vendors' });
      }
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, errors: errors.array() });
      }
      const result = await procurementService.createVendor(req.body, req.user);
      res.status(201).json({ success: true, data: result, message: 'Vendor created successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async updateVendor(req, res) {
    try {
      if (!canManageVendors(req.user)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to manage vendors' });
      }
      const result = await procurementService.updateVendor(req.params.id, req.body, req.user);
      res.json({ success: true, data: result, message: 'Vendor updated successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async deleteVendor(req, res) {
    try {
      if (!canManageVendors(req.user)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to manage vendors' });
      }
      const result = await procurementService.deleteVendor(req.params.id, req.user);
      res.json({ success: true, data: result, message: 'Vendor deactivated successfully' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  }

  async downloadPOP(req, res) {
    try {
      const rows = await query('SELECT pop_file_path, pop_file_name FROM proc_requests WHERE id = ?', [req.params.id]);
      if (!rows.length) return res.status(404).json({ success: false, error: 'Request not found' });
      const { pop_file_path, pop_file_name } = rows[0];
      if (!pop_file_path) return res.status(404).json({ success: false, error: 'No POP document uploaded for this request' });
      const filePath = resolveStoredPath(pop_file_path);
      if (!filePath) return res.status(404).json({ success: false, error: 'POP file not found on server' });
      res.download(filePath, pop_file_name || 'proof-of-payment');
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== APPROVAL TRAIL =====

  async getApprovalTrail(req, res) {
    try {
      const logs = await query(
        `SELECT pal.*,
          u.first_name AS actor_first_name, u.last_name AS actor_last_name, u.email AS actor_email,
          u.job_title AS actor_job_title,
          d.department_code AS actor_department_code
         FROM proc_approval_logs pal
         JOIN users u ON pal.actor_id = u.id
         LEFT JOIN departments d ON u.department_id = d.id
         WHERE pal.request_id = ?
         ORDER BY pal.created_at ASC, pal.id ASC`,
        [req.params.id]
      );
      res.json({ success: true, data: logs });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== COMMITTEE REVIEWS =====

  async getCommitteeVotes(req, res) {
    try {
      const votes = await procurementService.getCommitteeVotes(parseInt(req.params.id));
      res.json({ success: true, data: votes });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async getCommitteeReviews(req, res) {
    try {
      const reviews = await query(
        `SELECT pcr.*,
          u.first_name AS reviewer_first_name, u.last_name AS reviewer_last_name,
          pq.vendor_name, pq.total_amount AS selected_amount
         FROM proc_committee_reviews pcr
         JOIN users u ON pcr.reviewer_id = u.id
         LEFT JOIN proc_quotations pq ON pcr.selected_quotation_id = pq.id
         WHERE pcr.request_id = ?
         ORDER BY pcr.reviewed_at DESC`,
        [req.params.id]
      );
      res.json({ success: true, data: reviews });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== REQUEST ATTACHMENTS =====

  async getRequestAttachments(req, res) {
    try {
      const attachments = await query(
        `SELECT pra.*, u.first_name, u.last_name
         FROM proc_request_attachments pra
         JOIN users u ON pra.uploaded_by = u.id
         WHERE pra.request_id = ?
         ORDER BY pra.created_at DESC`,
        [req.params.id]
      );
      res.json({ success: true, data: attachments });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async uploadRequestAttachment(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No file uploaded' });
      }
      const { attachment_type = 'OTHER', description = '' } = req.body;
      const result = await query(
        `INSERT INTO proc_request_attachments
          (request_id, file_name, original_name, file_path, file_type, file_size, attachment_type, description, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          req.params.id,
          req.file.filename,
          req.file.originalname,
          req.file.path,
          req.file.mimetype,
          req.file.size,
          attachment_type,
          description,
          req.user.id
        ]
      );
      // Supporting documents are evidence: when one appears on a request, and who
      // put it there, belongs on the approval trail alongside the decisions.
      const [parent] = await query('SELECT status FROM proc_requests WHERE id = ?', [req.params.id]);
      await procurementService._logEvent(
        null, req.params.id, req.user, 'ATTACHMENT_ADDED',
        parent?.status || null, parent?.status || null,
        `Document "${req.file.originalname}" attached (${attachment_type}`
        + `${description ? `: ${description}` : ''}, `
        + `${req.file.size < 1024 ? `${req.file.size} bytes` : `${Math.round(req.file.size / 1024)} KB`})`
      );
      res.status(201).json({ success: true, data: { id: result.insertId, file_name: req.file.filename, original_name: req.file.originalname, attachment_type }, message: 'File uploaded successfully' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async deleteRequestAttachment(req, res) {
    try {
      const rows = await query(
        'SELECT * FROM proc_request_attachments WHERE id = ? AND request_id = ?',
        [req.params.attachmentId, req.params.id]
      );
      if (!rows || !rows[0]) return res.status(404).json({ success: false, error: 'Attachment not found' });
      const attachment = rows[0];
      // Only uploader or admin can delete
      if (attachment.uploaded_by !== req.user.id && req.user.role !== 'ADMIN') {
        return res.status(403).json({ success: false, error: 'Not authorized to delete this attachment' });
      }
      // Remove file from disk
      const storedFile = resolveStoredPath(attachment.file_path);
      if (storedFile) {
        fs.unlinkSync(storedFile);
      }
      await query('DELETE FROM proc_request_attachments WHERE id = ?', [req.params.attachmentId]);
      const [parent] = await query('SELECT status FROM proc_requests WHERE id = ?', [req.params.id]);
      await procurementService._logEvent(
        null, req.params.id, req.user, 'ATTACHMENT_DELETED',
        parent?.status || null, parent?.status || null,
        `Document "${attachment.original_name || attachment.file_name}" removed`
      );
      res.json({ success: true, message: 'Attachment deleted' });
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  async downloadRequestAttachment(req, res) {
    try {
      const rows = await query(
        'SELECT * FROM proc_request_attachments WHERE id = ?',
        [req.params.attachmentId]
      );
      if (!rows || !rows[0]) return res.status(404).json({ success: false, error: 'Attachment not found' });
      const attachment = rows[0];
      const filePath = resolveStoredPath(attachment.file_path);
      if (!filePath) {
        return res.status(404).json({ success: false, error: 'File not found on server' });
      }
      res.setHeader('Content-Disposition', `attachment; filename="${attachment.original_name}"`);
      res.setHeader('Content-Type', attachment.file_type || 'application/octet-stream');
      res.sendFile(filePath);
    } catch (err) {
      res.status(500).json({ success: false, error: err.message });
    }
  }

  // ===== REPORTS & ANALYTICS =====

  /**
   * Procurement reports and analytics.
   * GET /api/procurement/reports
   *
   * The route carries the same VIEW_REPORTS permission as the financial
   * reports; what each reader is allowed to *see* is decided inside the
   * service, which scopes the figures to the department (or, for a general
   * user, to their own requests).
   */
  async getProcurementReports(req, res) {
    try {
      const data = await procurementService.getProcurementReports(req.user, req.query);
      res.json({ success: true, data });
    } catch (err) {
      console.error('Error fetching procurement reports:', err);
      res.status(500).json({ success: false, error: 'Failed to fetch procurement reports' });
    }
  }
}

module.exports = new ProcurementController();
