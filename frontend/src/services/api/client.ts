import { NormalizedApiError } from '../../types/api';

const SESSION_TOKEN_KEY = 'docvault_access_token';

class ApiClient {
  private inMemoryToken: string | null = null;
  private baseUrl: string = import.meta.env.VITE_API_BASE_URL || '';

  setToken(token: string | null): void {
    this.inMemoryToken = token;
    try {
      if (token) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
      }
    } catch {
      // Ignore storage errors if sessionStorage is restricted
    }
  }

  getToken(): string | null {
    if (this.inMemoryToken) {
      return this.inMemoryToken;
    }
    try {
      const stored = sessionStorage.getItem(SESSION_TOKEN_KEY);
      if (stored) {
        this.inMemoryToken = stored;
        return stored;
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  }

  clearToken(): void {
    this.inMemoryToken = null;
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers = new Headers(options.headers || {});

    // Attach in-memory Bearer token if available and not explicitly provided
    if (this.inMemoryToken && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${this.inMemoryToken}`);
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
      });
    } catch (networkError: any) {
      throw {
        status: 0,
        message: 'Network connection failure or gateway unreachable.',
        isRateLimit: false,
        raw: networkError,
      } as NormalizedApiError;
    }

    if (!response.ok) {
      const normalizedError = await this.normalizeError(response);

      // Handle 401 Unauthorized globally: clear token and notify auth context
      if (response.status === 401) {
        this.clearToken();
        window.dispatchEvent(new CustomEvent('docvault:unauthorized'));
      }

      throw normalizedError;
    }

    // 204 No Content
    if (response.status === 204) {
      return {} as T;
    }

    // Parse JSON
    try {
      return (await response.json()) as T;
    } catch {
      return {} as T;
    }
  }

  private async normalizeError(response: Response): Promise<NormalizedApiError> {
    const status = response.status;
    let message = `Request failed with status ${status}`;
    let isRateLimit = status === 429;
    let raw: unknown = null;

    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body = await response.json();
        raw = body;

        // FastAPI standard detail
        if (body.detail) {
          if (typeof body.detail === 'string') {
            message = body.detail;
          } else if (Array.isArray(body.detail)) {
            // Pydantic validation error array
            message = body.detail
              .map((err: any) => `${err.loc?.join('.') || 'field'}: ${err.msg}`)
              .join(', ');
          }
        } else if (body.error && typeof body.error === 'string') {
          // Go / Gin standard error
          message = body.error;
        }
      } else {
        // Plain text or HTML from gateway
        const text = await response.text();
        if (text && text.length < 200 && !text.includes('<html')) {
          message = text.trim();
        }
      }
    } catch {
      // Fallback
    }

    // Standardized gateway messages for known statuses if message is generic
    if (status === 429) {
      isRateLimit = true;
      if (message.includes('failed with status 429')) {
        message = 'Gateway rate limit reached. Please wait before retrying.';
      }
    } else if (status === 401 && message.includes('failed with status 401')) {
      message = 'Invalid credentials or session expired.';
    } else if (status === 403 && message.includes('failed with status 403')) {
      message = 'Access forbidden by security policy.';
    } else if (status === 404 && message.includes('failed with status 404')) {
      message = 'Resource not found.';
    } else if ((status === 502 || status === 504) && message.includes('failed with status')) {
      message = 'Gateway communication timeout with upstream service.';
    }

    return {
      status,
      message,
      isRateLimit,
      retryAfterSeconds: isRateLimit ? 60 : undefined,
      raw,
    };
  }
}

export const apiClient = new ApiClient();
