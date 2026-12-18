import { useCallback, useState } from 'react';

const STORAGE_KEY = 'vynora_draft_v1';

export function useLocalDraft() {
  const [draft] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  });

  // FIX: useCallback agar identity stabil → effect auto-save tidak rerun tiap render
  const save = useCallback((payload) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...payload, savedAt: Date.now() })
      );
    } catch {}
  }, []);

  const clear = useCallback(() => {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }, []);

  return { draft, save, clear };
}
