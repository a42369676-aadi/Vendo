import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../hooks/useApi';
import { SandboxBanner } from '../common';

function MobileNav() {
  const { unreadCount } = useNotifications();
  const navItems = [
    { path: '/', icon: '🏠', label: 'Home' },
    { path: '/payments', icon: '💸', label: 'Payments' },
    { path: '/credit', icon: '🏦', label: 'Credit' },
    { path: '/cards', icon: '💳', label: 'Cards' },
    { path: '/more', icon: '☰', label: 'More' },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 safe-bottom z-40 md:hidden">
      <div className="flex items-center justify-around py-2">
        {navItems.map(item => (
          <NavLink key={item.path} to={item.path} end={item.path === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center px-3 py-1 rounded-lg transition-colors ${isActive ? 'text-primary-600' : 'text-gray-500'}`
            }>
            <span className="text-xl relative">
              {item.icon}
              {item.path === '/' && unreadCount > 0 && (
                <span className="absolute -top-1 -right-2 bg-red-500 text-white text-[10px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </span>
            <span className="text-[10px] font-medium mt-0.5">{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function DesktopSidebar() {
  const { vendor, logout } = useAuth();
  const { unreadCount } = useNotifications();
  
  const navSections = [
    {
      title: 'Main',
      items: [
        { path: '/', icon: '🏠', label: 'Dashboard' },
        { path: '/payments', icon: '💸', label: 'Payments' },
        { path: '/credit', icon: '🏦', label: 'Credit & Loans' },
        { path: '/cards', icon: '💳', label: 'Cards' },
      ]
    },
    {
      title: 'Business',
      items: [
        { path: '/tools', icon: '📊', label: 'Business Tools' },
        { path: '/bills', icon: '📄', label: 'Bill Payments' },
        { path: '/rewards', icon: '🎁', label: 'Rewards' },
      ]
    },
    {
      title: 'Account',
      items: [
        { path: '/notifications', icon: '🔔', label: 'Notifications', badge: unreadCount },
        { path: '/support', icon: '💬', label: 'Support' },
        { path: '/profile', icon: '👤', label: 'Profile' },
        { path: '/settings', icon: '⚙️', label: 'Settings' },
      ]
    },
  ];

  return (
    <aside className="hidden md:flex flex-col w-64 bg-white border-r border-gray-200 h-screen fixed left-0 top-0 z-30">
      {/* Logo */}
      <div className="px-6 py-5 border-b border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center text-white font-bold text-lg">V</div>
          <div>
            <h1 className="text-lg font-bold text-gray-800">Vendo</h1>
            <p className="text-[10px] text-gray-400">Business Platform</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-3">
        {navSections.map(section => (
          <div key={section.title} className="mb-5">
            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider px-3 mb-2">{section.title}</p>
            {section.items.map(item => (
              <NavLink key={item.path} to={item.path} end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl mb-0.5 transition-all text-sm
                   ${isActive ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-gray-600 hover:bg-gray-50'}`
                }>
                <span className="text-lg">{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {item.badge > 0 && (
                  <span className="bg-red-500 text-white text-[10px] font-bold rounded-full px-1.5 py-0.5 min-w-[18px] text-center">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {/* User card */}
      <div className="p-4 border-t border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm">
            {vendor?.fullName?.[0] || 'V'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-800 truncate">{vendor?.businessName || 'My Business'}</p>
            <p className="text-[10px] text-gray-400">{vendor?.vendorId}</p>
          </div>
          <button onClick={logout} className="text-gray-400 hover:text-red-500 text-sm" title="Logout">🚪</button>
        </div>
      </div>
    </aside>
  );
}

export default function AppLayout({ children }) {
  const location = useLocation();

  return (
    <div className="min-h-screen bg-gray-50">
      <SandboxBanner />
      <DesktopSidebar />
      <main className="md:ml-64">
        <div key={location.pathname} className="page-enter-active">
          {children}
        </div>
      </main>
      <MobileNav />
    </div>
  );
}
