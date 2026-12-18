import {
  Output,
  Mp4OutputFormat,
  BufferTarget,
  CanvasSource,
} from 'mediabunny';

const GREEN_SCREEN_COLOR = '#00FF00';
const BLACK_COLOR = '#000000';

/**
 * Estimasi bitrate H.264 berdasarkan resolusi dan FPS.
 * Dipisah di file ini (bukan self-import) agar Rollup tidak gagal resolve.
 */
export function suggestBitrate(width, height, fps, quality = 0.12) {
  const pixels = Math.max(1, width * height);
  const fpsSafe = Math.max(1, fps || 30);
  const raw = pixels * fpsSafe * quality;
  const minBitrate = 2_000_000;      // 2 Mbps minimum
  const maxBitrate = 50_000_000;     // 50 Mbps maximum
  return Math.max(minBitrate, Math.min(maxBitrate, Math.round(raw)));
}

export async function createEncoder({
  width,
  height,
  fps,
  greenScreen = false,
}) {
  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: false });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk encoder.');
  }

  const source = new CanvasSource(workCanvas, {
    codec: 'avc',
    bitrate: suggestBitrate(width, height, fps),
  });

  const output = new Output({
    format: new Mp4OutputFormat(),
    target: new BufferTarget(),
  });

  output.addVideoTrack(source);
  await output.start();

  let finalized = false;

  return {
    async addFrame(srcCanvas, tSec, durSec) {
      ctx.fillStyle = greenScreen ? GREEN_SCREEN_COLOR : BLACK_COLOR;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(srcCanvas, 0, 0, width, height);
      await source.add(tSec, durSec);
    },

    async finalize() {
      if (finalized) throw new Error('Encoder sudah di-finalize');
      finalized = true;
      await output.finalize();
      return new Blob([output.target.buffer], { type: 'video/mp4' });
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
  greenScreen = false,
}) {
  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: false });

  if (!ctx) {
    throw new Error('Gagal membuat 2D context untuk fallback recorder.');
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  const mimeType =
    mimeCandidates.find((m) =>
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(m)
    ) || '';

  const hasCaptureStream = typeof workCanvas.captureStream === 'function';
  if (!hasCaptureStream || typeof MediaRecorder === 'undefined') {
    throw new Error('Browser tidak mendukung MediaRecorder / captureStream.');
  }

  const stream = workCanvas.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const supportsRequestFrame =
    track && typeof track.requestFrame === 'function';

  // Jika requestFrame tidak tersedia, pakai captureStream(fps) real-time
  let fallbackStream = null;
  if (!supportsRequestFrame) {
    stream.getTracks().forEach((t) => t.stop());
    fallbackStream = workCanvas.captureStream(fps);
  }

  const activeStream = fallbackStream || stream;
  const recorderOptions = {
    videoBitsPerSecond: suggestBitrate(width, height, fps),
    ...(mimeType ? { mimeType } : {}),
  };

  const recorder = new MediaRecorder(activeStream, recorderOptions);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let stopResolve;
  const stopped = new Promise((resolve) => {
    stopResolve = resolve;
  });

  recorder.onstop = () => stopResolve();
  recorder.start();

  let finalized = false;
  const intervalMs = 1000 / Math.max(1, fps);
  const activeTrack = activeStream.getVideoTracks()[0];

  return {
    async addFrame(srcCanvas, tSec, durSec) {
      ctx.fillStyle = greenScreen ? GREEN_SCREEN_COLOR : BLACK_COLOR;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(srcCanvas, 0, 0, width, height);

      if (supportsRequestFrame && activeTrack && typeof activeTrack.requestFrame === 'function') {
        activeTrack.requestFrame();
        await new Promise((r) => setTimeout(r, 0));
      } else {
        await new Promise((r) => setTimeout(r, Math.max(4, intervalMs)));
      }
    },

    async finalize() {
      if (finalized) throw new Error('Recorder sudah di-finalize');
      finalized = true;

      if (recorder.state !== 'inactive') {
        recorder.stop();
        await stopped;
      }

      activeStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });

      const actualType = recorder.mimeType || mimeType || 'video/webm';
      return new Blob(chunks, { type: actualType });
    },

    async cancel() {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
        activeStream.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      } catch {}
      finalized = true;
    },
  };
}
