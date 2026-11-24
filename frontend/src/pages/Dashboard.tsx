import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  DownloadCloud,
  FolderLock,
  ArrowRight,
  Clock,
  User,
  Shield,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { formatSeconds } from '../utils/formatters';

export const Dashboard: React.FC = () => {
  const { user, session } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-950 rounded-2xl p-6 sm:p-8 text-white border border-slate-800 shadow-lg relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Welcome back, <span className="text-blue-400">{user?.email}</span>
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            DocVault protects your sensitive files with end-to-end document integrity verification,
            secure storage transfers, and restricted recipient sharing.
          </p>
        </div>
      </div>

      {/* Quick Action Matrix */}
      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4 px-1">
          Operations & Workspaces
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {/* Action 1: Upload */}
          <Card
            className="hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group"
            onClick={() => navigate('/upload')}
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                <UploadCloud className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-slate-900 text-base group-hover:text-blue-600 transition-colors">
                Upload Document
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Your document is checked before sharing. Upload your document securely and verify document integrity.
              </p>
              <div className="pt-2 flex items-center text-xs font-semibold text-blue-600 gap-1">
                <span>Start Upload Wizard</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </Card>

          {/* Action 2: Shared Documents */}
          <Card
            className="hover:border-emerald-300 hover:shadow-md transition-all cursor-pointer group"
            onClick={() => navigate('/download')}
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center group-hover:scale-105 transition-transform">
                <DownloadCloud className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-slate-900 text-base group-hover:text-emerald-600 transition-colors">
                Access Shared Document
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Enter your sharing token to verify recipient authorization and download your document securely.
              </p>
              <div className="pt-2 flex items-center text-xs font-semibold text-emerald-600 gap-1">
                <span>Redeem Share Token</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </Card>

          {/* Action 3: Workspace Activity */}
          <Card
            className="hover:border-slate-300 hover:shadow-md transition-all cursor-pointer group"
            onClick={() => navigate('/workspace')}
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <FolderLock className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-slate-900 text-base group-hover:text-slate-700 transition-colors">
                My Documents Workspace
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                Review documents processed during your session and manage your sharing links.
              </p>
              <div className="pt-2 flex items-center text-xs font-semibold text-slate-700 gap-1">
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Identity & Session Card */}
      <div className="max-w-xl">
        <Card
          title="Active Session Identity"
          subtitle="Your current authentication details"
          badge={<Badge variant="primary">{user?.role} Role</Badge>}
        >
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200/80">
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-slate-400" />
                <span className="text-slate-500">Account:</span>
              </div>
              <span className="font-semibold text-slate-800 break-all">{user?.email}</span>
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200/80">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-slate-400" />
                <span className="text-slate-500">Access Role:</span>
              </div>
              <span className="font-semibold text-slate-800 capitalize">{user?.role}</span>
            </div>

            {session && (
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200/80">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <span className="text-slate-500">Session Remaining:</span>
                </div>
                <span className="font-mono font-bold text-blue-600">
                  {formatSeconds(session.remainingSeconds)}
                </span>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
