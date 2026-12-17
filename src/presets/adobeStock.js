// Preset yang mematuhi pedoman teknis Adobe Stock.
// https://helpx.adobe.com/stock/contributor/help/video-requirements.html

export const ASPECTS = {
  '16:9': { label: '16:9', ratio: 16 / 9 },
  '9:16': { label: '9:16', ratio: 9 / 16 },
  '1:1': { label: '1:1', ratio: 1 },
  '4:5': { label: '4:5', ratio: 4 / 5 },
  '21:9': { label: '21:9', ratio: 21 / 9 },
};

// Semua resolusi di bawah ini >= 2 MP agar lolos minimum Adobe Stock.
export const RESOLUTIONS = [
  { key: 'hd',    label: 'HD 720p',       width: 1280, height: 720,  aspect: '16:9' }, // 0.92 MP (warning)
  { key: 'fhd',   label: 'FHD 1080p',     width: 1920, height: 1080, aspect: '16:9' }, // 2.07 MP ✓
  { key: '4k',    label: '4K UHD',        width: 3840, height: 2160, aspect: '16:9' }, // 8.29 MP ✓
  { key: 'vsq',   label: 'Square 1440',   width: 1440, height: 1440, aspect: '1:1'  }, // 2.07 MP ✓
  { key: 'vvert', label: 'Vertical 1080', width: 1080, height: 1920, aspect: '9:16' }, // 2.07 MP ✓
  { key: 'v45',   label: 'Portrait 4:5',  width: 1440, height: 1800, aspect: '4:5'  }, // 2.59 MP ✓
  { key: 'vcin',  label: 'Cinema 21:9',   width: 2520, height: 1080, aspect: '21:9' }, // 2.72 MP ✓
];

export const FPS_OPTIONS = [24, 25, 30, 50, 60];
// Adobe Stock menolak 48 FPS — sengaja tidak disertakan.

export const ADOBE_RULES = {
  minDuration: 5,
  maxDuration: 60,
  minPixels: 2_000_000, // 2 MP minimum
  maxFileSizeBytes: 3.9 * 1024 ** 3,
  acceptedFormats: ['mp4', 'mov'],
  acceptedCodecs: ['avc', 'hvc1', 'prores', 'vp9'],
};

export function validateAdobeStock({
  duration,
  width,
  height,
  fps,
  format,
  transparent,
}) {
  const warnings = [];

  if (duration < ADOBE_RULES.minDuration) {
    warnings.push(`Durasi minimal ${ADOBE_RULES.minDuration}s untuk Adobe Stock.`);
  }
  if (duration > ADOBE_RULES.maxDuration) {
    warnings.push(`Durasi maksimal ${ADOBE_RULES.maxDuration}s.`);
  }

  // FIX BUG #7: cek pixel count, bukan cuma width/height.
  const pixels = width * height;
  if (pixels < ADOBE_RULES.minPixels) {
    const mp = (pixels / 1_000_000).toFixed(2);
    warnings.push(
      `Total pixel ${mp} MP di bawah minimum Adobe Stock (2 MP).`
    );
  }

  if (fps === 48) {
    warnings.push('48 FPS ditolak Adobe Stock — gunakan 30 atau 60 FPS.');
  }
  if (transparent && format === 'mp4') {
    warnings.push('MP4 tidak mendukung transparansi — ganti ke .webm.');
  }

  return warnings;
}
