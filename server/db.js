const Database = require('better-sqlite3');
const path = require('path');
const crypto = require('crypto');

const DB_PATH = path.join(__dirname, '..', 'vendo.db');

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initializeDatabase();
  }
  return db;
}

function initializeDatabase() {
  db.exec(`
    -- Vendors (users)
    CREATE TABLE IF NOT EXISTS vendors (
      id TEXT PRIMARY KEY,
      mobile TEXT UNIQUE NOT NULL,
      pin_hash TEXT,
      full_name TEXT,
      business_name TEXT,
      business_category TEXT,
      business_location TEXT,
      business_duration TEXT,
      pan_number TEXT,
      aadhaar_verified INTEGER DEFAULT 0,
      kyc_status TEXT DEFAULT 'pending' CHECK(kyc_status IN ('pending','submitted','verified','rejected')),
      selfie_verified INTEGER DEFAULT 0,
      vendor_id TEXT UNIQUE,
      verification_status TEXT DEFAULT 'unverified' CHECK(verification_status IN ('unverified','basic','verified','premium')),
      trust_score INTEGER DEFAULT 300,
      language TEXT DEFAULT 'en',
      profile_photo TEXT,
      upi_id TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- OTP verification
    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mobile TEXT NOT NULL,
      code TEXT NOT NULL,
      purpose TEXT DEFAULT 'login',
      attempts INTEGER DEFAULT 0,
      verified INTEGER DEFAULT 0,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Sessions
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      device_info TEXT,
      ip_address TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      expires_at DATETIME NOT NULL
    );

    -- Devices
    CREATE TABLE IF NOT EXISTS vendor_devices (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      device_name TEXT,
      device_type TEXT,
      device_id TEXT,
      is_trusted INTEGER DEFAULT 0,
      last_active DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Bank Accounts (tokenized references only)
    CREATE TABLE IF NOT EXISTS bank_accounts (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      bank_name TEXT NOT NULL,
      account_last4 TEXT,
      ifsc_code TEXT,
      is_primary INTEGER DEFAULT 0,
      is_verified INTEGER DEFAULT 0,
      token_ref TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Transactions
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('credit','debit','refund','settlement','loan_disburse','loan_repay','card_payment','bill_payment','transfer')),
      amount REAL NOT NULL,
      currency TEXT DEFAULT 'INR',
      description TEXT,
      category TEXT,
      sender_name TEXT,
      sender_upi TEXT,
      receiver_name TEXT,
      receiver_upi TEXT,
      payment_method TEXT,
      reference_id TEXT,
      status TEXT DEFAULT 'completed' CHECK(status IN ('pending','processing','completed','failed','refunded')),
      metadata TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- QR Payment Records
    CREATE TABLE IF NOT EXISTS qr_payments (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      qr_type TEXT DEFAULT 'static' CHECK(qr_type IN ('static','dynamic')),
      amount REAL,
      transaction_id TEXT REFERENCES transactions(id),
      payer_name TEXT,
      payer_upi TEXT,
      status TEXT DEFAULT 'active',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Settlements
    CREATE TABLE IF NOT EXISTS settlements (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      bank_account_id TEXT REFERENCES bank_accounts(id),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
      settlement_date DATETIME,
      utr_number TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Credit Limits
    CREATE TABLE IF NOT EXISTS credit_limits (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      max_limit REAL DEFAULT 5000,
      available_limit REAL DEFAULT 5000,
      tier TEXT DEFAULT 'starter' CHECK(tier IN ('starter','basic','standard','premium')),
      last_reviewed DATETIME DEFAULT CURRENT_TIMESTAMP,
      next_review DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Loan Applications
    CREATE TABLE IF NOT EXISTS loan_applications (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      tenure_days INTEGER NOT NULL,
      interest_rate REAL NOT NULL,
      processing_fee REAL DEFAULT 0,
      total_repayable REAL NOT NULL,
      emi_amount REAL,
      daily_repayment REAL,
      purpose TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','reviewing','approved','disbursed','rejected','cancelled')),
      rejection_reason TEXT,
      approved_at DATETIME,
      disbursed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Loan Records (active/completed loans)
    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      application_id TEXT REFERENCES loan_applications(id),
      principal REAL NOT NULL,
      interest_rate REAL NOT NULL,
      total_repayable REAL NOT NULL,
      amount_paid REAL DEFAULT 0,
      remaining REAL NOT NULL,
      tenure_days INTEGER NOT NULL,
      daily_repayment REAL,
      emi_amount REAL,
      status TEXT DEFAULT 'active' CHECK(status IN ('active','completed','defaulted','foreclosed')),
      next_payment_date DATETIME,
      disbursed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Loan Repayments
    CREATE TABLE IF NOT EXISTS loan_repayments (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL REFERENCES loans(id),
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      type TEXT DEFAULT 'emi' CHECK(type IN ('emi','daily','early','foreclosure')),
      transaction_id TEXT REFERENCES transactions(id),
      status TEXT DEFAULT 'completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Credit Cards
    CREATE TABLE IF NOT EXISTS credit_cards (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      card_type TEXT DEFAULT 'virtual' CHECK(card_type IN ('virtual','physical')),
      card_number_last4 TEXT,
      card_network TEXT DEFAULT 'RuPay',
      spending_limit REAL DEFAULT 5000,
      available_limit REAL DEFAULT 5000,
      used_amount REAL DEFAULT 0,
      expiry_month INTEGER,
      expiry_year INTEGER,
      is_active INTEGER DEFAULT 1,
      is_frozen INTEGER DEFAULT 0,
      online_enabled INTEGER DEFAULT 1,
      contactless_enabled INTEGER DEFAULT 1,
      pin_set INTEGER DEFAULT 0,
      billing_cycle_day INTEGER DEFAULT 1,
      status TEXT DEFAULT 'active' CHECK(status IN ('pending','active','blocked','expired','replaced')),
      physical_card_status TEXT CHECK(physical_card_status IN ('not_ordered','ordered','shipped','delivered','activated')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Card Transactions
    CREATE TABLE IF NOT EXISTS card_transactions (
      id TEXT PRIMARY KEY,
      card_id TEXT NOT NULL REFERENCES credit_cards(id),
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      merchant_name TEXT,
      category TEXT,
      type TEXT DEFAULT 'purchase' CHECK(type IN ('purchase','refund','payment','reversal')),
      status TEXT DEFAULT 'completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('payment','loan','card','security','offer','system','reminder')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER DEFAULT 0,
      action_url TEXT,
      metadata TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Support Tickets
    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved','closed')),
      priority TEXT DEFAULT 'medium' CHECK(priority IN ('low','medium','high','urgent')),
      assigned_to TEXT,
      resolution TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Support Messages
    CREATE TABLE IF NOT EXISTS support_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
      sender TEXT DEFAULT 'vendor' CHECK(sender IN ('vendor','agent','system')),
      message TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Offers & Rewards
    CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT CHECK(type IN ('cashback','discount','reward','partner')),
      value REAL,
      value_type TEXT CHECK(value_type IN ('percentage','fixed')),
      min_amount REAL DEFAULT 0,
      max_discount REAL,
      valid_from DATETIME,
      valid_until DATETIME,
      is_active INTEGER DEFAULT 1,
      terms TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Vendor Rewards
    CREATE TABLE IF NOT EXISTS vendor_rewards (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      points INTEGER DEFAULT 0,
      lifetime_points INTEGER DEFAULT 0,
      cashback_earned REAL DEFAULT 0,
      tier TEXT DEFAULT 'bronze' CHECK(tier IN ('bronze','silver','gold','platinum')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Referrals
    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      referrer_id TEXT NOT NULL REFERENCES vendors(id),
      referred_mobile TEXT,
      referred_id TEXT REFERENCES vendors(id),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','registered','activated','rewarded')),
      reward_amount REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Expenses
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      date DATE DEFAULT CURRENT_DATE,
      receipt_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Inventory
    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT,
      quantity INTEGER DEFAULT 0,
      unit TEXT DEFAULT 'piece',
      cost_price REAL DEFAULT 0,
      selling_price REAL DEFAULT 0,
      min_stock INTEGER DEFAULT 5,
      supplier TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Customer Ledger
    CREATE TABLE IF NOT EXISTS customer_ledger (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL,
      customer_mobile TEXT,
      total_due REAL DEFAULT 0,
      total_paid REAL DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Ledger Entries
    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      ledger_id TEXT NOT NULL REFERENCES customer_ledger(id) ON DELETE CASCADE,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      type TEXT CHECK(type IN ('credit','payment')),
      amount REAL NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Bill Payments
    CREATE TABLE IF NOT EXISTS bill_payments (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      type TEXT NOT NULL CHECK(type IN ('mobile','electricity','gas','water','dth','fastag','insurance','subscription')),
      provider TEXT,
      account_number TEXT,
      amount REAL NOT NULL,
      transaction_id TEXT REFERENCES transactions(id),
      status TEXT DEFAULT 'completed',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Consent Records
    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      consent_type TEXT NOT NULL,
      granted INTEGER DEFAULT 1,
      version TEXT,
      ip_address TEXT,
      granted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      revoked_at DATETIME
    );

    -- Security Events / Audit Log
    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      vendor_id TEXT REFERENCES vendors(id),
      event_type TEXT NOT NULL,
      description TEXT,
      ip_address TEXT,
      device_info TEXT,
      risk_level TEXT DEFAULT 'low' CHECK(risk_level IN ('low','medium','high','critical')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Business Notes
    CREATE TABLE IF NOT EXISTS business_notes (
      id TEXT PRIMARY KEY,
      vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
      title TEXT,
      content TEXT,
      color TEXT DEFAULT '#ffffff',
      is_pinned INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Notification Preferences
    CREATE TABLE IF NOT EXISTS notification_preferences (
      vendor_id TEXT PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
      payment_alerts INTEGER DEFAULT 1,
      loan_reminders INTEGER DEFAULT 1,
      card_alerts INTEGER DEFAULT 1,
      security_alerts INTEGER DEFAULT 1,
      offer_alerts INTEGER DEFAULT 1,
      sound_enabled INTEGER DEFAULT 1,
      sms_enabled INTEGER DEFAULT 1,
      email_enabled INTEGER DEFAULT 0
    );

    -- Create indexes for performance
    CREATE INDEX IF NOT EXISTS idx_transactions_vendor ON transactions(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(created_at);
    CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
    CREATE INDEX IF NOT EXISTS idx_loans_vendor ON loans(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_vendor ON notifications(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_card_transactions_card ON card_transactions(card_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_vendor ON expenses(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_vendor ON inventory(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_security_events_vendor ON security_events(vendor_id);
    CREATE INDEX IF NOT EXISTS idx_otp_mobile ON otp_codes(mobile);
    CREATE INDEX IF NOT EXISTS idx_sessions_vendor ON sessions(vendor_id);
  `);
}

