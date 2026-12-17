import { IframeRunner } from './IframeRunner.js';

function normalizeHex(hex) {
  if (typeof hex !== 'string') return '#000000';
  const h = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(h)) return h;
  if (/^#[0-9a-fA-F]{3}$/.test(h)) {
    return (
      '#' +
      h[1] + h[1] +
      h[2] + h[2] +
      h[3] + h[3]
    );
  }
  return '#000000';
}

/**
 * Render kode HTML user pada waktu captureTimeSec lalu encode ke JPEG/PNG.
 * Menggunakan IframeRunner segar (fresh) agar resolusi output penuh,
 * tidak terpengaruh skala preview.
 */
export async function exportImage({
  code,
  width,
  height,
  format,          // 'png' | 'jpeg'
  quality = 0.95,  // 0..1 (hanya JPEG)
  transparent,     // boolean (PNG bisa true/false; JPEG selalu false)
  captureTime = 0, // detik
  bgColor = '#000000',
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

  onProgress?.({ current: 1, total: 3, phase: 'loading-iframe' });

  const runner = new IframeRunner(code, width, height);
  try {
    await runner.ready();
    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({ current: 2, total: 3, phase: 'capturing' });
    const userCanvas = runner.captureAtTime(Math.max(0, captureTime) * 1000);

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

    if (isCancelled?.()) throw new Error('Dibatalkan pengguna.');

    onProgress?.({ current: 3, total: 3, phase: 'encoding' });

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

    onProgress?.({ current: 3, total: 3, phase: 'done' });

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
        captureTime,
        quality: format === 'jpeg' ? quality : null,
        bgColor: useAlpha ? null : normalizeHex(bgColor),
        size: blob.size,
      },
    };
  } finally {
    try { runner.destroy(); } catch {}
  }
}
