import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../utils/api';
import { generateDeviceInfo } from '../utils/helpers';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [vendor, setVendor] = useState(null);
  const [creditLimit, setCreditLimit] = useState(null);
  const [rewards, setRewards] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const fetchUser = useCallback(async () => {
    try {
      const token = api.getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      const data = await api.get('/auth/me');
      setVendor(data.vendor);
      setCreditLimit(data.creditLimit);
      setRewards(data.rewards);
      setIsAuthenticated(true);
    } catch (err) {
      api.setToken(null);
      setIsAuthenticated(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const sendOtp = async (mobile) => {
    return await api.post('/auth/send-otp', { mobile });
  };

  const verifyOtp = async (mobile, otp) => {
    const deviceInfo = generateDeviceInfo();
    const data = await api.post('/auth/verify-otp', { mobile, otp, deviceInfo });
    api.setToken(data.token);
    setVendor(data.vendor);
    setIsAuthenticated(true);
    return data;
  };

  const updateProfile = async (profileData) => {
    const data = await api.put('/auth/profile', profileData);
    await fetchUser();
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', {});
    } catch (e) {}
    api.setToken(null);
    setVendor(null);
    setIsAuthenticated(false);
    setCreditLimit(null);
    setRewards(null);
  };

  const logoutAll = async () => {
    try {
      await api.post('/auth/logout-all', {});
    } catch (e) {}
    api.setToken(null);
    setVendor(null);
    setIsAuthenticated(false);
  };

  return (
    <AuthContext.Provider value={{
      vendor, creditLimit, rewards, loading, isAuthenticated,
      sendOtp, verifyOtp, updateProfile, logout, logoutAll, fetchUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

export default AuthContext;
