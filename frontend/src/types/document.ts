export interface FileMetadata {
  name: string;
  sizeBytes: number;
  mimeType: string;
  sha256Hash: string;
}

export type UploadStep = 'select' | 'hashing' | 'uploading' | 'verifying' | 'completed' | 'failed';

export interface UploadState {
  file: File | null;
  step: UploadStep;
  progressPercent: number;
  sha256Hash: string | null;
  error: string | null;
  fileId: string | null;
  storageKey: string | null;
}

export interface InitiateUploadPayload {
  original_name: string;
  size_bytes: number;
  mime_type: string;
  sha256_hash: string;
}

export interface InitiateUploadResponse {
  file_id: string;
  presigned_url: string;
  expires_in: string;
  storage_key: string;
}

export interface CompleteUploadResponse {
  file_id: string;
  status: string;
  sha256: string;
}

export interface ShareConfig {
  recipientEmail: string;
  expiresInHours?: number;
  maxDownloads?: number;
}

export interface ShareResult {
  shareId: string;
  token: string;
  recipientEmail: string;
  expiresAt: string;
  maxDownloads: number;
}

export interface ShareRequestPayload {
  file_id: string;
  recipient_email: string;
  expires_in_hours?: number;
  max_downloads?: number;
}

export interface ShareResponse {
  share_id: string;
  token: string;
  recipient_email: string;
  expires_at: string;
  max_downloads: number;
}

export interface DownloadTicketResponse {
  download_url: string;
  sha256_hash: string;
  expires_in: string;
  message: string;
}

export interface VerifyIntegrityPayload {
  integrity_verified: boolean;
}

export interface VerifyIntegrityResponse {
  verified: boolean;
  message: string;
}

export interface LocalActivityRecord {
  id: string;
  type: 'upload' | 'share' | 'download';
  filename: string;
  timestamp: string;
  details: string;
  hash?: string;
  token?: string;
}
