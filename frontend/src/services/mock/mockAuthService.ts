import { User, SessionInfo } from '../../types/auth';
import { MOCK_USERS } from '../../mock/authData';

let loginAttemptsCount = 0;
let lastLoginAttemptTime = 0;

export interface LoginResult {
  user: User;
  session: SessionInfo;
  token: string;
}

/**
 * DEMO AUTHENTICATION SERVICE:
 * Simulates POST /auth/token (application/x-www-form-urlencoded).
 * Does not make real network calls or store persistent credentials.
 */
export async function mockLogin(username: string, password: string): Promise<LoginResult> {
  // Simulate network latency
  await new Promise((resolve) => setTimeout(resolve, 600));

  const now = Date.now();
  // Simulate gateway rate limiting: 5 requests / min (burst 3)
  if (now - lastLoginAttemptTime < 60000) {
    loginAttemptsCount++;
    if (loginAttemptsCount > 4) {
      throw {
        status: 429,
        message: 'Gateway rate limit exceeded (HTTP 429). Too many login attempts. Please wait 60 seconds.',
        isRateLimit: true,
        retryAfterSeconds: 60,
      };
    }
  } else {
    loginAttemptsCount = 1;
  }
  lastLoginAttemptTime = now;

  const normalizedEmail = username.trim().toLowerCase();

  // Check known mock users or permit dynamic login for demonstration
  let matchedUser = MOCK_USERS[normalizedEmail];

  if (!matchedUser) {
    if (password.length >= 8 && normalizedEmail.includes('@')) {
      matchedUser = {
        id: Math.floor(Math.random() * 1000) + 200,
        email: normalizedEmail,
        role: normalizedEmail.startsWith('admin') ? 'admin' : 'user',
        isActive: true,
        createdAt: new Date().toISOString(),
        passwordHint: 'Any valid password (>= 8 chars)',
      };
    } else {
      throw {
        status: 401,
        message: 'Incorrect credentials or account is disabled (HTTP 401).',
        isRateLimit: false,
      };
    }
  }

  if (!matchedUser.isActive) {
    throw {
      status: 401,
      message: 'Incorrect credentials or account is disabled (HTTP 401).',
      isRateLimit: false,
    };
  }

  // 15-minute simulated token lifetime matching backend ACCESS_TOKEN_EXPIRE_MINUTES = 15
  const issuedDate = new Date();
  const expireDate = new Date(issuedDate.getTime() + 15 * 60 * 1000);

  const session: SessionInfo = {
    tokenType: 'bearer',
    expiresInMinutes: 15,
    issuedAt: issuedDate.toISOString(),
    expiresAt: expireDate.toISOString(),
    remainingSeconds: 15 * 60,
  };

  // Mock token representation (no real secret or signing key)
  const simulatedToken = `demo_token_${btoa(JSON.stringify({ sub: matchedUser.email, role: matchedUser.role, exp: Math.floor(expireDate.getTime() / 1000) }))}`;

  return {
    user: matchedUser,
    session,
    token: simulatedToken,
  };
}
