import React from 'react';
import {
  Key,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { formatDateTime, formatSeconds } from '../utils/formatters';

export const Profile: React.FC = () => {
  const { user, session, renewSession, isRenewing } = useAuth();

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-200">
      {/* Profile Overview Card */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-600/10 border border-blue-500/20 text-blue-600 flex items-center justify-center font-bold text-xl font-mono shadow-sm">
            {user?.email.substring(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">{user?.email}</h2>
              <Badge variant={user?.role === 'admin' ? 'primary' : 'neutral'} size="sm">
                {user?.role}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Account: {user?.email} • Status: {user?.isActive ? 'Active' : 'Disabled'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={renewSession} isLoading={isRenewing}>
            Extend Session
          </Button>
        </div>
      </div>

      {/* User Claims */}
      <Card
        title="Account Details & Access"
        subtitle="Your registered profile information"
      >
        <div className="divide-y divide-slate-100 text-xs">
          <div className="py-3 flex justify-between items-center">
            <span className="text-slate-500">Email Address</span>
            <span className="font-semibold text-slate-900 font-mono">{user?.email}</span>
          </div>
          <div className="py-3 flex justify-between items-center">
            <span className="text-slate-500">Access Role</span>
            <span className="font-semibold text-slate-900 capitalize flex items-center gap-1.5">
              <Badge variant={user?.role === 'admin' ? 'primary' : 'neutral'} size="sm">
                {user?.role}
              </Badge>
              {user?.role === 'admin' ? '(Administrator)' : '(Standard User)'}
            </span>
          </div>
          <div className="py-3 flex justify-between items-center">
            <span className="text-slate-500">Account Status</span>
            <span className="text-emerald-700 font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Active</span>
            </span>
          </div>
          <div className="py-3 flex justify-between items-center">
            <span className="text-slate-500">Registration Date</span>
            <span className="font-mono text-slate-700">{formatDateTime(user?.createdAt || '')}</span>
          </div>
        </div>
      </Card>

      {/* Session Security */}
      <Card
        title="Session Information"
        subtitle="Active session parameters"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Session Started</span>
              <span className="font-mono text-slate-800">
                {formatDateTime(session?.issuedAt || '')}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px] mb-0.5">Time Remaining</span>
              <span className="font-mono font-bold text-blue-600">
                {formatSeconds(session?.remainingSeconds ?? 0)}
              </span>
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-600 space-y-1 text-[11px]">
            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-slate-500" />
              <span>Session Security</span>
            </div>
            <p>
              Your session expires automatically after 15 minutes of inactivity to protect your account.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
};
