import { useCallback, useRef, useState } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';
import { createEncoder, createFallbackRecorder } from '../core/encoder.js';

/**
 * Orkestrasi render → encode → blob.
 *
 * State machine: idle → init → loading-iframe → encoding → finalizing → done
 */
export function useVideoExporter() {
  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
    phase: 'idle',
  });
  const [outputUrl, setOutputUrl] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [error, setError] = useState(null);

  // FIX BUG #3: ref untuk guard sync (state async, tidak bisa dipakai
  // untuk prevent double-call dalam satu tick)
  const isRenderingRef = useRef(false);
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
    isRenderingRef.current = false;
    cancelRef.current = false;
    setIsRendering(false);
    setProgress({ current: 0, total: 0, phase: 'idle' });
    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
  }, []);

  const render = useCallback(async (opts) => {
    // FIX BUG #3: guard terhadap double-render
    if (isRenderingRef.current) {
      console.warn('[vynora] Render sedang berlangsung, abaikan panggilan baru.');
      return;
    }

    const { code, width, height, fps, duration, format, transparent } = opts;

    // === Validasi awal ===
    if (!code?.trim()) {
      setError('Kode HTML kosong. Tempel kode dulu.');
      return;
    }
    if (!width || !height) {
      setError('Resolusi tidak valid.');
      return;
    }
    if (!duration || duration <= 0) {
      setError('Durasi harus lebih dari 0.');
      return;
    }

    // Bersihkan output lama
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

    const totalFrames = Math.max(1, Math.round(duration * fps));
    setProgress({ current: 0, total: totalFrames, phase: 'init' });

    let runner = null;

    try {
      // === 1. Siapkan iframe segar ===
      setProgress((p) => ({ ...p, phase: 'loading-iframe' }));
      runner = new IframeRunner(code, width, height);
      await runner.ready();

      if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

      // === 2. Pilih encoder (WebCodecs utama, MediaRecorder fallback) ===
      let encoder;
      let usedFallback = false;

      try {
        encoder = await createEncoder({
          width,
          height,
          fps,
          format,
          transparent,
        });
        console.info('[vynora] Encoder: WebCodecs (mediabunny)');
      } catch (err) {
        console.warn(
          '[vynora] WebCodecs gagal, fallback ke MediaRecorder:',
          err.message
        );
        encoder = await createFallbackRecorder({
          width,
          height,
          fps,
          format,
          transparent,
        });
        usedFallback = true;
        console.info('[vynora] Encoder: MediaRecorder (fallback)');
      }

      setProgress((p) => ({ ...p, phase: 'encoding' }));

      // === 3. Loop per frame (deterministik) ===
      const frameDur = 1 / fps;

      for (let i = 0; i < totalFrames; i++) {
        if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

        const tSec = i / fps;
        const userCanvas = runner.captureAtTime(tSec * 1000);

        await encoder.addFrame(userCanvas, tSec, frameDur);

        setProgress({
          current: i + 1,
          total: totalFrames,
          phase: 'encoding',
        });

        // Yield ke UI tiap beberapa frame agar progress bar smooth
        if (i % 3 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (cancelRef.current) throw new Error('Dibatalkan pengguna.');

      // === 4. Finalisasi ===
      setProgress((p) => ({ ...p, phase: 'finalizing' }));
      const blob = await encoder.finalize();

      if (!blob || blob.size === 0) {
        throw new Error(
          'Encoder menghasilkan file kosong. Coba ubah format atau nonaktifkan transparan.'
        );
      }

      // === 5. Output ===
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;

      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp =
        `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
        `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

      const ext = transparent ? 'webm' : format;
      const filename = `vynora-${stamp}-${width}x${height}-${fps}fps.${ext}`;

      setOutputUrl(url);
      setOutputMeta({
        size: blob.size,
        format: ext,
        width,
        height,
        fps,
        duration,
        transparent,
        filename,
        usedFallback,
      });

      setProgress({
        current: totalFrames,
        total: totalFrames,
        phase: 'done',
      });
    } catch (e) {
      console.error('[vynora] Render error:', e);
      setError(e?.message || String(e));
    } finally {
      try {
        runner?.destroy();
      } catch (destroyErr) {
        console.warn('[vynora] Error destroy iframe:', destroyErr);
      }
      isRenderingRef.current = false;
      setIsRendering(false);
    }
  }, []);

  return {
    isRendering,
    progress,
    outputUrl,
    outputMeta,
    error,
    render,
    cancel,
    reset,
  };
}
