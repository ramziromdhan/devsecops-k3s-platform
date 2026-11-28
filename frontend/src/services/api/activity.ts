import { apiClient } from './client';

export type ActivityEventType = 'UPLOAD' | 'SHARE' | 'DOWNLOAD';

export interface ActivityEvent {
  id: string;
  event_type: ActivityEventType;
  file_name: string;
  actor: string;
  recipient?: string;
  occurred_at: string;
}

export interface ActivityLogsResponse {
  events: ActivityEvent[];
  limit: number;
  offset: number;
}

/**
 * GET /admin/activity-logs?limit=...&offset=...&event_type=...
 * Requires admin role (verified by file-service).
 */
export async function getActivityLogs(
  limit = 50,
  offset = 0,
  eventType?: ActivityEventType
): Promise<ActivityLogsResponse> {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (eventType) {
    params.set('event_type', eventType);
  }
  return apiClient.request<ActivityLogsResponse>(`/admin/activity-logs?${params.toString()}`, {
    method: 'GET',
  });
}
