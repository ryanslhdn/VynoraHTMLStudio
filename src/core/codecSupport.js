export async function isWebCodecsSupported() {
  if (typeof window === 'undefined') return false;
  return 'VideoEncoder' in window && 'VideoFrame' in window;
}

export async function checkCodecConfig(codec, width, height, framerate, bitrate) {
  if (!(await isWebCodecsSupported())) return { supported: false, reason: 'WebCodecs tidak tersedia' };
  try {
    const result = await VideoEncoder.isConfigSupported({
      codec, width, height, framerate, bitrate,
    });
    return { supported: !!result.supported, config: result.config };
  } catch (err) {
    return { supported: false, reason: err.message };
  }
}

// Bitrate default untuk kualitas stock: ~0.1 bit per pixel per frame.
// 1080p60 => ~12 Mbps, 4K60 => ~50 Mbps. Cukup jernih untuk Adobe Stock.
export function suggestBitrate(width, height, fps) {
  return Math.min(80_000_000, Math.round(width * height * fps * 0.1));
}