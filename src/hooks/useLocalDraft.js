import { useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'vynora_draft_v1';

export function useLocalDraft(initialState) {
  const [restored, setRestored] = useState(false);
  const initializedRef = useRef(false);

  // Load sekali saat mount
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

  if (!initializedRef.current) {
    initializedRef.current = true;
    if (draft) setTimeout(() => setRestored(true), 0);
  }

  const save = (payload) => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...payload, savedAt: Date.now() })
      );
    } catch {}
  };

  const clear = () => {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  };

  return { draft, save, clear, restored };
}
