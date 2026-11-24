import { User } from '../types/auth';

/**
 * DEMONSTRATION ONLY: Mock user identities for frontend prototyping.
 * These are strictly local to the frontend and do not connect to the real auth-db.
 */
export const MOCK_USERS: Record<string, User & { passwordHint: string }> = {
  'analyst@docvault.local': {
    id: 101,
    email: 'analyst@docvault.local',
    role: 'user',
    isActive: true,
    createdAt: '2026-11-01T08:00:00Z',
    passwordHint: 'DocVault2026!',
  },
  'security-admin@docvault.local': {
    id: 102,
    email: 'security-admin@docvault.local',
    role: 'admin',
    isActive: true,
    createdAt: '2026-10-15T12:30:00Z',
    passwordHint: 'AdminVault2026!',
  },
};

export const DEFAULT_MOCK_USER = MOCK_USERS['analyst@docvault.local'];
