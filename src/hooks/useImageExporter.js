import { useCallback, useRef, useState } from 'react';
import { exportImage as exportImageCore } from '../core/imageExporter.js';

export function useImageExporter() {
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
    phase: 'idle',
  });
  const [outputUrl, setOutputUrl] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [error, setError] = useState(null);

  const isExportingRef = useRef(false);
  const cancelRef = useRef(false);
  const objectUrlRef = useRef(null);

  const cancel = useCallback(() => {
    cancelRef.current = true;
  }, []);

  const reset = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    isExportingRef.current = false;
    cancelRef.current = false;
    setIsExporting(false);
    setProgress({ current: 0, total: 0, phase: 'idle' });
    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
  }, []);

  const exportImage = useCallback(async (opts) => {
    if (isExportingRef.current) {
      console.warn('[vynora] Export gambar sedang berlangsung, abaikan.');
      return;
    }

    const {
      code,
      width,
      height,
      format,
      quality,
      transparent,
      captureTime,
      bgColor,
      skipBackground = true,
      removeBackground = false,
    } = opts;

    if (!code?.trim()) {
      setError('Kode HTML kosong. Tempel kode dulu.');
      return;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }

    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
    isExportingRef.current = true;
    setIsExporting(true);
    cancelRef.current = false;

    try {
      const { blob, meta } = await exportImageCore({
        code,
        width,
        height,
        format,
        quality,
        transparent,
        captureTime,
        bgColor,
        skipBackground,
        removeBackground,
        fps: 60,
        onProgress: (p) => setProgress(p),
        isCancelled: () => cancelRef.current,
      });

      if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp =
        `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
        `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      const ext = format === 'jpeg' ? 'jpg' : 'png';
      const filename = `vynora-img-${stamp}-${width}x${height}.${ext}`;

      setOutputUrl(url);
      setOutputMeta({ ...meta, filename });
      setProgress((prev) => ({
        current: prev.total,
        total: prev.total,
        phase: 'done',
      }));
    } catch (e) {
      console.error('[vynora] Image export error:', e);
      setError(e?.message || String(e));
    } finally {
      isExportingRef.current = false;
      setIsExporting(false);
    }
  }, []);

  return {
    isExporting,
    progress,
    outputUrl,
    outputMeta,
    error,
    exportImage,
    cancel,
    reset,
  };
}
