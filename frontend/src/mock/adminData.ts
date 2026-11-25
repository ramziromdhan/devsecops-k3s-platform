import { User } from '../types/auth';

export interface AdminItem {
  id: number;
  title: string;
  description: string;
  ownerEmail: string;
  createdAt: string;
}

/**
 * DEMONSTRATION ONLY: Mock admin dataset matching /auth/admin/users and /admin/items schemas.
 */
export const MOCK_ADMIN_USERS: User[] = [
  {
    id: 101,
    email: 'analyst@docvault.local',
    role: 'user',
    isActive: true,
    createdAt: '2026-11-01T08:00:00Z',
  },
  {
    id: 102,
    email: 'security-admin@docvault.local',
    role: 'admin',
    isActive: true,
    createdAt: '2026-10-15T12:30:00Z',
  },
  {
    id: 103,
    email: 'auditor@partner-security.com',
    role: 'user',
    isActive: true,
    createdAt: '2026-11-05T14:15:00Z',
  },
  {
    id: 104,
    email: 'revoked-contractor@external.org',
    role: 'user',
    isActive: false,
    createdAt: '2026-09-20T09:45:00Z',
  },
];

export const MOCK_ADMIN_ITEMS: AdminItem[] = [
  {
    id: 1,
    title: 'Audit Report Q3 2026',
    description: 'Quarterly compliance and penetration testing review summary.',
    ownerEmail: 'security-admin@docvault.local',
    createdAt: '2026-11-10T11:20:00Z',
  },
  {
    id: 2,
    title: 'Incident INC-002 Investigation Notes',
    description: 'Post-mortem on Gitleaks pipeline false positives.',
    ownerEmail: 'analyst@docvault.local',
    createdAt: '2026-11-12T16:05:00Z',
  },
  {
    id: 3,
    title: 'Network Segmentation Diagram V2',
    description: 'Proposed updates to Calico NetworkPolicies for staging namespace.',
    ownerEmail: 'auditor@partner-security.com',
    createdAt: '2026-11-14T10:00:00Z',
  },
];
