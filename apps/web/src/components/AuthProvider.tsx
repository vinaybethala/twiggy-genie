'use client';

import type { AuthUserDto } from '@twiggy/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  ApiClientError,
  apiClient,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '@/lib/api';

interface AuthContextValue {
  user: AuthUserDto | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  setSession: (token: string, user: AuthUserDto) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setError(null);
      setLoading(false);
      return;
    }

    try {
      const { user: fetched } = await apiClient.getMe();
      setUser(fetched);
      setError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        clearStoredToken();
        setUser(null);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load account state');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const setSession = useCallback((token: string, nextUser: AuthUserDto) => {
    setStoredToken(token);
    setUser(nextUser);
    setError(null);
    setLoading(false);
  }, []);

  const signOut = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.includes('token')) {
        void refresh();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const value = useMemo(
    () => ({ user, loading, error, refresh, setSession, signOut }),
    [user, loading, error, refresh, setSession, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
