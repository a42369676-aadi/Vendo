const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb } = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Get offers
router.get('/offers', authMiddleware, (req, res) => {
  const db = getDb();
  const offers = db.prepare(`SELECT * FROM offers WHERE is_active = 1 AND (valid_until IS NULL OR datetime(valid_until) > datetime('now')) ORDER BY created_at DESC`).all();
  res.json({ offers });
});

// Get rewards
router.get('/rewards', authMiddleware, (req, res) => {
  const db = getDb();
  const rewards = db.prepare('SELECT * FROM vendor_rewards WHERE vendor_id = ?').get(req.vendor.id);
  res.json({ rewards: rewards || { points: 0, lifetimePoints: 0, cashbackEarned: 0, tier: 'bronze' } });
});

// Get referrals
router.get('/referrals', authMiddleware, (req, res) => {
  const db = getDb();
  const referrals = db.prepare('SELECT * FROM referrals WHERE referrer_id = ? ORDER BY created_at DESC').all(req.vendor.id);
  const totalEarned = db.prepare(`SELECT COALESCE(SUM(reward_amount), 0) as total FROM referrals WHERE referrer_id = ? AND status = 'rewarded'`).get(req.vendor.id);
  res.json({ referrals, totalEarned: totalEarned.total });
});

// Create referral
router.post('/referrals', authMiddleware, (req, res) => {
  try {
    const { mobile } = req.body;
    if (!mobile) return res.status(400).json({ error: 'Mobile number required' });

    const db = getDb();
    const existing = db.prepare('SELECT id FROM referrals WHERE referrer_id = ? AND referred_mobile = ?').get(req.vendor.id, mobile);
    if (existing) return res.status(400).json({ error: 'Already referred this number' });

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO referrals (id, referrer_id, referred_mobile) VALUES (?, ?, ?)').run(id, req.vendor.id, mobile);
    res.json({ success: true, id, referralCode: `VENDO-${req.vendor.vendor_id}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create referral' });
  }
});

module.exports = router;
