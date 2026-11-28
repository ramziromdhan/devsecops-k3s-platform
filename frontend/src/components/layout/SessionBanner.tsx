import React from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { formatSeconds } from '../../utils/formatters';

export const SessionBanner: React.FC = () => {
  const { session, warningVisible, renewSession, isRenewing, dismissWarning } = useAuth();

  if (!warningVisible || !session) return null;

  return (
    <div className="bg-amber-600 text-white px-4 py-2.5 shadow-md flex items-center justify-between text-xs sticky top-0 z-40 animate-in slide-in-from-top duration-200">
      <div className="flex items-center gap-2 max-w-2xl">
        <AlertTriangle className="w-4 h-4 flex-shrink-0 animate-bounce" />
        <div>
          <span className="font-bold">Security Notice:</span> Your 15-minute authentication token
          will expire in <span className="font-mono font-bold underline">{formatSeconds(session.remainingSeconds)}</span>.
          When expired, you will be redirected to the login page to re-authenticate.
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={renewSession}
          disabled={isRenewing}
          className="flex items-center gap-1.5 px-3 py-1 bg-white text-amber-900 font-semibold rounded-md shadow-xs hover:bg-amber-50 disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRenewing ? 'animate-spin' : ''}`} />
          <span>{isRenewing ? 'Renewing...' : 'Renew Session'}</span>
        </button>
        <button
          onClick={dismissWarning}
          className="p-1 hover:bg-amber-700/60 rounded text-amber-100 transition-colors"
          aria-label="Dismiss warning"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
