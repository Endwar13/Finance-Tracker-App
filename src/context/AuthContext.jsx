import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setInMemoryToken } from '../utils/api.js';
import { useToast } from './ToastContext.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/session');
      if (data.authenticated && data.user) {
        if (data.token) {
          setInMemoryToken(data.token);
        }
        setUser(data.user);
        return data.user;
      }
      setInMemoryToken(null);
      setUser(null);
      return null;
    } catch {
      setInMemoryToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Listen for Google OAuth popup completion
  useEffect(() => {
    const handleMessage = async (event) => {
      const origin = event.origin || '';
      if (!origin.endsWith('.run.app') && !origin.includes('localhost') && !origin.includes('127.0.0.1')) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        if (event.data.token) {
          setInMemoryToken(event.data.token);
        }
        await refreshSession();
        if (event.data.mode === 'link') {
          showToast(`Akun Google (${event.data.google_email}) berhasil ditautkan.`, 'success');
        } else {
          showToast('Berhasil login dengan Google.', 'success');
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        showToast(event.data.error || 'Autentikasi Google gagal.', 'error');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [refreshSession, showToast]);

  const login = useCallback(async (payload) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: payload,
    });
    setInMemoryToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const registerOrg = useCallback(async (payload) => {
    const data = await apiRequest('/api/auth/register-org', {
      method: 'POST',
      body: payload,
    });
    setInMemoryToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setInMemoryToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        registerOrg,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
