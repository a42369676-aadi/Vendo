import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { useApi, useNotifications } from '../hooks/useApi';
import { LoadingSpinner, ErrorState, EmptyState, Modal, Badge, Toggle } from '../components/common';

const money = (value = 0) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

function PageHeader({ title, subtitle }) {
  return <header className="mb-5"><h1 className="text-2xl font-bold text-gray-900">{title}</h1>{subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}</header>;
}

export function PaymentsPage() {
  const { vendor } = useAuth();
  const { data, loading, error, refetch } = useApi('/transactions');
  const [tab, setTab] = useState('receive');
  const [amount, setAmount] = useState('');
  const [receiver, setReceiver] = useState('');
  const [busy, setBusy] = useState(false);

  const createTransaction = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) return toast.error('Enter a valid amount');
    setBusy(true);
    try {
      await api.post('/transactions', {
        type: tab === 'receive' ? 'credit' : 'debit',
        amount: Number(amount),
        description: tab === 'receive' ? 'Payment received via UPI' : `Payment to ${receiver}`,
        receiverName: tab === 'send' ? receiver : vendor?.businessName,
        paymentMethod: 'upi',
      });
      toast.success(tab === 'receive' ? 'Payment simulated successfully' : 'Payment sent successfully');
      setAmount('');
      setReceiver('');
      refetch();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="page-container">
      <PageHeader title="Payments" subtitle="Receive, send and review payments" />
      <div className="flex bg-white rounded-xl p-1 border border-gray-100 mb-4">
        {['receive', 'send'].map(t => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 py-2.5 rounded-lg text-sm font-semibold capitalize ${tab === t ? 'bg-primary-500 text-white' : 'text-gray-500'}`}>{t}</button>
        ))}
      </div>
      {tab === 'receive' ? (
        <div className="card text-center mb-5">
          <div className="mx-auto w-44 h-44 bg-gray-900 rounded-2xl p-4 mb-4 flex items-center justify-center">
            <div className="w-28 h-28 bg-white rounded-lg grid grid-cols-4 gap-1 p-2">
              {Array.from({ length: 16 }).map((_, i) => <span key={i} className={i % 3 === 0 || i > 11 ? 'bg-gray-900' : 'bg-white'} />)}
            </div>
          </div>
          <p className="text-sm text-gray-500">UPI ID</p>
          <p className="font-bold text-gray-800">{vendor?.upiId || `${vendor?.mobile || 'vendor'}@vendo`}</p>
        </div>
      ) : (
        <form onSubmit={createTransaction} className="card mb-5 space-y-3">
          <input value={receiver} onChange={e => setReceiver(e.target.value)} placeholder="Receiver name or UPI ID" className="input-field" />
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Amount" type="tel" className="input-field" />
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Processing...' : `Send ${amount ? money(amount) : 'Payment'}`}</button>
        </form>
      )}
      {tab === 'receive' && (
        <form onSubmit={createTransaction} className="card mb-5 flex gap-2">
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Test received amount" type="tel" className="input-field" />
          <button disabled={busy} className="btn-primary px-4">{busy ? '...' : 'Add'}</button>
        </form>
      )}
      <div className="card">
        <h2 className="section-title">Transaction History</h2>
        {loading ? <LoadingSpinner /> : error ? <ErrorState message={error} onRetry={refetch} /> : (
          (data?.transactions || []).length ? data.transactions.map(tx => (
            <div key={tx.id} className="flex justify-between items-center py-3 border-b last:border-0 border-gray-100">
              <div><p className="text-sm font-medium">{tx.description || 'Transaction'}</p><p className="text-xs text-gray-400">{new Date(tx.createdAt).toLocaleString('en-IN')}</p></div>
              <div className="text-right"><p className={`font-bold ${tx.type === 'credit' ? 'text-green-600' : 'text-red-500'}`}>{tx.type === 'credit' ? '+' : '-'}{money(tx.amount)}</p><p className="text-[10px] text-gray-400 capitalize">{tx.status}</p></div>
            </div>
          )) : <EmptyState title="No transactions" message="Your payment activity will appear here" />
        )}
      </div>
    </div>
  );
}

export function CreditPage() {
  const { data, loading, error, refetch } = useApi('/credit/info');
  const [amount, setAmount] = useState('5000');
  const [tenure, setTenure] = useState('90');
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    setBusy(true);
    try {
      await api.post('/credit/apply', { amount: Number(amount), tenureDays: Number(tenure), purpose: 'Business working capital' });
      toast.success('Application submitted');
      refetch();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const repay = async () => {
    if (!data?.activeLoan) return;
    setBusy(true);
    try {
      await api.post('/credit/repay', { loanId: data.activeLoan.id, amount: data.activeLoan.dailyRepayment, type: 'daily' });
      toast.success('Repayment successful');
      refetch();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  if (loading) return <div className="py-24"><LoadingSpinner /></div>;
  if (error) return <div className="page-container"><ErrorState message={error} onRetry={refetch} /></div>;
  return (
    <div className="page-container">
      <PageHeader title="Credit & Loans" subtitle="Manage business credit and repayments" />
      <section className="gradient-card text-white rounded-2xl p-5 mb-5">
        <p className="text-sm text-white/75">Available Credit</p><p className="text-3xl font-bold">{money(data?.creditLimit?.availableLimit)}</p>
        <div className="mt-4 h-2 bg-white/20 rounded-full"><div className="h-2 bg-white rounded-full" style={{ width: `${Math.max(5, ((data?.creditLimit?.availableLimit || 0) / (data?.creditLimit?.maxLimit || 1)) * 100)}%` }} /></div>
      </section>
      {data?.activeLoan ? (
        <div className="card mb-5">
          <div className="flex justify-between"><h2 className="section-title">Active Loan</h2><Badge variant="success">Active</Badge></div>
          <p className="text-2xl font-bold">{money(data.activeLoan.remaining)} <span className="text-sm text-gray-400 font-normal">remaining</span></p>
          <p className="text-sm text-gray-500 mt-2">Next payment: {money(data.activeLoan.dailyRepayment)}</p>
          <button onClick={repay} disabled={busy} className="btn-primary w-full mt-4">{busy ? 'Processing...' : 'Make Repayment'}</button>
        </div>
      ) : (
        <div className="card mb-5">
          <h2 className="section-title">Apply for a Loan</h2>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div><label className="text-xs text-gray-500">Amount</label><input type="tel" value={amount} onChange={e => setAmount(e.target.value)} className="input-field mt-1" /></div>
            <div><label className="text-xs text-gray-500">Tenure (days)</label><select value={tenure} onChange={e => setTenure(e.target.value)} className="input-field mt-1"><option value="30">30</option><option value="90">90</option><option value="180">180</option><option value="365">365</option></select></div>
          </div>
          <button onClick={apply} disabled={busy || !data?.eligibility?.isEligible} className="btn-primary w-full">{busy ? 'Submitting...' : 'Submit Application'}</button>
          {!data?.eligibility?.isEligible && <p className="text-xs text-amber-600 mt-2">{data?.eligibility?.reason}</p>}
        </div>
      )}
      <div className="card">
        <h2 className="section-title">Loan History</h2>
        {data?.loanHistory?.length ? data.loanHistory.map(loan => <div key={loan.id} className="flex justify-between py-3 border-b last:border-0"><div><p className="text-sm font-semibold">{money(loan.principal)}</p><p className="text-xs text-gray-400 capitalize">{loan.status}</p></div><Badge variant={loan.status === 'completed' ? 'success' : 'warning'}>{money(loan.amountPaid)} paid</Badge></div>) : <EmptyState title="No loan history" message="Approved loans will appear here" />}
      </div>
    </div>
  );
}

export function CardsPage() {
  const { data, loading, error, refetch } = useApi('/cards');
  const generate = async () => { try { await api.post('/cards/generate'); toast.success('Virtual card created'); refetch(); } catch (err) { toast.error(err.message); } };
  const toggleFreeze = async (card) => { try { await api.post(`/cards/${card.id}/toggle-freeze`); toast.success(card.isFrozen ? 'Card unfrozen' : 'Card frozen'); refetch(); } catch (err) { toast.error(err.message); } };
  if (loading) return <div className="py-24"><LoadingSpinner /></div>;
  if (error) return <div className="page-container"><ErrorState message={error} onRetry={refetch} /></div>;
  return (
    <div className="page-container">
      <PageHeader title="My Cards" subtitle="Virtual and physical cards" />
      {data?.cards?.length ? data.cards.map(card => (
        <div key={card.id} className="mb-4">
          <div className="gradient-card text-white rounded-2xl p-5 shadow-lg">
            <div className="flex justify-between"><p className="font-bold">VENDO</p><p>{card.network || 'RuPay'}</p></div>
            <p className="text-xl tracking-[0.2em] my-8">•••• •••• •••• {card.last4}</p>
            <div className="flex justify-between text-sm"><span>{card.cardType} card</span><span>EXP {card.expiryMonth}/{card.expiryYear}</span></div>
          </div>
          <div className="card mt-2 flex justify-between items-center">
            <div><p className="text-xs text-gray-500">Available</p><p className="font-bold">{money(card.availableLimit)}</p></div>
            <button onClick={() => toggleFreeze(card)} className={card.isFrozen ? 'btn-outline text-sm py-2 px-4' : 'btn-danger text-sm py-2 px-4'}>{card.isFrozen ? 'Unfreeze' : 'Freeze Card'}</button>
          </div>
        </div>
      )) : <EmptyState icon="💳" title="No cards yet" message="Generate a virtual card for secure online payments" />}
      <button onClick={generate} className="btn-primary w-full">+ Generate Virtual Card</button>
    </div>
  );
}

export function ToolsPage() {
  const [tab, setTab] = useState('expenses');
  const expenses = useApi('/business/expenses');
  const inventory = useApi('/business/inventory');
  const ledger = useApi('/business/ledger');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  const addExpense = async (e) => { e.preventDefault(); try { await api.post('/business/expenses', { amount: Number(amount), category: 'other', description, date: new Date().toISOString().slice(0, 10) }); toast.success('Expense added'); setAmount(''); setDescription(''); expenses.refetch(); } catch (err) { toast.error(err.message); } };
  const tabs = ['expenses', 'inventory', 'ledger'];
  return (
    <div className="page-container">
      <PageHeader title="Business Tools" subtitle="Expenses, stock and customer ledger" />
      <div className="flex overflow-x-auto gap-2 mb-4">{tabs.map(t => <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full text-sm capitalize ${tab === t ? 'bg-primary-500 text-white' : 'bg-white border'}`}>{t}</button>)}</div>
      {tab === 'expenses' && <>
        <form onSubmit={addExpense} className="card mb-4 space-y-2"><input value={description} onChange={e => setDescription(e.target.value)} className="input-field" placeholder="Expense description" /><input value={amount} onChange={e => setAmount(e.target.value)} className="input-field" placeholder="Amount" type="number" /><button className="btn-primary w-full">Add Expense</button></form>
        {expenses.loading ? <LoadingSpinner /> : expenses.data?.expenses?.map(item => <div key={item.id} className="card mb-2 flex justify-between"><div><p className="text-sm font-medium">{item.description}</p><p className="text-xs text-gray-400">{item.date}</p></div><p className="font-bold text-red-500">{money(item.amount)}</p></div>)}
      </>}
      {tab === 'inventory' && (inventory.loading ? <LoadingSpinner /> : inventory.data?.items?.length ? inventory.data.items.map(item => <div key={item.id} className="card mb-2 flex justify-between"><div><p className="font-medium">{item.name}</p><p className="text-xs text-gray-400">{item.category}</p></div><Badge variant={item.quantity <= item.min_stock ? 'danger' : 'success'}>{item.quantity} {item.unit}</Badge></div>) : <EmptyState title="Inventory empty" message="Add products from the API or future inventory workflow" />)}
      {tab === 'ledger' && (ledger.loading ? <LoadingSpinner /> : ledger.data?.customers?.length ? ledger.data.customers.map(item => <div key={item.id} className="card mb-2 flex justify-between"><div><p className="font-medium">{item.customer_name}</p><p className="text-xs text-gray-400">{item.customer_mobile}</p></div><p className="font-bold text-red-500">{money(item.total_due)}</p></div>) : <EmptyState title="Ledger empty" message="Customer balances will appear here" />)}
    </div>
  );
}

