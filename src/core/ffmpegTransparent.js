import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { IframeRunner } from './IframeRunner.js';

let ffmpegInstance = null;
let ffmpegLoaded = false;

const CDN_BASES = [
  'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm',
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm',
];

async function loadFFmpegFromBase(ffmpeg, base) {
  const coreURL = await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript');
  const wasmURL = await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm');
  await ffmpeg.load({ coreURL, wasmURL });
}

async function getFFmpeg(onStatus) {
  if (ffmpegInstance && ffmpegLoaded) return ffmpegInstance;

  onStatus?.('loading-ffmpeg');

  const ffmpeg = new FFmpeg();
  ffmpeg.on('log', ({ message }) => {
    if (/error|invalid|failed/i.test(message)) {
      console.warn('[ffmpeg]', message);
    }
  });

  let lastErr = null;
  for (const base of CDN_BASES) {
    try {
      await loadFFmpegFromBase(ffmpeg, base);
      ffmpegInstance = ffmpeg;
      ffmpegLoaded = true;
      return ffmpeg;
    } catch (err) {
      lastErr = err;
      console.warn(`[vynora] Gagal load FFmpeg dari ${base}:`, err.message);
    }
  }

  throw new Error(
    `Gagal memuat FFmpeg.wasm dari semua CDN. Cek koneksi internet. Detail: ${
      lastErr?.message || 'unknown'
    }`
  );
}

function drawAlphaFrame(userCanvas, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(userCanvas, 0, 0, width, height);
  return canvas;
}

