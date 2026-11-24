import { sha256 } from 'js-sha256';

/**
 * Genuine incremental SHA-256 calculation for browser File/Blob objects.
 * Reads the file in 2 MB chunks using slice() and arrayBuffer() to avoid loading
 * large files into memory all at once.
 */
export async function calculateFileSha256Incremental(
  file: File,
  onProgress?: (percent: number) => void,
  chunkSize = 2 * 1024 * 1024 // 2 MB per slice
): Promise<string> {
  const hasher = sha256.create();
  const totalBytes = file.size;

  if (totalBytes === 0) {
    onProgress?.(100);
    return hasher.hex();
  }

  let offset = 0;

  while (offset < totalBytes) {
    const end = Math.min(offset + chunkSize, totalBytes);
    const slice = file.slice(offset, end);
    const buffer = await slice.arrayBuffer();

    hasher.update(buffer);

    offset = end;
    if (onProgress) {
      onProgress(Math.min(100, Math.round((offset / totalBytes) * 100)));
    }
  }

  return hasher.hex();
}

/**
 * Legacy/fallback calculation using incremental engine under the hood.
 */
export async function calculateFileSha256(file: File): Promise<string> {
  return calculateFileSha256Incremental(file);
}

/**
 * Case-insensitive comparison of cryptographic hashes.
 */
export function compareHashes(declared: string, computed: string): boolean {
  if (!declared || !computed) return false;
  return declared.trim().toLowerCase() === computed.trim().toLowerCase();
}

/**
 * Format 64-character hash for display (e.g. e3b0c442...b855)
 */
export function truncateHash(hash: string, start = 8, end = 8): string {
  if (!hash || hash.length <= start + end) return hash;
  return `${hash.slice(0, start)}...${hash.slice(-end)}`;
}
