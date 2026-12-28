const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get all expenses
router.get('/expenses', authMiddleware, (req, res) => {
  const db = getDb();
  const { from, to, category } = req.query;
  let query = 'SELECT * FROM expenses WHERE vendor_id = ?';
  const params = [req.vendor.id];
  if (from) { query += ' AND date >= ?'; params.push(from); }
  if (to) { query += ' AND date <= ?'; params.push(to); }
  if (category) { query += ' AND category = ?'; params.push(category); }
  query += ' ORDER BY date DESC';
  const expenses = db.prepare(query).all(...params);

  const totalByCategory = db.prepare(
    `SELECT category, SUM(amount) as total, COUNT(*) as count FROM expenses WHERE vendor_id = ? GROUP BY category ORDER BY total DESC`
  ).all(req.vendor.id);

  res.json({ expenses, totalByCategory });
});

// Add expense
router.post('/expenses', authMiddleware, (req, res) => {
  try {
    const { amount, category, description, date } = req.body;
    if (!amount || !category) return res.status(400).json({ error: 'Amount and category required' });

    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO expenses (id, vendor_id, amount, category, description, date) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, req.vendor.id, amount, category, description, date || new Date().toISOString().split('T')[0]);

    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add expense' });
  }
});

// Delete expense
router.delete('/expenses/:id', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM expenses WHERE id = ? AND vendor_id = ?').run(req.params.id, req.vendor.id);
  res.json({ success: true });
});

// Inventory
router.get('/inventory', authMiddleware, (req, res) => {
  const db = getDb();
  const items = db.prepare('SELECT * FROM inventory WHERE vendor_id = ? ORDER BY name').all(req.vendor.id);
  const lowStock = items.filter(i => i.quantity <= i.min_stock);
  res.json({ items, lowStockCount: lowStock.length, lowStockItems: lowStock });
});

router.post('/inventory', authMiddleware, (req, res) => {
  try {
    const { name, category, quantity, unit, costPrice, sellingPrice, minStock, supplier } = req.body;
    if (!name) return res.status(400).json({ error: 'Item name required' });

    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO inventory (id, vendor_id, name, category, quantity, unit, cost_price, selling_price, min_stock, supplier)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.vendor.id, name, category, quantity || 0, unit || 'piece', costPrice || 0, sellingPrice || 0, minStock || 5, supplier);
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add item' });
  }
});

router.put('/inventory/:id', authMiddleware, (req, res) => {
  try {
    const { name, category, quantity, unit, costPrice, sellingPrice, minStock, supplier } = req.body;
    const db = getDb();
    db.prepare(`
      UPDATE inventory SET name = COALESCE(?, name), category = COALESCE(?, category), quantity = COALESCE(?, quantity),
      unit = COALESCE(?, unit), cost_price = COALESCE(?, cost_price), selling_price = COALESCE(?, selling_price),
      min_stock = COALESCE(?, min_stock), supplier = COALESCE(?, supplier), updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND vendor_id = ?
    `).run(name, category, quantity, unit, costPrice, sellingPrice, minStock, supplier, req.params.id, req.vendor.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update item' });
  }
});

router.delete('/inventory/:id', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM inventory WHERE id = ? AND vendor_id = ?').run(req.params.id, req.vendor.id);
  res.json({ success: true });
});

// Customer Ledger
router.get('/ledger', authMiddleware, (req, res) => {
  const db = getDb();
  const customers = db.prepare('SELECT * FROM customer_ledger WHERE vendor_id = ? ORDER BY updated_at DESC').all(req.vendor.id);
  const totalDue = db.prepare('SELECT COALESCE(SUM(total_due), 0) as total FROM customer_ledger WHERE vendor_id = ?').get(req.vendor.id);
  res.json({ customers, totalOutstanding: totalDue.total });
});

