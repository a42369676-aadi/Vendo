const jwt = require('jsonwebtoken');
const { getDb } = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'vendo-dev-secret-key-2024';

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    
    // Verify session is still active
    const session = db.prepare(`SELECT * FROM sessions WHERE id = ? AND is_active = 1 AND datetime(expires_at) > datetime('now')`).get(decoded.sessionId);
    if (!session) {
      return res.status(401).json({ error: 'Session expired. Please login again.' });
    }

    const vendor = db.prepare('SELECT * FROM vendors WHERE id = ? AND is_active = 1').get(decoded.vendorId);
    if (!vendor) {
      return res.status(401).json({ error: 'Account not found or deactivated' });
    }

    req.vendor = vendor;
    req.sessionId = decoded.sessionId;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authMiddleware(req, res, next);
  }
  next();
}

module.exports = { authMiddleware, optionalAuth, JWT_SECRET };