async function canvasToPngBytes(canvas) {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => {
      if (!b) reject(new Error('Gagal membuat PNG blob.'));
      else resolve(b);
    }, 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

async function captureAllFrames({
  code,
  width,
  height,
  fps,
  duration,
  seed,
  onProgress,
  isCancelled,
  onEachFrame,
}) {
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const runner = new IframeRunner(code, width, height, {
    transparent: true,
    seed,
  });

  try {
    await runner.ready();

    for (let i = 0; i < totalFrames; i++) {
      if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

      const tSec = i / fps;
      const userCanvas = runner.captureAtTime(tSec * 1000);
      const alphaCanvas = drawAlphaFrame(userCanvas, width, height);

      await onEachFrame(alphaCanvas, i, totalFrames);

      if (i % 3 === 0 || i === totalFrames - 1) {
        onProgress?.({
          current: i + 1,
          total: totalFrames,
          phase: 'capturing-frames',
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  } finally {
    try {
      runner.destroy();
    } catch {}
  }

  return totalFrames;
}

/**
 * Ekspor MOV ProRes 4444 (True Alpha) via FFmpeg.wasm.
 */
export async function exportTransparentMovProRes({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  onProgress,
  isCancelled,
}) {
  const ffmpeg = await getFFmpeg((phase) =>
    onProgress?.({ current: 0, total: 1, phase })
  );

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameName = (i) => `frame_${String(i + 1).padStart(6, '0')}.png`;

  onProgress?.({ current: 0, total: totalFrames, phase: 'capturing-frames' });

  await captureAllFrames({
    code,
    width,
    height,
    fps,
    duration,
    seed,
    onProgress,
    isCancelled,
    onEachFrame: async (alphaCanvas, index) => {
      const bytes = await canvasToPngBytes(alphaCanvas);
      await ffmpeg.writeFile(frameName(index), bytes);
    },
  });

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  onProgress?.({ current: 0, total: 100, phase: 'encoding-ffmpeg' });

  const progressHandler = ({ progress }) => {
    const pct = Math.max(0, Math.min(100, Math.round((progress || 0) * 100)));
    onProgress?.({ current: pct, total: 100, phase: 'encoding-ffmpeg' });
  };
  ffmpeg.on('progress', progressHandler);

  const outputName = 'output.mov';
  const args = [
    '-framerate', String(fps),
    '-start_number', '1',
    '-i', 'frame_%06d.png',
    '-c:v', 'prores_ks',
    '-profile:v', '4444',
    '-pix_fmt', 'yuva444p10le',
    '-alpha_bits', '16',
    '-vendor', 'apl0',
    '-qscale:v', '9',
    '-y',
    outputName,
  ];

  try {
    const ret = await ffmpeg.exec(args);
    if (ret !== 0) {
      throw new Error(`FFmpeg gagal encode ProRes (exit code ${ret}).`);
    }
  } finally {
    try {
      ffmpeg.off('progress', progressHandler);
    } catch {}
  }

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  const data = await ffmpeg.readFile(outputName);
  if (!data || data.length === 0) {
    throw new Error('FFmpeg menghasilkan file kosong.');
  }

  const blob = new Blob([data.buffer], { type: 'video/quicktime' });

  for (let i = 0; i < totalFrames; i++) {
    try {
      await ffmpeg.deleteFile(frameName(i));
    } catch {}
  }
  try {
    await ffmpeg.deleteFile(outputName);
  } catch {}

  return {
    blob,
    meta: {
      type: 'video',
      size: blob.size,
      format: 'mov',
      width,
      height,
      fps,
      duration,
      transparent: true,
      greenScreen: false,
      codec: 'ProRes 4444',
      seed,
      adobeReady: true,
    },
  };
}

/**
 * Ekspor MOV dengan codec PNG (RGBA) — kompatibel lebih luas untuk editor
 * seperti CapCut / Premiere / DaVinci.
 */
export async function exportTransparentMovPng({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  onProgress,
  isCancelled,
}) {
  const ffmpeg = await getFFmpeg((phase) =>
    onProgress?.({ current: 0, total: 1, phase })
  );

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameName = (i) => `frame_${String(i + 1).padStart(6, '0')}.png`;

  onProgress?.({ current: 0, total: totalFrames, phase: 'capturing-frames' });

  await captureAllFrames({
    code,
    width,
    height,
    fps,
    duration,
    seed,
    onProgress,
    isCancelled,
    onEachFrame: async (alphaCanvas, index) => {
      const bytes = await canvasToPngBytes(alphaCanvas);
      await ffmpeg.writeFile(frameName(index), bytes);
    },
  });

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  onProgress?.({ current: 0, total: 100, phase: 'encoding-ffmpeg' });

  const progressHandler = ({ progress }) => {
    const pct = Math.max(0, Math.min(100, Math.round((progress || 0) * 100)));
    onProgress?.({ current: pct, total: 100, phase: 'encoding-ffmpeg' });
  };
  ffmpeg.on('progress', progressHandler);

  const outputName = 'output.mov';
  const args = [
    '-framerate', String(fps),
    '-start_number', '1',
    '-i', 'frame_%06d.png',
    '-c:v', 'png',
    '-pix_fmt', 'rgba',
    '-y',
    outputName,
  ];

  try {
    const ret = await ffmpeg.exec(args);
    if (ret !== 0) {
      throw new Error(`FFmpeg gagal encode PNG MOV (exit code ${ret}).`);
    }
  } finally {
    try {
      ffmpeg.off('progress', progressHandler);
    } catch {}
  }

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  const data = await ffmpeg.readFile(outputName);
  if (!data || data.length === 0) {
    throw new Error('FFmpeg menghasilkan file kosong.');
  }

  const blob = new Blob([data.buffer], { type: 'video/quicktime' });

  for (let i = 0; i < totalFrames; i++) {
    try {
      await ffmpeg.deleteFile(frameName(i));
    } catch {}
  }
  try {
    await ffmpeg.deleteFile(outputName);
  } catch {}

  return {
    blob,
    meta: {
      type: 'video',
      size: blob.size,
      format: 'mov',
      width,
      height,
      fps,
      duration,
      transparent: true,
      greenScreen: false,
      codec: 'PNG (RGBA)',
      seed,
      adobeReady: true,
    },
  };
}
