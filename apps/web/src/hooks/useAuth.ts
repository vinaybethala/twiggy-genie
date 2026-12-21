'use client';

import type { AuthUserDto } from '@twiggy/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, apiClient, clearStoredToken, getStoredToken } from '@/lib/api';

interface UseAuthState {
  user: AuthUserDto | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => void;
}

export function useAuth(): UseAuthState {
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

    setLoading(true);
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

  const signOut = useCallback(() => {
    clearStoredToken();
    setUser(null);
    setError(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { user, loading, error, refresh, signOut };
}
