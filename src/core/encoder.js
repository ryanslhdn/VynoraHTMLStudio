import {
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  CanvasSource,
} from 'mediabunny';
import { suggestBitrate } from './codecSupport.js';

export async function createEncoder({ width, height, fps, format, transparent }) {
  if (transparent && format === 'mp4') {
    throw new Error('MP4 tidak mendukung background transparan. Gunakan .webm.');
  }

  const isMp4 = format === 'mp4';
  const outputFormat = isMp4 ? new Mp4OutputFormat() : new WebMOutputFormat();
  const codec = isMp4 ? 'avc' : 'vp9';

  const workCanvas = document.createElement('canvas');
  workCanvas.width = width;
  workCanvas.height = height;
  const ctx = workCanvas.getContext('2d', { alpha: transparent });

  const sourceOptions = {
    codec,
    bitrate: suggestBitrate(width, height, fps),
  };
  // Dukungan alpha WebM VP9 di mediabunny
  if (!isMp4 && transparent) {
    sourceOptions.alpha = true;
  }

  const source = new CanvasSource(workCanvas, sourceOptions);

  const output = new Output({
    format: outputFormat,
    target: new BufferTarget(),
  });
  output.addVideoTrack(source);
  await output.start();

  let finalized = false;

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
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  recorder.start();

  return {
    async addFrame(srcCanvas) {
      if (!transparent) {
        ctx.fillStyle = '#000';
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
