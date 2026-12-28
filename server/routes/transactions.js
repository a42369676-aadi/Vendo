const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { transactionLimiter } = require('../middleware/rateLimiter');

// Get transactions with filters
router.get('/', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const { type, status, from, to, search, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    
    let query = 'SELECT * FROM transactions WHERE vendor_id = ?';
    let countQuery = 'SELECT COUNT(*) as total FROM transactions WHERE vendor_id = ?';
    const params = [req.vendor.id];

    if (type) { query += ' AND type = ?'; countQuery += ' AND type = ?'; params.push(type); }
    if (status) { query += ' AND status = ?'; countQuery += ' AND status = ?'; params.push(status); }
    if (from) { query += ' AND created_at >= ?'; countQuery += ' AND created_at >= ?'; params.push(from); }
    if (to) { query += ' AND created_at <= ?'; countQuery += ' AND created_at <= ?'; params.push(to); }
    if (search) {
      query += ' AND (description LIKE ? OR sender_name LIKE ? OR reference_id LIKE ?)';
      countQuery += ' AND (description LIKE ? OR sender_name LIKE ? OR reference_id LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }

    const total = db.prepare(countQuery).get(...params).total;
    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    const transactions = db.prepare(query).all(...params, parseInt(limit), offset);

    res.json({
      transactions: transactions.map(tx => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        description: tx.description,
        category: tx.category,
        senderName: tx.sender_name,
        senderUpi: tx.sender_upi,
        receiverName: tx.receiver_name,
        paymentMethod: tx.payment_method,
        referenceId: tx.reference_id,
        status: tx.status,
        createdAt: tx.created_at,
      })),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit)),
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// Create transaction (simulated payment)
router.post('/', authMiddleware, transactionLimiter, (req, res) => {
  try {
    const { type, amount, description, category, receiverName, receiverUpi, paymentMethod = 'upi' } = req.body;
    
    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Valid amount required' });
    }
    if (!type) {
      return res.status(400).json({ error: 'Transaction type required' });
    }

    const db = getDb();
    const txId = crypto.randomUUID();
    const refId = 'VND' + Date.now().toString(36).toUpperCase();

    db.prepare(`
      INSERT INTO transactions (id, vendor_id, type, amount, description, category, receiver_name, receiver_upi, payment_method, reference_id, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed')
    `).run(txId, req.vendor.id, type, amount, description || `${type} - ₹${amount}`, category, receiverName, receiverUpi, paymentMethod, refId);

    // Create notification
    db.prepare(
      'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'payment',
      type === 'credit' ? 'Payment Received! 💰' : 'Payment Sent',
      type === 'credit' ? `₹${amount} received successfully` : `₹${amount} sent to ${receiverName || 'recipient'}`
    );

    res.json({
      success: true,
      transaction: { id: txId, referenceId: refId, amount, type, status: 'completed' },
      message: 'Transaction completed successfully (sandbox mode)',
    });
  } catch (err) {
    res.status(500).json({ error: 'Transaction failed' });
  }
});

// Refund transaction
router.post('/:id/refund', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
    
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });
    if (tx.status === 'refunded') return res.status(400).json({ error: 'Already refunded' });
    if (tx.type !== 'credit') return res.status(400).json({ error: 'Only received payments can be refunded' });

    const refundId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO transactions (id, vendor_id, type, amount, description, category, reference_id, status)
      VALUES (?, ?, 'refund', ?, ?, ?, ?, 'completed')
    `).run(refundId, req.vendor.id, tx.amount, `Refund for ${tx.description}`, tx.category, 'REF' + Date.now().toString(36).toUpperCase());

    db.prepare(`UPDATE transactions SET status = 'refunded' WHERE id = ?`).run(tx.id);

    res.json({ success: true, refundId });
  } catch (err) {
    res.status(500).json({ error: 'Refund failed' });
  }
});

// Get transaction stats
router.get('/stats', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const { period = 'month' } = req.query;
    const vendorId = req.vendor.id;

    let dateFilter;
    if (period === 'today') dateFilter = `date(created_at) = date('now')`;
    else if (period === 'week') dateFilter = `datetime(created_at) >= datetime('now', '-7 days')`;
    else if (period === 'month') dateFilter = `datetime(created_at) >= datetime('now', '-30 days')`;
    else dateFilter = `datetime(created_at) >= datetime('now', '-365 days')`;

    const income = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND ${dateFilter}`
    ).get(vendorId);

    const expense = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE vendor_id = ? AND type = 'debit' AND status = 'completed' AND ${dateFilter}`
    ).get(vendorId);

    const txCount = db.prepare(
      `SELECT COUNT(*) as count FROM transactions WHERE vendor_id = ? AND ${dateFilter}`
    ).get(vendorId);

    const avgTxAmount = db.prepare(
      `SELECT COALESCE(AVG(amount), 0) as avg FROM transactions WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND ${dateFilter}`
    ).get(vendorId);

    res.json({
      income: income.total,
      expense: expense.total,
      netIncome: income.total - expense.total,
      transactionCount: txCount.count,
      averageTransaction: Math.round(avgTxAmount.avg),
      period,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Download statement (JSON format)
router.get('/statement', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const { from, to } = req.query;
    
    let query = 'SELECT * FROM transactions WHERE vendor_id = ?';
    const params = [req.vendor.id];
    if (from) { query += ' AND created_at >= ?'; params.push(from); }
    if (to) { query += ' AND created_at <= ?'; params.push(to); }
    query += ' ORDER BY created_at DESC';

    const transactions = db.prepare(query).all(...params);
    
    res.json({
      vendor: req.vendor.vendor_id,
      generatedAt: new Date().toISOString(),
      period: { from: from || 'all', to: to || 'now' },
      totalTransactions: transactions.length,
      transactions,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate statement' });
  }
});

// Settlements
router.get('/settlements', authMiddleware, (req, res) => {
  const db = getDb();
  const settlements = db.prepare('SELECT * FROM settlements WHERE vendor_id = ? ORDER BY created_at DESC').all(req.vendor.id);
  res.json({ settlements });
});

module.exports = router;
