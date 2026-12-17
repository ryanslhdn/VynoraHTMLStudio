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

/**
 * Chroma Key cadangan (OPSIONAL) dengan:
 * - Flood-fill dari tepi (border-connected) agar objek yang kebetulan sewarna
 *   background di dalam画面 tidak ikut terhapus.
 * - Soft alpha ramp + despill color untuk mengurangi halo di tepi objek.
 * - Menoleransi gradasi halus (vignette) via perbedaan warna tetangga.
 */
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

  // Seed color: rata-rata 4 pojok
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

  // BFS flood-fill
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

      // Terima jika masih dekat warna seed ATAU langkah gradasi lokal kecil
      const gd = distToSeed(nidx);
      const ld = localDiff(idx, nidx);
      if (
        gd <= seedTolerance ||
        (ld <= gradientStep && gd <= maxGlobalDistance)
      ) {
        bgMask[np] = 1;
        queue[qt++] = np;
      }
    };

    visit(x + 1, y);
    visit(x - 1, y);
    visit(x, y + 1);
    visit(x, y - 1);
  }

  // Terapkan alpha + despill hanya pada piksel bg dan 1px boundary
  for (let p = 0; p < n; p++) {
    const idx = p * 4;
    if (bgMask[p]) {
      data[idx + 3] = 0;
      continue;
    }

    // Cek apakah tetangga 4-arah ada yang bg (boundary pixel)
    const x = p % width;
    const y = (p - x) / width;
    let touchesBg = false;
    if (x > 0 && bgMask[p - 1]) touchesBg = true;
    else if (x < width - 1 && bgMask[p + 1]) touchesBg = true;
    else if (y > 0 && bgMask[p - width]) touchesBg = true;
    else if (y < height - 1 && bgMask[p + width]) touchesBg = true;

    if (!touchesBg) continue;

    // Feathering berdasarkan jarak warna ke seed
    const d = distToSeed(idx);
    if (d <= featherInner) {
      data[idx + 3] = 0;
    } else if (d < featherOuter) {
      const t = (d - featherInner) / (featherOuter - featherInner);
      const newAlpha = Math.round(t * data[idx + 3]);
      data[idx + 3] = Math.max(0, Math.min(255, newAlpha));

      // Despill: kurangi kontribusi warna background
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

/**
 * Render kode HTML user pada waktu captureTimeSec lalu encode ke JPEG/PNG.
 *
 * FIX:
 * - Transparansi native via Canvas Hook di IframeRunner (skip full-canvas fill + clearRect per tick).
 * - Viewport & DPR dikunci ke resolusi output (tajam di mobile).
 * - Simulasi per-frame 60fps tanpa double-tick di frame terakhir.
 */
export async function exportImage({
  code,
  width,
  height,
  format,          // 'png' | 'jpeg'
  quality = 0.95,
  transparent,
  captureTime = 0,
  bgColor = '#000000',
  skipBackground = true,   // Canvas hook skip full-canvas fill (native, paling rapi)
  removeBackground = false, // Chroma key soft flood-fill (cadangan)
  fps = 60,
  onProgress,
  isCancelled,
}) {
  if (!code?.trim()) throw new Error('Kode HTML kosong.');
  if (!width || !height) throw new Error('Resolusi tidak valid.');
  if (format !== 'png' && format !== 'jpeg') {
    throw new Error('Format gambar harus png atau jpeg.');
  }

  const useAlpha = format === 'png' && !!transparent;
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const targetTime = Math.max(0, Number(captureTime) || 0);
  const simFps = Math.max(1, Math.min(120, Number(fps) || 60));
  const totalSimSteps = Math.round(targetTime * simFps);

  onProgress?.({
    current: 0,
    total: totalSimSteps + 3,
    phase: 'loading-iframe',
  });

  // Hook transparansi aktif jika alpha dipakai & skipBackground enabled
  const hookTransparent = useAlpha && !!skipBackground;

  const runner = new IframeRunner(code, width, height, {
    transparent: hookTransparent,
  });

  try {
    await runner.ready();
    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    // === Simulasi frame-by-frame 0..targetTime ===
    // ready() sudah tick(0), jadi mulai dari step 1.
    let lastTickTimeSec = 0;

    if (totalSimSteps > 0) {
      for (let i = 1; i <= totalSimSteps; i++) {
        if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');
        const tSec = i / simFps;
        runner.tickAtTime(tSec * 1000);
        lastTickTimeSec = tSec;

        if (i % 10 === 0 || i === totalSimSteps) {
          onProgress?.({
            current: i,
            total: totalSimSteps + 3,
            phase: 'simulating',
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    }

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({
      current: totalSimSteps + 1,
      total: totalSimSteps + 3,
      phase: 'capturing',
    });

    // FIX #4: Jangan double-tick di timeMs yang sama.
    // Hanya tick tambahan jika targetTime berbeda dari tick terakhir.
    if (Math.abs(lastTickTimeSec - targetTime) > 1e-4) {
      runner.tickAtTime(targetTime * 1000);
    }

    const userCanvas = runner.getUserCanvas();
    if (!userCanvas || userCanvas.width === 0 || userCanvas.height === 0) {
      throw new Error(
        'Canvas user berukuran 0. Pastikan kode mengatur width/height canvas.'
      );
    }

    // Jika ukuran canvas user belum sesuai target (misal kode hardcode),
    // catat warning; kita tetap skala ke output tapi sebaiknya user pakai innerWidth.
    if (userCanvas.width !== width || userCanvas.height !== height) {
      console.warn(
        `[vynora] Canvas user ${userCanvas.width}x${userCanvas.height} != target ${width}x${height}. ` +
        `Gunakan window.innerWidth/innerHeight agar tajam.`
      );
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

    // Copy canvas user ke output
    // Jika userCanvas sudah width x height, ini 1:1 lossless & tajam.
    ctx.drawImage(userCanvas, 0, 0, width, height);

    // Chroma key cadangan (opsional)
    if (useAlpha && removeBackground) {
      removeSolidBackgroundSoft(outCanvas);
    }

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({
      current: totalSimSteps + 2,
      total: totalSimSteps + 3,
      phase: 'encoding',
    });

    const blob = await new Promise((resolve, reject) => {
      outCanvas.toBlob(
        (b) => {
          if (!b) reject(new Error(`toBlob gagal untuk format ${format}`));
          else resolve(b);
        },
        mime,
        format === 'jpeg' ? Math.min(1, Math.max(0.1, quality)) : undefined
      );
    });

    if (!blob || blob.size === 0) {
      throw new Error('Hasil gambar kosong. Coba ubah format atau resolusi.');
    }

    onProgress?.({
      current: totalSimSteps + 3,
      total: totalSimSteps + 3,
      phase: 'done',
    });

    const pixels = width * height;
    const mp = pixels / 1_000_000;

    return {
      blob,
      meta: {
        type: 'image',
        format,
        mime,
        width,
        height,
        pixels,
        mp,
        transparent: useAlpha,
        captureTime: targetTime,
        quality: format === 'jpeg' ? quality : null,
        bgColor: useAlpha ? null : normalizeHex(bgColor),
        size: blob.size,
      },
    };
  } finally {
    try { runner.destroy(); } catch {}
  }
}
