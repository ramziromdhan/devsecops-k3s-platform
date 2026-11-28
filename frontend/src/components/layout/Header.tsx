import React from 'react';
import { Menu, Clock, RefreshCw } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { formatSeconds } from '../../utils/formatters';

export interface HeaderProps {
  onOpenSidebar: () => void;
  title: string;
}

export const Header: React.FC<HeaderProps> = ({ onOpenSidebar, title }) => {
  const { user, session, renewSession, isRenewing } = useAuth();
  const remaining = session?.remainingSeconds ?? 0;
  const isExpiringSoon = remaining <= 120 && remaining > 0;

  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs">
      <div className="flex items-center gap-4">
        <button
          onClick={onOpenSidebar}
          className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          aria-label="Open navigation sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <h1 className="text-lg font-bold text-slate-900 tracking-tight">{title}</h1>
      </div>

      <div className="flex items-center gap-3">
        {/* Session countdown timer */}
        {session && (
          <div
            className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono border transition-colors ${
              isExpiringSoon
                ? 'bg-amber-50 text-amber-800 border-amber-300 font-bold animate-pulse'
                : 'bg-slate-100 text-slate-700 border-slate-200'
            }`}
            title="Session automatically expires after 15 minutes"
          >
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>Session: {formatSeconds(remaining)}</span>
            {isExpiringSoon && (
              <button
                onClick={renewSession}
                disabled={isRenewing}
                className="hover:text-blue-600 disabled:opacity-60 flex items-center gap-0.5 ml-1 text-[10px] uppercase font-sans font-bold underline"
                title="Extend session"
              >
                <RefreshCw className={`w-3 h-3 ${isRenewing ? 'animate-spin' : ''}`} />
                <span>{isRenewing ? 'Extending...' : 'Extend'}</span>
              </button>
            )}
          </div>
        )}

        {/* User badge */}
        <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="w-8 h-8 rounded-full bg-slate-900 text-slate-100 font-semibold text-xs flex items-center justify-center font-mono">
            {user?.email.substring(0, 2).toUpperCase()}
          </div>
          <div className="text-left text-xs hidden md:block">
            <div className="font-semibold text-slate-800 truncate max-w-[140px]">{user?.email}</div>
            <div className="text-[10px] text-slate-500 capitalize">{user?.role}</div>
          </div>
        </div>
      </div>
    </header>
  );
};