router.post('/ledger', authMiddleware, (req, res) => {
  try {
    const { customerName, customerMobile, amount, type = 'credit', description } = req.body;
    if (!customerName) return res.status(400).json({ error: 'Customer name required' });

    const db = getDb();
    
    // Find or create customer
    let customer = db.prepare('SELECT * FROM customer_ledger WHERE vendor_id = ? AND customer_name = ?').get(req.vendor.id, customerName);
    
    if (!customer) {
      const id = crypto.randomUUID();
      db.prepare('INSERT INTO customer_ledger (id, vendor_id, customer_name, customer_mobile) VALUES (?, ?, ?, ?)')
        .run(id, req.vendor.id, customerName, customerMobile);
      customer = { id };
    }

    if (amount) {
      db.prepare('INSERT INTO ledger_entries (id, ledger_id, vendor_id, type, amount, description) VALUES (?, ?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), customer.id, req.vendor.id, type, amount, description);

      if (type === 'credit') {
        db.prepare('UPDATE customer_ledger SET total_due = total_due + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(amount, customer.id);
      } else {
        db.prepare('UPDATE customer_ledger SET total_paid = total_paid + ?, total_due = MAX(0, total_due - ?), updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(amount, amount, customer.id);
      }
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update ledger' });
  }
});

router.get('/ledger/:id/entries', authMiddleware, (req, res) => {
  const db = getDb();
  const entries = db.prepare('SELECT * FROM ledger_entries WHERE ledger_id = ? AND vendor_id = ? ORDER BY created_at DESC').all(req.params.id, req.vendor.id);
  res.json({ entries });
});

// Business Notes
router.get('/notes', authMiddleware, (req, res) => {
  const db = getDb();
  const notes = db.prepare('SELECT * FROM business_notes WHERE vendor_id = ? ORDER BY is_pinned DESC, updated_at DESC').all(req.vendor.id);
  res.json({ notes });
});

router.post('/notes', authMiddleware, (req, res) => {
  try {
    const { title, content, color } = req.body;
    const db = getDb();
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO business_notes (id, vendor_id, title, content, color) VALUES (?, ?, ?, ?, ?)')
      .run(id, req.vendor.id, title, content, color || '#ffffff');
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create note' });
  }
});

router.put('/notes/:id', authMiddleware, (req, res) => {
  try {
    const { title, content, color, isPinned } = req.body;
    const db = getDb();
    db.prepare(`
      UPDATE business_notes SET title = COALESCE(?, title), content = COALESCE(?, content), 
      color = COALESCE(?, color), is_pinned = COALESCE(?, is_pinned), updated_at = CURRENT_TIMESTAMP 
      WHERE id = ? AND vendor_id = ?
    `).run(title, content, color, isPinned, req.params.id, req.vendor.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update note' });
  }
});

router.delete('/notes/:id', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM business_notes WHERE id = ? AND vendor_id = ?').run(req.params.id, req.vendor.id);
  res.json({ success: true });
});

// Bill Payments
const ALLOWED_BILL_TYPES = ['mobile', 'electricity', 'gas', 'water', 'dth', 'fastag', 'insurance', 'subscription'];

router.post('/pay-bill', authMiddleware, (req, res) => {
  try {
    const { type, provider, accountNumber, amount } = req.body;
    const normalizedType = String(type || '').toLowerCase().replace(' recharge', '').trim();
    if (!ALLOWED_BILL_TYPES.includes(normalizedType) || !amount || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Valid bill type and amount required' });
    }

    const db = getDb();
    const txId = crypto.randomUUID();
    
    db.prepare(`
      INSERT INTO transactions (id, vendor_id, type, amount, description, payment_method, status)
      VALUES (?, ?, 'bill_payment', ?, ?, 'upi', 'completed')
    `).run(txId, req.vendor.id, Number(amount), `${normalizedType} bill payment - ${provider || ''}`);

    db.prepare(`
      INSERT INTO bill_payments (id, vendor_id, type, provider, account_number, amount, transaction_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), req.vendor.id, normalizedType, provider, accountNumber, Number(amount), txId);

    res.json({ success: true, transactionId: txId, message: 'Bill payment successful (sandbox mode)' });
  } catch (err) {
    res.status(500).json({ error: 'Bill payment failed' });
  }
});

router.get('/bill-history', authMiddleware, (req, res) => {
  const db = getDb();
  const bills = db.prepare('SELECT * FROM bill_payments WHERE vendor_id = ? ORDER BY created_at DESC').all(req.vendor.id);
  res.json({ bills });
});

// Cash flow analytics
router.get('/analytics', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const vendorId = req.vendor.id;

    // Monthly income/expense for last 6 months
    const monthlyData = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString();
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      const income = db.prepare(
        `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE vendor_id = ? AND type = 'credit' AND created_at >= ? AND created_at <= ?`
      ).get(vendorId, monthStart, monthEnd);

      const expenses = db.prepare(
        `SELECT COALESCE(SUM(amount), 0) as total FROM expenses WHERE vendor_id = ? AND date >= ? AND date <= ?`
      ).get(vendorId, monthStart.split('T')[0], monthEnd.split('T')[0]);

      monthlyData.push({
        month: monthNames[d.getMonth()],
        income: income.total,
        expenses: expenses.total,
        profit: income.total - expenses.total,
      });
    }

    // Category-wise income
    const categoryIncome = db.prepare(
      `SELECT category, SUM(amount) as total FROM transactions WHERE vendor_id = ? AND type = 'credit' AND created_at >= datetime('now', '-30 days') GROUP BY category`
    ).all(vendorId);

    res.json({ monthlyData, categoryIncome });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

// Bank accounts
router.get('/bank-accounts', authMiddleware, (req, res) => {
  const db = getDb();
  const accounts = db.prepare('SELECT id, vendor_id, bank_name, account_last4, ifsc_code, is_primary, is_verified, created_at FROM bank_accounts WHERE vendor_id = ?').all(req.vendor.id);
  res.json({ accounts });
});

router.post('/bank-accounts', authMiddleware, (req, res) => {
  try {
    const { bankName, accountLast4, ifscCode } = req.body;
    if (!bankName) return res.status(400).json({ error: 'Bank name required' });

    const db = getDb();
    const id = crypto.randomUUID();
    const isFirst = !db.prepare('SELECT id FROM bank_accounts WHERE vendor_id = ? LIMIT 1').get(req.vendor.id);
    
    db.prepare(`
      INSERT INTO bank_accounts (id, vendor_id, bank_name, account_last4, ifsc_code, is_primary, is_verified, token_ref)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, req.vendor.id, bankName, accountLast4, ifscCode, isFirst ? 1 : 0, 'tok_' + crypto.randomUUID().slice(0, 8));

    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: 'Failed to add bank account' });
  }
});

module.exports = router;
