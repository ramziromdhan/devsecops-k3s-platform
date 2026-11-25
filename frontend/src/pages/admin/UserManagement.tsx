import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle, RefreshCw, AlertCircle } from 'lucide-react';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import * as authApi from '../../services/api/auth';
import { User } from '../../types/auth';
import { formatDateTime } from '../../utils/formatters';

export const UserManagement: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<number | null>(null);

  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();

  const fetchUsers = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await authApi.getAdminUsers(100, 0);
      const mapped: User[] = data.map((u) => ({
        id: u.id,
        email: u.email,
        role: u.role === 'admin' ? 'admin' : 'user',
        isActive: u.is_active,
        createdAt: u.created_at,
      }));
      setUsers(mapped);
    } catch (err: any) {
      const msg = err.message || 'Failed to retrieve administrative user records.';
      setError(msg);
      showToast('error', 'Query Failed', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleToggleStatus = async (targetUser: User) => {
    if (!targetUser.id) return;

    // Client-side safeguard matching backend: 400 "You cannot change your own status"
    if (targetUser.id === currentAdmin?.id || targetUser.email === currentAdmin?.email) {
      showToast('error', 'Operation Refused', 'You cannot change your own status (HTTP 400).');
      return;
    }

    const newStatus = !targetUser.isActive;
    setMutatingId(targetUser.id);

    try {
      // Real backend PATCH /auth/admin/users/:user_id/status
      const result = await authApi.patchUserStatus(targetUser.id, newStatus);

      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, isActive: result.is_active } : u))
      );

      showToast(
        'success',
        'Status Updated',
        `User ${targetUser.email} is now ${result.is_active ? 'active' : 'disabled'}.`
      );
    } catch (err: any) {
      const msg = err.message || 'Status update refused by server.';
      showToast('error', 'Update Failed', msg);
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">User Access Administration</h2>
          <p className="text-xs text-slate-500 mt-1">
            Manage system identities, inspect account roles, and toggle user activation status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchUsers}
            isLoading={isLoading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      <Alert variant="info" title="Security Policy">
        Administrators cannot deactivate their own account or deactivate the last remaining administrator.
      </Alert>

      {error && (
        <Alert variant="danger" title="Unable to Load User Identities">
          {error}
        </Alert>
      )}

      {/* Users Table Card */}
      <Card
        title="Registered System Identities"
        subtitle="Source of truth: auth-db PostgreSQL users table via auth-service"
        badge={<Badge variant="neutral">{users.length} Registered Accounts</Badge>}
      >
        {isLoading && users.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
            <span>Querying auth-service database...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-2">
            <AlertCircle className="w-6 h-6 text-slate-400 mx-auto" />
            <p>No registered user records returned by backend.</p>
          </div>
        ) : (
          <div className="overflow-x-auto -mx-6">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-y border-slate-200/80 text-slate-500 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-6">User ID</th>
                  <th className="py-3 px-6">Identity (Email)</th>
                  <th className="py-3 px-6">Database Role</th>
                  <th className="py-3 px-6">Account Status</th>
                  <th className="py-3 px-6">Registered</th>
                  <th className="py-3 px-6 text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.id === currentAdmin?.id || u.email === currentAdmin?.email;
                  const isMutating = mutatingId === u.id;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-6 font-mono text-slate-500">#{u.id}</td>
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                          <span>{u.email}</span>
                          {isSelf && (
                            <span className="text-[10px] bg-blue-100 text-blue-700 font-mono px-1.5 py-0.2 rounded font-semibold">
                              YOU
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-6">
                        <Badge variant={u.role === 'admin' ? 'primary' : 'neutral'} size="sm">
                          {u.role}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-6">
                        {u.isActive ? (
                          <span className="text-emerald-700 font-semibold flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <span className="text-red-700 font-semibold flex items-center gap-1.5">
                            <XCircle className="w-3.5 h-3.5 text-red-600" />
                            <span>Disabled</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-slate-500 font-mono">
                        {formatDateTime(u.createdAt)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          onClick={() => handleToggleStatus(u)}
                          disabled={isSelf || isMutating}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                            isSelf
                              ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200'
                              : isMutating
                              ? 'opacity-60 cursor-wait bg-slate-100 text-slate-600 border-slate-200'
                              : u.isActive
                              ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                              : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                          }`}
                          title={isSelf ? 'Backend forbids modifying your own status (HTTP 400)' : undefined}
                        >
                          {isMutating ? (
                            <span>Saving...</span>
                          ) : u.isActive ? (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
