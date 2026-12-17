import { IframeRunner } from './IframeRunner.js';

function normalizeHex(hex) {
  if (typeof hex !== 'string') return '#000000';
  const h = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(h)) return h;
  if (/^#[0-9a-fA-F]{3}$/.test(h)) {
    return '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  }
  return '#000000';
}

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
    tr += data[idx]; tg += data[idx + 1]; tb += data[idx + 2];
  }
  tr /= 4; tg /= 4; tb /= 4;

  const distToSeed = (idx) => {
    const dr = data[idx] - tr, dg = data[idx + 1] - tg, db = data[idx + 2] - tb;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const localDiff = (i1, i2) => {
    const dr = data[i1] - data[i2], dg = data[i1 + 1] - data[i2 + 1], db = data[i1 + 2] - data[i2 + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const bgMask = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qh = 0, qt = 0;

  const trySeed = (x, y) => {
    const p = y * width + x;
    const idx = p * 4;
    if (data[idx + 3] === 0) { bgMask[p] = 1; queue[qt++] = p; return; }
    if (distToSeed(idx) <= seedTolerance) { bgMask[p] = 1; queue[qt++] = p; }
  };

  for (let x = 0; x < width; x++) { trySeed(x, 0); trySeed(x, height - 1); }
  for (let y = 0; y < height; y++) { trySeed(0, y); trySeed(width - 1, y); }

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
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }

  for (let p = 0; p < n; p++) {
    const idx = p * 4;
    if (bgMask[p]) { data[idx + 3] = 0; continue; }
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

export async function exportImage({
  code,
  width,
  height,
  format,
  quality = 0.95,
  transparent,
  captureTime = 0,
  bgColor = '#000000',
  skipBackground = true,
  removeBackground = false,
  fps = 60,
  seed = 1,
  onProgress,
  isCancelled,
}) {
  if (!code?.trim()) throw new Error('Kode HTML kosong.');
  if (!width || !height) throw new Error('Resolusi tidak valid.');
  if (format !== 'png' && format !== 'jpeg') throw new Error('Format gambar harus png atau jpeg.');

  const useAlpha = format === 'png' && !!transparent;
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const targetTime = Math.max(0, Number(captureTime) || 0);
  const simFps = Math.max(1, Math.min(120, Number(fps) || 60));
  const totalSimSteps = Math.round(targetTime * simFps);

  onProgress?.({ current: 0, total: totalSimSteps + 3, phase: 'loading-iframe' });

  const hookTransparent = useAlpha && !!skipBackground;
  const runner = new IframeRunner(code, width, height, {
    transparent: hookTransparent,
    seed,
  });

  try {
    await runner.ready();
    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    // Simulasi per-frame dari 0 ke targetTime (akurat untuk physics/PRNG)
    if (totalSimSteps > 0) {
      for (let i = 1; i <= totalSimSteps; i++) {
        if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');
        const tSec = i / simFps;
        runner.tickAtTime(tSec * 1000);
        if (i % 8 === 0 || i === totalSimSteps) {
          onProgress?.({ current: i, total: totalSimSteps + 3, phase: 'simulating' });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    }

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({ current: totalSimSteps + 1, total: totalSimSteps + 3, phase: 'capturing' });

    runner.tickAtTime(targetTime * 1000); // no-op jika sudah di targetTime
    const userCanvas = runner.captureCurrent();

    if (!userCanvas || userCanvas.width === 0 || userCanvas.height === 0) {
      throw new Error('Canvas user berukuran 0. Pastikan kode mengatur width/height canvas.');
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const ctx = outCanvas.getContext('2d', { alpha: useAlpha });
    if (!ctx) throw new Error('Gagal membuat konteks canvas 2D.');

    if (!useAlpha) {
      ctx.fillStyle = normalizeHex(bgColor);
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.clearRect(0, 0, width, height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(userCanvas, 0, 0, width, height);

    if (useAlpha && removeBackground) {
      removeSolidBackgroundSoft(outCanvas);
    }

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({ current: totalSimSteps + 2, total: totalSimSteps + 3, phase: 'encoding' });

    const blob = await new Promise((resolve, reject) => {
      outCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error(`toBlob gagal untuk format ${format}`))),
        mime,
        format === 'jpeg' ? Math.min(1, Math.max(0.1, quality)) : undefined
      );
    });

    if (!blob || blob.size === 0) throw new Error('Hasil gambar kosong.');

    onProgress?.({ current: totalSimSteps + 3, total: totalSimSteps + 3, phase: 'done' });

    const pixels = width * height;
    return {
      blob,
      meta: {
        type: 'image',
        format,
        mime,
        width,
        height,
        pixels,
        mp: pixels / 1_000_000,
        transparent: useAlpha,
        captureTime: targetTime,
        quality: format === 'jpeg' ? quality : null,
        bgColor: useAlpha ? null : normalizeHex(bgColor),
        size: blob.size,
        seed,
      },
    };
  } finally {
    try { runner.destroy(); } catch {}
  }
}
