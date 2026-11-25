import { apiClient } from './client';
import {
  ShareRequestPayload,
  ShareResponse,
  DownloadTicketResponse,
  VerifyIntegrityResponse,
} from '../../types/document';
import { checkPresignedEndpoint } from './files';

/**
 * Creates a zero-trust share link for a finalized document.
 * POST /share
 * Body: { file_id, recipient_email, expires_in_hours, max_downloads }
 * Returns: { share_id, token, recipient_email, expires_at, max_downloads }
 */
export async function createShareLink(payload: ShareRequestPayload): Promise<ShareResponse> {
  return apiClient.request<ShareResponse>('/share', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Redeems a 64-character share token and retrieves a presigned S3 download ticket.
 * GET /download/:token
 * Headers: Authorization: Bearer <token> (authenticated user must match recipient_email)
 * Returns: { download_url, sha256_hash, expires_in, message }
 */
export async function getDownloadTicket(token: string): Promise<DownloadTicketResponse> {
  const cleanToken = token.trim();
  return apiClient.request<DownloadTicketResponse>(`/download/${cleanToken}`, {
    method: 'GET',
  });
}

/**
 * Fetches the binary file from the presigned S3 download URL.
 * Presigned URLs are self-authenticating, so NO Bearer token is attached.
 */
export async function downloadFileFromPresignedUrl(downloadUrl: string): Promise<Blob> {
  // Pre-flight check: verify hostname accessibility
  const check = checkPresignedEndpoint(downloadUrl);
  if (check.unreachable) {
    throw new Error(check.reason || 'Download storage endpoint unreachable from browser.');
  }

  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`Failed to download object from storage (HTTP ${response.status} ${response.statusText}).`);
  }

  return response.blob();
}

/**
 * Confirms or reports binary integrity after downloading and hashing the document.
 * PATCH /download/:token/verify
 * Headers: Authorization: Bearer <token>
 * Body: { integrity_verified: boolean }
 * Returns: { verified, message }
 */
export async function verifyIntegrity(
  token: string,
  verified: boolean
): Promise<VerifyIntegrityResponse> {
  const cleanToken = token.trim();
  return apiClient.request<VerifyIntegrityResponse>(`/download/${cleanToken}/verify`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ integrity_verified: verified }),
  });
}
