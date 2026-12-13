const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get notifications
router.get('/', authMiddleware, (req, res) => {
  const db = getDb();
  const { unreadOnly } = req.query;
  let query = 'SELECT * FROM notifications WHERE vendor_id = ?';
  if (unreadOnly === 'true') query += ' AND is_read = 0';
  query += ' ORDER BY created_at DESC LIMIT 50';
  
  const notifications = db.prepare(query).all(req.vendor.id);
  const unreadCount = db.prepare('SELECT COUNT(*) as count FROM notifications WHERE vendor_id = ? AND is_read = 0').get(req.vendor.id);
  
  res.json({ notifications, unreadCount: unreadCount.count });
});

// Mark as read
router.put('/:id/read', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND vendor_id = ?').run(req.params.id, req.vendor.id);
  res.json({ success: true });
});

// Mark all as read
router.put('/read-all', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE vendor_id = ?').run(req.vendor.id);
  res.json({ success: true });
});

// Get notification preferences
router.get('/preferences', authMiddleware, (req, res) => {
  const db = getDb();
  let prefs = db.prepare('SELECT * FROM notification_preferences WHERE vendor_id = ?').get(req.vendor.id);
  if (!prefs) {
    db.prepare('INSERT INTO notification_preferences (vendor_id) VALUES (?)').run(req.vendor.id);
    prefs = db.prepare('SELECT * FROM notification_preferences WHERE vendor_id = ?').get(req.vendor.id);
  }
  res.json({ preferences: prefs });
});

// Update preferences
router.put('/preferences', authMiddleware, (req, res) => {
  try {
    const { paymentAlerts, loanReminders, cardAlerts, securityAlerts, offerAlerts, soundEnabled } = req.body;
    const db = getDb();
    db.prepare(`
      UPDATE notification_preferences SET 
        payment_alerts = COALESCE(?, payment_alerts),
        loan_reminders = COALESCE(?, loan_reminders),
        card_alerts = COALESCE(?, card_alerts),
        security_alerts = COALESCE(?, security_alerts),
        offer_alerts = COALESCE(?, offer_alerts),
        sound_enabled = COALESCE(?, sound_enabled)
      WHERE vendor_id = ?
    `).run(
      paymentAlerts !== undefined ? (paymentAlerts ? 1 : 0) : null,
      loanReminders !== undefined ? (loanReminders ? 1 : 0) : null,
      cardAlerts !== undefined ? (cardAlerts ? 1 : 0) : null,
      securityAlerts !== undefined ? (securityAlerts ? 1 : 0) : null,
      offerAlerts !== undefined ? (offerAlerts ? 1 : 0) : null,
      soundEnabled !== undefined ? (soundEnabled ? 1 : 0) : null,
      req.vendor.id
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

module.exports = router;
