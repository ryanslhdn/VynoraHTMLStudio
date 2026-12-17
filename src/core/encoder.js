import {
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  CanvasSource,
} from 'mediabunny';
import { suggestBitrate } from './codecSupport.js';

/**
 * Factory encoder. Mengembalikan objek:
 *   { addFrame(canvas, tSec, durSec), finalize() -> Blob, abort() }
 *
 * - format 'mp4'  → codec avc (H.264) — tidak mendukung alpha.
 * - format 'webm' → codec vp9 (mendukung alpha untuk transparent).
 */
export async function createEncoder({ width, height, fps, format, transparent }) {
  if (transparent && format === 'mp4') {
    throw new Error('MP4 tidak mendukung background transparan. Gunakan .webm atau matikan Transparent.');
  }

  const isMp4 = format === 'mp4';
  const outputFormat = isMp4 ? new Mp4OutputFormat() : new WebMOutputFormat();
  const codec = isMp4 ? 'avc' : 'vp9';

  // Canvas kerja — dipakai mediabunny untuk membaca frame.
  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: transparent });

  const source = new CanvasSource(workCanvas, {
    codec,
    bitrate: suggestBitrate(width, height, fps),
    // Untuk VP9 + transparent, mediabunny meneruskan alpha secara otomatis
    // asalkan canvas-nya dibuat dengan { alpha: true }.
  });

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });
  output.addVideoTrack(source);
  await output.start();

  return {
    async addFrame(srcCanvas, tSec, durSec) {
      if (!transparent) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await source.add(tSec, durSec);
    },

    async finalize() {
      await output.finalize();
      const mime = isMp4 ? 'video/mp4' : 'video/webm';
      const buffer = output.target.buffer;
      return new Blob([buffer], { type: mime });
    },
  };
}

/**
 * Fallback encoder dengan MediaRecorder (untuk browser tanpa WebCodecs).
 * Real-time — lebih lambat tapi kompatibel luas.
 */
export async function createFallbackRecorder({ width, height, fps, format, transparent }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: transparent });

  const stream = canvas.captureStream(fps);
  const mimeCandidates = transparent
    ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8']
    : format === 'mp4'
      ? ['video/mp4;codecs=h264', 'video/webm;codecs=vp9']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8'];

  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mimeType) throw new Error('Browser tidak mendukung MediaRecorder untuk format ini.');

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: suggestBitrate(width, height, fps),
  });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  let stopped = false;
  const stoppedPromise = new Promise((resolve) => {
    recorder.onstop = () => {
      stopped = true;
      const blob = new Blob(chunks, { type: mimeType });
      resolve(blob);
    };
  });

  recorder.start();

  return {
    async addFrame(srcCanvas, _tSec, _durSec) {
      if (!transparent) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
      ctx.drawImage(srcCanvas, 0, 0, width, height);
      // MediaRecorder merekam real-time. Tunggu 1 frame.
      await new Promise((r) => setTimeout(r, 1000 / fps));
    },
    async finalize() {
      if (!stopped) recorder.stop();
      return stoppedPromise;
    },
  };
}