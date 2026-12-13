const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get tickets
router.get('/tickets', authMiddleware, (req, res) => {
  const db = getDb();
  const tickets = db.prepare('SELECT * FROM support_tickets WHERE vendor_id = ? ORDER BY created_at DESC').all(req.vendor.id);
  res.json({ tickets });
});

// Create ticket
router.post('/tickets', authMiddleware, (req, res) => {
  try {
    const { category, subject, description, priority = 'medium' } = req.body;
    if (!category || !subject) return res.status(400).json({ error: 'Category and subject required' });

    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO support_tickets (id, vendor_id, category, subject, description, priority)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, req.vendor.id, category, subject, description, priority);

    // Auto-reply
    db.prepare(`
      INSERT INTO support_messages (id, ticket_id, sender, message)
      VALUES (?, ?, 'system', 'Thank you for contacting Vendo Support. Your ticket has been created and our team will respond shortly.')
    `).run(crypto.randomUUID(), id);

    db.prepare(
      'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'system', 'Support Ticket Created', `Ticket #${id.slice(0, 8)} has been created for "${subject}".`);

    res.json({ success: true, ticketId: id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create ticket' });
  }
});

// Get ticket messages
router.get('/tickets/:id/messages', authMiddleware, (req, res) => {
  const db = getDb();
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

  const messages = db.prepare('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY created_at ASC').all(req.params.id);
  res.json({ ticket, messages });
});

// Add message to ticket
router.post('/tickets/:id/messages', authMiddleware, (req, res) => {
  try {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'Message required' });

    const db = getDb();
    const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

    db.prepare('INSERT INTO support_messages (id, ticket_id, sender, message) VALUES (?, ?, "vendor", ?)').run(crypto.randomUUID(), req.params.id, message);
    
    // Auto-response from support
    setTimeout(() => {
      const db2 = getDb();
      db2.prepare('INSERT INTO support_messages (id, ticket_id, sender, message) VALUES (?, ?, "agent", ?)')
        .run(crypto.randomUUID(), req.params.id, 'Thank you for your message. Our support team is reviewing your query and will respond soon. For urgent issues, please call our helpline at 1800-XXX-XXXX.');
    }, 2000);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// Report fraud
router.post('/report-fraud', authMiddleware, (req, res) => {
  try {
    const { transactionId, description } = req.body;
    const db = getDb();

    const ticketId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO support_tickets (id, vendor_id, category, subject, description, priority)
      VALUES (?, ?, 'fraud', 'Fraud Report', ?, 'urgent')
    `).run(ticketId, req.vendor.id, `Transaction: ${transactionId}\n${description}`);

    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description, risk_level) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'fraud_report', `Fraud reported for transaction ${transactionId}`, 'high');

    res.json({ success: true, ticketId });
  } catch (err) {
    res.status(500).json({ error: 'Failed to report fraud' });
  }
});

// FAQ
router.get('/faq', (req, res) => {
  res.json({
    faqs: [
      { q: 'How do I accept payments?', a: 'Share your QR code or UPI ID with customers. Payments will be credited to your linked bank account.' },
      { q: 'How do I apply for a loan?', a: 'Go to Credit section, check your eligibility, select amount and tenure, and submit your application.' },
      { q: 'When will my loan be disbursed?', a: 'Once approved, loans are typically disbursed within 24 hours to your linked bank account.' },
      { q: 'How do I increase my credit limit?', a: 'Complete KYC, maintain regular transactions, and repay existing loans on time to unlock higher credit limits.' },
      { q: 'Is my data secure?', a: 'Yes. We use bank-grade encryption and never store sensitive information like Aadhaar numbers unnecessarily.' },
      { q: 'How do I freeze my card?', a: 'Go to Cards section, select your card, and tap the freeze toggle to instantly freeze/unfreeze your card.' },
      { q: 'What is my Trust Score?', a: 'Your trust score reflects your transaction history, repayment behavior, and verification status. Higher scores unlock better credit terms.' },
      { q: 'How do I contact support?', a: 'Use the in-app chat, create a support ticket, or call our helpline at 1800-XXX-XXXX.' },
    ]
  });
});

// Consent management
router.get('/consents', authMiddleware, (req, res) => {
  const db = getDb();
  const consents = db.prepare('SELECT * FROM consent_records WHERE vendor_id = ? ORDER BY granted_at DESC').all(req.vendor.id);
  res.json({ consents });
});

router.post('/consents', authMiddleware, (req, res) => {
  try {
    const { consentType, granted } = req.body;
    const db = getDb();
    db.prepare('INSERT INTO consent_records (id, vendor_id, consent_type, granted, ip_address) VALUES (?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), req.vendor.id, consentType, granted ? 1 : 0, req.ip);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update consent' });
  }
});

// Account closure request
router.post('/account-closure', authMiddleware, (req, res) => {
  try {
    const { reason } = req.body;
    const db = getDb();
    
    const ticketId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO support_tickets (id, vendor_id, category, subject, description, priority)
      VALUES (?, ?, 'account', 'Account Closure Request', ?, 'high')
    `).run(ticketId, req.vendor.id, reason || 'Account closure requested');

    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'account_closure_request', 'Account closure requested');

    res.json({ success: true, ticketId, message: 'Account closure request submitted. Our team will process it within 7 business days.' });
  } catch (err) {
    res.status(500).json({ error: 'Request failed' });
  }
});

// Download personal data request
router.post('/download-data', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.vendor.id);
    const transactions = db.prepare('SELECT * FROM transactions WHERE vendor_id = ?').all(req.vendor.id);
    const loans = db.prepare('SELECT * FROM loans WHERE vendor_id = ?').all(req.vendor.id);

    res.json({
      message: 'Personal data export',
      exportedAt: new Date().toISOString(),
      profile: {
        mobile: vendor.mobile,
        fullName: vendor.full_name,
        businessName: vendor.business_name,
        vendorId: vendor.vendor_id,
        createdAt: vendor.created_at,
      },
      transactionCount: transactions.length,
      loanCount: loans.length,
      note: 'Full data export will be emailed to your registered contact within 48 hours.',
    });
  } catch (err) {
    res.status(500).json({ error: 'Export failed' });
  }
});

module.exports = router;
