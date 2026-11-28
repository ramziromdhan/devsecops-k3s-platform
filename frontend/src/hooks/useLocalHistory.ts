import { useState, useEffect, useCallback, useMemo } from 'react';
import { LocalActivityRecord } from '../types/document';
import { generateUuid } from '../utils/uuid';
import { useAuth } from './useAuth';

const LOCAL_STORAGE_KEY_PREFIX = 'docvault_local_session_history';
const MAX_LOCAL_RECORDS = 30;

function buildStorageKey(email?: string | null): string | null {
  const normalized = email?.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  return `${LOCAL_STORAGE_KEY_PREFIX}:${encodeURIComponent(normalized)}`;
}

function readStoredHistory(storageKey: string | null): LocalActivityRecord[] {
  if (!storageKey) {
    return [];
  }
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // In case localStorage is blocked or corrupted
  }
  return [];
}

interface ScopedHistoryState {
  ownerKey: string | null;
  records: LocalActivityRecord[];
}

/**
 * Manages browser-local activity demonstration records scoped per authenticated user.
 * Explicitly isolated from backend server data and across user accounts.
 */
export function useLocalHistory() {
  const { user } = useAuth();
  const storageKey = useMemo(() => buildStorageKey(user?.email), [user?.email]);

  const [state, setState] = useState<ScopedHistoryState>(() => ({
    ownerKey: storageKey,
    records: readStoredHistory(storageKey),
  }));

  // Synchroniser immédiatement l'état lors d'un changement de compte ou déconnexion
  useEffect(() => {
    setState({
      ownerKey: storageKey,
      records: readStoredHistory(storageKey),
    });
  }, [storageKey]);

  // Persister uniquement si l'état correspond bien à l'utilisateur courant
  useEffect(() => {
    if (!storageKey || state.ownerKey !== storageKey) {
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(state.records));
    } catch {
      // Ignore storage errors
    }
  }, [storageKey, state]);

  // Ne jamais exposer temporairement l'historique d'un compte précédent pendant une transition
  const history = useMemo(
    () => (state.ownerKey === storageKey ? state.records : readStoredHistory(storageKey)),
    [state, storageKey]
  );

  const addRecord = useCallback(
    (record: Omit<LocalActivityRecord, 'id' | 'timestamp'>) => {
      if (!storageKey) {
        return;
      }
      const newRecord: LocalActivityRecord = {
        ...record,
        id: generateUuid(),
        timestamp: new Date().toISOString(),
      };
      setState((prev) => {
        const baseRecords =
          prev.ownerKey === storageKey ? prev.records : readStoredHistory(storageKey);
        return {
          ownerKey: storageKey,
          records: [newRecord, ...baseRecords].slice(0, MAX_LOCAL_RECORDS),
        };
      });
    },
    [storageKey]
  );

  const clearHistory = useCallback(() => {
    setState({
      ownerKey: storageKey,
      records: [],
    });
    if (!storageKey) {
      return;
    }
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  }, [storageKey]);

  return {
    history,
    addRecord,
    clearHistory,
  };
}
