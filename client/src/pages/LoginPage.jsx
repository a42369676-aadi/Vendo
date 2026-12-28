import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/';
  const { sendOtp, verifyOtp, isAuthenticated } = useAuth();
  const [step, setStep] = useState('mobile'); // mobile | otp
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const otpRefs = useRef([]);

  useEffect(() => {
    if (isAuthenticated) navigate(redirectTo, { replace: true });
  }, [isAuthenticated, navigate, redirectTo]);

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (mobile.length !== 10) return toast.error('Enter valid 10-digit mobile number');
    setLoading(true);
    try {
      const res = await sendOtp(mobile);
      toast.success(res.note || 'OTP sent!');
      setStep('otp');
      setCountdown(30);
      setTimeout(() => otpRefs.current[0]?.focus(), 100);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index, value) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
    // Auto-submit when all filled
    if (newOtp.every(d => d) && index === 5) {
      handleVerifyOtp(newOtp.join(''));
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (otpString) => {
    const code = otpString || otp.join('');
    if (code.length !== 6) return toast.error('Enter complete 6-digit OTP');
    setLoading(true);
    try {
      const res = await verifyOtp(mobile, code);
      toast.success('Welcome to Vendo! 🎉');
      if (res.isNewUser && redirectTo === '/') {
        navigate('/onboarding', { replace: true });
      } else {
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      toast.error(err.message);
      setOtp(['', '', '', '', '', '']);
      otpRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    const demoMobile = '9876543210';
    setLoading(true);
    try {
      try {
        await sendOtp(demoMobile);
      } catch (err) {
        // Ignore cooldown if an OTP was already generated recently
        if (!String(err.message || '').toLowerCase().includes('wait')) {
          throw err;
        }
      }
      await verifyOtp(demoMobile, '123456');
      toast.success('Signed in to Sandbox Demo Vendor! 🎉');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-primary-600 to-primary-800 flex flex-col">
      {/* Header */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 pt-16 pb-8">
        <div className="w-20 h-20 bg-white rounded-2xl flex items-center justify-center mb-6 shadow-lg">
          <span className="text-4xl font-bold text-primary-600">V</span>
        </div>
        <h1 className="text-3xl font-bold text-white mb-2">Vendo</h1>
        <p className="text-primary-200 text-sm text-center">Digital Business Platform for Vendors</p>
      </div>

      {/* Form Card */}
      <div className="bg-white rounded-t-3xl px-6 pt-8 pb-10 safe-bottom">
        {step === 'mobile' ? (
          <form onSubmit={handleSendOtp}>
            <h2 className="text-xl font-bold text-gray-800 mb-1">Welcome!</h2>
            <p className="text-sm text-gray-500 mb-6">Enter your mobile number to get started</p>
            
            <div className="mb-4">
              <label className="text-sm font-medium text-gray-600 mb-1.5 block">Mobile Number</label>
              <div className="flex items-center input-field !px-0 !bg-gray-50">
                <span className="pl-4 pr-2 text-gray-500 font-medium border-r border-gray-200">+91</span>
                <input
                  type="tel"
                  value={mobile}
                  onChange={e => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="Enter 10-digit number"
                  className="flex-1 pl-3 bg-transparent outline-none text-gray-800 placeholder-gray-400"
                  autoFocus
                  inputMode="numeric"
                />
              </div>
            </div>

            <button type="submit" disabled={loading || mobile.length !== 10}
              className="btn-primary w-full text-base">
              {loading ? '⏳ Sending...' : 'Send OTP →'}
            </button>

            <div className="mt-4 p-3 bg-amber-50 rounded-xl space-y-2">
              <p className="text-xs text-amber-700 text-center">
                🔒 Sandbox: Use any valid 10-digit number. OTP is <strong>123456</strong>
              </p>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  disabled={loading}
                  className="btn-outline w-full py-2 text-sm"
                >
                  {loading ? '⏳ Signing in...' : '⚡ Quick Demo Login (Sandbox)'}
                </button>
              )}
            </div>
          </form>
        ) : (
          <div>
            <button onClick={() => { setStep('mobile'); setOtp(['','','','','','']); }}
              className="text-sm text-primary-600 font-medium mb-4 flex items-center gap-1">
              ← Change Number
            </button>
            <h2 className="text-xl font-bold text-gray-800 mb-1">Verify OTP</h2>
            <p className="text-sm text-gray-500 mb-6">Enter 6-digit code sent to +91 {mobile}</p>

            <div className="flex gap-2 justify-center mb-6">
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={el => otpRefs.current[i] = el}
                  type="tel"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={e => handleOtpChange(i, e.target.value)}
                  onKeyDown={e => handleOtpKeyDown(i, e)}
                  className="w-12 h-14 text-center text-xl font-bold border-2 border-gray-200 rounded-xl focus:border-primary-500 focus:ring-2 focus:ring-primary-100 transition-all"
                />
              ))}
            </div>

            <button onClick={() => handleVerifyOtp()} disabled={loading || otp.some(d => !d)}
              className="btn-primary w-full text-base mb-4">
              {loading ? '⏳ Verifying...' : 'Verify & Continue →'}
            </button>

            <div className="text-center">
              {countdown > 0 ? (
                <p className="text-sm text-gray-400">Resend OTP in {countdown}s</p>
              ) : (
                <button onClick={handleSendOtp} disabled={loading}
                  className="text-sm text-primary-600 font-medium">Resend OTP</button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
