import React, { createContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { User, SessionInfo, AuthState } from '../types/auth';
import { apiClient } from '../services/api/client';
import * as authApi from '../services/api/auth';
import { useToast } from '../hooks/useToast';

interface AuthContextType extends AuthState {
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  renewSession: () => Promise<void>;
  isRenewing: boolean;
  warningVisible: boolean;
  dismissWarning: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

function parseJwtTimestamps(token: string): { expMs: number; iatMs: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { exp?: unknown; iat?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return null;
    }
    const expMs = payload.exp * 1000;
    const iatMs =
      typeof payload.iat === 'number' && Number.isFinite(payload.iat)
        ? payload.iat * 1000
        : expMs - 15 * 60 * 1000;
    return { expMs, iatMs };
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Token persisted in tab-scoped sessionStorage and verified via /auth/me on reload
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(apiClient.getToken()));
  const [isRenewing, setIsRenewing] = useState<boolean>(false);
  const renewingRef = useRef<boolean>(false);
  const [warningVisible, setWarningVisible] = useState<boolean>(false);
  const { showToast } = useToast();

  const logout = useCallback(() => {
    apiClient.clearToken();
    setUser(null);
    setSession(null);
    setWarningVisible(false);
  }, []);

  // Restore and verify session on application mount when a token exists in sessionStorage
  useEffect(() => {
    const storedToken = apiClient.getToken();
    if (!storedToken) {
      setIsLoading(false);
      return;
    }

    const timestamps = parseJwtTimestamps(storedToken);
    if (!timestamps || timestamps.expMs <= Date.now()) {
      apiClient.clearToken();
      setUser(null);
      setSession(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        const me = await authApi.getMe();
        if (cancelled) return;

        const remainingSeconds = Math.floor((timestamps.expMs - Date.now()) / 1000);
        if (remainingSeconds <= 0) {
          apiClient.clearToken();
          setUser(null);
          setSession(null);
          return;
        }

        const userObj: User = {
          email: me.email,
          role: me.role === 'admin' ? 'admin' : 'user',
          isActive: me.is_active,
        };

        const sessionObj: SessionInfo = {
          tokenType: 'bearer',
          expiresInMinutes: 15,
          issuedAt: new Date(timestamps.iatMs).toISOString(),
          expiresAt: new Date(timestamps.expMs).toISOString(),
          remainingSeconds,
        };

        setUser(userObj);
        setSession(sessionObj);
        setWarningVisible(remainingSeconds <= 60);
      } catch {
        if (cancelled) return;
        apiClient.clearToken();
        setUser(null);
        setSession(null);
        setWarningVisible(false);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for global 401 unauthorized events dispatched by ApiClient
  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('docvault:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('docvault:unauthorized', handleUnauthorized);
    };
  }, [logout]);

  // Active session countdown timer (15 minutes lifetime based on backend HS256 JWT contract)
  useEffect(() => {
    if (!session) return;

    const interval = setInterval(() => {
      setSession((prev) => {
        if (!prev) return null;
        const newRemaining = prev.remainingSeconds - 1;

        // Show session expiration warning at 60 seconds
        if (newRemaining <= 60 && newRemaining > 0) {
          setWarningVisible(true);
        }

        // Expire session at 0
        if (newRemaining <= 0) {
          apiClient.clearToken();
          setUser(null);
          setWarningVisible(false);
          return null;
        }

        return {
          ...prev,
          remainingSeconds: newRemaining,
        };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [session]);

  const login = useCallback(async (username: string, password: string) => {
    setIsLoading(true);
    try {
      // 1. Authenticate with real POST /auth/token (application/x-www-form-urlencoded)
      const tokenResponse = await authApi.login(username, password);

      // 2. Securely store JWT in memory ONLY (never written to web storage)
      apiClient.setToken(tokenResponse.access_token);

      // 3. Retrieve authoritative claims from real GET /auth/me
      const me = await authApi.getMe();

      const userObj: User = {
        email: me.email,
        role: me.role === 'admin' ? 'admin' : 'user',
        isActive: me.is_active,
      };

      const now = new Date();
      const sessionObj: SessionInfo = {
        tokenType: 'bearer',
        expiresInMinutes: 15,
        issuedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
        remainingSeconds: 15 * 60,
      };

      setUser(userObj);
      setSession(sessionObj);
      setWarningVisible(false);
    } catch (err) {
      apiClient.clearToken();
      setUser(null);
      setSession(null);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const renewSession = useCallback(async () => {
    if (!user || !apiClient.getToken() || renewingRef.current) {
      return;
    }

    renewingRef.current = true;
    setIsRenewing(true);
    try {
      const tokenResponse = await authApi.refreshToken();
      const timestamps = parseJwtTimestamps(tokenResponse.access_token);
      if (!timestamps || timestamps.expMs <= Date.now()) {
        throw new Error('Received invalid or expired session token.');
      }

      apiClient.setToken(tokenResponse.access_token);

      const remainingSeconds = Math.max(1, Math.floor((timestamps.expMs - Date.now()) / 1000));
      setSession({
        tokenType: 'bearer',
        expiresInMinutes: 15,
        issuedAt: new Date(timestamps.iatMs).toISOString(),
        expiresAt: new Date(timestamps.expMs).toISOString(),
        remainingSeconds,
      });
      setWarningVisible(remainingSeconds <= 60);
    } catch (err: any) {
      // Sur 401, ApiClient déclenche déjà docvault:unauthorized → logout().
      // Sur erreur réseau ou autre, on ne simule jamais de prolongation et on informe l'utilisateur.
      if (err?.status !== 401) {
        showToast(
          'error',
          'Session Renewal Failed',
          err?.message || 'Unable to renew your session. Your current token expiration remains unchanged.'
        );
      }
    } finally {
      renewingRef.current = false;
      setIsRenewing(false);
    }
  }, [user, showToast]);

  const dismissWarning = useCallback(() => {
    setWarningVisible(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated: !!user,
        user,
        session,
        isLoading,
        login,
        logout,
        renewSession,
        isRenewing,
        warningVisible,
        dismissWarning,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
