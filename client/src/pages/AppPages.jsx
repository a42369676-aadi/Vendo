import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { QRCodeSVG } from 'qrcode.react';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { useApi, useNotifications } from '../hooks/useApi';
import { LoadingSpinner, ErrorState, EmptyState, Modal, Badge, Toggle } from '../components/common';

const money = (value = 0) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

function PageHeader({ title, subtitle }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
      {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
    </header>
  );
}

export function PaymentsPage() {
  const { vendor } = useAuth();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const query = `/transactions?${new URLSearchParams({
    ...(search ? { search } : {}),
    ...(typeFilter ? { type: typeFilter } : {}),
  }).toString()}`;
  const { data, loading, error, refetch } = useApi(query);
  const stats = useApi('/transactions/stats?period=month');
  const [tab, setTab] = useState('receive');
  const [amount, setAmount] = useState('');
  const [qrAmount, setQrAmount] = useState('');
  const [receiver, setReceiver] = useState('');
  const [busy, setBusy] = useState(false);

  const upiId = vendor?.upiId || `${vendor?.mobile || 'vendor'}@vendo`;
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(vendor?.businessName || 'Vendo Merchant')}${qrAmount ? `&am=${qrAmount}` : ''}&cu=INR`;

  const createTransaction = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0) return toast.error('Enter a valid amount');
    if (tab === 'send' && !receiver.trim()) return toast.error('Enter receiver name or UPI ID');
    setBusy(true);
    try {
      await api.post('/transactions', {
        type: tab === 'receive' ? 'credit' : 'debit',
        amount: Number(amount),
        description: tab === 'receive' ? 'Payment received via UPI' : `Payment to ${receiver}`,
        receiverName: tab === 'send' ? receiver : vendor?.businessName,
        receiverUpi: tab === 'send' ? receiver : upiId,
        paymentMethod: 'upi',
      });
      toast.success(tab === 'receive' ? 'Payment simulated successfully' : 'Payment sent successfully');
      setAmount('');
      setReceiver('');
      refetch();
      stats.refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const refundTx = async (txId) => {
    if (!window.confirm('Issue sandbox refund for this payment?')) return;
    try {
      await api.post(`/transactions/${txId}/refund`, {});
      toast.success('Refund issued');
      refetch();
      stats.refetch();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const downloadStatement = async () => {
    try {
      const statement = await api.get('/transactions/statement');
      const blob = new Blob([JSON.stringify(statement, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vendo-statement-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Statement downloaded');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="page-container">
      <PageHeader title="Payments" subtitle="Receive, send, refund and export statements" />

      {stats.data && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="card text-center py-3">
            <p className="text-[11px] text-gray-500">30d In</p>
            <p className="text-sm font-bold text-green-600">{money(stats.data.income)}</p>
          </div>
          <div className="card text-center py-3">
            <p className="text-[11px] text-gray-500">30d Out</p>
            <p className="text-sm font-bold text-red-500">{money(stats.data.expense)}</p>
          </div>
          <div className="card text-center py-3">
            <p className="text-[11px] text-gray-500">Tx Count</p>
            <p className="text-sm font-bold text-gray-800">{stats.data.transactionCount}</p>
          </div>
        </div>
      )}

      <div className="flex bg-white rounded-xl p-1 border border-gray-100 mb-4">
        {['receive', 'send'].map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2.5 rounded-lg text-sm font-semibold capitalize ${tab === t ? 'bg-primary-500 text-white' : 'text-gray-500'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'receive' ? (
        <>
          <div className="card text-center mb-4">
            <div className="mx-auto inline-block bg-white p-4 rounded-2xl border border-gray-200 mb-3">
              <QRCodeSVG value={upiUri} size={160} level="M" />
            </div>
            <p className="text-xs text-gray-500">Merchant UPI ID</p>
            <p className="font-bold text-gray-800">{upiId}</p>
            <div className="mt-3 max-w-xs mx-auto">
              <input
                value={qrAmount}
                onChange={(e) => setQrAmount(e.target.value.replace(/\D/g, ''))}
                placeholder="Optional QR amount (₹)"
                type="tel"
                className="input-field text-center text-sm py-2"
              />
            </div>
          </div>
          <form onSubmit={createTransaction} className="card mb-5 flex gap-2">
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
              placeholder="Simulate received amount (₹)"
              type="tel"
              className="input-field"
            />
            <button disabled={busy} className="btn-primary px-4">{busy ? '...' : 'Add'}</button>
          </form>
        </>
      ) : (
        <form onSubmit={createTransaction} className="card mb-5 space-y-3">
          <input value={receiver} onChange={(e) => setReceiver(e.target.value)} placeholder="Receiver name or UPI ID" className="input-field" />
          <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Amount (₹)" type="tel" className="input-field" />
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Processing...' : `Send ${amount ? money(amount) : 'Payment'}`}</button>
        </form>
      )}

      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title mb-0">Transaction History</h2>
          <button onClick={downloadStatement} className="text-xs font-semibold text-primary-600">⬇ Statement</button>
        </div>
        <div className="flex gap-2 mb-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description or ref..."
            className="input-field py-2 text-sm"
          />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="input-field py-2 text-sm w-32">
            <option value="">All</option>
            <option value="credit">Credit</option>
            <option value="debit">Debit</option>
            <option value="refund">Refund</option>
            <option value="bill_payment">Bills</option>
          </select>
        </div>

        {loading ? <LoadingSpinner /> : error ? <ErrorState message={error} onRetry={refetch} /> : (
          (data?.transactions || []).length ? data.transactions.map((tx) => (
            <div key={tx.id} className="flex justify-between items-center py-3 border-b last:border-0 border-gray-100">
              <div>
                <p className="text-sm font-medium">{tx.description || 'Transaction'}</p>
                <p className="text-xs text-gray-400">{new Date(tx.createdAt).toLocaleString('en-IN')}</p>
              </div>
              <div className="text-right">
                <p className={`font-bold ${['credit', 'loan_disburse'].includes(tx.type) ? 'text-green-600' : 'text-red-500'}`}>
                  {['credit', 'loan_disburse'].includes(tx.type) ? '+' : '-'}{money(tx.amount)}
                </p>
                <div className="flex items-center justify-end gap-2 mt-0.5">
                  <span className="text-[10px] text-gray-400 capitalize">{tx.status}</span>
                  {tx.type === 'credit' && tx.status === 'completed' && (
                    <button onClick={() => refundTx(tx.id)} className="text-[10px] text-primary-600 font-semibold">Refund</button>
                  )}
                </div>
              </div>
            </div>
          )) : <EmptyState title="No transactions" message="Your payment activity will appear here" />
        )}
      </div>
    </div>
  );
}

export function CreditPage() {
  const { data, loading, error, refetch } = useApi('/credit/info');
  const applications = useApi('/credit/applications');
  const [amount, setAmount] = useState('5000');
  const [tenure, setTenure] = useState('90');
  const [purpose, setPurpose] = useState('Business working capital');
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);

  const calculate = async () => {
    try {
      const res = await api.post('/credit/calculate', { amount: Number(amount), tenureDays: Number(tenure) });
      setQuote(res);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      await api.post('/credit/apply', { amount: Number(amount), tenureDays: Number(tenure), purpose });
      toast.success('Application submitted');
      setQuote(null);
      refetch();
      applications.refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const repay = async () => {
    if (!data?.activeLoan) return;
    setBusy(true);
    try {
      await api.post('/credit/repay', { loanId: data.activeLoan.id, amount: data.activeLoan.dailyRepayment, type: 'daily' });
      toast.success('Repayment successful');
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const foreclose = async () => {
    if (!data?.activeLoan) return;
    if (!window.confirm(`Foreclose loan by paying ${money(data.activeLoan.remaining)}?`)) return;
    setBusy(true);
    try {
      await api.post('/credit/foreclose', { loanId: data.activeLoan.id });
      toast.success('Loan foreclosed!');
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="py-24"><LoadingSpinner /></div>;
  if (error) return <div className="page-container"><ErrorState message={error} onRetry={refetch} /></div>;

  return (
    <div className="page-container">
      <PageHeader title="Credit & Loans" subtitle="Progressive working capital (₹5K → ₹25K)" />

      <section className="gradient-card text-white rounded-2xl p-5 mb-5">
        <div className="flex justify-between items-start">
          <div>
            <p className="text-sm text-white/75">Available Credit</p>
            <p className="text-3xl font-bold">{money(data?.creditLimit?.availableLimit)}</p>
          </div>
          <Badge variant="translucent" className="capitalize">{data?.creditLimit?.tier || 'starter'} tier</Badge>
        </div>
        <p className="text-xs text-white/75 mt-2">Max limit: {money(data?.creditLimit?.maxLimit)}</p>
        <div className="mt-3 h-2 bg-white/20 rounded-full">
          <div className="h-2 bg-white rounded-full" style={{ width: `${Math.max(5, ((data?.creditLimit?.availableLimit || 0) / (data?.creditLimit?.maxLimit || 1)) * 100)}%` }} />
        </div>
      </section>

      {data?.activeLoan ? (
        <div className="card mb-5">
          <div className="flex justify-between">
            <h2 className="section-title">Active Loan</h2>
            <Badge variant="success">Active</Badge>
          </div>
          <p className="text-2xl font-bold">{money(data.activeLoan.remaining)} <span className="text-sm text-gray-400 font-normal">remaining</span></p>
          <p className="text-sm text-gray-500 mt-1">Paid: {money(data.activeLoan.amountPaid)} of {money(data.activeLoan.totalRepayable)}</p>
          <p className="text-sm text-gray-500 mt-1">Daily repayment: {money(data.activeLoan.dailyRepayment)}</p>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button onClick={repay} disabled={busy} className="btn-primary">{busy ? 'Processing...' : `Pay ${money(data.activeLoan.dailyRepayment)}`}</button>
            <button onClick={foreclose} disabled={busy} className="btn-outline">Foreclose</button>
          </div>
        </div>
      ) : (
        <div className="card mb-5">
          <h2 className="section-title">Loan Calculator & Application</h2>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <div>
              <label className="text-xs text-gray-500">Amount (₹1K–₹25K)</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="text-xs text-gray-500">Tenure (days)</label>
              <select value={tenure} onChange={(e) => setTenure(e.target.value)} className="input-field mt-1">
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="180">180 days</option>
                <option value="365">365 days</option>
              </select>
            </div>
          </div>
          <input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Loan purpose" className="input-field mb-3" />

          {quote && (
            <div className="bg-primary-50 rounded-xl p-3 mb-3 text-xs space-y-1">
              <div className="flex justify-between"><span>Interest ({quote.interestRate}% p.a.)</span><strong>{money(quote.interest)}</strong></div>
              <div className="flex justify-between"><span>Processing Fee</span><strong>{money(quote.processingFee)}</strong></div>
              <div className="flex justify-between"><span>Total Repayable</span><strong>{money(quote.totalRepayable)}</strong></div>
              <div className="flex justify-between"><span>Daily / EMI Estimate</span><strong>{money(quote.dailyRepayment)}/day</strong></div>
            </div>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={calculate} className="btn-secondary flex-1">Calculate</button>
            <button onClick={apply} disabled={busy || !data?.eligibility?.isEligible} className="btn-primary flex-1">
              {busy ? 'Submitting...' : 'Apply Now'}
            </button>
          </div>
          {!data?.eligibility?.isEligible && <p className="text-xs text-amber-600 mt-2">{data?.eligibility?.reason}</p>}
        </div>
      )}

      {applications.data?.applications?.length > 0 && (
        <div className="card mb-5">
          <h2 className="section-title">Applications</h2>
          {applications.data.applications.map((app) => (
            <div key={app.id} className="flex justify-between items-center py-2.5 border-b last:border-0">
              <div>
                <p className="text-sm font-semibold">{money(app.amount)} · {app.tenure_days}d</p>
                <p className="text-xs text-gray-400">{new Date(app.created_at).toLocaleDateString('en-IN')}</p>
              </div>
              <Badge variant={app.status === 'disbursed' ? 'success' : app.status === 'rejected' ? 'danger' : 'warning'}>{app.status}</Badge>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2 className="section-title">Loan History</h2>
        {data?.loanHistory?.length ? data.loanHistory.map((loan) => (
          <div key={loan.id} className="flex justify-between py-3 border-b last:border-0">
            <div>
              <p className="text-sm font-semibold">{money(loan.principal)}</p>
              <p className="text-xs text-gray-400 capitalize">{loan.status}</p>
            </div>
            <Badge variant={loan.status === 'completed' || loan.status === 'foreclosed' ? 'success' : 'warning'}>{money(loan.amountPaid)} paid</Badge>
          </div>
        )) : <EmptyState title="No loan history" message="Approved loans will appear here" />}
      </div>
    </div>
  );
}

export function CardsPage() {
  const { data, loading, error, refetch } = useApi('/cards');
  const [selectedCardTx, setSelectedCardTx] = useState(null);

  const generate = async () => {
    try { await api.post('/cards/generate'); toast.success('Virtual card created'); refetch(); } catch (err) { toast.error(err.message); }
  };
  const toggleFreeze = async (card) => {
    try { await api.post(`/cards/${card.id}/toggle-freeze`); toast.success(card.isFrozen ? 'Card unfrozen' : 'Card frozen'); refetch(); } catch (err) { toast.error(err.message); }
  };
  const toggleOnline = async (card) => {
    try { await api.post(`/cards/${card.id}/toggle-online`); toast.success('Online payments updated'); refetch(); } catch (err) { toast.error(err.message); }
  };
  const orderPhysical = async (card) => {
    try { const res = await api.post(`/cards/${card.id}/order-physical`); toast.success(`Physical card ordered (${res.estimatedDelivery})`); refetch(); } catch (err) { toast.error(err.message); }
  };
  const activateCard = async (card) => {
    try { await api.post(`/cards/${card.id}/activate`); toast.success('Card activated!'); refetch(); } catch (err) { toast.error(err.message); }
  };
  const viewTransactions = async (card) => {
    try {
      const res = await api.get(`/cards/${card.id}/transactions`);
      setSelectedCardTx({ card, transactions: res.transactions || [] });
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <div className="py-24"><LoadingSpinner /></div>;
  if (error) return <div className="page-container"><ErrorState message={error} onRetry={refetch} /></div>;

  return (
    <div className="page-container">
      <PageHeader title="My Cards" subtitle="Virtual and physical business cards (sandbox)" />
      {data?.cards?.length ? data.cards.map((card) => (
        <div key={card.id} className="mb-5">
          <div className={`gradient-card text-white rounded-2xl p-5 shadow-lg relative overflow-hidden ${card.isFrozen ? 'opacity-65' : ''}`}>
            <div className="flex justify-between">
              <p className="font-bold">VENDO</p>
              <p>{card.network || 'RuPay'} {card.isFrozen ? '❄️ FROZEN' : ''}</p>
            </div>
            <p className="text-xl tracking-[0.2em] my-8">•••• •••• •••• {card.last4}</p>
            <div className="flex justify-between text-sm">
              <span className="capitalize">{card.cardType} card · {card.status}</span>
              <span>EXP {String(card.expiryMonth).padStart(2, '0')}/{card.expiryYear}</span>
            </div>
          </div>
          <div className="card mt-2 space-y-3">
            <div className="flex justify-between items-center">
              <div>
                <p className="text-xs text-gray-500">Available / Limit</p>
                <p className="font-bold">{money(card.availableLimit)} / {money(card.spendingLimit)}</p>
              </div>
              <button onClick={() => toggleFreeze(card)} className={card.isFrozen ? 'btn-outline text-sm py-2 px-4' : 'btn-danger text-sm py-2 px-4'}>
                {card.isFrozen ? 'Unfreeze' : 'Freeze Card'}
              </button>
            </div>
            <Toggle label="Online & E-commerce payments" enabled={card.onlineEnabled} onChange={() => toggleOnline(card)} />
            <div className="flex flex-wrap gap-2 pt-1">
              <button onClick={() => viewTransactions(card)} className="btn-secondary text-xs py-2 px-3">View Spends</button>
              {card.cardType === 'virtual' && (
                <button onClick={() => orderPhysical(card)} className="btn-outline text-xs py-2 px-3">Order Physical Card</button>
              )}
              {card.status === 'pending' && (
                <button onClick={() => activateCard(card)} className="btn-primary text-xs py-2 px-3">Activate Card</button>
              )}
            </div>
          </div>
        </div>
      )) : <EmptyState icon="💳" title="No cards yet" message="Generate a virtual card for secure online payments" />}
      <button onClick={generate} className="btn-primary w-full">+ Generate Virtual Card</button>

      <Modal isOpen={!!selectedCardTx} onClose={() => setSelectedCardTx(null)} title={`Card •••• ${selectedCardTx?.card?.last4} Spends`}>
        {selectedCardTx?.transactions?.length ? selectedCardTx.transactions.map((t) => (
          <div key={t.id} className="flex justify-between py-2.5 border-b last:border-0">
            <div>
              <p className="text-sm font-medium">{t.merchant_name || 'Merchant'}</p>
              <p className="text-xs text-gray-400">{new Date(t.created_at).toLocaleDateString('en-IN')}</p>
            </div>
            <p className="font-bold text-red-500">-{money(t.amount)}</p>
          </div>
        )) : <EmptyState title="No card transactions" message="Card purchases will appear here" />}
      </Modal>
    </div>
  );
}

export function ToolsPage() {
  const [tab, setTab] = useState('expenses');
  const expenses = useApi('/business/expenses');
  const inventory = useApi('/business/inventory');
  const ledger = useApi('/business/ledger');
  const notes = useApi('/business/notes');

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expCategory, setExpCategory] = useState('Stock Purchase');

  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState('');
  const [itemPrice, setItemPrice] = useState('');

  const [custName, setCustName] = useState('');
  const [custAmount, setCustAmount] = useState('');
  const [custType, setCustType] = useState('credit');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');

  const addExpense = async (e) => {
    e.preventDefault();
    if (!amount || !description) return toast.error('Enter description and amount');
    try {
      await api.post('/business/expenses', { amount: Number(amount), category: expCategory, description, date: new Date().toISOString().slice(0, 10) });
      toast.success('Expense added');
      setAmount(''); setDescription('');
      expenses.refetch();
    } catch (err) { toast.error(err.message); }
  };

  const addInventory = async (e) => {
    e.preventDefault();
    if (!itemName) return toast.error('Enter item name');
    try {
      await api.post('/business/inventory', { name: itemName, quantity: Number(itemQty || 0), sellingPrice: Number(itemPrice || 0) });
      toast.success('Item added');
      setItemName(''); setItemQty(''); setItemPrice('');
      inventory.refetch();
    } catch (err) { toast.error(err.message); }
  };

  const addLedger = async (e) => {
    e.preventDefault();
    if (!custName || !custAmount) return toast.error('Enter customer name and amount');
    try {
      await api.post('/business/ledger', { customerName: custName, amount: Number(custAmount), type: custType });
      toast.success('Ledger updated');
      setCustName(''); setCustAmount('');
      ledger.refetch();
    } catch (err) { toast.error(err.message); }
  };

  const addNote = async (e) => {
    e.preventDefault();
    if (!noteTitle && !noteContent) return toast.error('Enter note content');
    try {
      await api.post('/business/notes', { title: noteTitle || 'Note', content: noteContent });
      toast.success('Note saved');
      setNoteTitle(''); setNoteContent('');
      notes.refetch();
    } catch (err) { toast.error(err.message); }
  };

  const deleteNote = async (id) => {
    try { await api.delete(`/business/notes/${id}`); notes.refetch(); } catch (err) { toast.error(err.message); }
  };

  const tabs = ['expenses', 'inventory', 'ledger', 'notes'];
  return (
    <div className="page-container">
      <PageHeader title="Business Tools" subtitle="Expenses, stock, customer khata and notes" />
      <div className="flex overflow-x-auto gap-2 mb-4">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full text-sm capitalize ${tab === t ? 'bg-primary-500 text-white' : 'bg-white border'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'expenses' && (
        <>
          <form onSubmit={addExpense} className="card mb-4 space-y-2">
            <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)} className="input-field">
              {['Stock Purchase', 'Rent', 'Transport', 'Packaging', 'Electricity', 'Misc'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="input-field" placeholder="Expense description" />
            <input value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field" placeholder="Amount (₹)" type="number" />
            <button className="btn-primary w-full">Add Expense</button>
          </form>
          {expenses.loading ? <LoadingSpinner /> : expenses.data?.expenses?.map((item) => (
            <div key={item.id} className="card mb-2 flex justify-between">
              <div><p className="text-sm font-medium">{item.description || item.category}</p><p className="text-xs text-gray-400">{item.category} · {item.date}</p></div>
              <p className="font-bold text-red-500">{money(item.amount)}</p>
            </div>
          ))}
        </>
      )}

      {tab === 'inventory' && (
        <>
          <form onSubmit={addInventory} className="card mb-4 space-y-2">
            <input value={itemName} onChange={(e) => setItemName(e.target.value)} className="input-field" placeholder="Product name" />
            <div className="grid grid-cols-2 gap-2">
              <input value={itemQty} onChange={(e) => setItemQty(e.target.value)} className="input-field" placeholder="Quantity" type="number" />
              <input value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="input-field" placeholder="Selling price (₹)" type="number" />
            </div>
            <button className="btn-primary w-full">Add Product</button>
          </form>
          {inventory.loading ? <LoadingSpinner /> : inventory.data?.items?.length ? inventory.data.items.map((item) => (
            <div key={item.id} className="card mb-2 flex justify-between items-center">
              <div><p className="font-medium">{item.name}</p><p className="text-xs text-gray-400">{item.category || 'General'} · {money(item.selling_price)}</p></div>
              <Badge variant={item.quantity <= item.min_stock ? 'danger' : 'success'}>{item.quantity} {item.unit}</Badge>
            </div>
          )) : <EmptyState title="Inventory empty" message="Add products to track stock" />}
        </>
      )}

      {tab === 'ledger' && (
        <>
          <form onSubmit={addLedger} className="card mb-4 space-y-2">
            <input value={custName} onChange={(e) => setCustName(e.target.value)} className="input-field" placeholder="Customer name" />
            <div className="grid grid-cols-2 gap-2">
              <input value={custAmount} onChange={(e) => setCustAmount(e.target.value)} className="input-field" placeholder="Amount (₹)" type="number" />
              <select value={custType} onChange={(e) => setCustType(e.target.value)} className="input-field">
                <option value="credit">Udhaar (Due)</option>
                <option value="payment">Payment Received</option>
              </select>
            </div>
            <button className="btn-primary w-full">Update Khata</button>
          </form>
          {ledger.loading ? <LoadingSpinner /> : ledger.data?.customers?.length ? ledger.data.customers.map((item) => (
            <div key={item.id} className="card mb-2 flex justify-between">
              <div><p className="font-medium">{item.customer_name}</p><p className="text-xs text-gray-400">{item.customer_mobile || 'No phone'}</p></div>
              <p className="font-bold text-red-500">{money(item.total_due)} due</p>
            </div>
          )) : <EmptyState title="Ledger empty" message="Customer balances will appear here" />}
        </>
      )}

      {tab === 'notes' && (
        <>
          <form onSubmit={addNote} className="card mb-4 space-y-2">
            <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} className="input-field" placeholder="Note title" />
            <textarea value={noteContent} onChange={(e) => setNoteContent(e.target.value)} className="input-field min-h-20" placeholder="Write a reminder or supplier note..." />
            <button className="btn-primary w-full">Save Note</button>
          </form>
          {notes.loading ? <LoadingSpinner /> : notes.data?.notes?.length ? notes.data.notes.map((n) => (
            <div key={n.id} className="card mb-2 flex justify-between items-start">
              <div><p className="font-semibold text-sm">{n.title}</p><p className="text-xs text-gray-600 mt-1">{n.content}</p></div>
              <button onClick={() => deleteNote(n.id)} className="text-xs text-red-500">Delete</button>
            </div>
          )) : <EmptyState title="No notes yet" message="Save supplier or daily shop notes here" />}
        </>
      )}
    </div>
  );
}

export function BillsPage() {
  const history = useApi('/business/bill-history');
  const [type, setType] = useState('electricity');
  const [provider, setProvider] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const billTypes = [
    { id: 'electricity', label: 'Electricity', icon: '⚡' },
    { id: 'mobile', label: 'Mobile', icon: '📱' },
    { id: 'gas', label: 'Gas', icon: '🔥' },
    { id: 'water', label: 'Water', icon: '💧' },
    { id: 'dth', label: 'DTH', icon: '📺' },
    { id: 'fastag', label: 'FASTag', icon: '🛣️' },
    { id: 'insurance', label: 'Insurance', icon: '🛡️' },
    { id: 'subscription', label: 'Subscription', icon: '🔁' },
  ];

  const pay = async (e) => {
    e.preventDefault();
    if (!amount || Number(amount) <= 0 || !accountNumber) return toast.error('Enter account number and valid amount');
    setBusy(true);
    try {
      await api.post('/business/pay-bill', { type, provider, accountNumber, amount: Number(amount) });
      toast.success('Bill payment completed in sandbox');
      setAmount(''); setAccountNumber(''); setProvider('');
      history.refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-container">
      <PageHeader title="Bill Payments" subtitle="Utilities and recurring payments" />
      <div className="grid grid-cols-4 gap-2 mb-5">
        {billTypes.map((item) => (
          <button
            key={item.id}
            onClick={() => setType(item.id)}
            className={`card py-3 text-center ${type === item.id ? 'ring-2 ring-primary-500 bg-primary-50' : ''}`}
          >
            <span className="text-xl block mb-1">{item.icon}</span>
            <span className="text-[10px] font-medium leading-tight block">{item.label}</span>
          </button>
        ))}
      </div>
      <form onSubmit={pay} className="card space-y-3 mb-5">
        <input value={provider} onChange={(e) => setProvider(e.target.value)} className="input-field" placeholder="Provider / operator" />
        <input value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className="input-field" placeholder="Consumer / account number" />
        <input value={amount} onChange={(e) => setAmount(e.target.value)} className="input-field" placeholder="Amount (₹)" type="number" />
        <button disabled={busy} className="btn-primary w-full">{busy ? 'Processing...' : `Pay ${amount ? money(amount) : ''}`}</button>
      </form>
      <div className="card">
        <h2 className="section-title">Payment History</h2>
        {history.loading ? <LoadingSpinner /> : history.data?.bills?.length ? history.data.bills.map((bill) => (
          <div key={bill.id} className="py-3 border-b last:border-0 flex justify-between">
            <div><p className="text-sm font-medium capitalize">{bill.type}</p><p className="text-xs text-gray-400">{bill.provider || bill.account_number}</p></div>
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
        <p className="text-xs mt-2 capitalize">{rewards.data?.rewards?.tier || 'bronze'} tier · {money(rewards.data?.rewards?.cashback_earned ?? rewards.data?.rewards?.cashbackEarned)} cashback</p>
      </section>
      <form onSubmit={refer} className="card mb-5">
        <h2 className="section-title">Refer a Vendor</h2>
        <div className="flex gap-2">
          <input value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))} className="input-field" placeholder="Mobile number" />
          <button className="btn-primary px-4">Refer</button>
        </div>
      </form>
      <div className="card mb-5">
        <h2 className="section-title">Business Offers</h2>
        {offers.loading ? <LoadingSpinner /> : offers.data?.offers?.length ? offers.data.offers.map((offer, i) => (
          <div key={offer.id || i} className="p-3 rounded-xl bg-primary-50 mb-2 flex justify-between items-center">
            <div><p className="text-sm font-semibold">{offer.title || offer.name || 'Partner Offer'}</p><p className="text-xs text-gray-500">{offer.description || 'Eligible for Vendo vendors'}</p></div>
            <button onClick={() => toast.success('Offer redeemed in sandbox')} className="text-xs font-bold text-primary-700">Redeem</button>
          </div>
        )) : <EmptyState title="No offers available" message="New partner offers will appear here" />}
      </div>
      <div className="card">
        <h2 className="section-title">Referrals</h2>
        <p className="text-sm text-gray-500 mb-2">Total earned: <strong>{money(referrals.data?.totalEarned)}</strong></p>
        {referrals.data?.referrals?.length ? referrals.data.referrals.map((ref) => (
          <div key={ref.id} className="py-2 border-b last:border-0"><p className="text-sm">{ref.referred_mobile}</p><p className="text-xs text-gray-400 capitalize">{ref.status}</p></div>
        )) : <p className="text-sm text-gray-400 py-4">No referrals yet</p>}
      </div>
    </div>
  );
}

export function NotificationsPage() {
  const { notifications, unreadCount, markRead, markAllRead, loading } = useNotifications();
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
        {loading ? <LoadingSpinner /> : notifications.length ? notifications.map((n) => (
          <button key={n.id} onClick={() => markRead(n.id)} className={`w-full text-left py-3 border-b last:border-0 ${n.is_read ? 'opacity-60' : 'bg-primary-50/40 px-2 rounded-lg'}`}>
            <div className="flex justify-between"><p className="text-sm font-semibold">{n.title}</p><span className="text-lg">{n.type === 'loan' ? '🏦' : n.type === 'payment' ? '💰' : n.type === 'card' ? '💳' : '🔔'}</span></div>
            <p className="text-xs text-gray-500 mt-1">{n.message}</p>
          </button>
        )) : <EmptyState title="No notifications" message="Payment and account alerts will appear here" />}
      </div>
      {prefs.data?.preferences && (
        <div className="card space-y-4">
          <h2 className="section-title">Alert Preferences</h2>
          <Toggle label="Payment alerts" enabled={!!prefs.data.preferences.payment_alerts} onChange={(v) => updatePref('paymentAlerts', v)} />
          <Toggle label="Loan reminders" enabled={!!prefs.data.preferences.loan_reminders} onChange={(v) => updatePref('loanReminders', v)} />
          <Toggle label="Card alerts" enabled={!!prefs.data.preferences.card_alerts} onChange={(v) => updatePref('cardAlerts', v)} />
          <Toggle label="Security alerts" enabled={!!prefs.data.preferences.security_alerts} onChange={(v) => updatePref('securityAlerts', v)} />
          <Toggle label="Payment sound alerts" enabled={!!prefs.data.preferences.sound_enabled} onChange={(v) => updatePref('soundEnabled', v)} />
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
        {tickets.loading ? <LoadingSpinner /> : tickets.data?.tickets?.length ? tickets.data.tickets.map((ticket) => (
          <div key={ticket.id} className="py-3 border-b last:border-0">
            <div className="flex justify-between"><p className="text-sm font-semibold">{ticket.subject}</p><Badge variant={ticket.status === 'resolved' ? 'success' : 'warning'}>{ticket.status}</Badge></div>
            <p className="text-xs text-gray-400 mt-1">#{ticket.id.slice(0, 8)} · {ticket.category}</p>
          </div>
        )) : <EmptyState title="No support tickets" message="Create a ticket when you need assistance" />}
      </div>
      <div className="card">
        <h2 className="section-title">Frequently Asked Questions</h2>
        {faq.data?.faqs?.map((item, i) => (
          <details key={i} className="border-b last:border-0 py-3">
            <summary className="text-sm font-medium cursor-pointer">{item.q}</summary>
            <p className="text-xs text-gray-500 mt-2">{item.a}</p>
          </details>
        ))}
      </div>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Create ticket">
        <form onSubmit={createTicket} className="space-y-3">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field">
            <option value="general">General</option><option value="payment">Payment</option><option value="loan">Loan</option><option value="card">Card</option><option value="account">Account</option>
          </select>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} className="input-field" placeholder="Subject" />
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="input-field min-h-24" placeholder="Describe your issue" />
          <button className="btn-primary w-full">Submit Ticket</button>
        </form>
      </Modal>
    </div>
  );
}

export function ProfilePage() {
  const { vendor, updateProfile, fetchUser } = useAuth();
  const bankAccounts = useApi('/business/bank-accounts');
  const [form, setForm] = useState({
    fullName: '', businessName: '', businessCategory: '', businessLocation: '', businessDuration: '',
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (vendor) {
      setForm({
        fullName: vendor.fullName || '',
        businessName: vendor.businessName || '',
        businessCategory: vendor.businessCategory || '',
        businessLocation: vendor.businessLocation || '',
        businessDuration: vendor.businessDuration || '',
      });
    }
  }, [vendor]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await updateProfile(form); toast.success('Profile updated'); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const submitKyc = async () => {
    const pan = window.prompt('Enter PAN number (e.g. ABCDE1234F)');
    if (!pan) return;
    try {
      await api.post('/auth/kyc/submit', { panNumber: pan });
      toast.success('KYC submitted (sandbox auto-verifies in 3s)');
      setTimeout(() => fetchUser(), 3500);
    } catch (err) { toast.error(err.message); }
  };

  const addBank = async () => {
    const bankName = window.prompt('Bank Name (e.g. State Bank of India)');
    const accountLast4 = window.prompt('Last 4 digits of account');
    const ifscCode = window.prompt('IFSC Code (e.g. SBIN0001234)');
    if (!bankName || !accountLast4) return;
    try {
      await api.post('/business/bank-accounts', { bankName, accountLast4: accountLast4.slice(-4), ifscCode });
      toast.success('Bank account linked (tokenized)');
      bankAccounts.refetch();
    } catch (err) { toast.error(err.message); }
  };

  return (
    <div className="page-container">
      <PageHeader title="Profile" subtitle="Vendor identity, KYC and bank account" />
      <div className="card mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-2xl font-bold">{form.fullName?.[0] || 'V'}</div>
          <div>
            <p className="font-bold">{form.fullName || 'Vendo Vendor'}</p>
            <p className="text-xs text-gray-400">{vendor?.vendorId}</p>
            <Badge variant={vendor?.verificationStatus === 'verified' ? 'success' : 'warning'}>{vendor?.verificationStatus || 'unverified'}</Badge>
          </div>
        </div>
        {vendor?.vendorId && <QRCodeSVG value={`vendo://vendor/${vendor.vendorId}`} size={56} />}
      </div>

      <form onSubmit={save} className="card space-y-3 mb-4">
        {[
          ['fullName', 'Full name'], ['businessName', 'Business name'], ['businessCategory', 'Business category'], ['businessLocation', 'Location'], ['businessDuration', 'Business duration'],
        ].map(([key, label]) => (
          <div key={key}>
            <label className="text-xs text-gray-500">{label}</label>
            <input value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="input-field mt-1" />
          </div>
        ))}
        <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving...' : 'Save Profile'}</button>
      </form>

      <div className="card mb-4">
        <div className="flex justify-between items-center mb-2">
          <h2 className="section-title mb-0">Linked Bank Accounts</h2>
          <button onClick={addBank} className="text-xs font-semibold text-primary-600">+ Link Bank</button>
        </div>
        {bankAccounts.data?.accounts?.length ? bankAccounts.data.accounts.map((acc) => (
          <div key={acc.id} className="py-2 border-b last:border-0 flex justify-between text-sm">
            <span>{acc.bank_name} ••••{acc.account_last4}</span>
            <Badge variant="success">Verified</Badge>
          </div>
        )) : <p className="text-xs text-gray-400">No bank account linked yet</p>}
      </div>

      <button onClick={submitKyc} className="btn-outline w-full">Submit Sandbox PAN/KYC</button>
    </div>
  );
}

