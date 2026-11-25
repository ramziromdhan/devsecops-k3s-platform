import { apiClient } from './client';
import {
  InitiateUploadPayload,
  InitiateUploadResponse,
  CompleteUploadResponse,
} from '../../types/document';

/**
 * Checks if a presigned URL references an internal cluster endpoint
 * that is unresolvable or inaccessible from an external browser.
 */
export function checkPresignedEndpoint(presignedUrl: string): {
  unreachable: boolean;
  hostname: string;
  reason?: string;
} {
  try {
    const url = new URL(presignedUrl);
    const host = url.hostname.toLowerCase();

    // Internal cluster DNS names not resolvable on public internet / external host
    if (
      host === 'minio' ||
      host.endsWith('.cluster.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return {
        unreachable: true,
        hostname: host,
        reason: `Presigned URL points to internal Kubernetes DNS "${url.host}". In this deployment environment, MINIO_PUBLIC_ENDPOINT is not configured or set to an internal service, making direct browser PUT unreachable.`,
      };
    }

    return {
      unreachable: false,
      hostname: host,
    };
  } catch {
    return {
      unreachable: true,
      hostname: 'unknown',
      reason: 'Invalid presigned URL format returned by backend.',
    };
  }
}

/**
 * Initiates file upload ticket with the backend.
 * POST /files/initiate
 * Body: { original_name, size_bytes, mime_type, sha256_hash }
 * Returns: { file_id, presigned_url, expires_in, storage_key }
 */
export async function initiateUpload(
  payload: InitiateUploadPayload
): Promise<InitiateUploadResponse> {
  return apiClient.request<InitiateUploadResponse>('/files/initiate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Directly uploads binary file bytes to object storage via presigned PUT URL.
 * Presigned URLs are self-authenticating, so NO Bearer token is attached.
 * Tracks upload progress via XMLHttpRequest.
 */
export async function uploadToPresignedUrl(
  presignedUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  // Pre-flight check: verify hostname accessibility
  const check = checkPresignedEndpoint(presignedUrl);
  if (check.unreachable) {
    throw new Error(check.reason || 'Storage endpoint unreachable from browser.');
  }

  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', presignedUrl, true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
          onProgress(percent);
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(
          new Error(
            `Object storage transfer returned HTTP ${xhr.status} ${xhr.statusText}. Please verify MinIO bucket permissions and CORS.`
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Network transfer failed while sending bytes to object storage. This usually indicates an unreachable host or missing CORS configuration on MinIO.'
        )
      );
    };

    xhr.ontimeout = () => {
      reject(new Error('Object storage transfer timed out.'));
    };

    xhr.send(file);
  });
}

/**
 * Finalizes file upload on backend and triggers server-side SHA-256 verification.
 * POST /files/:id/complete
 * Headers: Authorization: Bearer <token>
 * Returns: { file_id, status: "ready" | "corrupted", sha256 }
 */
export async function completeUpload(fileId: string): Promise<CompleteUploadResponse> {
  return apiClient.request<CompleteUploadResponse>(`/files/${fileId}/complete`, {
    method: 'POST',
  });
}
