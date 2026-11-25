export interface NormalizedApiError {
  status: number;
  message: string;
  isRateLimit: boolean;
  retryAfterSeconds?: number;
  raw?: unknown;
}
