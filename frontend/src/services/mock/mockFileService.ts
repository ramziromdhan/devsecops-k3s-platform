import { ShareConfig, ShareResult } from '../../types/document';
import { generateUuid } from '../../utils/uuid';

export interface InitiateUploadResult {
  fileId: string;
  presignedUrl: string;
  expiresIn: string;
  storageKey: string;
}

export interface CompleteUploadResult {
  fileId: string;
  status: 'ready' | 'corrupted';
  sha256: string;
}

export interface DownloadTicketResult {
  downloadUrl: string;
  sha256Hash: string;
  expiresIn: string;
  message: string;
  filename: string;
}

/**
 * DEMO FILE & SHARING SERVICE:
 * Demonstrates the exact sequence required by backend file-service
 * without contacting internal MinIO or backend microservices.
 */
export async function mockInitiateUpload(
  originalName: string,
  sizeBytes: number,
  mimeType: string,
  sha256Hash: string
): Promise<InitiateUploadResult> {
  await new Promise((resolve) => setTimeout(resolve, 500));

  const fileId = generateUuid();
  const storageKey = `analyst@docvault.local/${fileId}`;

  // Demonstrates S3 presigned URL format as returned by file-service
  const presignedUrl = `https://minio.cluster.local:9000/uploads/${storageKey}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=DEMO&X-Amz-Date=20261119T000000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&X-Amz-Signature=demo_signature`;

  return {
    fileId,
    presignedUrl,
    expiresIn: '3600s',
    storageKey,
  };
}

export async function mockSimulatedS3Upload(
  _presignedUrl: string,
  _file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  // Simulate multipart / streamed PUT upload progress
  for (let percent = 10; percent <= 100; percent += 20) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    onProgress?.(percent);
  }
}

export async function mockCompleteUpload(
  fileId: string,
  declaredHash: string,
  simulateCorruption = false
): Promise<CompleteUploadResult> {
  await new Promise((resolve) => setTimeout(resolve, 700));

  if (simulateCorruption) {
    throw {
      status: 422,
      message: 'Integrity check failed. Object discarded from storage by backend.',
      declaredHash,
      computedHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    };
  }

  return {
    fileId,
    status: 'ready',
    sha256: declaredHash,
  };
}

export async function mockCreateShareLink(
  fileId: string,
  config: ShareConfig
): Promise<ShareResult> {
  await new Promise((resolve) => setTimeout(resolve, 500));

  // Generates 64-character hex token matching backend hex.EncodeToString(tokenBytes)
  const array = new Uint8Array(32);
  window.crypto.getRandomValues(array);
  const token = Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');

  const expiresDate = new Date(Date.now() + (config.expiresInHours || 24) * 3600 * 1000);

  return {
    shareId: generateUuid(),
    token,
    recipientEmail: config.recipientEmail,
    expiresAt: expiresDate.toISOString(),
    maxDownloads: config.maxDownloads || 5,
  };
}

export async function mockGetDownloadTicket(token: string): Promise<DownloadTicketResult> {
  await new Promise((resolve) => setTimeout(resolve, 600));

  const cleanToken = token.trim();
  if (cleanToken.length !== 64) {
    throw {
      status: 404,
      message: 'Invalid or expired share token (HTTP 404).',
    };
  }

  // Pre-configured mock shared document
  return {
    downloadUrl: `https://minio.cluster.local:9000/uploads/shared/${cleanToken}?X-Amz-Expires=300`,
    sha256Hash: '4a6b2837f89761e0b968db0c7f2beadbc5d96f92ea38992b952f447cf0fbf377',
    expiresIn: '300s',
    message: 'Verify SHA256 after download and call PATCH /download/:token/verify',
    filename: 'Secure-Security-Architecture-Briefing.pdf',
  };
}

export async function mockRecordIntegrityVerification(
  _token: string,
  verified: boolean
): Promise<{ verified: boolean; message: string }> {
  await new Promise((resolve) => setTimeout(resolve, 300));

  return {
    verified,
    message: 'Integrity verification recorded in backend download_logs.',
  };
}
