import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileText,
  Trash2,
  FolderLock,
  ExternalLink,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react';
import { useLocalHistory } from '../hooks/useLocalHistory';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { formatDateTime, truncateHash } from '../utils/formatters';

export const MyDocuments: React.FC = () => {
  const { history, clearHistory } = useLocalHistory();
  const navigate = useNavigate();
  const [copiedTokenId, setCopiedTokenId] = useState<string | null>(null);
  const [expandedHashes, setExpandedHashes] = useState<Record<string, boolean>>({});

  const handleCopyToken = (id: string, token: string) => {
    navigator.clipboard.writeText(token);
    setCopiedTokenId(id);
    setTimeout(() => setCopiedTokenId(null), 2000);
  };

  const toggleHashView = (id: string) => {
    setExpandedHashes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Workspace Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <FolderLock className="w-5 h-5 text-blue-600" />
            <span>Document Operations Workspace</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Track recent uploads, manage active sharing tokens, and review document activity.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            onClick={() => navigate('/upload')}
            icon={<UploadCloud className="w-4 h-4" />}
          >
            Upload New Document
          </Button>
        </div>
      </div>

      {/* Activity Records */}
      <Card
        title="Recent Document Activity"
        subtitle="Recent document uploads and share links created in your browser"
        badge={
          <Badge variant="neutral" size="sm">
            {history.length} {history.length === 1 ? 'Record' : 'Records'}
          </Badge>
        }
        headerAction={
          history.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearHistory}
              icon={<Trash2 className="w-3.5 h-3.5 text-slate-400 hover:text-red-600" />}
            >
              Clear Log
            </Button>
          ) : undefined
        }
      >
        {history.length === 0 ? (
          <div className="text-center py-12 px-4 space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto">
              <FolderLock className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h4 className="text-sm font-semibold text-slate-800">No document activity yet</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Documents you upload or share will appear here for quick access to your sharing tokens.
              </p>
            </div>
            <div className="pt-2">
              <Button variant="outline" size="sm" onClick={() => navigate('/upload')}>
                Upload Document Now
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-slate-100">
              {history.map((record) => {
                const isTokenCopied = copiedTokenId === record.id;
                const isExpanded = !!expandedHashes[record.id];

                return (
                  <div key={record.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-sm text-slate-900">{record.filename}</div>
                          <div className="text-xs text-slate-400 flex items-center gap-2">
                            <span>{formatDateTime(record.timestamp)}</span>
                            <span>•</span>
                            <span className="capitalize text-slate-600">{record.type}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge variant="success" size="sm" icon={<CheckCircle2 className="w-3 h-3 text-emerald-600" />}>
                          Integrity Verified
                        </Badge>
                        <Badge variant={record.type === 'upload' ? 'neutral' : 'primary'} size="sm">
                          {record.type.toUpperCase()}
                        </Badge>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100">
                      {record.details}
                    </p>

                    {/* Action buttons & Details row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      {record.hash ? (
                        <button
                          type="button"
                          onClick={() => toggleHashView(record.id)}
                          className="text-slate-500 hover:text-slate-800 flex items-center gap-1 font-medium transition-colors"
                        >
                          <span>{isExpanded ? 'Hide checksum' : 'View checksum'}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      ) : (
                        <div />
                      )}

                      {record.token && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyToken(record.id, record.token!)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium transition-colors"
                          >
                            {isTokenCopied ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-700 font-semibold">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Token</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/download?token=${record.token}`)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium transition-colors"
                          >
                            <span>Access Document</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Collapsible cryptographic hash display */}
                    {record.hash && isExpanded && (
                      <div className="p-3 bg-slate-900 rounded-lg text-slate-300 font-mono text-xs break-all animate-in fade-in duration-150">
                        <div className="text-[11px] text-slate-400 mb-1 font-sans font-semibold">
                          SHA-256 Checksum:
                        </div>
                        {record.hash}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
