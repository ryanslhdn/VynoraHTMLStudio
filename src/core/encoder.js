import * as Mediabunny from 'mediabunny';
import { suggestBitrate } from './codecSupport.js';

const { Output, Mp4OutputFormat, BufferTarget, CanvasSource } = Mediabunny;
const MovOutputFormat = Mediabunny.MovOutputFormat || null;

const GREEN_SCREEN_COLOR = '#00FF00';
const BLACK_COLOR = '#000000';

function normalizeVideoFormat(format) {
  const f = String(format || 'mp4').toLowerCase();
  if (f === 'mov' || f === 'quicktime') return 'mov';
  // mp4, webm, mpg, avi, dll → fallback aman ke mp4 H.264
  return 'mp4';
}

/**
 * WebCodecs encoder via mediabunny.
 *
 * Format output:
 * - mp4 / mov → codec H.264 (avc), didukung Adobe Stock.
 * - H.264 tidak punya alpha channel:
 *   - Jika transparent=false → background hitam #000000.
 *   - Jika transparent=true  → background Green Screen #00FF00 (Chroma Key).
 */
export async function createEncoder({
  width,
  height,
  fps,
  format,
  transparent,
  greenScreen = false,
}) {
  const normalizedFormat = normalizeVideoFormat(format);
  const isMov = normalizedFormat === 'mov';
  const codec = 'avc'; // H.264 — preferred Adobe Stock codec

  let outputFormat;
  if (isMov && MovOutputFormat) {
    outputFormat = new MovOutputFormat();
  } else {
    // MP4 container (ISOBMFF). MOV & MP4 berbagi basis container yang sama.
    outputFormat = new Mp4OutputFormat();
  }

  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: false });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk encoder.');
  }

  const source = new CanvasSource(workCanvas, {
    codec,
    bitrate: suggestBitrate(width, height, fps),
  });

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });
  output.addVideoTrack(source);
  await output.start();

  let finalized = false;

  return {
    async addFrame(srcCanvas, tSec, durSec) {
      // H.264 tidak punya alpha → selalu fill solid background dulu.
      if (greenScreen) {
        ctx.fillStyle = GREEN_SCREEN_COLOR;
      } else {
        ctx.fillStyle = BLACK_COLOR;
      }
      ctx.fillRect(0, 0, width, height);

      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await source.add(tSec, durSec);
    },

    async finalize() {
      if (finalized) throw new Error('Encoder sudah di-finalize');
      finalized = true;
      await output.finalize();
      const mime = isMov ? 'video/quicktime' : 'video/mp4';
      return new Blob([output.target.buffer], { type: mime });
    },

    async cancel() {
      try {
        if (!finalized && typeof output.cancel === 'function') {
          await output.cancel();
        }
      } catch {}
      finalized = true;
    },
  };
}

/**
 * Fallback encoder via MediaRecorder (jika WebCodecs tidak tersedia).
 * Hanya mendukung MP4/MOV dengan H.264.
 */
export async function createFallbackRecorder({
  width,
  height,
  fps,
  format,
  transparent,
  greenScreen = false,
}) {
  const normalizedFormat = normalizeVideoFormat(format);
  const isMov = normalizedFormat === 'mov';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk recorder.');
  }

  const stream = canvas.captureStream(fps);

  const mimeCandidates = [
    'video/mp4;codecs=h264',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
  ];

  const mimeType = mimeCandidates.find((m) =>
    typeof MediaRecorder !== 'undefined' &&
    MediaRecorder.isTypeSupported(m)
  );

  if (!mimeType) {
    throw new Error(
      'Browser ini tidak mendukung encode MP4 H.264 via MediaRecorder. Gunakan Chrome/Edge/Safari terbaru.'
    );
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: suggestBitrate(width, height, fps),
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };

  let stopped = false;
  const stoppedPromise = new Promise((resolve) => {
    recorder.onstop = () => {
      stopped = true;
      resolve(
        new Blob(chunks, {
          type: isMov ? 'video/quicktime' : 'video/mp4',
        })
      );
    };
  });

  recorder.start();

  return {
    async addFrame(srcCanvas) {
      if (greenScreen) {
        ctx.fillStyle = GREEN_SCREEN_COLOR;
      } else {
        ctx.fillStyle = BLACK_COLOR;
      }
      ctx.fillRect(0, 0, width, height);

      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await new Promise((r) => setTimeout(r, 1000 / fps));
    },

    async finalize() {
      if (!stopped) recorder.stop();
      return stoppedPromise;
    },

    async cancel() {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {}
    },
  };
}
