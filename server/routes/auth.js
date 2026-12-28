const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, seedDemoData } = require('../db');
const { authMiddleware, JWT_SECRET } = require('../middleware/auth');
const { loginLimiter, otpLimiter } = require('../middleware/rateLimiter');

// Generate OTP (simulated - in production use SMS provider)
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Send OTP
router.post('/send-otp', otpLimiter, (req, res) => {
  try {
    const { mobile, purpose = 'login' } = req.body;
    if (!mobile || !/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(400).json({ error: 'Valid 10-digit Indian mobile number required' });
    }

    const db = getDb();
    
    // Check for recent OTP
    const recent = db.prepare(
      `SELECT * FROM otp_codes WHERE mobile = ? AND purpose = ? AND created_at > datetime('now', '-1 minute')`
    ).get(mobile, purpose);
    
    if (recent) {
      return res.status(429).json({ error: 'Please wait before requesting another OTP' });
    }

    // In sandbox mode, OTP is always 123456 for testing
    const otp = process.env.NODE_ENV === 'production' ? generateOTP() : '123456';
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    db.prepare(
      'INSERT INTO otp_codes (mobile, code, purpose, expires_at) VALUES (?, ?, ?, ?)'
    ).run(mobile, otp, purpose, expiresAt);

    // Log security event
    db.prepare(
      'INSERT INTO security_events (id, event_type, description, ip_address) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), 'otp_sent', `OTP sent to ${mobile.slice(0,2)}****${mobile.slice(-2)}`, req.ip);

    // In dev mode, return OTP for easy testing
    const response = { success: true, message: 'OTP sent successfully' };
    if (process.env.NODE_ENV !== 'production') {
      response.otp = otp;
      response.note = 'Sandbox mode: Use OTP 123456 for testing';
    }
    
    res.json(response);
  } catch (err) {
    console.error('Send OTP error:', err.message);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
});

// Verify OTP & Login/Register
router.post('/verify-otp', loginLimiter, (req, res) => {
  try {
    const { mobile, otp, deviceInfo } = req.body;
    if (!mobile || !otp) {
      return res.status(400).json({ error: 'Mobile and OTP are required' });
    }

    const db = getDb();

    // Find valid OTP
    const otpRecord = db.prepare(
      `SELECT * FROM otp_codes WHERE mobile = ? AND code = ? AND verified = 0 AND attempts < 5 AND datetime(expires_at) > datetime('now') ORDER BY created_at DESC LIMIT 1`
    ).get(mobile, otp);

    if (!otpRecord) {
      // Increment attempt count
      db.prepare(
        `UPDATE otp_codes SET attempts = attempts + 1 WHERE mobile = ? AND verified = 0 AND datetime(expires_at) > datetime('now')`
      ).run(mobile);

      db.prepare(
        'INSERT INTO security_events (id, event_type, description, ip_address, risk_level) VALUES (?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), 'otp_failed', `Failed OTP verification for ${mobile}`, req.ip, 'medium');

      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }

    // Mark OTP as verified
    db.prepare('UPDATE otp_codes SET verified = 1 WHERE id = ?').run(otpRecord.id);

    // Check if vendor exists
    let vendor = db.prepare('SELECT * FROM vendors WHERE mobile = ?').get(mobile);
    let isNewUser = false;

    if (!vendor) {
      // Create new vendor
      isNewUser = true;
      const vendorId = crypto.randomUUID();
      const vendorCode = 'VND' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 5).toUpperCase();
      
      db.prepare(`
        INSERT INTO vendors (id, mobile, vendor_id, upi_id)
        VALUES (?, ?, ?, ?)
      `).run(vendorId, mobile, vendorCode, `${vendorCode.toLowerCase()}@vendo`);

      vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(vendorId);

      // Create initial credit limit
      db.prepare(
        `INSERT INTO credit_limits (id, vendor_id, max_limit, available_limit, tier) VALUES (?, ?, 5000, 5000, 'starter')`
      ).run(crypto.randomUUID(), vendorId);

      // Create notification preferences
      db.prepare(
        'INSERT INTO notification_preferences (vendor_id) VALUES (?)'
      ).run(vendorId);

      // Create rewards record
      db.prepare(
        'INSERT INTO vendor_rewards (id, vendor_id) VALUES (?, ?)'
      ).run(crypto.randomUUID(), vendorId);

      // Seed demo data for testing
      seedDemoData(vendorId);

      // Welcome notification
      db.prepare(
        'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), vendorId, 'system', 'Welcome to Vendo! 🎉', 'Start accepting digital payments and grow your business with Vendo.');
    }

    // Create session
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    
    db.prepare(
      'INSERT INTO sessions (id, vendor_id, device_info, ip_address, expires_at) VALUES (?, ?, ?, ?, ?)'
    ).run(sessionId, vendor.id, JSON.stringify(deviceInfo || {}), req.ip, expiresAt);

    // Register device
    if (deviceInfo) {
      const existingDevice = db.prepare(
        'SELECT * FROM vendor_devices WHERE vendor_id = ? AND device_id = ?'
      ).get(vendor.id, deviceInfo.deviceId || 'unknown');

      if (!existingDevice) {
        db.prepare(
          'INSERT INTO vendor_devices (id, vendor_id, device_name, device_type, device_id, is_trusted) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), vendor.id, deviceInfo.name || 'Unknown Device', deviceInfo.type || 'web', deviceInfo.deviceId || crypto.randomUUID(), 1);
      } else {
        db.prepare('UPDATE vendor_devices SET last_active = CURRENT_TIMESTAMP WHERE id = ?').run(existingDevice.id);
      }
    }

    // Log login event
    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description, ip_address, device_info) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), vendor.id, 'login_success', 'Successful login', req.ip, JSON.stringify(deviceInfo || {}));

    // Generate JWT
    const token = jwt.sign(
      { vendorId: vendor.id, sessionId, mobile: vendor.mobile },
      JWT_SECRET,
      { expiresIn: '30d' }
    );

    res.json({
      success: true,
      token,
      isNewUser,
      vendor: {
        id: vendor.id,
        mobile: vendor.mobile,
        fullName: vendor.full_name,
        businessName: vendor.business_name,
        vendorId: vendor.vendor_id,
        kycStatus: vendor.kyc_status,
        verificationStatus: vendor.verification_status,
        language: vendor.language,
        profilePhoto: vendor.profile_photo,
        upiId: vendor.upi_id,
      }
    });
  } catch (err) {
    console.error('Verify OTP error:', err.message);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// Set PIN
router.post('/set-pin', authMiddleware, (req, res) => {
  try {
    const { pin } = req.body;
    if (!pin || pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      return res.status(400).json({ error: 'PIN must be 4 digits' });
    }

    const db = getDb();
    const hashedPin = bcrypt.hashSync(pin, 10);
    db.prepare('UPDATE vendors SET pin_hash = ? WHERE id = ?').run(hashedPin, req.vendor.id);

    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'pin_set', 'Transaction PIN set/updated');

    res.json({ success: true, message: 'PIN set successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to set PIN' });
  }
});

// Verify PIN
router.post('/verify-pin', authMiddleware, (req, res) => {
  try {
    const { pin } = req.body;
    const db = getDb();
    const vendor = db.prepare('SELECT pin_hash FROM vendors WHERE id = ?').get(req.vendor.id);

    if (!vendor.pin_hash) {
      return res.status(400).json({ error: 'PIN not set' });
    }

    const isValid = bcrypt.compareSync(pin, vendor.pin_hash);
    if (!isValid) {
      db.prepare(
        'INSERT INTO security_events (id, vendor_id, event_type, description, risk_level) VALUES (?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), req.vendor.id, 'pin_failed', 'Failed PIN verification', 'medium');
      return res.status(400).json({ error: 'Invalid PIN' });
    }

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'PIN verification failed' });
  }
});

// Get current user
router.get('/me', authMiddleware, (req, res) => {
  const db = getDb();
  const vendor = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.vendor.id);
  const creditLimit = db.prepare('SELECT * FROM credit_limits WHERE vendor_id = ?').get(req.vendor.id);
  const rewards = db.prepare('SELECT * FROM vendor_rewards WHERE vendor_id = ?').get(req.vendor.id);

  res.json({
    vendor: {
      id: vendor.id,
      mobile: vendor.mobile,
      fullName: vendor.full_name,
      businessName: vendor.business_name,
      businessCategory: vendor.business_category,
      businessLocation: vendor.business_location,
      businessDuration: vendor.business_duration,
      vendorId: vendor.vendor_id,
      kycStatus: vendor.kyc_status,
      verificationStatus: vendor.verification_status,
      trustScore: vendor.trust_score,
      language: vendor.language,
      profilePhoto: vendor.profile_photo,
      upiId: vendor.upi_id,
      aadhaarVerified: !!vendor.aadhaar_verified,
      selfieVerified: !!vendor.selfie_verified,
      hasPan: !!vendor.pan_number,
      hasPin: !!vendor.pin_hash,
      createdAt: vendor.created_at,
    },
    creditLimit: creditLimit ? {
      maxLimit: creditLimit.max_limit,
      availableLimit: creditLimit.available_limit,
      tier: creditLimit.tier,
    } : null,
    rewards: rewards ? {
      points: rewards.points,
      lifetimePoints: rewards.lifetime_points,
      cashbackEarned: rewards.cashback_earned,
      tier: rewards.tier,
    } : null,
  });
});

// Update profile
router.put('/profile', authMiddleware, (req, res) => {
  try {
    const { fullName, businessName, businessCategory, businessLocation, businessDuration, language } = req.body;
    const db = getDb();

    db.prepare(`
      UPDATE vendors SET 
        full_name = COALESCE(?, full_name),
        business_name = COALESCE(?, business_name),
        business_category = COALESCE(?, business_category),
        business_location = COALESCE(?, business_location),
        business_duration = COALESCE(?, business_duration),
        language = COALESCE(?, language),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(fullName, businessName, businessCategory, businessLocation, businessDuration, language, req.vendor.id);

    // Check if profile is complete enough for basic verification
    const updated = db.prepare('SELECT * FROM vendors WHERE id = ?').get(req.vendor.id);
    if (updated.full_name && updated.business_name && updated.business_category && updated.verification_status === 'unverified') {
      db.prepare(`UPDATE vendors SET verification_status = 'basic' WHERE id = ?`).run(req.vendor.id);
    }

    res.json({ success: true, message: 'Profile updated successfully' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Submit KYC
router.post('/kyc/submit', authMiddleware, (req, res) => {
  try {
    const { panNumber } = req.body;
    const db = getDb();

    if (panNumber) {
      // Basic PAN format validation
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panNumber.toUpperCase())) {
        return res.status(400).json({ error: 'Invalid PAN format' });
      }
      db.prepare(`UPDATE vendors SET pan_number = ?, kyc_status = 'submitted' WHERE id = ?`).run(panNumber.toUpperCase(), req.vendor.id);
    }

    // Simulate KYC verification (auto-approve in sandbox)
    setTimeout(() => {
      const db2 = getDb();
      db2.prepare(`UPDATE vendors SET kyc_status = 'verified', verification_status = 'verified', trust_score = MIN(trust_score + 100, 900) WHERE id = ?`).run(req.vendor.id);
      db2.prepare(
        'INSERT INTO notifications (id, vendor_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
      ).run(crypto.randomUUID(), req.vendor.id, 'system', 'KYC Verified! ✅', 'Your identity has been verified. You now have access to enhanced features.');
    }, 3000);

    res.json({ success: true, message: 'KYC documents submitted for verification' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit KYC' });
  }
});

// Logout
router.post('/logout', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    db.prepare('UPDATE sessions SET is_active = 0 WHERE id = ?').run(req.sessionId);
    
    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'logout', 'User logged out');

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Logout failed' });
  }
});

// Logout from all devices
router.post('/logout-all', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    db.prepare('UPDATE sessions SET is_active = 0 WHERE vendor_id = ?').run(req.vendor.id);
    
    db.prepare(
      'INSERT INTO security_events (id, vendor_id, event_type, description) VALUES (?, ?, ?, ?)'
    ).run(crypto.randomUUID(), req.vendor.id, 'logout_all', 'Logged out from all devices');

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to logout from all devices' });
  }
});

// Get devices
router.get('/devices', authMiddleware, (req, res) => {
  const db = getDb();
  const devices = db.prepare('SELECT * FROM vendor_devices WHERE vendor_id = ? ORDER BY last_active DESC').all(req.vendor.id);
  res.json({ devices });
});

// Remove device
router.delete('/devices/:id', authMiddleware, (req, res) => {
  try {
    const db = getDb();
    db.prepare('DELETE FROM vendor_devices WHERE id = ? AND vendor_id = ?').run(req.params.id, req.vendor.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to remove device' });
  }
});

// Security events
router.get('/security-log', authMiddleware, (req, res) => {
  const db = getDb();
  const events = db.prepare(
    'SELECT * FROM security_events WHERE vendor_id = ? ORDER BY created_at DESC LIMIT 50'
  ).all(req.vendor.id);
  res.json({ events });
});

module.exports = router;
