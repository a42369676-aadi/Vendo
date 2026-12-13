import { useState, useEffect, useCallback } from 'react';
import api from '../utils/api';

export function useApi(endpoint, options = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = useCallback(async () => {
    if (!endpoint) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.get(endpoint);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (!options.skip) {
      fetchData();
    }
  }, [fetchData, options.skip]);

  return { data, loading, error, refetch: fetchData };
}

export function useNotifications() {
  const { data, loading, refetch } = useApi('/notifications');
  
  const markRead = async (id) => {
    await api.put(`/notifications/${id}/read`);
    refetch();
  };

  const markAllRead = async () => {
    await api.put('/notifications/read-all');
    refetch();
  };

  return {
    notifications: data?.notifications || [],
    unreadCount: data?.unreadCount || 0,
    loading,
    markRead,
    markAllRead,
    refetch,
  };
}
