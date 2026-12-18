import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import JSZip from 'jszip';
import { IframeRunner } from './IframeRunner.js';

let ffmpegInstance = null;
let ffmpegLoaded = false;

const CORE_BASE_URL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';

async function getFFmpeg(onStatus) {
  if (ffmpegInstance && ffmpegLoaded) return ffmpegInstance;

  onStatus?.('loading-ffmpeg');

  const ffmpeg = new FFmpeg();

  ffmpeg.on('log', ({ message }) => {
    // Log penting saja agar console tidak banjir
    if (/error|Error|Invalid|failed/i.test(message)) {
      console.warn('[ffmpeg]', message);
    }
  });

  await ffmpeg.load({
    coreURL: await toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${CORE_BASE_URL}/ffmpeg-core.wasm`, 'application/wasm'),
  });

  ffmpegInstance = ffmpeg;
  ffmpegLoaded = true;
  return ffmpeg;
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
 * Ekspor frame PNG transparan lewat IframeRunner.
 * @param {object} params
 * @param {(p: object) => void} params.onProgress
 * @param {() => boolean} params.isCancelled
 */
async function captureFrames({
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

      if (i % 3 === 0) {
        onProgress?.({
          current: i + 1,
          total: totalFrames,
          phase: 'capturing-frames',
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress?.({
      current: totalFrames,
      total: totalFrames,
      phase: 'capturing-frames',
    });
  } finally {
    try {
      runner.destroy();
    } catch {}
  }

  return totalFrames;
}

/**
 * Ekspor transparan via FFmpeg.wasm:
 * - codec: 'prores4444' | 'mov-png'
 */
export async function exportTransparentWithFFmpeg({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  codec = 'prores4444',
  onProgress,
  isCancelled,
}) {
  const ffmpeg = await getFFmpeg((phase) =>
    onProgress?.({ current: 0, total: 1, phase })
  );

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameName = (i) => `frame_${String(i + 1).padStart(6, '0')}.png`;

  onProgress?.({ current: 0, total: totalFrames, phase: 'capturing-frames' });

  await captureFrames({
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
    onProgress?.({
      current: pct,
      total: 100,
      phase: 'encoding-ffmpeg',
    });
  };

  ffmpeg.on('progress', progressHandler);

  let outputName;
  let args;

  if (codec === 'prores4444') {
    outputName = 'output.mov';
    args = [
      '-framerate', String(fps),
      '-start_number', '1',
      '-i', 'frame_%06d.png',
      '-c:v', 'prores_ks',
      '-profile:v', '4444',
      '-pix_fmt', 'yuva444p10le',
      '-vendor', 'apl0',
      '-qscale:v', '9',
      '-y',
      outputName,
    ];
  } else if (codec === 'mov-png') {
    outputName = 'output.mov';
    args = [
      '-framerate', String(fps),
      '-start_number', '1',
      '-i', 'frame_%06d.png',
      '-c:v', 'png',
      '-pix_fmt', 'rgba',
      '-y',
      outputName,
    ];
  } else {
    throw new Error(`Codec transparan tidak didukung: ${codec}`);
  }

  try {
    await ffmpeg.exec(args);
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

  // Bersihkan file virtual FS agar memori tidak menumpuk
  for (let i = 0; i < totalFrames; i++) {
    try {
      await ffmpeg.deleteFile(frameName(i));
    } catch {}
  }
  try {
    await ffmpeg.deleteFile(outputName);
  } catch {}

  const mp = (width * height) / 1_000_000;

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
      codec: codec === 'prores4444' ? 'ProRes 4444' : 'PNG (RGBA)',
      mp,
      seed,
      adobeReady: true,
    },
  };
}

/**
 * Ekspor PNG Sequence transparan dalam ZIP.
 */
export async function exportTransparentPngZip({
  code,
  width,
  height,
  fps,
  duration,
  seed = 1,
  onProgress,
  isCancelled,
}) {
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const zip = new JSZip();

  onProgress?.({ current: 0, total: totalFrames, phase: 'capturing-frames' });

  await captureFrames({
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
      zip.file(`frame_${String(index + 1).padStart(6, '0')}.png`, bytes);
    },
  });

  if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

  onProgress?.({ current: 0, total: 100, phase: 'packing-zip' });

  const blob = await zip.generateAsync(
    { type: 'blob', compression: 'STORE' }, // STORE lebih cepat untuk PNG (sudah terkompresi)
    (metadata) => {
      onProgress?.({
        current: Math.round(metadata.percent),
        total: 100,
        phase: 'packing-zip',
      });
    }
  );

  return {
    blob,
    meta: {
      type: 'video',
      size: blob.size,
      format: 'zip',
      width,
      height,
      fps,
      duration,
      transparent: true,
      greenScreen: false,
      codec: 'PNG Sequence',
      seed,
      adobeReady: true,
    },
  };
}
