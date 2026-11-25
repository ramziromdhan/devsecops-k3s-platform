import { apiClient } from './client';

export interface BackendItem {
  id: number;
  title: string;
  description: string;
  owner_email: string;
  created_at: string;
}

/**
 * Lists all application items across all tenants (Administrator audit view).
 * GET /admin/items?limit=...&offset=...
 * Headers: Authorization: Bearer <token> (requires role=admin)
 */
export async function getAdminItems(limit = 50, offset = 0): Promise<BackendItem[]> {
  const params = new URLSearchParams({
    limit: limit.toString(),
    offset: offset.toString(),
  });
  return apiClient.request<BackendItem[]>(`/admin/items?${params.toString()}`, {
    method: 'GET',
  });
}

/**
 * Lists the authenticated user's own personal application items.
 * GET /items
 * Headers: Authorization: Bearer <token>
 */
export async function getUserItems(): Promise<BackendItem[]> {
  return apiClient.request<BackendItem[]>('/items', {
    method: 'GET',
  });
}
