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
    `Gagal memuat FFmpeg.wasm dari semua CDN. Detail: ${lastErr?.message || 'unknown'}`
  );
}

function normalizeHex(hex) {
  if (typeof hex !== 'string') return '#000000';
  const h = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(h)) return h;
  if (/^#[0-9a-fA-F]{3}$/.test(h)) {
    return '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  }
  return '#000000';
}

// Soft flood-fill background remover untuk frame video
function removeSolidBackgroundSoft(canvas, {
  seedTolerance = 34,
  gradientStep = 14,
  maxGlobalDistance = 115,
  featherInner = 18,
  featherOuter = 58,
} = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const n = width * height;

  const corners = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let tr = 0, tg = 0, tb = 0;
  for (const [cx, cy] of corners) {
    const idx = (cy * width + cx) * 4;
    tr += data[idx];
    tg += data[idx + 1];
    tb += data[idx + 2];
  }
  tr /= 4; tg /= 4; tb /= 4;

  const distToSeed = (idx) => {
    const dr = data[idx] - tr;
    const dg = data[idx + 1] - tg;
    const db = data[idx + 2] - tb;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const localDiff = (i1, i2) => {
    const dr = data[i1] - data[i2];
    const dg = data[i1 + 1] - data[i2 + 1];
    const db = data[i1 + 2] - data[i2 + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;

  const trySeed = (x, y) => {
    const p = y * width + x;
    const idx = p * 4;
    if (data[idx + 3] === 0) {
      bgMask[p] = 1;
      queue[qt++] = p;
      return;
    }
    if (distToSeed(idx) <= seedTolerance) {
      bgMask[p] = 1;
      queue[qt++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (qh < qt) {
    const p = queue[qh++];
    const x = p % width;
    const y = (p - x) / width;
    const idx = p * 4;
    const visit = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) return;
      const np = ny * width + nx;
      if (bgMask[np]) return;
      const nidx = np * 4;
      const gd = distToSeed(nidx);
      const ld = localDiff(idx, nidx);
      if (gd <= seedTolerance || (ld <= gradientStep && gd <= maxGlobalDistance)) {
        bgMask[np] = 1;
        queue[qt++] = np;
      }
    };
    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }

  for (let p = 0; p < n; p++) {
    const idx = p * 4;
    if (bgMask[p]) {
      data[idx + 3] = 0;
      continue;
    }
    const x = p % width;
    const y = (p - x) / width;
    let touchesBg = false;
    if (x > 0 && bgMask[p - 1]) touchesBg = true;
    else if (x < width - 1 && bgMask[p + 1]) touchesBg = true;
    else if (y > 0 && bgMask[p - width]) touchesBg = true;
    else if (y < height - 1 && bgMask[p + width]) touchesBg = true;
    if (!touchesBg) continue;

    const d = distToSeed(idx);
    if (d <= featherInner) {
      data[idx + 3] = 0;
    } else if (d < featherOuter) {
      const t = (d - featherInner) / (featherOuter - featherInner);
      const newAlpha = Math.round(t * data[idx + 3]);
      data[idx + 3] = Math.max(0, Math.min(255, newAlpha));
      if (newAlpha > 8) {
        const a = newAlpha / 255;
        data[idx]     = Math.max(0, Math.min(255, Math.round((data[idx]     - (1 - a) * tr) / a)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round((data[idx + 1] - (1 - a) * tg) / a)));
        data[idx + 2] = Math.max(0, Math.min(255, Math.round((data[idx + 2] - (1 - a) * tb) / a)));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function drawAlphaFrame(userCanvas, width, height, removeBackground = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(userCanvas, 0, 0, width, height);

  if (removeBackground) {
    removeSolidBackgroundSoft(canvas);
  }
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
  removeBackground,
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
      const alphaCanvas = drawAlphaFrame(userCanvas, width, height, removeBackground);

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
    try { runner.destroy(); } catch {}
  }

  return totalFrames;
}

/**
 * Ekspor MOV ProRes 4444 (True Alpha) via FFmpeg.wasm.
 * Wajib -alpha_bits 16 agar alpha channel benar-benar ditulis prores_ks.
 */
export async function exportTransparentMovProRes({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  removeBackground = false,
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
    removeBackground,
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
    try { ffmpeg.off('progress', progressHandler); } catch {}
  }

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  const data = await ffmpeg.readFile(outputName);
  if (!data || data.length === 0) {
    throw new Error('FFmpeg menghasilkan file kosong.');
  }

  const blob = new Blob([data.buffer], { type: 'video/quicktime' });

  for (let i = 0; i < totalFrames; i++) {
    try { await ffmpeg.deleteFile(frameName(i)); } catch {}
  }
  try { await ffmpeg.deleteFile(outputName); } catch {}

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
 * Ekspor MOV dengan codec PNG (RGBA) — paling kompatibel untuk CapCut & editor.
 */
export async function exportTransparentMovPng({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  removeBackground = false,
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
    removeBackground,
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
    try { ffmpeg.off('progress', progressHandler); } catch {}
  }

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  const data = await ffmpeg.readFile(outputName);
  if (!data || data.length === 0) {
    throw new Error('FFmpeg menghasilkan file kosong.');
  }

  const blob = new Blob([data.buffer], { type: 'video/quicktime' });

  for (let i = 0; i < totalFrames; i++) {
    try { await ffmpeg.deleteFile(frameName(i)); } catch {}
  }
  try { await ffmpeg.deleteFile(outputName); } catch {}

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
