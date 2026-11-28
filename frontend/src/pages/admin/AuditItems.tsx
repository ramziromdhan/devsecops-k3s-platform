import React, { useState, useEffect, useCallback } from 'react';
import {
  UploadCloud,
  Share2,
  DownloadCloud,
  RefreshCw,
  AlertCircle,
  Filter,
} from 'lucide-react';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { useToast } from '../../hooks/useToast';
import * as activityApi from '../../services/api/activity';
import { ActivityEvent, ActivityEventType } from '../../services/api/activity';
import { formatDateTime } from '../../utils/formatters';

type FilterType = 'ALL' | ActivityEventType;

const EVENT_BADGE_MAP: Record<
  ActivityEventType,
  { variant: 'success' | 'primary' | 'neutral'; label: string; icon: React.ReactNode }
> = {
  UPLOAD: {
    variant: 'success',
    label: 'UPLOAD',
    icon: <UploadCloud className="w-4 h-4" />,
  },
  SHARE: {
    variant: 'primary',
    label: 'SHARE',
    icon: <Share2 className="w-4 h-4" />,
  },
  DOWNLOAD: {
    variant: 'neutral',
    label: 'DOWNLOAD',
    icon: <DownloadCloud className="w-4 h-4" />,
  },
};

export const AuditItems: React.FC = () => {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [filter, setFilter] = useState<FilterType>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { showToast } = useToast();

  const fetchLogs = useCallback(async (selectedFilter: FilterType) => {
    setIsLoading(true);
    setError(null);
    try {
      const eventType = selectedFilter === 'ALL' ? undefined : selectedFilter;
      const data = await activityApi.getActivityLogs(100, 0, eventType);
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch (err: any) {
      const msg = err.message || 'Failed to retrieve activity logs from file-service.';
      setError(msg);
      showToast('error', 'Activity Logs Query Failed', msg);
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchLogs(filter);
  }, [filter, fetchLogs]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Activity Logs</h2>
          <p className="text-xs text-slate-500 mt-1">
            Real-time document lifecycle events (UPLOAD, SHARE, DOWNLOAD) sourced from the file-service database.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            <Filter className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-1" />
            {(['ALL', 'UPLOAD', 'SHARE', 'DOWNLOAD'] as FilterType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setFilter(type)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  filter === type
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchLogs(filter)}
            isLoading={isLoading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" title="Unable to Load Activity Logs">
          {error}
        </Alert>
      )}

      {/* Activity Logs Card */}
      <Card
        title="Document Activity Timeline"
        subtitle="Source of truth: file-service PostgreSQL (files, share_links, download_logs)"
        badge={<Badge variant="neutral">{events.length} Events</Badge>}
      >
        {isLoading && events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
            <span>Querying file-service activity logs...</span>
          </div>
        ) : events.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-2">
            <AlertCircle className="w-6 h-6 text-slate-400 mx-auto" />
            <p>No activity events found for the selected filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3 font-semibold">Event</th>
                  <th className="py-3 px-3 font-semibold">File</th>
                  <th className="py-3 px-3 font-semibold">Actor</th>
                  <th className="py-3 px-3 font-semibold">Recipient</th>
                  <th className="py-3 px-3 font-semibold text-right">Date &amp; Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {events.map((ev) => {
                  const meta = EVENT_BADGE_MAP[ev.event_type] ?? EVENT_BADGE_MAP.UPLOAD;
                  return (
                    <tr key={`${ev.event_type}-${ev.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <Badge variant={meta.variant} size="sm">
                          <span className="inline-flex items-center gap-1.5">
                            {meta.icon}
                            <span>{meta.label}</span>
                          </span>
                        </Badge>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900 max-w-xs truncate" title={ev.file_name}>
                        {ev.file_name}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {ev.actor || <span className="text-slate-400 italic">Unknown</span>}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {ev.recipient ? ev.recipient : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-3 px-3 text-slate-500 whitespace-nowrap text-right font-mono">
                        {formatDateTime(ev.occurred_at)}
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
