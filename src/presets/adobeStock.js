// Aturan resmi Adobe Stock Video (dari halaman upload contributor):
// - Resolusi minimum: 1280×720 (disarankan Full HD 1080p atau 4K UHD)
// - Format file: MOV, MP4, MPG, atau AVI
// - Codec disarankan: H264, ProRes, PNG
// - Durasi: minimal 5 detik, maksimal 60 detik
// - Ukuran file maksimum: 3.900 MB (3.9 GB)
//
// Aturan Adobe Stock Image:
// - JPEG: JPEG only, min 4 MP, max 100 MP, max 45 MB
// - Transparent PNG: PNG only, tanpa background, min 4 MP, max 100 MP, max 45 MB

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

export const ADOBE_RULES = {
  video: {
    minDuration: 5,
    maxDuration: 60,
    minWidth: 1280,
    minHeight: 720,
    maxFileSizeBytes: 3900 * 1024 ** 2, // 3.900 MB
    acceptedFormats: ['mp4', 'mov', 'mpg', 'avi'],
    preferredCodecs: ['h264', 'prores', 'png'],
  },
  image: {
    minPixels: 4_000_000,
    maxPixels: 100_000_000,
    maxFileSizeBytes: 45 * 1024 ** 2,
  },
};

export function validateAdobeStock(settings) {
  const {
    mode = 'video',
    duration = 10,
    width,
    height,
    fps,
    format = 'mp4',
    transparent,
    imageFormat,
  } = settings;

  const warnings = [];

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
        `Resolusi minimum Adobe Stock adalah ${ADOBE_RULES.video.minWidth}×${ADOBE_RULES.video.minHeight}.`
      );
    }

    if (fps === 48) {
      warnings.push(
        '48 FPS ditolak Adobe Stock — gunakan 24, 25, 30, 50, atau 60 FPS.'
      );
    }

    const fmt = String(format).toLowerCase();
    if (fmt === 'webm') {
      warnings.push(
        'Format .webm TIDAK diterima Adobe Stock. Gunakan .mp4 atau .mov.'
      );
    } else if (!ADOBE_RULES.video.acceptedFormats.includes(fmt)) {
      warnings.push(
        `Format .${fmt} tidak ada dalam daftar resmi Adobe Stock (MOV, MP4, MPG, AVI).`
      );
    }

    if (transparent && (fmt === 'mp4' || fmt === 'mov')) {
      warnings.push(
        'H.264 tidak punya alpha channel. Vynora otomatis pakai Green Screen (#00FF00) agar file tetap MP4/MOV valid Adobe Stock dan bisa di-chroma key.'
      );
    }

    return warnings;
  }

  // === Mode Image ===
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

  if (imageFormat === 'png' && !transparent) {
    warnings.push(
      'Adobe Stock menerima PNG untuk Transparent PNG (tanpa background). Gunakan PNG transparan atau JPEG.'
    );
  }

  if (imageFormat === 'jpeg' && transparent) {
    warnings.push('JPEG tidak mendukung transparansi — matikan transparan.');
  }

  return warnings;
}
