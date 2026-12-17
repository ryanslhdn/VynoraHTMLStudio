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

function hexToRgb(hex) {
  const n = normalizeHex(hex);
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

/**
 * Hapus background solid seragam dari pojok gambar (chroma-key).
 * Berguna untuk Transparent PNG Adobe Stock ketika kode user fill background.
 */
function removeSolidBackground(canvas, tolerance = 28) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const { width, height } = canvas;
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;

  // Ambil 4 piksel pojok, cari yang paling sering muncul / rata-rata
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
  tr /= corners.length;
  tg /= corners.length;
  tb /= corners.length;

  const tolSq = tolerance * tolerance;

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i] - tr;
    const dg = data[i + 1] - tg;
    const db = data[i + 2] - tb;
    if (dr * dr + dg * dg + db * db <= tolSq) {
      data[i + 3] = 0; // alpha = 0
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Render kode HTML user pada waktu captureTimeSec lalu encode ke JPEG/PNG.
 * FIX BUG #2: Simulasi per-frame 60 FPS sampai captureTime agar state animasi
 * (physics / delta-time / spawn partikel) identik dengan video export.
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
  removeBackground = false, // chroma-key solid bg untuk PNG transparan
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

  onProgress?.({ current: 0, total: totalSimSteps + 3, phase: 'loading-iframe' });

  const runner = new IframeRunner(code, width, height);
  try {
    await runner.ready();
    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    // === Simulasi frame-by-frame dari 0 sampai targetTime ===
    // ready() sudah melakukan tick(0), jadi mulai dari step 1.
    if (totalSimSteps > 0) {
      for (let i = 1; i <= totalSimSteps; i++) {
        if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');
        const tSec = i / simFps;
        runner.captureAtTime(tSec * 1000);

        if (i % 10 === 0 || i === totalSimSteps) {
          onProgress?.({
            current: i,
            total: totalSimSteps + 3,
            phase: 'simulating',
          });
          // Yield agar UI progress bar tidak freeze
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

    // Ambil final frame tepat di targetTime
    const userCanvas = runner.captureAtTime(targetTime * 1000);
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

    // FIX BUG #4: opsional hapus background solid untuk Transparent PNG
    if (useAlpha && removeBackground) {
      removeSolidBackground(outCanvas, 28);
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
