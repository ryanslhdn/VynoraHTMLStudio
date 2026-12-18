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
    if (/error|invalid|failed|unknown/i.test(message)) {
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
    `Gagal memuat FFmpeg.wasm. Detail: ${lastErr?.message || 'unknown'}`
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

/**
 * Ekspor MOV ProRes 4444 True Alpha via FFmpeg.wasm.
 *
 * Kunci transparansi:
 *  - IframeRunner WAJIB dibuat dengan transparent:true
 *  - Setiap frame di-capture ke PNG (alpha preserved)
 *  - FFmpeg encode dengan -profile:v 4444 -pix_fmt yuva444p10le -alpha_bits 16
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
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Dimensi tidak valid untuk ekspor MOV.');
  }
  if (width % 2 !== 0 || height % 2 !== 0) {
    throw new Error(
      `ProRes 4444 memerlukan dimensi genap. Saat ini: ${width}×${height}.`
    );
  }

  const ffmpeg = await getFFmpeg((phase) =>
    onProgress?.({ current: 0, total: 1, phase })
  );

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameName = (i) => `frame_${String(i).padStart(6, '0')}.png`;

  // Runner dengan alpha aktif
  const runner = new IframeRunner(code, width, height, {
    transparent: true,
    seed,
  });

  try {
    await runner.ready();
    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    // 1. Capture tiap frame ke PNG dengan alpha
    for (let i = 0; i < totalFrames; i++) {
      if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

      const userCanvas = runner.captureAtTime((i / fps) * 1000);
      const alphaCanvas = drawAlphaFrame(userCanvas, width, height);
      const pngBytes = await canvasToPngBytes(alphaCanvas);

      await ffmpeg.writeFile(frameName(i), pngBytes);

      onProgress?.({
        current: i + 1,
        total: totalFrames,
        phase: 'capturing-frames',
      });

      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    // 2. Encode ProRes 4444 dengan alpha
    onProgress?.({
      current: 0,
      total: 100,
      phase: 'encoding-ffmpeg',
    });

    const args = [
      '-framerate', String(fps),
      '-i', 'frame_%06d.png',
      '-c:v', 'prores_ks',
      '-profile:v', '4444',
      '-pix_fmt', 'yuva444p10le',
      '-alpha_bits', '16',
      '-vendor', 'apl0',
      '-qscale:v', '4',
      '-y',
      'output.mov',
    ];

    try {
      await ffmpeg.exec(args);
    } catch (err) {
      const msg = String(err?.message || err);
      if (/unknown encoder/i.test(msg)) {
        throw new Error(
          'FFmpeg core tidak menyediakan encoder prores_ks. Laporan ke developer.'
        );
      }
      throw err;
    }

    onProgress?.({
      current: 100,
      total: 100,
      phase: 'encoding-ffmpeg',
    });

    const data = await ffmpeg.readFile('output.mov');
    if (!data || data.length === 0) {
      throw new Error('FFmpeg menghasilkan file kosong.');
    }

    const blob = new Blob([data.buffer], { type: 'video/quicktime' });

    // 3. Cleanup file sementara di virtual FS
    for (let i = 0; i < totalFrames; i++) {
      try { await ffmpeg.deleteFile(frameName(i)); } catch {}
    }
    try { await ffmpeg.deleteFile('output.mov'); } catch {}

    return {
      blob,
      meta: {
        type: 'video',
        format: 'mov',
        codec: 'ProRes 4444',
        transparent: true,
        width,
        height,
        fps,
        duration,
        size: blob.size,
        adobeReady: true,
      },
    };
  } finally {
    try { runner.destroy(); } catch {}
  }
}
