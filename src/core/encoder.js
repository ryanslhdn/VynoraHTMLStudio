import * as Mediabunny from 'mediabunny';
import { suggestBitrate } from './codecSupport.js';

const { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource } =
  Mediabunny;

const GREEN_SCREEN_COLOR = '#00FF00';
const BLACK_COLOR = '#000000';

/**
 * Native WebCodecs encoder untuk:
 * - MP4 H.264 opaque / green screen
 * - WebM VP9 alpha
 */
export async function createEncoder({
  width,
  height,
  fps,
  format,
  transparent,
  greenScreen = false,
}) {
  const isMp4 = format === 'mp4';
  const isWebm = format === 'webm';

  if (!isMp4 && !isWebm) {
    throw new Error(`Format native tidak didukung: ${format}`);
  }

  const useAlpha = isWebm && !!transparent && !greenScreen;
  const codec = isMp4 ? 'avc' : 'vp9';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: useAlpha });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk encoder.');
  }

  const sourceOptions = {
    codec,
    bitrate: suggestBitrate(width, height, fps),
  };
  if (useAlpha) {
    sourceOptions.alpha = true;
  }

  const source = new CanvasSource(workCanvas, sourceOptions);
  const outputFormat = isMp4 ? new Mp4OutputFormat() : new WebMOutputFormat();

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });
  output.addVideoTrack(source);
  await output.start();

  let finalized = false;

  return {
    async addFrame(srcCanvas, tSec, durSec) {
      if (greenScreen) {
        ctx.fillStyle = GREEN_SCREEN_COLOR;
        ctx.fillRect(0, 0, width, height);
      } else if (!transparent) {
        ctx.fillStyle = BLACK_COLOR;
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }

      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await source.add(tSec, durSec);
    },

    async finalize() {
      if (finalized) throw new Error('Encoder sudah di-finalize');
      finalized = true;
      await output.finalize();
      const mime = isMp4 ? 'video/mp4' : 'video/webm';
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

export async function createFallbackRecorder({
  width,
  height,
  fps,
  format,
  transparent,
  greenScreen = false,
}) {
  const isMp4 = format === 'mp4';
  const useAlpha = !greenScreen && !!transparent && format === 'webm';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: useAlpha });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk recorder.');
  }

  const stream = canvas.captureStream(fps);

  const mimeCandidates = isMp4
    ? [
        'video/mp4;codecs=h264',
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4',
        'video/webm;codecs=vp9',
      ]
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

  const mimeType = mimeCandidates.find(
    (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
  );

  if (!mimeType) {
    throw new Error('Browser tidak mendukung MediaRecorder untuk format ini.');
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
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  recorder.start();

  return {
    async addFrame(srcCanvas) {
      if (greenScreen) {
        ctx.fillStyle = GREEN_SCREEN_COLOR;
        ctx.fillRect(0, 0, width, height);
      } else if (!transparent) {
        ctx.fillStyle = BLACK_COLOR;
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.clearRect(0, 0, width, height);
      }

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
