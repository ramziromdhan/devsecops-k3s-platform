import React, { useState } from 'react';
import { Copy, Check, ShieldCheck } from 'lucide-react';

export interface HashDisplayProps {
  hash: string;
  label?: string;
  verified?: boolean;
}

export const HashDisplay: React.FC<HashDisplayProps> = ({
  hash,
  label = 'SHA-256 Digest',
  verified = true,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-slate-900 rounded-lg p-3 text-slate-100 font-mono text-xs border border-slate-800 shadow-inner">
      <div className="flex items-center justify-between text-slate-400 text-[10px] uppercase tracking-wider mb-1 font-sans">
        <div className="flex items-center gap-1.5">
          {verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
          <span className="font-semibold text-slate-300">{label}</span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 hover:text-white transition-colors text-slate-400"
          title="Copy full hash to clipboard"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="break-all select-all text-slate-200 tracking-wide font-normal">
        {hash}
      </div>
    </div>
  );
};
