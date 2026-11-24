import React, { useState, useEffect } from 'react';
import { FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { Card } from '../../components/common/Card';
import { Badge } from '../../components/common/Badge';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { useToast } from '../../hooks/useToast';
import * as itemsApi from '../../services/api/items';
import { AdminItem } from '../../mock/adminData';
import { formatDateTime } from '../../utils/formatters';

export const AuditItems: React.FC = () => {
  const [items, setItems] = useState<AdminItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const { showToast } = useToast();

  const fetchItems = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await itemsApi.getAdminItems(100, 0);
      const mapped: AdminItem[] = data.map((i) => ({
        id: i.id,
        title: i.title,
        description: i.description,
        ownerEmail: i.owner_email,
        createdAt: i.created_at,
      }));
      setItems(mapped);
    } catch (err: any) {
      const msg = err.message || 'Failed to retrieve cross-tenant audit items.';
      setError(msg);
      showToast('error', 'Audit Query Failed', msg);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">System Items Audit</h2>
          <p className="text-xs text-slate-500 mt-1">
            Global audit view of records created across all users in the system.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchItems}
            isLoading={isLoading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      <Alert variant="info" title="Cross-Tenant Overview">
        This view displays all application records created across accounts for administrative oversight.
      </Alert>

      {error && (
        <Alert variant="danger" title="Unable to Load Audit Items">
          {error}
        </Alert>
      )}

      {/* Items Table Card */}
      <Card
        title="All System Items (Cross-Tenant Audit)"
        subtitle="Source of truth: app-db PostgreSQL items table via app-service"
        badge={<Badge variant="neutral">{items.length} Total Items</Badge>}
      >
        {isLoading && items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
            <span>Querying app-service database...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-2">
            <AlertCircle className="w-6 h-6 text-slate-400 mx-auto" />
            <p>No audit items currently registered in app-service database.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-900">{item.title}</h4>
                      <div className="text-[10px] text-slate-400 font-mono flex items-center gap-2">
                        <span>Owner: {item.ownerEmail}</span>
                        <span>•</span>
                        <span>Created: {formatDateTime(item.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                  <Badge variant="neutral" size="sm">
                    ID: #{item.id}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100 leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
