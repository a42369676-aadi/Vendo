const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get credit info
router.get('/info', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const vendorId = req.vendor.id;
    
    const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(vendorId);
    const activeLoan = db.prepare(`SELECT * FROM loans WHERE vendor_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`).get(vendorId);
    const totalRepaid = db.prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM loan_repayments WHERE vendor_id = ? AND status = 'completed'`).get(vendorId);
    const loanHistory = db.prepare('SELECT * FROM loans WHERE vendor_id = ? ORDER BY created_at DESC').all(vendorId);
    const pendingApp = db.prepare(`SELECT * FROM loan_applications WHERE vendor_id = ? AND status IN ('pending','reviewing') ORDER BY created_at DESC LIMIT 1`).get(vendorId);

    res.json({
      creditLimit: creditLimit ? {
        maxLimit: creditLimit.max_limit,
        availableLimit: creditLimit.available_limit,
        tier: creditLimit.tier,
        nextReview: creditLimit.next_review,
      } : null,
      activeLoan: activeLoan ? {
        id: activeLoan.id,
        principal: activeLoan.principal,
        interestRate: activeLoan.interest_rate,
        totalRepayable: activeLoan.total_repayable,
        amountPaid: activeLoan.amount_paid,
        remaining: activeLoan.remaining,
        tenureDays: activeLoan.tenure_days,
        dailyRepayment: activeLoan.daily_repayment,
        emiAmount: activeLoan.emi_amount,
        status: activeLoan.status,
        nextPaymentDate: activeLoan.next_payment_date,
        disbursedAt: activeLoan.disbursed_at,
      } : null,
      totalRepaid: totalRepaid.total,
      loanHistory: loanHistory.map(l => ({
        id: l.id,
        principal: l.principal,
        totalRepayable: l.total_repayable,
        amountPaid: l.amount_paid,
        status: l.status,
        disbursedAt: l.disbursed_at,
        completedAt: l.completed_at,
      })),
      pendingApplication: pendingApp ? {
        id: pendingApp.id,
        amount: pendingApp.amount,
        status: pendingApp.status,
        createdAt: pendingApp.created_at,
      } : null,
      eligibility: {
        isEligible: !activeLoan && !pendingApp,
        reason: activeLoan ? 'Active loan exists' : pendingApp ? 'Application pending' : 'Eligible for new loan',
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load credit info' });
  }
});

// Calculate loan
router.post('/calculate', authMiddleware, (req, res) => {
  try {
    const { amount, tenureDays } = req.body;
    if (!amount || amount < 1000 || amount > 25000) {
      return res.status(400).json({ error: 'Amount must be between ₹1,000 and ₹25,000' });
    }
    if (!tenureDays || tenureDays < 30 || tenureDays > 365) {
      return res.status(400).json({ error: 'Tenure must be between 30 and 365 days' });
    }

    const db = getDb();
    const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(req.vendor.id);

    if (!creditLimit || amount > creditLimit.available_limit) {
      return res.status(400).json({ error: 'Amount exceeds available credit limit' });
    }

    // Interest calculation (simple interest, annualized)
    const annualRate = tenureDays <= 90 ? 12 : tenureDays <= 180 ? 14 : 16;
    const interest = (amount * annualRate * tenureDays) / (365 * 100);
    const processingFee = Math.max(amount * 0.02, 50);
    const totalRepayable = Math.round((amount + interest + processingFee) * 100) / 100;
    const dailyRepayment = Math.round((totalRepayable / tenureDays) * 100) / 100;
    const emiAmount = tenureDays >= 30 ? Math.round((totalRepayable / Math.ceil(tenureDays / 30)) * 100) / 100 : totalRepayable;

    res.json({
      amount,
      tenureDays,
      interestRate: annualRate,
      interest: Math.round(interest * 100) / 100,
      processingFee: Math.round(processingFee * 100) / 100,
      totalRepayable,
      dailyRepayment,
      emiAmount,
      emiCount: Math.ceil(tenureDays / 30),
    });
  } catch (err) {
    res.status(500).json({ error: 'Calculation failed' });
  }
});

// Apply for loan
router.post('/apply', authMiddleware, (req, res) => {
  try {
    const { amount, tenureDays, purpose } = req.body;
    const db = getDb();
    const vendorId = req.vendor.id;

    // Check eligibility
    const activeLoan = db.prepare(`SELECT id FROM loans WHERE vendor_id = ? AND status = 'active'`).get(vendorId);
    if (activeLoan) {
      return res.status(400).json({ error: 'You already have an active loan. Please repay it first.' });
    }

    const pendingApp = db.prepare(`SELECT id FROM loan_applications WHERE vendor_id = ? AND status IN ('pending','reviewing')`).get(vendorId);
    if (pendingApp) {
      return res.status(400).json({ error: 'You already have a pending application.' });
    }

    const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(vendorId);
    if (!creditLimit || amount > creditLimit.available_limit) {
      return res.status(400).json({ error: 'Amount exceeds available credit limit' });
    }

    // Calculate
    const annualRate = tenureDays <= 90 ? 12 : tenureDays <= 180 ? 14 : 16;
    const interest = (amount * annualRate * tenureDays) / (365 * 100);
    const processingFee = Math.max(amount * 0.02, 50);
    const totalRepayable = Math.round((amount + interest + processingFee) * 100) / 100;
    const dailyRepayment = Math.round((totalRepayable / tenureDays) * 100) / 100;
    const emiAmount = Math.round((totalRepayable / Math.ceil(tenureDays / 30)) * 100) / 100;

    const appId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO loan_applications (id, vendor_id, amount, tenure_days, interest_rate, processing_fee, total_repayable, emi_amount, daily_repayment, purpose, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(appId, vendorId, amount, tenureDays, annualRate, processingFee, totalRepayable, emiAmount, dailyRepayment, purpose);

    // Auto-approve in sandbox (simulate review process)
    setTimeout(() => {
      const db2 = getDb();
      const app = db2.prepare('SELECT * FROM loan_applications WHERE id = ?').get(appId);
      if (app && app.status === 'pending') {
        db2.prepare('UPDATE loan_applications SET status = "approved", approved_at = CURRENT_TIMESTAMP WHERE id = ?').run(appId);
        
        // Auto-disburse
        setTimeout(() => {
          const db3 = getDb();
          const app2 = db3.prepare('SELECT * FROM loan_applications WHERE id = ?').get(appId);
          if (app2 && app2.status === 'approved') {
            const loanId = crypto.randomUUID();
            const nextPayment = new Date(Date.now() + 86400000).toISOString();
            
            db3.prepare(`
              INSERT INTO loans (id, vendor_id, application_id, principal, interest_rate, total_repayable, remaining, tenure_days, daily_repayment, emi_amount, status, next_payment_date)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
            `).run(loanId, vendorId, appId, app2.amount, app2.interest_rate, app2.total_repayable, app2.total_repayable, app2.tenure_days, app2.daily_repayment, app2.emi_amount, nextPayment);

            db3.prepare('UPDATE loan_applications SET status = "disbursed", disbursed_at = CURRENT_TIMESTAMP WHERE id = ?').run(appId);
            db3.prepare('UPDATE credit_limits SET available_limit = available_limit - ? WHERE vendor_id = ?').run(app2.amount, vendorId);

            // Disbursement transaction
            db3.prepare(`
              INSERT INTO transactions (id, vendor_id, type, amount, description, payment_method, reference_id, status)
              VALUES (?, ?, 'loan_disburse', ?, 'Loan disbursement', 'bank', ?, 'completed')
            `).run(crypto.randomUUID(), vendorId, app2.amount, 'LOAN' + Date.now().toString(36).toUpperCase());

            db3.prepare(
              'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
            ).run(crypto.randomUUID(), vendorId, 'loan', 'Loan Disbursed! 🎉', `₹${app2.amount} has been credited to your account.`);
          }
        }, 2000);

        db2.prepare(
          'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), vendorId, 'loan', 'Loan Approved! ✅', `Your loan of ₹${app.amount} has been approved. Funds will be disbursed shortly.`);
      }
    }, 3000);

    db.prepare(
      'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), vendorId, 'loan', 'Loan Application Submitted', `Your application for ₹${amount} is being reviewed.`);

    res.json({ success: true, applicationId: appId, message: 'Loan application submitted successfully' });
  } catch (err) {
    console.error('Loan apply error:', err);
    res.status(500).json({ error: 'Failed to submit application' });
  }
});

// Make repayment
router.post('/repay', authMiddleware, (req, res) => {
  try {
    const { loanId, amount, type = 'daily' } = req.body;
    const db = getDb();

    const loan = db.prepare('SELECT * FROM loans WHERE id = ? AND vendor_id = ? AND status = "active"').get(loanId, req.vendor.id);
    if (!loan) return res.status(404).json({ error: 'Active loan not found' });

    const payAmount = Math.min(amount || loan.daily_repayment, loan.remaining);

    // Record repayment
    const txId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO transactions (id, vendor_id, type, amount, description, payment_method, status)
      VALUES (?, ?, 'loan_repay', ?, 'Loan repayment', 'upi', 'completed')
    `).run(txId, req.vendor.id, payAmount);

    db.prepare(`
      INSERT INTO loan_repayments (id, loan_id, vendor_id, amount, type, transaction_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), loanId, req.vendor.id, payAmount, type, txId);

    const newPaid = loan.amount_paid + payAmount;
    const newRemaining = loan.remaining - payAmount;

    if (newRemaining <= 0) {
      // Loan completed
      db.prepare('UPDATE loans SET amount_paid = ?, remaining = 0, status = "completed", completed_at = CURRENT_TIMESTAMP WHERE id = ?').run(newPaid, loanId);
      db.prepare('UPDATE credit_limits SET available_limit = available_limit + ? WHERE vendor_id = ?').run(loan.principal, req.vendor.id);
      
      // Check for credit limit upgrade
      const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(req.vendor.id);
      if (creditLimit.max_limit < 25000) {
        const newLimit = Math.min(creditLimit.max_limit * 2, 25000);
        db.prepare('UPDATE credit_limits SET max_limit = ?, available_limit = ?, tier = ? WHERE vendor_id = ?')
          .run(newLimit, newLimit, newLimit >= 20000 ? 'premium' : newLimit >= 10000 ? 'standard' : 'basic', req.vendor.id);
        
        db.prepare(
          'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), req.vendor.id, 'loan', 'Credit Limit Increased! 🎉', `Your credit limit has been increased to ₹${newLimit.toLocaleString()}`);
      }

      db.prepare(
        'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), req.vendor.id, 'loan', 'Loan Completed! 🎉', 'Congratulations! Your loan has been fully repaid.');
    } else {
      const nextPayment = new Date(Date.now() + 86400000).toISOString();
      db.prepare('UPDATE loans SET amount_paid = ?, remaining = ?, next_payment_date = ? WHERE id = ?').run(newPaid, newRemaining, nextPayment, loanId);
    }

    // Update trust score
    db.prepare('UPDATE vendors SET trust_score = MIN(trust_score + 5, 900) WHERE id = ?').run(req.vendor.id);

    res.json({ success: true, paid: payAmount, remaining: Math.max(0, newRemaining) });
  } catch (err) {
    res.status(500).json({ error: 'Repayment failed' });
  }
});

// Foreclose loan
router.post('/foreclose', authMiddleware, (req, res) => {
  try {
    const { loanId } = req.body;
    const db = getDb();

    const loan = db.prepare('SELECT * FROM loans WHERE id = ? AND vendor_id = ? AND status = "active"').get(loanId, req.vendor.id);
    if (!loan) return res.status(404).json({ error: 'Active loan not found' });

    // Foreclose with remaining amount
    const txId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO transactions (id, vendor_id, type, amount, description, payment_method, status)
      VALUES (?, ?, 'loan_repay', ?, 'Loan foreclosure', 'upi', 'completed')
    `).run(txId, req.vendor.id, loan.remaining);

    db.prepare(`
      INSERT INTO loan_repayments (id, loan_id, vendor_id, amount, type, transaction_id)
      VALUES (?, ?, ?, ?, 'foreclosure', ?)
    `).run(crypto.randomUUID(), loanId, req.vendor.id, loan.remaining, txId);

    db.prepare('UPDATE loans SET amount_paid = total_repayable, remaining = 0, status = "foreclosed", completed_at = CURRENT_TIMESTAMP WHERE id = ?').run(loanId);
    db.prepare('UPDATE credit_limits SET available_limit = available_limit + ? WHERE vendor_id = ?').run(loan.principal, req.vendor.id);

    res.json({ success: true, amountPaid: loan.remaining });
  } catch (err) {
    res.status(500).json({ error: 'Foreclosure failed' });
  }
});

// Get repayment schedule
router.get('/repayments/:loanId', authMiddleware, (req, res) => {
  const db = getDb();
  const repayments = db.prepare(
    'SELECT * FROM loan_repayments WHERE loan_id = ? AND vendor_id = ? ORDER BY created_at DESC'
  ).all(req.params.loanId, req.vendor.id);

  res.json({ repayments });
});

// Get loan applications
router.get('/applications', authMiddleware, (req, res) => {
  const db = getDb();
  const applications = db.prepare(
    'SELECT * FROM loan_applications WHERE vendor_id = ? ORDER BY created_at DESC'
  ).all(req.vendor.id);
  res.json({ applications });
});

module.exports = router;