function seedDemoData(vendorId) {
  const now = new Date();
  const today = now.toISOString().split('T')[0];

  // Seed transactions for the last 30 days
  const txTypes = ['credit', 'credit', 'credit', 'credit', 'debit'];
  const senderNames = ['Rahul Sharma', 'Priya Patel', 'Amit Kumar', 'Sunita Devi', 'Rajesh Gupta', 'Meera Singh', 'Suresh Yadav', 'Neha Joshi', 'Vikram Thakur', 'Pooja Verma'];
  const categories = ['food', 'grocery', 'general', 'retail', 'service'];

  const insertTx = db.prepare(`
    INSERT INTO transactions (id, vendor_id, type, amount, description, category, sender_name, sender_upi, payment_method, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'upi', 'completed', ?)
  `);

  for (let day = 0; day < 30; day++) {
    const date = new Date(now);
    date.setDate(date.getDate() - day);
    const numTx = Math.floor(Math.random() * 8) + 3;

    for (let i = 0; i < numTx; i++) {
      const type = txTypes[Math.floor(Math.random() * txTypes.length)];
      const amount = type === 'credit'
        ? Math.floor(Math.random() * 500) + 20
        : Math.floor(Math.random() * 200) + 10;
      const sender = senderNames[Math.floor(Math.random() * senderNames.length)];
      const cat = categories[Math.floor(Math.random() * categories.length)];
      const hour = Math.floor(Math.random() * 14) + 7;
      const min = Math.floor(Math.random() * 60);
      date.setHours(hour, min, 0, 0);

      insertTx.run(
        crypto.randomUUID(),
        vendorId,
        type,
        amount,
        type === 'credit' ? `Payment from ${sender}` : `Purchase - ${cat}`,
        cat,
        type === 'credit' ? sender : null,
        type === 'credit' ? `${sender.toLowerCase().replace(' ', '')}@upi` : null,
        date.toISOString()
      );
    }
  }

  // Seed credit limit
  db.prepare(`
    INSERT OR IGNORE INTO credit_limits (id, vendor_id, max_limit, available_limit, tier)
    VALUES (?, ?, 10000, 7500, 'basic')
  `).run(crypto.randomUUID(), vendorId);

  // Seed a loan
  const loanId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO loans (id, vendor_id, principal, interest_rate, total_repayable, amount_paid, remaining, tenure_days, daily_repayment, status, next_payment_date)
    VALUES (?, ?, 5000, 12, 5300, 2000, 3300, 90, 59, 'active', ?)
  `).run(loanId, vendorId, new Date(Date.now() + 86400000).toISOString());

  // Seed repayments
  for (let i = 0; i < 34; i++) {
    const repayDate = new Date(now);
    repayDate.setDate(repayDate.getDate() - (34 - i));
    db.prepare(`
      INSERT INTO loan_repayments (id, loan_id, vendor_id, amount, type, status, created_at)
      VALUES (?, ?, ?, 59, 'daily', 'completed', ?)
    `).run(crypto.randomUUID(), loanId, vendorId, repayDate.toISOString());
  }

  // Seed credit card
  db.prepare(`
    INSERT INTO credit_cards (id, vendor_id, card_type, card_number_last4, spending_limit, available_limit, used_amount, expiry_month, expiry_year, pin_set, status)
    VALUES (?, ?, 'virtual', '4532', 10000, 7850, 2150, 12, 2028, 1, 'active')
  `).run(crypto.randomUUID(), vendorId);

  // Seed rewards
  db.prepare(`
    INSERT OR IGNORE INTO vendor_rewards (id, vendor_id, points, lifetime_points, cashback_earned, tier)
    VALUES (?, ?, 2450, 5600, 342.50, 'silver')
  `).run(crypto.randomUUID(), vendorId);

  // Seed notifications
  const notifs = [
    { type: 'payment', title: 'Payment Received', message: '₹250 received from Rahul Sharma via UPI' },
    { type: 'loan', title: 'EMI Reminder', message: 'Your daily repayment of ₹59 is due tomorrow' },
    { type: 'offer', title: 'Cashback Offer!', message: 'Get 2% cashback on all UPI collections this week' },
    { type: 'card', title: 'Card Transaction', message: '₹450 spent at Flipkart using your Vendo Card' },
    { type: 'security', title: 'New Login', message: 'New login detected from Chrome on Windows' },
    { type: 'system', title: 'KYC Reminder', message: 'Complete your KYC to unlock higher credit limits' },
  ];
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, vendor_id, type, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  notifs.forEach((n, i) => {
    const nDate = new Date(now);
    nDate.setHours(nDate.getHours() - i * 3);
    insertNotif.run(crypto.randomUUID(), vendorId, n.type, n.title, n.message, i > 2 ? 1 : 0, nDate.toISOString());
  });

  // Seed expenses
  const expCats = ['Stock Purchase', 'Rent', 'Transport', 'Packaging', 'Electricity', 'Misc'];
  const insertExp = db.prepare(`
    INSERT INTO expenses (id, vendor_id, amount, category, description, date)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (let i = 0; i < 15; i++) {
    const eDate = new Date(now);
    eDate.setDate(eDate.getDate() - Math.floor(Math.random() * 30));
    const cat = expCats[Math.floor(Math.random() * expCats.length)];
    insertExp.run(crypto.randomUUID(), vendorId, Math.floor(Math.random() * 2000) + 100, cat, cat, eDate.toISOString().split('T')[0]);
  }

  // Seed inventory
  const items = [
    { name: 'Rice (25kg)', category: 'Grains', qty: 10, cp: 1200, sp: 1400, unit: 'bag' },
    { name: 'Cooking Oil (1L)', category: 'Oils', qty: 24, cp: 150, sp: 180, unit: 'bottle' },
    { name: 'Sugar (1kg)', category: 'Essentials', qty: 30, cp: 42, sp: 50, unit: 'kg' },
    { name: 'Chai Patti (250g)', category: 'Tea', qty: 15, cp: 80, sp: 100, unit: 'pack' },
    { name: 'Biscuit Packets', category: 'Snacks', qty: 50, cp: 8, sp: 10, unit: 'piece' },
    { name: 'Soap Bars', category: 'FMCG', qty: 36, cp: 25, sp: 35, unit: 'piece' },
  ];
  const insertItem = db.prepare(`
    INSERT INTO inventory (id, vendor_id, name, category, quantity, unit, cost_price, selling_price, min_stock)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5)
  `);
  items.forEach(item => {
    insertItem.run(crypto.randomUUID(), vendorId, item.name, item.category, item.qty, item.unit, item.cp, item.sp);
  });

  // Seed customer ledger
  const customers = [
    { name: 'Ramesh Ji', mobile: '9876543210', due: 450, paid: 1200 },
    { name: 'Sunita Aunty', mobile: '9876543211', due: 200, paid: 800 },
    { name: 'Pappu Bhai', mobile: '9876543212', due: 0, paid: 2500 },
  ];
  customers.forEach(c => {
    db.prepare(`
      INSERT INTO customer_ledger (id, vendor_id, customer_name, customer_mobile, total_due, total_paid)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), vendorId, c.name, c.mobile, c.due, c.paid);
  });

  // Seed offers (only once globally)
  const existingOffers = db.prepare('SELECT COUNT(*) as count FROM offers').get();
  if (existingOffers.count === 0) {
    const offers = [
      { title: '2% UPI Cashback', desc: 'Earn 2% cashback on all UPI collections above ₹100', type: 'cashback', value: 2, vtype: 'percentage' },
      { title: 'Zero Processing Fee', desc: 'Get your next loan with zero processing fee', type: 'discount', value: 100, vtype: 'percentage' },
      { title: 'Refer & Earn ₹200', desc: 'Refer a fellow vendor and earn ₹200 when they activate', type: 'reward', value: 200, vtype: 'fixed' },
      { title: 'JioMart 10% Off', desc: 'Get 10% off on JioMart wholesale orders', type: 'partner', value: 10, vtype: 'percentage' },
    ];
    const insertOffer = db.prepare(`
      INSERT OR IGNORE INTO offers (id, title, description, type, value, value_type, valid_until, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);
    const futureDate = new Date(now);
    futureDate.setMonth(futureDate.getMonth() + 1);
    offers.forEach(o => {
      insertOffer.run(crypto.randomUUID(), o.title, o.desc, o.type, o.value, o.vtype, futureDate.toISOString());
    });
  }

  // Seed notification preferences
  db.prepare(`
    INSERT OR IGNORE INTO notification_preferences (vendor_id) VALUES (?)
  `).run(vendorId);
}

module.exports = { getDb, seedDemoData };
