import { useCallback, useRef, useState } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';
import { createEncoder, createFallbackRecorder } from '../core/encoder.js';
import { exportTransparentMovProRes } from '../core/ffmpegTransparent.js';

export function useVideoExporter() {
  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, phase: 'idle' });
  const [outputUrl, setOutputUrl] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [error, setError] = useState(null);

  const isRenderingRef = useRef(false);
  const cancelRef = useRef(false);
  const objectUrlRef = useRef(null);

  const cancel = useCallback(() => { cancelRef.current = true; }, []);

  const reset = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    isRenderingRef.current = false;
    cancelRef.current = false;
    setIsRendering(false);
    setProgress({ current: 0, total: 0, phase: 'idle' });
    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
  }, []);

  const render = useCallback(async (opts) => {
    if (isRenderingRef.current) {
      console.warn('[vynora] Render sedang berlangsung, abaikan.');
      return null;
    }

    const {
      code,
      width,
      height,
      fps,
      duration,
      format = 'mp4',
      transparent = false,
      seed = 1,
    } = opts;

    if (!code?.trim()) { setError('Kode HTML kosong. Tempel kode dulu.'); return null; }
    if (!width || !height) { setError('Resolusi tidak valid.'); return null; }
    if (!duration || duration <= 0) { setError('Durasi harus lebih dari 0.'); return null; }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
    isRenderingRef.current = true;
    setIsRendering(true);
    cancelRef.current = false;

    let runner = null;
    let encoder = null;

    try {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp =
        `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
        `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      // ============================================================
      // ROUTE A: Transparent → MOV ProRes 4444 (True Alpha)
      // ============================================================
      if (transparent) {
        setProgress({ current: 0, total: 1, phase: 'loading-ffmpeg' });

        const { blob, meta } = await exportTransparentMovProRes({
          code,
          width,
          height,
          fps,
          duration,
          seed,
          onProgress: (p) => setProgress(p),
          isCancelled: () => cancelRef.current,
        });

        if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;

        const filename = `vynora-${stamp}-${width}x${height}-${fps}fps-prores4444.mov`;
        const fullMeta = { ...meta, filename };

        setOutputUrl(url);
        setOutputMeta(fullMeta);
        setProgress({ current: 1, total: 1, phase: 'done' });

        return { blob, meta: fullMeta };
      }

      // ============================================================
      // ROUTE B: Opaque → MP4 H.264 (WebCodecs / MediaRecorder)
      // ============================================================
      const totalFrames = Math.max(1, Math.round(duration * fps));
      setProgress({ current: 0, total: totalFrames, phase: 'loading-iframe' });

      runner = new IframeRunner(code, width, height, {
        transparent: false,
        seed,
      });
      await runner.ready();

      if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

      let usedFallback = false;
      try {
        encoder = await createEncoder({
          width,
          height,
          fps,
          greenScreen: false,
        });
        console.info('[vynora] Encoder: WebCodecs (MP4 H.264)');
      } catch (err) {
        console.warn('[vynora] WebCodecs gagal, fallback MediaRecorder:', err.message);
        encoder = await createFallbackRecorder({
          width,
          height,
          fps,
          greenScreen: false,
        });
        usedFallback = true;
      }

      setProgress({ current: 0, total: totalFrames, phase: 'encoding' });
      const frameDur = 1 / fps;

      for (let i = 0; i < totalFrames; i++) {
        if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

        const tSec = i / fps;
        const userCanvas = runner.captureAtTime(tSec * 1000);
        await encoder.addFrame(userCanvas, tSec, frameDur);

        setProgress({ current: i + 1, total: totalFrames, phase: 'encoding' });
        if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
      }

      if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

      setProgress((p) => ({ ...p, phase: 'finalizing' }));
      const blob = await encoder.finalize();
      if (!blob || blob.size === 0) throw new Error('Encoder menghasilkan file kosong.');

      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const filename = `vynora-${stamp}-${width}x${height}-${fps}fps.mp4`;

      const meta = {
        type: 'video',
        size: blob.size,
        format: 'mp4',
        width,
        height,
        fps,
        duration,
        transparent: false,
        codec: 'H.264',
        filename,
        usedFallback,
        seed,
        adobeReady: true,
      };

      setOutputUrl(url);
      setOutputMeta(meta);
      setProgress({ current: totalFrames, total: totalFrames, phase: 'done' });

      return { blob, meta };
    } catch (e) {
      console.error('[vynora] Render error:', e);
      setError(e?.message || String(e));
      try { await encoder?.cancel?.(); } catch {}
      return null;
    } finally {
      try { runner?.destroy(); } catch {}
      isRenderingRef.current = false;
      setIsRendering(false);
    }
  }, []);

  return { isRendering, progress, outputUrl, outputMeta, error, render, cancel, reset };
}