export function BillsPage() {
  const history = useApi('/business/bill-history');
  const [type, setType] = useState('Electricity');
  const [provider, setProvider] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const billTypes = ['Electricity', 'Mobile Recharge', 'Gas', 'Water', 'DTH', 'FASTag', 'Insurance', 'Subscription'];

  const pay = async (e) => {
    e.preventEvent?.();
    e.preventDefault();
    if (!amount || !accountNumber) return toast.error('Enter account number and amount');
    setBusy(true);
    try {
      await api.post('/business/pay-bill', { type, provider, accountNumber, amount: Number(amount) });
      toast.success('Bill payment completed in sandbox');
      setAmount(''); setAccountNumber('');
      history.refetch();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="page-container">
      <PageHeader title="Bill Payments" subtitle="Utilities and recurring payments" />
      <div className="grid grid-cols-4 gap-2 mb-5">
        {billTypes.map((item, i) => (
          <button key={item} onClick={() => setType(item)} className={`card py-3 text-center ${type === item ? 'ring-2 ring-primary-500 bg-primary-50' : ''}`}>
            <span className="text-xl block mb-1">{['⚡','📱','🔥','💧','📺','🛣️','🛡️','🔁'][i]}</span>
            <span className="text-[10px] font-medium leading-tight block">{item}</span>
          </button>
        ))}
      </div>
      <form onSubmit={pay} className="card space-y-3 mb-5">
        <input value={provider} onChange={e => setProvider(e.target.value)} className="input-field" placeholder="Provider / operator" />
        <input value={accountNumber} onChange={e => setAccountNumber(e.target.value)} className="input-field" placeholder="Consumer / account number" />
        <input value={amount} onChange={e => setAmount(e.target.value)} className="input-field" placeholder="Amount" type="number" />
        <button disabled={busy} className="btn-primary w-full">{busy ? 'Processing...' : `Pay ${amount ? money(amount) : ''}`}</button>
      </form>
      <div className="card">
        <h2 className="section-title">Payment History</h2>
        {history.loading ? <LoadingSpinner /> : history.data?.bills?.length ? history.data.bills.map(bill => (
          <div key={bill.id} className="py-3 border-b last:border-0 flex justify-between">
            <div><p className="text-sm font-medium">{bill.type}</p><p className="text-xs text-gray-400">{bill.provider}</p></div>
            <div className="text-right"><p className="font-bold text-red-500">{money(bill.amount)}</p><Badge variant="success">{bill.status || 'completed'}</Badge></div>
          </div>
        )) : <EmptyState title="No bill payments" message="Completed utility payments appear here" />}
      </div>
    </div>
  );
}

export function RewardsPage() {
  const rewards = useApi('/rewards/rewards');
  const offers = useApi('/rewards/offers');
  const referrals = useApi('/rewards/referrals');
  const [mobile, setMobile] = useState('');
  const refer = async (e) => {
    e.preventEvent?.();
    e.preventDefault();
    if (mobile.length !== 10) return toast.error('Enter a valid 10-digit mobile number');
    try {
      await api.post('/rewards/referrals', { mobile });
      toast.success('Referral created');
      setMobile('');
      referrals.refetch();
    } catch (err) { toast.error(err.message); }
  };
  return (
    <div className="page-container">
      <PageHeader title="Rewards & Offers" subtitle="Earn points and unlock business benefits" />
      <section className="gradient-card text-white rounded-2xl p-5 mb-5">
        <p className="text-sm text-white/75">Reward Points</p>
        <p className="text-3xl font-bold">{rewards.data?.rewards?.points || 0}</p>
        <p className="text-xs mt-2">{rewards.data?.rewards?.tier || 'bronze'} tier · {money(rewards.data?.rewards?.cashbackEarned)} cashback</p>
      </section>
      <form onSubmit={refer} className="card mb-5">
        <h2 className="section-title">Refer a Vendor</h2>
        <div className="flex gap-2"><input value={mobile} onChange={e => setMobile(e.target.value.replace(/\D/g, '').slice(0,10))} className="input-field" placeholder="Mobile number" /><button className="btn-primary px-4">Refer</button></div>
      </form>
      <div className="card mb-5">
        <h2 className="section-title">Business Offers</h2>
        {offers.loading ? <LoadingSpinner /> : offers.data?.offers?.length ? offers.data.offers.map((offer, i) => (
          <div key={offer.id || i} className="p-3 rounded-xl bg-primary-50 mb-2 flex justify-between items-center">
            <div><p className="text-sm font-semibold">{offer.title || offer.name || 'Partner Offer'}</p><p className="text-xs text-gray-500">{offer.description || 'Eligible for Vendo vendors'}</p></div>
            <button onClick={() => toast.success('Offer saved')} className="text-xs font-bold text-primary-700">Redeem</button>
          </div>
        )) : <EmptyState title="No offers available" message="New partner offers will appear here" />}
      </div>
      <div className="card">
        <h2 className="section-title">Referrals</h2>
        <p className="text-sm text-gray-500 mb-2">Total earned: <strong>{money(referrals.data?.totalEarned)}</strong></p>
        {referrals.data?.referrals?.length ? referrals.data.referrals.map(ref => <div key={ref.id} className="py-2 border-b last:border-0"><p className="text-sm">{ref.referred_mobile}</p><p className="text-xs text-gray-400 capitalize">{ref.status}</p></div>) : <p className="text-sm text-gray-400 py-4">No referrals yet</p>}
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const { notifications, unreadCount, markRead, markAllRead, loading, refetch } = useNotifications();
  const prefs = useApi('/notifications/preferences');
  const updatePref = async (field, value) => {
    try {
      await api.put('/notifications/preferences', { [field]: value });
      toast.success('Preference updated');
      prefs.refetch();
    } catch (err) { toast.error(err.message); }
  };
  return (
    <div className="page-container">
      <PageHeader title="Notifications" subtitle={`${unreadCount} unread alerts`} />
      {notifications.length > 0 && <button onClick={markAllRead} className="text-sm text-primary-600 font-semibold mb-3">Mark all as read</button>}
      <div className="card mb-5">
        {loading ? <LoadingSpinner /> : notifications.length ? notifications.map(n => (
          <button key={n.id} onClick={() => markRead(n.id)} className={`w-full text-left py-3 border-b last:border-0 ${n.is_read ? 'opacity-60' : 'bg-primary-50/40 px-2 rounded-lg'}`}>
            <div className="flex justify-between"><p className="text-sm font-semibold">{n.title}</p><span className="text-lg">{n.type === 'loan' ? '🏦' : n.type === 'payment' ? '💰' : n.type === 'card' ? '💳' : '🔔'}</span></div>
            <p className="text-xs text-gray-500 mt-1">{n.message}</p>
          </button>
        )) : <EmptyState title="No notifications" message="Payment and account alerts will appear here" />}
      </div>
      {prefs.data?.preferences && (
        <div className="card space-y-4">
          <h2 className="section-title">Alert Preferences</h2>
          <Toggle label="Payment alerts" enabled={!!prefs.data.preferences.payment_alerts} onChange={v => updatePref('paymentAlerts', v)} />
          <Toggle label="Loan reminders" enabled={!!prefs.data.preferences.loan_reminders} onChange={v => updatePref('loanReminders', v)} />
          <Toggle label="Card alerts" enabled={!!prefs.data.preferences.card_alerts} onChange={v => updatePref('cardAlerts', v)} />
          <Toggle label="Security alerts" enabled={!!prefs.data.preferences.security_alerts} onChange={v => updatePref('securityAlerts', v)} />
        </div>
      )}
    </div>
  );
}

export function SupportPage() {
  const tickets = useApi('/support/tickets');
  const faq = useApi('/support/faq');
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('general');
  const createTicket = async (e) => {
    e.preventDefault();
    if (!subject) return toast.error('Enter a subject');
    try {
      await api.post('/support/tickets', { category, subject, description });
      toast.success('Support ticket created');
      setOpen(false); setSubject(''); setDescription('');
      tickets.refetch();
    } catch (err) { toast.error(err.message); }
  };
  return (
    <div className="page-container">
      <PageHeader title="Support" subtitle="Help for your Vendo account" />
      <button onClick={() => setOpen(true)} className="btn-primary w-full mb-5">Create Support Ticket</button>
      <div className="card mb-5">
        <h2 className="section-title">My Tickets</h2>
        {tickets.loading ? <LoadingSpinner /> : tickets.data?.tickets?.length ? tickets.data.tickets.map(ticket => (
          <div key={ticket.id} className="py-3 border-b last:border-0"><div className="flex justify-between"><p className="text-sm font-semibold">{ticket.subject}</p><Badge variant={ticket.status === 'resolved' ? 'success' : 'warning'}>{ticket.status}</Badge></div><p className="text-xs text-gray-400 mt-1">#{ticket.id.slice(0,8)} · {ticket.category}</p></div>
        )) : <EmptyState title="No support tickets" message="Create a ticket when you need assistance" />}
      </div>
      <div className="card">
        <h2 className="section-title">Frequently Asked Questions</h2>
        {faq.data?.faqs?.map((item, i) => <details key={i} className="border-b last:border-0 py-3"><summary className="text-sm font-medium cursor-pointer">{item.q}</summary><p className="text-xs text-gray-500 mt-2">{item.a}</p></details>)}
      </div>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Create ticket">
        <form onSubmit={createTicket} className="space-y-3">
          <select value={category} onChange={e => setCategory(e.target.value)} className="input-field"><option value="general">General</option><option value="payment">Payment</option><option value="loan">Loan</option><option value="card">Card</option><option value="account">Account</option></select>
          <input value={subject} onChange={e => setSubject(e.target.value)} className="input-field" placeholder="Subject" />
          <textarea value={description} onChange={e => setDescription(e.target.value)} className="input-field min-h-24" placeholder="Describe your issue" />
          <button className="btn-primary w-full">Submit Ticket</button>
        </form>
      </Modal>
    </div>
  );
}

export function ProfilePage() {
  const { vendor, updateProfile } = useAuth();
  const [form, setForm] = useState({ fullName: vendor?.fullName || '', businessName: vendor?.businessName || '', businessCategory: vendor?.businessCategory || '', businessLocation: vendor?.businessLocation || '', businessDuration: vendor?.businessDuration || '' });
  const [busy, setBusy] = useState(false);
  const save = async (e) => { e.preventDefault(); setBusy(true); try { await updateProfile(form); toast.success('Profile updated'); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  const submitKyc = async () => { const pan = window.prompt('Enter PAN number (sandbox)'); if (!pan) return; try { await api.post('/auth/kyc/submit', { panNumber: pan }); toast.success('KYC submitted'); } catch (err) { toast.error(err.message); } };
  return (
    <div className="page-container">
      <PageHeader title="Profile" subtitle="Vendor identity and business information" />
      <div className="card mb-5 flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-2xl font-bold">{form.fullName?.[0] || 'V'}</div>
        <div><p className="font-bold">{form.fullName || 'Vendo Vendor'}</p><p className="text-xs text-gray-400">{vendor?.vendorId}</p><Badge variant={vendor?.verificationStatus === 'verified' ? 'success' : 'warning'}>{vendor?.verificationStatus || 'unverified'}</Badge></div>
      </div>
      <form onSubmit={save} className="card space-y-3">
        {[
          ['fullName','Full name'], ['businessName','Business name'], ['businessCategory','Business category'], ['businessLocation','Location'], ['businessDuration','Business duration'],
        ].map(([key, label]) => <div key={key}><label className="text-xs text-gray-500">{label}</label><input value={form[key]} onChange={e => setForm({...form, [key]: e.target.value})} className="input-field mt-1" /></div>)}
        <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving...' : 'Save Profile'}</button>
      </form>
      <button onClick={submitKyc} className="btn-outline w-full mt-4">Submit Sandbox PAN/KYC</button>
    </div>
  );
}

export function SettingsPage() {
  const { logout, logoutAll } = useAuth();
  const [language, setLanguage] = useState(localStorage.getItem('vendo_lang') || 'en');
  const setLang = (value) => { setLanguage(value); localStorage.setItem('vendo_lang', value); window.location.reload(); };
  const downloadData = async () => { try { const data = await api.post('/support/download-data'); const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'vendo-personal-data.json'; a.click(); URL.revokeObjectURL(url); toast.success('Personal data exported'); } catch (err) { toast.error(err.message); } };
  const closeAccount = async () => { if (!window.confirm('Submit an account closure request?')) return; try { await api.post('/support/account-closure', { reason: 'User requested account closure' }); toast.success('Closure request submitted'); } catch (err) { toast.error(err.message); } };
  return (
    <div className="page-container">
      <PageHeader title="Settings" subtitle="Account, privacy and security" />
      <div className="card mb-4">
        <h2 className="section-title">Language</h2>
        <div className="grid grid-cols-2 gap-2"><button onClick={() => setLang('en')} className={`p-3 rounded-xl border ${language === 'en' ? 'border-primary-500 bg-primary-50' : ''}`}>English</button><button onClick={() => setLang('hi')} className={`p-3 rounded-xl border ${language === 'hi' ? 'border-primary-500 bg-primary-50' : ''}`}>हिन्दी</button></div>
      </div>
      <div className="card space-y-1 mb-4">
        <button onClick={() => toast('PIN setup is available in sandbox API')} className="w-full py-3 text-left border-b text-sm">🔐 Change transaction PIN</button>
        <button onClick={() => toast('Device binding is enabled for this browser')} className="w-full py-3 text-left border-b text-sm">📱 Manage trusted devices</button>
        <button onClick={() => toast('Biometric support depends on this device')} className="w-full py-3 text-left border-b text-sm">🧬 Biometric settings</button>
        <button onClick={downloadData} className="w-full py-3 text-left border-b text-sm">⬇️ Download personal data</button>
      </div>
      <button onClick={closeAccount} className="btn-outline w-full mb-3 text-danger border-red-300">Request account closure</button>
      <button onClick={logoutAll} className="btn-secondary w-full mb-3">Logout from all devices</button>
      <button onClick={logout} className="btn-danger w-full">Logout</button>
    </div>
  );
}

export function MorePage() {
  const items = [
    ['📊','Business Tools','/tools'], ['📄','Bill Payments','/bills'], ['🎁','Rewards','/rewards'],
    ['👤','Profile','/profile'], ['💬','Support','/support'], ['⚙️','Settings','/settings'],
  ];
  return (
    <div className="page-container">
      <PageHeader title="More" subtitle="Explore Vendo services" />
      <div className="grid grid-cols-2 gap-3">
        {items.map(([icon, label, path]) => (
          <Link key={path} to={path} className="card text-center py-6">
            <span className="text-3xl block mb-2">{icon}</span>
            <span className="text-sm font-semibold">{label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