export function SettingsPage() {
  const { logout, logoutAll } = useAuth();
  const [language, setLanguage] = useState(localStorage.getItem('vendo_lang') || 'en');
  const [pinModal, setPinModal] = useState(false);
  const [pin, setPin] = useState('');
  const [logModal, setLogModal] = useState(false);
  const [devicesModal, setDevicesModal] = useState(false);
  const securityLog = useApi('/auth/security-log', { skip: !logModal });
  const devices = useApi('/auth/devices', { skip: !devicesModal });

  const setLang = (value) => { setLanguage(value); localStorage.setItem('vendo_lang', value); window.location.reload(); };

  const savePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) return toast.error('PIN must be 4 digits');
    try {
      await api.post('/auth/set-pin', { pin });
      toast.success('Transaction PIN updated');
      setPin('');
      setPinModal(false);
    } catch (err) { toast.error(err.message); }
  };

  const downloadData = async () => {
    try {
      const data = await api.post('/support/download-data');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'vendo-personal-data.json'; a.click();
      URL.revokeObjectURL(url);
      toast.success('Personal data exported');
    } catch (err) { toast.error(err.message); }
  };

  const closeAccount = async () => {
    if (!window.confirm('Submit an account closure request?')) return;
    try {
      await api.post('/support/account-closure', { reason: 'User requested account closure' });
      toast.success('Closure request submitted');
    } catch (err) { toast.error(err.message); }
  };

  return (
    <div className="page-container">
      <PageHeader title="Settings" subtitle="Account, privacy and security" />
      <div className="card mb-4">
        <h2 className="section-title">Language</h2>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setLang('en')} className={`p-3 rounded-xl border ${language === 'en' ? 'border-primary-500 bg-primary-50' : ''}`}>English</button>
          <button onClick={() => setLang('hi')} className={`p-3 rounded-xl border ${language === 'hi' ? 'border-primary-500 bg-primary-50' : ''}`}>हिन्दी</button>
        </div>
      </div>
      <div className="card space-y-1 mb-4">
        <button onClick={() => setPinModal(true)} className="w-full py-3 text-left border-b text-sm">🔐 Set / Change transaction PIN</button>
        <button onClick={() => { setDevicesModal(true); devices.refetch(); }} className="w-full py-3 text-left border-b text-sm">📱 Manage trusted devices</button>
        <button onClick={() => { setLogModal(true); securityLog.refetch(); }} className="w-full py-3 text-left border-b text-sm">🛡️ Security activity log</button>
        <button onClick={downloadData} className="w-full py-3 text-left text-sm">⬇️ Download personal data</button>
      </div>
      <button onClick={closeAccount} className="btn-outline w-full mb-3 text-danger border-red-300">Request account closure</button>
      <button onClick={logoutAll} className="btn-secondary w-full mb-3">Logout from all devices</button>
      <button onClick={logout} className="btn-danger w-full">Logout</button>

      <Modal isOpen={pinModal} onClose={() => setPinModal(false)} title="Set 4-Digit Transaction PIN">
        <form onSubmit={savePin} className="space-y-3">
          <input type="password" maxLength={4} inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} className="input-field text-center text-xl tracking-widest" placeholder="••••" />
          <button className="btn-primary w-full">Save PIN</button>
        </form>
      </Modal>

      <Modal isOpen={devicesModal} onClose={() => setDevicesModal(false)} title="Trusted Devices">
        {devices.loading ? <LoadingSpinner /> : devices.data?.devices?.length ? devices.data.devices.map((d) => (
          <div key={d.id} className="py-2.5 border-b last:border-0 flex justify-between items-center">
            <div><p className="text-sm font-medium">{d.device_name}</p><p className="text-xs text-gray-400">{d.device_type} · {new Date(d.last_active).toLocaleDateString('en-IN')}</p></div>
            <Badge variant={d.is_trusted ? 'success' : 'default'}>{d.is_trusted ? 'Trusted' : 'Device'}</Badge>
          </div>
        )) : <EmptyState title="No devices" message="Registered devices appear here" />}
      </Modal>

      <Modal isOpen={logModal} onClose={() => setLogModal(false)} title="Security Activity Log">
        {securityLog.loading ? <LoadingSpinner /> : securityLog.data?.events?.length ? securityLog.data.events.map((ev) => (
          <div key={ev.id} className="py-2.5 border-b last:border-0">
            <div className="flex justify-between"><p className="text-sm font-medium">{ev.event_type}</p><Badge variant={ev.risk_level === 'high' ? 'danger' : 'default'}>{ev.risk_level}</Badge></div>
            <p className="text-xs text-gray-500">{ev.description}</p>
          </div>
        )) : <EmptyState title="No security events" message="Security events will be logged here" />}
      </Modal>
    </div>
  );
}

export function MorePage() {
  const items = [
    ['📊', 'Business Tools', '/tools'], ['📄', 'Bill Payments', '/bills'], ['🎁', 'Rewards', '/rewards'],
    ['👤', 'Profile', '/profile'], ['💬', 'Support', '/support'], ['⚙️', 'Settings', '/settings'],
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
