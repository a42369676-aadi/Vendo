export function formatCurrency(amount, compact = false) {
  if (amount === null || amount === undefined) return '₹0';
  const num = Number(amount);
  if (compact && num >= 100000) {
    return '₹' + (num / 100000).toFixed(1) + 'L';
  }
  if (compact && num >= 1000) {
    return '₹' + (num / 1000).toFixed(1) + 'K';
  }
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function formatDate(dateStr, format = 'short') {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (format === 'short') {
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  if (format === 'long') {
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  if (format === 'time') {
    return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  if (format === 'full') {
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' +
           date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('en-IN');
}

export function timeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now - date) / 1000);

  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return formatDate(dateStr);
}

export function maskMobile(mobile) {
  if (!mobile) return '';
  return mobile.slice(0, 2) + '****' + mobile.slice(-4);
}

export function maskCardNumber(last4) {
  return `•••• •••• •••• ${last4}`;
}

export function getInitials(name) {
  if (!name) return '?';
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

export function getTrustScoreColor(score) {
  if (score >= 700) return 'text-green-600';
  if (score >= 500) return 'text-yellow-600';
  if (score >= 300) return 'text-orange-600';
  return 'text-red-600';
}

export function getTrustScoreLabel(score) {
  if (score >= 700) return 'Excellent';
  if (score >= 500) return 'Good';
  if (score >= 300) return 'Fair';
  return 'Building';
}

export function getTransactionIcon(type) {
  const icons = {
    credit: '↓',
    debit: '↑',
    refund: '↩',
    settlement: '🏦',
    loan_disburse: '💰',
    loan_repay: '📤',
    card_payment: '💳',
    bill_payment: '📄',
    transfer: '↔',
  };
  return icons[type] || '•';
}

export function getTransactionColor(type) {
  if (['credit', 'loan_disburse', 'refund'].includes(type)) return 'text-green-600';
  return 'text-red-500';
}

export function generateDeviceInfo() {
  const ua = navigator.userAgent;
  let deviceType = 'web';
  if (/Mobile|Android|iPhone/i.test(ua)) deviceType = 'mobile';
  else if (/Tablet|iPad/i.test(ua)) deviceType = 'tablet';

  return {
    name: navigator.platform || 'Unknown',
    type: deviceType,
    deviceId: localStorage.getItem('vendo_device_id') || (() => {
      const id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);
      localStorage.setItem('vendo_device_id', id);
      return id;
    })(),
    userAgent: ua.substring(0, 100),
  };
}
