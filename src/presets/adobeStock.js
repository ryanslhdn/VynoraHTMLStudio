// ============================================================
// Vynora Studio — Adobe Stock presets & validation
// ============================================================

export const ASPECTS = {
  '16:9': { label: '16:9', ratio: 16 / 9 },
  '9:16': { label: '9:16', ratio: 9 / 16 },
  '1:1': { label: '1:1', ratio: 1 },
  '4:5': { label: '4:5', ratio: 4 / 5 },
  '21:9': { label: '21:9', ratio: 21 / 9 },
};

export const RESOLUTIONS = [
  { key: 'hd',    label: 'HD 720p',       width: 1280, height: 720,  aspect: '16:9' },
  { key: 'fhd',   label: 'FHD 1080p',     width: 1920, height: 1080, aspect: '16:9' },
  { key: '4k',    label: '4K UHD',        width: 3840, height: 2160, aspect: '16:9' },
  { key: 'vsq',   label: 'Square 1440',   width: 1440, height: 1440, aspect: '1:1'  },
  { key: 'vvert', label: 'Vertical 1080', width: 1080, height: 1920, aspect: '9:16' },
  { key: 'v45',   label: 'Portrait 4:5',  width: 1440, height: 1800, aspect: '4:5'  },
  { key: 'vcin',  label: 'Cinema 21:9',   width: 2520, height: 1080, aspect: '21:9' },
];

export const IMAGE_RESOLUTIONS = [
  { key: 'img4mp_169', label: '16:9 · 4 MP',          width: 2720, height: 1530, aspect: '16:9' },
  { key: 'img4mp_916', label: '9:16 · 4 MP',          width: 1530, height: 2720, aspect: '9:16' },
  { key: 'img4mp_11',  label: '1:1 · 4 MP',           width: 2048, height: 2048, aspect: '1:1'  },
  { key: 'img45_4mp',  label: '4:5 · 4 MP',           width: 1800, height: 2250, aspect: '4:5'  },
  { key: 'img21_4mp',  label: '21:9 · 4 MP',          width: 3080, height: 1320, aspect: '21:9' },
  { key: 'img4k_169',  label: '4K UHD · 8.3 MP',      width: 3840, height: 2160, aspect: '16:9' },
  { key: 'img4k_916',  label: '4K Vert · 8.3 MP',     width: 2160, height: 3840, aspect: '9:16' },
  { key: 'img8mp_11',  label: 'Square 2880 · 8.3 MP', width: 2880, height: 2880, aspect: '1:1'  },
  { key: 'img45_8mp',  label: '4:5 · 7.2 MP',         width: 2400, height: 3000, aspect: '4:5'  },
  { key: 'img21_6mp',  label: '21:9 · 6.3 MP',        width: 3840, height: 1646, aspect: '21:9' },
];

export const ALL_RESOLUTIONS = [...RESOLUTIONS, ...IMAGE_RESOLUTIONS];

export const FPS_OPTIONS = [24, 25, 30, 50, 60];

// Daftar format video untuk UI versi ringkas (3 kartu output)
export const VIDEO_FORMATS = [
  {
    key: 'mp4',
    label: 'MP4 (H.264)',
    desc: 'Video standar · Opaque · Cepat native · Adobe Stock',
  },
  {
    key: 'mov-alpha',
    label: 'MOV ProRes 4444 (True Alpha)',
    desc: 'Transparan asli · Kualitas studio · Adobe Stock (FFmpeg)',
  },
  {
    key: 'mp4-greenscreen',
    label: 'MP4 Green Screen (#00FF00)',
    desc: 'Chroma Key · Cepat native · Adobe Stock',
  },
];

// Alias agar kompatibel jika ada komponen lama yang mengimpor TRANSPARENT_METHODS
export const TRANSPARENT_METHODS = [
  {
    key: 'prores4444',
    label: 'MOV ProRes 4444',
    desc: 'Alpha asli · Kualitas studio · Direkomendasikan Adobe Stock',
    format: 'mov',
    native: false,
    adobeStock: true,
  },
  {
    key: 'mov-png',
    label: 'MOV PNG Codec',
    desc: 'Alpha asli · Lossless · Adobe Stock (codec PNG)',
    format: 'mov',
    native: false,
    adobeStock: true,
  },
  {
    key: 'png-zip',
    label: 'PNG Sequence (ZIP)',
    desc: 'Alpha asli · Frame-by-frame PNG',
    format: 'zip',
    native: false,
    adobeStock: true,
  },
  {
    key: 'greenscreen',
    label: 'MP4 Green Screen',
    desc: 'Chroma Key #00FF00 · Cepat native · Adobe Stock',
    format: 'mp4',
    native: true,
    adobeStock: true,
  },
  {
    key: 'webm-alpha',
    label: 'WebM VP9 Alpha',
    desc: 'Alpha asli · Cepat native · Bukan untuk Adobe Stock',
    format: 'webm',
    native: true,
    adobeStock: false,
  },
];

