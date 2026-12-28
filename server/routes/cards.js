const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get cards
router.get('/', authMiddleware, (req, res) => {
  const db = getDb();
  const cards = db.prepare('SELECT * FROM credit_cards WHERE vendor_id = ? ORDER BY created_at DESC').all(req.vendor.id);
  res.json({
    cards: cards.map(c => ({
      id: c.id,
      cardType: c.card_type,
      last4: c.card_number_last4,
      network: c.card_network,
      spendingLimit: c.spending_limit,
      availableLimit: c.available_limit,
      usedAmount: c.used_amount,
      expiryMonth: c.expiry_month,
      expiryYear: c.expiry_year,
      isActive: !!c.is_active,
      isFrozen: !!c.is_frozen,
      onlineEnabled: !!c.online_enabled,
      contactlessEnabled: !!c.contactless_enabled,
      pinSet: !!c.pin_set,
      status: c.status,
      physicalCardStatus: c.physical_card_status,
    }))
  });
});

// Generate virtual card
router.post('/generate', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const existing = db.prepare(`SELECT id FROM credit_cards WHERE vendor_id = ? AND card_type = 'virtual' AND status = 'active'`).get(req.vendor.id);
    if (existing) return res.status(400).json({ error: 'You already have an active virtual card' });

    const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(req.vendor.id);
    const limit = creditLimit ? Math.min(creditLimit.available_limit, 10000) : 5000;
    const last4 = Math.floor(1000 + Math.random() * 9000).toString();
    const now = new Date();
    
    const cardId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO credit_cards (id, vendor_id, card_type, card_number_last4, spending_limit, available_limit, expiry_month, expiry_year, status)
      VALUES (?, ?, 'virtual', ?, ?, ?, ?, ?, 'active')
    `).run(cardId, req.vendor.id, last4, limit, limit, now.getMonth() + 1, now.getFullYear() + 3);

    db.prepare(
      'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'card', 'Virtual Card Created! 💳', `Your Vendo virtual card ending in ${last4} is ready to use.`);

    res.json({ success: true, cardId, last4 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate card' });
  }
});

// Order physical card
router.post('/:id/order-physical', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const card = db.prepare('SELECT * FROM credit_cards WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const physicalCardId = crypto.randomUUID();
    const last4 = Math.floor(1000 + Math.random() * 9000).toString();
    
    db.prepare(`
      INSERT INTO credit_cards (id, vendor_id, card_type, card_number_last4, card_network, spending_limit, available_limit, expiry_month, expiry_year, status, physical_card_status)
      VALUES (?, ?, 'physical', ?, 'RuPay', ?, ?, ?, ?, 'pending', 'ordered')
    `).run(physicalCardId, req.vendor.id, last4, card.spending_limit, card.available_limit, card.expiry_month, card.expiry_year);

    db.prepare(
      'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'card', 'Physical Card Ordered 📦', 'Your physical card will be delivered in 7-10 business days.');

    res.json({ success: true, cardId: physicalCardId, estimatedDelivery: '7-10 business days' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to order physical card' });
  }
});

// Freeze/Unfreeze card
router.post('/:id/toggle-freeze', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const card = db.prepare('SELECT * FROM credit_cards WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const newState = card.is_frozen ? 0 : 1;
    db.prepare('UPDATE credit_cards SET is_frozen = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newState, req.params.id);

    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'card_freeze_toggle', `Card ${card.card_number_last4} ${newState ? 'frozen' : 'unfrozen'}`);

    res.json({ success: true, isFrozen: !!newState });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update card' });
  }
});

// Toggle online payments
router.post('/:id/toggle-online', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    const card = db.prepare('SELECT * FROM credit_cards WHERE id = ? AND vendor_id = ?').get(req.params.id, req.vendor.id);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const newState = card.online_enabled ? 0 : 1;
    db.prepare('UPDATE credit_cards SET online_enabled = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(newState, req.params.id);
    res.json({ success: true, onlineEnabled: !!newState });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update card' });
  }
});

// Card transactions
router.get('/:id/transactions', authMiddleware, (req, res) => {
  const db = getDb();
  const transactions = db.prepare(
    'SELECT * FROM card_transactions WHERE card_id = ? AND vendor_id = ? ORDER BY created_at DESC LIMIT 50'
  ).all(req.params.id, req.vendor.id);
  res.json({ transactions });
});

// Activate card
router.post('/:id/activate', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    db.prepare(`UPDATE credit_cards SET status = 'active', physical_card_status = 'activated', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND vendor_id = ?`)
      .run(req.params.id, req.vendor.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Activation failed' });
  }
});

// Request replacement
router.post('/:id/replace', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    db.prepare(`UPDATE credit_cards SET status = 'replaced', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND vendor_id = ?`)
      .run(req.params.id, req.vendor.id);
    
    // Create new card
    const last4 = Math.floor(1000 + Math.random() * 9000).toString();
    const now = new Date();
    db.prepare(`
      INSERT INTO credit_cards (id, vendor_id, card_type, card_number_last4, spending_limit, available_limit, expiry_month, expiry_year, status, physical_card_status)
      VALUES (?, ?, 'physical', ?, 10000, 10000, ?, ?, 'pending', 'ordered')
    `).run(crypto.randomUUID(), req.vendor.id, last4, now.getMonth() + 1, now.getFullYear() + 3);

    res.json({ success: true, message: 'Replacement card ordered' });
  } catch (err) {
    res.status(500).json({ error: 'Replacement failed' });
  }
});

module.exports = router;
