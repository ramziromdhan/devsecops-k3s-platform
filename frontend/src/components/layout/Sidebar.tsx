import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Shield,
  LayoutDashboard,
  FolderLock,
  UploadCloud,
  DownloadCloud,
  UserCheck,
  Users,
  Database,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { Badge } from '../common/Badge';

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'admin';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
      isActive
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/80'
    }`;

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/70 z-40 lg:hidden backdrop-blur-sm"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed top-0 bottom-0 left-0 w-64 bg-slate-950 border-r border-slate-800 z-50 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 shadow-sm">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-white text-base tracking-tight">
                DocVault
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden text-slate-400 hover:text-slate-200 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-6">
          <div className="space-y-1">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider px-3 mb-2">
              Workspace
            </div>
            <NavLink to="/" className={navLinkClass} end onClick={() => onClose()}>
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard</span>
            </NavLink>
            <NavLink to="/workspace" className={navLinkClass} onClick={() => onClose()}>
              <FolderLock className="w-4 h-4" />
              <span>My Documents</span>
            </NavLink>
            <NavLink to="/upload" className={navLinkClass} onClick={() => onClose()}>
              <UploadCloud className="w-4 h-4" />
              <span>Upload Document</span>
            </NavLink>
            <NavLink to="/download" className={navLinkClass} onClick={() => onClose()}>
              <DownloadCloud className="w-4 h-4" />
              <span>Shared Documents</span>
            </NavLink>
          </div>

          {/* Administration section if admin */}
          {isAdmin && (
            <div className="space-y-1 pt-2 border-t border-slate-800/60">
              <div className="text-[10px] uppercase font-semibold text-blue-400 tracking-wider px-3 mb-2 flex items-center justify-between">
                <span>Administration</span>
                <span className="text-[9px] bg-blue-900/60 text-blue-300 border border-blue-700/50 px-1 py-0.2 rounded font-mono">
                  ADMIN
                </span>
              </div>
              <NavLink to="/admin/users" className={navLinkClass} onClick={() => onClose()}>
                <Users className="w-4 h-4" />
                <span>User Access</span>
              </NavLink>
              <NavLink to="/admin/items" className={navLinkClass} onClick={() => onClose()}>
                <Database className="w-4 h-4" />
                <span>Activity Logs</span>
              </NavLink>
            </div>
          )}

          {/* Account section */}
          <div className="space-y-1 pt-2 border-t border-slate-800/60">
            <div className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider px-3 mb-2">
              Account
            </div>
            <NavLink to="/profile" className={navLinkClass} onClick={() => onClose()}>
              <UserCheck className="w-4 h-4" />
              <span>Profile</span>
            </NavLink>
          </div>
        </div>

        {/* User footer */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-950/80">
          <div className="flex items-center justify-between gap-3 mb-3 px-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate" title={user?.email}>
                {user?.email}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <Badge variant={isAdmin ? 'primary' : 'neutral'} size="sm">
                  {user?.role}
                </Badge>
              </div>
            </div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-red-300 bg-slate-900 hover:bg-red-950/30 border border-slate-800 hover:border-red-800/50 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};
