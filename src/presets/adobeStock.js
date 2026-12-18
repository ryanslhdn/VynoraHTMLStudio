// Vynora Studio — Adobe Stock presets & validation
// Aturan: Transparent hanya tersedia dalam MOV ProRes 4444.

export const ASPECTS = {
  '16:9': { label: '16:9', ratio: 16 / 9 },
  '9:16': { label: '9:16', ratio: 9 / 16 },
  '1:1':  { label: '1:1',  ratio: 1 },
  '4:5':  { label: '4:5',  ratio: 4 / 5 },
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
    maxFileSizeBytes: 3900 * 1024 ** 2,
    acceptedFormats: ['mp4', 'mov', 'mpg', 'avi'],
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
    width = 0,
    height = 0,
    fps = 60,
    format = 'mp4',
    transparent = false,
    imageFormat = 'png',
  } = settings || {};

  const warnings = [];

  if (mode === 'video') {
    if (duration < ADOBE_RULES.video.minDuration) {
      warnings.push(`Durasi minimal ${ADOBE_RULES.video.minDuration} detik untuk Adobe Stock.`);
    }
    if (duration > ADOBE_RULES.video.maxDuration) {
      warnings.push(`Durasi maksimal ${ADOBE_RULES.video.maxDuration} detik untuk Adobe Stock.`);
    }
    if (width < ADOBE_RULES.video.minWidth || height < ADOBE_RULES.video.minHeight) {
      warnings.push(`Resolusi minimum Adobe Stock ${ADOBE_RULES.video.minWidth}×${ADOBE_RULES.video.minHeight}.`);
    }
    if (fps === 48) {
      warnings.push('48 FPS ditolak Adobe Stock — gunakan 24/25/30/50/60 FPS.');
    }
    if (width % 2 !== 0 || height % 2 !== 0) {
      warnings.push('ProRes 4444 memerlukan dimensi genap (width & height harus even).');
    }

    // Transparent → selalu MOV ProRes 4444
    if (transparent) {
      if (format !== 'mov') {
        warnings.push('Transparent hanya tersedia dalam .mov (ProRes 4444). Format akan otomatis dikonversi.');
      }
      if (duration * fps > 600) {
        warnings.push(
          `MOV ProRes 4444 via FFmpeg.wasm berat untuk >600 frame (${duration * fps} frame). ` +
          'Pertimbangkan durasi lebih pendek atau 30 FPS.'
        );
      }
      if (width >= 3840 || height >= 2160) {
        warnings.push(
          'MOV ProRes 4444 di 4K butuh RAM besar dan proses lama di browser. ' +
          'Gunakan FHD (1920×1080) bila memungkinkan.'
        );
      }
    }

    return warnings;
  }

  // Image mode
  const pixels = width * height;
  const mp = pixels / 1e6;

  if (pixels < ADOBE_RULES.image.minPixels) {
    warnings.push(`Resolusi gambar ${mp.toFixed(2)} MP di bawah minimum Adobe Stock (4 MP).`);
  }
  if (pixels > ADOBE_RULES.image.maxPixels) {
    warnings.push(`Resolusi gambar ${mp.toFixed(2)} MP melebihi maksimum Adobe Stock (100 MP).`);
  }
  if (imageFormat !== 'png' && imageFormat !== 'jpeg') {
    warnings.push('Format gambar harus PNG atau JPEG.');
  }

  return warnings;
}