export const ADOBE_RULES = {
  video: {
    minDuration: 5,
    maxDuration: 60,
    minWidth: 1280,
    minHeight: 720,
    minPixels: 2_000_000,
    maxFileSizeBytes: 3900 * 1024 ** 2,
    acceptedFormats: ['mp4', 'mov', 'mpg', 'avi'],
    acceptedCodecs: ['h264', 'prores', 'png'],
  },
  image: {
    minPixels: 4_000_000,
    maxPixels: 100_000_000,
    maxFileSizeBytes: 45 * 1024 ** 2,
  },
};

export function validateAdobeStock(input) {
  const settings = input || {};
  const {
    mode = 'video',
    duration = 10,
    width = 0,
    height = 0,
    fps = 60,
    format = 'mp4',
    transparent = false,
    videoFormat = '',
    transparentMethod = '',
    imageFormat = 'png',
  } = settings;

  const warnings = [];

  // ================= VIDEO =================
  if (mode === 'video') {
    if (duration < ADOBE_RULES.video.minDuration) {
      warnings.push(
        `Durasi minimal ${ADOBE_RULES.video.minDuration} detik untuk Adobe Stock.`
      );
    }
    if (duration > ADOBE_RULES.video.maxDuration) {
      warnings.push(
        `Durasi maksimal ${ADOBE_RULES.video.maxDuration} detik untuk Adobe Stock.`
      );
    }
    if (
      width < ADOBE_RULES.video.minWidth ||
      height < ADOBE_RULES.video.minHeight
    ) {
      warnings.push(
        `Resolusi minimum Adobe Stock ${ADOBE_RULES.video.minWidth}×${ADOBE_RULES.video.minHeight}.`
      );
    }
    if (fps === 48) {
      warnings.push('48 FPS ditolak Adobe Stock — gunakan 24/25/30/50/60 FPS.');
    }

    // Normalisasi status transparan dari dua skema settings
    const isMovAlpha =
      videoFormat === 'mov-alpha' ||
      (format === 'mov' && transparent === true) ||
      transparentMethod === 'prores4444' ||
      transparentMethod === 'mov-png';

    const isMp4GreenScreen =
      videoFormat === 'mp4-greenscreen' ||
      (format === 'mp4' && transparent === true) ||
      transparentMethod === 'greenscreen';

    if (videoFormat === 'webm-alpha' || format === 'webm' || transparentMethod === 'webm-alpha') {
      warnings.push(
        'Format .webm TIDAK diterima Adobe Stock. Gunakan MP4 atau MOV.'
      );
    }

    if (isMp4GreenScreen) {
      warnings.push(
        'MP4 H.264 tidak mendukung alpha channel — Vynora otomatis pakai Green Screen (#00FF00) agar valid Adobe Stock.'
      );
    }

    if (isMovAlpha) {
      if (duration * fps > 600) {
        warnings.push(
          'MOV True Alpha (ProRes/PNG) via FFmpeg.wasm berat untuk >600 frame. Pertimbangkan durasi 5–10 detik.'
        );
      }
      if (width >= 3840) {
        warnings.push(
          'MOV True Alpha 4K di browser butuh RAM besar dan bisa lambat.'
        );
      }
    }

    return warnings;
  }

  // ================= IMAGE =================
  const pixels = width * height;
  const mp = pixels / 1e6;

  if (pixels < ADOBE_RULES.image.minPixels) {
    warnings.push(
      `Resolusi gambar ${mp.toFixed(2)} MP di bawah minimum Adobe Stock (4 MP).`
    );
  }
  if (pixels > ADOBE_RULES.image.maxPixels) {
    warnings.push(
      `Resolusi gambar ${mp.toFixed(2)} MP melebihi maksimum Adobe Stock (100 MP).`
    );
  }
  if (imageFormat !== 'png' && imageFormat !== 'jpeg') {
    warnings.push('Format gambar harus PNG atau JPEG.');
  }
  if (imageFormat === 'png' && !transparent) {
    warnings.push(
      'Untuk Transparent PNG Adobe Stock, pastikan PNG tanpa background.'
    );
  }
  if (imageFormat === 'jpeg' && transparent) {
    warnings.push('JPEG tidak mendukung transparansi — matikan transparan.');
  }

  return warnings;
}
