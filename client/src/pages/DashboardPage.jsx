import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../contexts/AuthContext';
import { LoadingSpinner, ErrorState, StatCard, Badge } from '../components/common';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

const money = (value = 0) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

export default function DashboardPage() {
  const navigate = useNavigate();
  const { vendor } = useAuth();
  const { data, loading, error, refetch } = useApi('/dashboard/summary');

  if (loading) return <div className="py-24"><LoadingSpinner /></div>;
  if (error) return <div className="page-container"><ErrorState message={error} onRetry={refetch} /></div>;

  const trend = data?.lastMonthIncome
    ? Math.round(((data.monthIncome - data.lastMonthIncome) / data.lastMonthIncome) * 100)
    : 0;

  return (
    <div className="page-container">
      <header className="flex items-center justify-between mb-5">
        <div>
          <p className="text-sm text-gray-500">Namaste,</p>
          <h1 className="text-2xl font-bold text-gray-900">{vendor?.fullName || vendor?.businessName || 'Vendo Vendor'} 👋</h1>
        </div>
        <button onClick={() => navigate('/notifications')} className="relative w-11 h-11 rounded-full bg-white border border-gray-200 flex items-center justify-center text-xl">
          🔔
          {(data?.unreadNotifications || 0) > 0 && <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center">{data.unreadNotifications}</span>}
        </button>
      </header>

      <section className="gradient-card text-white rounded-3xl p-5 mb-5 shadow-lg">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-white/75">Available Credit</p>
            <p className="text-3xl font-bold font-numeric mt-1">{money(data?.creditLimit?.availableLimit)}</p>
          </div>
          <Badge className="bg-white/20 text-white border border-white/20">{data?.creditLimit?.tier || 'basic'} tier</Badge>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4">
          <div><p className="text-xs text-white/70">Trust Score</p><p className="font-bold">{data?.trustScore || 0}/900</p></div>
          <div><p className="text-xs text-white/70">Verification</p><p className="font-bold capitalize">{data?.verificationStatus || 'unverified'}</p></div>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard icon="💰" label="Today's Income" value={money(data?.todayIncome)} />
        <StatCard icon="📈" label="This Month" value={money(data?.monthIncome)} trend={trend} />
        <StatCard icon="↔️" label="Transactions" value={data?.totalTransactions || 0} />
        <StatCard icon="🏦" label="Outstanding" value={money(data?.activeLoan?.remaining)} onClick={() => navigate('/credit')} />
      </div>

      <section className="card mb-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="section-title mb-0">Weekly Sales</h2>
          <span className="text-xs text-gray-400">Last 7 days</span>
        </div>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data?.salesData || []}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v}`} />
              <Tooltip formatter={(v) => [money(v), 'Sales']} />
              <Bar dataKey="amount" fill="#7d31ff" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="mb-5">
        <h2 className="section-title">Quick Actions</h2>
        <div className="grid grid-cols-4 gap-2">
          {[
            ['📥', 'Receive', '/payments'],
            ['📤', 'Send', '/payments'],
            ['🏦', 'Credit', '/credit'],
            ['💳', 'Cards', '/cards'],
          ].map(([icon, label, path]) => (
            <button key={label} onClick={() => navigate(path)} className="card py-4 text-center hover:shadow-md">
              <span className="block text-2xl mb-2">{icon}</span>
              <span className="text-xs font-semibold text-gray-700">{label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="section-title mb-0">Recent Transactions</h2>
          <button onClick={() => navigate('/payments')} className="text-sm text-primary-600 font-semibold">View All</button>
        </div>
        {(data?.recentTransactions || []).length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">No transactions yet</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {data.recentTransactions.slice(0, 6).map(tx => (
              <div key={tx.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${tx.type === 'credit' ? 'bg-green-100' : 'bg-red-100'}`}>
                    {tx.type === 'credit' ? '↓' : '↑'}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-800">{tx.description || tx.senderName || 'Transaction'}</p>
                    <p className="text-xs text-gray-400">{new Date(tx.createdAt).toLocaleDateString('en-IN')}</p>
                  </div>
                </div>
                <p className={`text-sm font-bold ${tx.type === 'credit' ? 'text-green-600' : 'text-red-500'}`}>
                  {tx.type === 'credit' ? '+' : '-'}{money(tx.amount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
