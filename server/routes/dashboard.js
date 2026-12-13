const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get dashboard summary
router.get('/summary', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const vendorId = req.vendor.id;
    const today = new Date().toISOString().split('T')[0];
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

    // Today's income
    const todayIncome = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM transactions 
       WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND date(created_at) = ?`
    ).get(vendorId, today);

    // This month's income
    const monthIncome = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM transactions 
       WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND created_at >= ?`
    ).get(vendorId, monthStart);

    // Total transactions count
    const totalTx = db.prepare(
      'SELECT COUNT(*) as count FROM transactions WHERE vendor_id = ?'
    ).get(vendorId);

    // Credit limit
    const creditLimit = db.prepare(
      'SELECT * FROM credit_limits WHERE vendor_id = ?'
    ).get(vendorId);

    // Active loan
    const activeLoan = db.prepare(
      `SELECT * FROM loans WHERE vendor_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`
    ).get(vendorId);

    // Next repayment
    const nextRepayment = activeLoan ? {
      amount: activeLoan.daily_repayment || activeLoan.emi_amount,
      date: activeLoan.next_payment_date,
      loanId: activeLoan.id,
    } : null;

    // Recent transactions
    const recentTx = db.prepare(
      'SELECT * FROM transactions WHERE vendor_id = ? ORDER BY created_at DESC LIMIT 10'
    ).all(vendorId);

    // Unread notifications
    const unreadCount = db.prepare(
      'SELECT COUNT(*) as count FROM notifications WHERE vendor_id = ? AND is_read = 0'
    ).get(vendorId);

    // Trust score
    const vendor = db.prepare('SELECT trust_score, verification_status FROM vendors WHERE id = ?').get(vendorId);

    // Weekly sales data for chart (last 7 days)
    const salesData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const daySales = db.prepare(
        `SELECT COALESCE(SUM(amount), 0) as total FROM transactions 
         WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND date(created_at) = ?`
      ).get(vendorId, dateStr);
      salesData.push({ day: dayNames[d.getDay()], amount: daySales.total, date: dateStr });
    }

    // Monthly comparison
    const lastMonthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString();
    const lastMonthEnd = new Date(new Date().getFullYear(), new Date().getMonth(), 0).toISOString();
    const lastMonthIncome = db.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total FROM transactions 
       WHERE vendor_id = ? AND type = 'credit' AND status = 'completed' AND created_at >= ? AND created_at <= ?`
    ).get(vendorId, lastMonthStart, lastMonthEnd);

    res.json({
      todayIncome: todayIncome.total,
      monthIncome: monthIncome.total,
      lastMonthIncome: lastMonthIncome.total,
      totalTransactions: totalTx.count,
      creditLimit: creditLimit ? {
        maxLimit: creditLimit.max_limit,
        availableLimit: creditLimit.available_limit,
        tier: creditLimit.tier,
      } : null,
      activeLoan: activeLoan ? {
        id: activeLoan.id,
        principal: activeLoan.principal,
        remaining: activeLoan.remaining,
        amountPaid: activeLoan.amount_paid,
        totalRepayable: activeLoan.total_repayable,
        status: activeLoan.status,
      } : null,
      nextRepayment,
      recentTransactions: recentTx.map(tx => ({
        id: tx.id,
        type: tx.type,
        amount: tx.amount,
        description: tx.description,
        senderName: tx.sender_name,
        status: tx.status,
        createdAt: tx.created_at,
      })),
      unreadNotifications: unreadCount.count,
      trustScore: vendor.trust_score,
      verificationStatus: vendor.verification_status,
      salesData,
    });
  } catch (err) {
    console.error('Dashboard error:', err.message);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

module.exports = router;
