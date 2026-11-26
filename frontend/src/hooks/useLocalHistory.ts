import { useState, useEffect, useCallback } from 'react';
import { LocalActivityRecord } from '../types/document';
import { generateUuid } from '../utils/uuid';

const LOCAL_STORAGE_KEY = 'docvault_local_session_history';

/**
 * Manages browser-local activity demonstration records.
 * Explicitly isolated from backend server data.
 */
export function useLocalHistory() {
  const [history, setHistory] = useState<LocalActivityRecord[]>(() => {
    try {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // In case localStorage is blocked
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage errors
    }
  }, [history]);

  const addRecord = useCallback((record: Omit<LocalActivityRecord, 'id' | 'timestamp'>) => {
    const newRecord: LocalActivityRecord = {
      ...record,
      id: generateUuid(),
      timestamp: new Date().toISOString(),
    };
    setHistory((prev) => [newRecord, ...prev].slice(0, 30)); // retain max 30 records
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  return {
    history,
    addRecord,
    clearHistory,
  };
}
