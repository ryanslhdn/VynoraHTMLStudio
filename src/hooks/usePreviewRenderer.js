import { useEffect, useRef, useState, useCallback } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';

/**
 * Mengelola siklus hidup IframeRunner untuk preview.
 * - Recreate iframe ketika `code` atau `width/height` berubah
 * - Expose `reload()` untuk paksa reload manual
 * - `scrubTo(tSec)` memajukan animasi dan render ke preview canvas
 */
export function usePreviewRenderer({ code, width, height }) {
  const runnerRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);

  // State counter untuk force reload manual
  const [reloadToken, setReloadToken] = useState(0);

  // Store latest code/width/height in refs so reload() can re-use them
  const latestRef = useRef({ code, width, height });
  latestRef.current = { code, width, height };

  // drawAtTime stabil — hanya berubah saat width/height berubah
  const drawAtTime = useCallback(
    (tSec) => {
      const runner = runnerRef.current;
      const outCanvas = previewCanvasRef.current;
      if (!runner || !outCanvas) return;
      try {
        const userCanvas = runner.captureAtTime(tSec * 1000);
        if (outCanvas.width !== width) outCanvas.width = width;
        if (outCanvas.height !== height) outCanvas.height = height;
        const ctx = outCanvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(userCanvas, 0, 0, width, height);
      } catch (e) {
        setError(e.message);
      }
    },
    [width, height]
  );

  // Effect utama — dijalankan saat code/width/height/reloadToken berubah
  useEffect(() => {
    let cancelled = false;
    setIsReady(false);
    setError(null);

    // Destroy runner lama dengan aman
    if (runnerRef.current) {
      try {
        runnerRef.current.destroy();
      } catch {}
      runnerRef.current = null;
    }

    if (!code?.trim()) return;

    // Buat runner baru — constructor tidak langsung append ke DOM,
    // jadi aman untuk setup listener
    const runner = new IframeRunner(code, width, height);
    runnerRef.current = runner;

    runner
      .ready()
      .then(() => {
        if (cancelled) return;
        setIsReady(true);
        try {
          drawAtTime(0);
        } catch (e) {
          setError(e.message);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        console.error('[vynora] Preview ready error:', e);
        setError(e.message || String(e));
      });

    return () => {
      cancelled = true;
      try {
        runner.destroy();
      } catch {}
      // Jangan null-kan runnerRef di sini — biarkan effect body berikutnya
      // yang handle, atau langsung null kalau tidak ada effect body baru
      if (runnerRef.current === runner) {
        runnerRef.current = null;
      }
    };
  }, [code, width, height, drawAtTime, reloadToken]);

  // Paksa reload preview — dipanggil dari tombol "Reload Preview"
  const reload = useCallback(() => {
    setReloadToken((t) => t + 1);
  }, []);

  return {
    previewCanvasRef,
    isReady,
    error,
    scrubTo: drawAtTime,
    reload,
  };
}
