import { useCallback, useRef, useState } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';
import { createEncoder, createFallbackRecorder } from '../core/encoder.js';

/**
 * Orkestrasi render → encode → blob.
 *
 * Alur:
 *  1. Buat iframe segar berisi kode user (terisolasi dari preview).
 *  2. Tunggu iframe siap + tick pertama.
 *  3. Pilih encoder:
 *     - Utama: WebCodecs via mediabunny (cepat, 7-10x).
 *     - Fallback: MediaRecorder (kompatibel semua browser modern).
 *  4. Loop tiap frame: capture canvas user pada waktu t → encoder.addFrame().
 *  5. Finalize → dapat Blob → object URL → siap di-download.
 *
 * Mendukung cancel di tengah jalan.
 */
export function useVideoExporter() {
  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState({
    current: 0,
    total: 0,
    phase: 'idle', // idle | init | loading-iframe | encoding | finalizing | done
  });
  const [outputUrl, setOutputUrl] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [error, setError] = useState(null);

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
    setIsRendering(false);
    setProgress({ current: 0, total: 0, phase: 'idle' });
    setOutputUrl(null);
    setOutputMeta(null);
    setError(null);
    cancelRef.current = false;
  }, []);

  const render = useCallback(async (opts) => {
    const {
      code,
      width,
      height,
      fps,
      duration,
      format,
      transparent,
    } = opts;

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
    setIsRendering(true);
    cancelRef.current = false;

    const totalFrames = Math.max(1, Math.round(duration * fps));
    setProgress({ current: 0, total: totalFrames, phase: 'init' });

    let runner = null;

    try {
      // === 1. Siapkan iframe segar untuk export ===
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

        // Capture canvas user pada waktu t
        const userCanvas = runner.captureAtTime(tSec * 1000);

        // Encode frame
        await encoder.addFrame(userCanvas, tSec, frameDur);

        // Update progress
        setProgress({
          current: i + 1,
          total: totalFrames,
          phase: 'encoding',
        });

        // Yield ke UI tiap beberapa frame agar progress bar smooth
        // (khusus WebCodecs, encoding-nya sangat cepat, kalau tidak di-yield
        // progress bar akan loncat dari 0% ke 100%)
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

      // Nama file: vynora-YYYYMMDD-HHMMSS-{res}-{fps}fps.{ext}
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
        console.warn('[vynora] Error saat destroy iframe:', destroyErr);
      }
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