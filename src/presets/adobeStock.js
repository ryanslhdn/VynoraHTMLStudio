export const ASPECTS = {
  '16:9': { label: '16:9', icon: 'RectangleHorizontal', ratio: 16 / 9 },
  '9:16': { label: '9:16', icon: 'RectangleVertical', ratio: 9 / 16 },
  '1:1': { label: '1:1', icon: 'Square', ratio: 1 },
  '4:5': { label: '4:5', icon: 'Smartphone', ratio: 4 / 5 },
  '21:9': { label: '21:9', icon: 'Monitor', ratio: 21 / 9 },
};

export const RESOLUTIONS = [
  { key: 'hd', label: 'HD 720p', width: 1280, height: 720, aspect: '16:9' },
  { key: 'fhd', label: 'FHD 1080p', width: 1920, height: 1080, aspect: '16:9' },
  { key: '4k', label: '4K UHD', width: 3840, height: 2160, aspect: '16:9' },
  { key: 'vsq', label: 'Square 1080p', width: 1080, height: 1080, aspect: '1:1' },
  { key: 'vvert', label: 'Vertical 1080p', width: 1080, height: 1920, aspect: '9:16' },
  { key: 'v45', label: 'Portrait 4:5', width: 1080, height: 1350, aspect: '4:5' },
  { key: 'vcin', label: 'Cinematic 21:9', width: 2520, height: 1080, aspect: '21:9' },
];

export const FPS_OPTIONS = [24, 25, 30, 50, 60];

export const ADOBE_RULES = {
  minDuration: 5,
  maxDuration: 60,
  minWidth: 1280,
  minHeight: 720,
  maxFileSizeBytes: 3.9 * 1024 ** 3,
  acceptedFormats: ['mp4', 'mov'],
  acceptedCodecs: ['avc', 'hvc1', 'prores', 'vp9'],
};

export function validateAdobeStock({ duration, width, height, fps, format, transparent }) {
  const warnings = [];
  if (duration < ADOBE_RULES.minDuration)
    warnings.push(`Durasi minimal ${ADOBE_RULES.minDuration}s untuk Adobe Stock.`);
  if (duration > ADOBE_RULES.maxDuration)
    warnings.push(`Durasi maksimal ${ADOBE_RULES.maxDuration}s.`);
  if (width < ADOBE_RULES.minWidth || height < ADOBE_RULES.minHeight)
    warnings.push('Resolusi di bawah minimum Adobe Stock.');
  if (fps === 48)
    warnings.push('48 FPS ditolak Adobe Stock — gunakan 30 atau 60 FPS.');
  if (transparent && format === 'mp4')
    warnings.push('MP4 tidak mendukung transparansi — ganti ke .webm.');
  return warnings;
}
