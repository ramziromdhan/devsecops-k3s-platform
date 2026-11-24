import React, { createContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { User, SessionInfo, AuthState } from '../types/auth';
import { apiClient } from '../services/api/client';
import * as authApi from '../services/api/auth';

interface AuthContextType extends AuthState {
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  renewSession: () => void;
  warningVisible: boolean;
  dismissWarning: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // In-memory token & session storage (zero localStorage or sessionStorage persistence)
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [warningVisible, setWarningVisible] = useState<boolean>(false);

  const logout = useCallback(() => {
    apiClient.clearToken();
    setUser(null);
    setSession(null);
    setWarningVisible(false);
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

  const renewSession = useCallback(() => {
    if (!user) return;
    const now = new Date();
    setSession({
      tokenType: 'bearer',
      expiresInMinutes: 15,
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
      remainingSeconds: 15 * 60,
    });
    setWarningVisible(false);
  }, [user]);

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
        warningVisible,
        dismissWarning,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
