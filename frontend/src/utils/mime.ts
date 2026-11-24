// Matches backend allowed MIME types: application/pdf, image/png, image/jpeg, text/plain, text/csv
export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
  'text/csv',
] as const;

export const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB (from backend)

export function isMimeTypeAllowed(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.includes(mimeType as any);
}

export function getMimeTypeLabel(mimeType: string): string {
  switch (mimeType) {
    case 'application/pdf':
      return 'PDF Document';
    case 'image/png':
      return 'PNG Image';
    case 'image/jpeg':
      return 'JPEG Image';
    case 'text/plain':
      return 'Plain Text';
    case 'text/csv':
      return 'CSV Spreadsheet';
    default:
      return mimeType || 'Unknown';
  }
}
