  import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';

const categories = [
  { id: 'food', icon: '🍲', label: 'Food & Beverages' },
  { id: 'grocery', icon: '🛒', label: 'Grocery & Kirana' },
  { id: 'clothing', icon: '👕', label: 'Clothing & Textiles' },
  { id: 'electronics', icon: '📱', label: 'Electronics' },
  { id: 'fruits', icon: '🍎', label: 'Fruits & Vegetables' },
  { id: 'services', icon: '🔧', label: 'Services' },
  { id: 'beauty', icon: '💇', label: 'Beauty & Salon' },
  { id: 'medical', icon: '💊', label: 'Medical Store' },
  { id: 'stationery', icon: '📚', label: 'Stationery' },
  { id: 'other', icon: '🏪', label: 'Other' },
];

const durations = ['Less than 1 year', '1-3 years', '3-5 years', '5-10 years', 'More than 10 years'];

export default function OnboardingPage() {
  const navigate = useNavigate();
  const { updateProfile } = useAuth();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    businessName: '',
    businessCategory: '',
    businessLocation: '',
    businessDuration: '',
  });

  const handleSubmit = async () => {
    if (!form.fullName || !form.businessName) return toast.error('Please fill required fields');
    setLoading(true);
    try {
      await updateProfile(form);
      toast.success('Profile created successfully! 🎉');
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white">
      {/* Progress */}
      <div className="px-6 pt-6">
        <div className="flex gap-2 mb-8">
          {[1, 2, 3].map(s => (
            <div key={s} className={`flex-1 h-1.5 rounded-full ${s <= step ? 'bg-primary-500' : 'bg-gray-200'}`} />
          ))}
        </div>
      </div>

      <div className="px-6">
        {step === 1 && (
          <div className="animate-fade-in">
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Personal Details</h2>
            <p className="text-sm text-gray-500 mb-8">Tell us about yourself</p>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-600 mb-1.5 block">Full Name *</label>
                <input type="text" value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Enter your full name" className="input-field" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600 mb-1.5 block">Business Location</label>
                <input type="text" value={form.businessLocation} onChange={e => setForm({ ...form, businessLocation: e.target.value })}
                  placeholder="City or area" className="input-field" />
              </div>
            </div>

            <button onClick={() => form.fullName ? setStep(2) : toast.error('Enter your name')}
              className="btn-primary w-full mt-8">Continue →</button>
          </div>
        )}

        {step === 2 && (
          <div className="animate-fade-in">
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Business Details</h2>
            <p className="text-sm text-gray-500 mb-8">Tell us about your business</p>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-600 mb-1.5 block">Business Name *</label>
                <input type="text" value={form.businessName} onChange={e => setForm({ ...form, businessName: e.target.value })}
                  placeholder="Your shop or business name" className="input-field" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-600 mb-1.5 block">Category</label>
                <div className="grid grid-cols-2 gap-2">
                  {categories.map(cat => (
                    <button key={cat.id} onClick={() => setForm({ ...form, businessCategory: cat.id })}
                      className={`flex items-center gap-2 p-3 rounded-xl border-2 text-left text-sm transition-all ${
                        form.businessCategory === cat.id ? 'border-primary-500 bg-primary-50 text-primary-700' : 'border-gray-200 hover:border-gray-300'
                      }`}>
                      <span>{cat.icon}</span>
                      <span className="text-xs font-medium">{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button onClick={() => setStep(1)} className="btn-secondary flex-1">← Back</button>
              <button onClick={() => form.businessName ? setStep(3) : toast.error('Enter business name')}
                className="btn-primary flex-1">Continue →</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="animate-fade-in">
            <h2 className="text-2xl font-bold text-gray-800 mb-2">Business Duration</h2>
            <p className="text-sm text-gray-500 mb-8">How long have you been in business?</p>

            <div className="space-y-2">
              {durations.map(d => (
                <button key={d} onClick={() => setForm({ ...form, businessDuration: d })}
                  className={`w-full text-left p-4 rounded-xl border-2 transition-all ${
                    form.businessDuration === d ? 'border-primary-500 bg-primary-50' : 'border-gray-200 hover:border-gray-300'
                  }`}>
                  <span className="text-sm font-medium">{d}</span>
                </button>
              ))}
            </div>

            <div className="flex gap-3 mt-8 pb-8">
              <button onClick={() => setStep(2)} className="btn-secondary flex-1">← Back</button>
              <button onClick={handleSubmit} disabled={loading}
                className="btn-primary flex-1">
                {loading ? '⏳ Setting up...' : 'Complete Setup ✓'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
