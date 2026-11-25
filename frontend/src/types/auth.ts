export type UserRole = 'user' | 'admin';

export interface User {
  id?: number;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
}

export interface BackendUserResponse {
  email: string;
  is_active: boolean;
  role: string;
}

export interface BackendAdminUserResponse {
  id: number;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface SessionInfo {
  tokenType: 'bearer';
  expiresInMinutes: number;
  issuedAt: string;
  expiresAt: string;
  remainingSeconds: number;
}

export interface AuthState {
  isAuthenticated: boolean;
  user: User | null;
  session: SessionInfo | null;
  isLoading: boolean;
}
