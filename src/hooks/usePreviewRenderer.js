import { useEffect, useRef, useState, useCallback } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';

/**
 * Mengelola siklus hidup IframeRunner untuk preview.
 * - Recreate iframe ketika `code` atau `resolution` berubah.
 * - `scrubTo(tSec)` memajukan animasi ke waktu t dan menyalin ke previewCanvas.
 */
export function usePreviewRenderer({ code, width, height }) {
  const runnerRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setIsReady(false);
    setError(null);

    // Hancurkan runner lama
    runnerRef.current?.destroy();
    runnerRef.current = null;

    if (!code?.trim()) return;

    const runner = new IframeRunner(code, width, height);
    runnerRef.current = runner;

    runner.ready()
      .then(() => {
        if (cancelled) return;
        setIsReady(true);
        // Render tick pertama untuk mengisi preview
        try { drawAtTime(0); } catch (e) { setError(e.message); }
      })
      .catch((e) => { if (!cancelled) setError(e.message); });

    return () => {
      cancelled = true;
      runner.destroy();
      runnerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, width, height]);

  const drawAtTime = useCallback((tSec) => {
    const runner = runnerRef.current;
    const outCanvas = previewCanvasRef.current;
    if (!runner || !outCanvas) return;
    try {
      const userCanvas = runner.captureAtTime(tSec * 1000);
      outCanvas.width = width;
      outCanvas.height = height;
      const ctx = outCanvas.getContext('2d');
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(userCanvas, 0, 0, width, height);
    } catch (e) {
      setError(e.message);
    }
  }, [width, height]);

  return { previewCanvasRef, isReady, error, scrubTo: drawAtTime };
}