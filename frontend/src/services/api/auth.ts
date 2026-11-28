import { apiClient } from './client';
import { TokenResponse, BackendUserResponse, BackendAdminUserResponse } from '../../types/auth';

export interface RegisterResponse {
  message: string;
  email: string;
}

/**
 * Registers a new user account with the backend.
 * POST /auth/register
 * Content-Type: application/json
 * Body: { email, password }
 */
export async function register(email: string, password: string): Promise<RegisterResponse> {
  return apiClient.request<RegisterResponse>('/auth/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email.trim(),
      password,
    }),
  });
}

/**
 * Authenticates with the backend via OAuth2 password grant.
 * POST /auth/token
 * Content-Type: application/x-www-form-urlencoded
 * Body: username (email) & password
 */
export async function login(username: string, password: string): Promise<TokenResponse> {
  const formBody = new URLSearchParams();
  formBody.append('username', username.trim());
  formBody.append('password', password);

  return apiClient.request<TokenResponse>('/auth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: formBody.toString(),
  });
}

/**
 * Fetches the authenticated user profile and authoritative database role.
 * GET /auth/me
 * Headers: Authorization: Bearer <token>
 */
export async function getMe(): Promise<BackendUserResponse> {
  return apiClient.request<BackendUserResponse>('/auth/me', {
    method: 'GET',
  });
}

/**
 * Renews the currently valid JWT for another 15 minutes.
 * POST /auth/refresh
 * Headers: Authorization: Bearer <token>
 */
export async function refreshToken(): Promise<TokenResponse> {
  return apiClient.request<TokenResponse>('/auth/refresh', {
    method: 'POST',
  });
}

/**
 * Lists registered users for administrators.
 * GET /auth/admin/users?limit=...&offset=...
 * Headers: Authorization: Bearer <token> (requires role=admin)
 */
export async function getAdminUsers(limit = 50, offset = 0): Promise<BackendAdminUserResponse[]> {
  const params = new URLSearchParams({
    limit: limit.toString(),
    offset: offset.toString(),
  });
  return apiClient.request<BackendAdminUserResponse[]>(`/auth/admin/users?${params.toString()}`, {
    method: 'GET',
  });
}

/**
 * Updates a user account activation status.
 * PATCH /auth/admin/users/:userId/status
 * Headers: Authorization: Bearer <token> (requires role=admin)
 * Body: { is_active: boolean }
 */
export async function patchUserStatus(userId: number, isActive: boolean): Promise<{ id: number; is_active: boolean }> {
  return apiClient.request<{ id: number; is_active: boolean }>(`/auth/admin/users/${userId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ is_active: isActive }),
  });
}
