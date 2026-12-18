// src/utils/stockMetadata.js
// Engine ekstraksi metadata untuk stock footage.
// - Deteksi warna dominan dari hex/rgb/hsl → nama warna buyer-friendly
// - Deteksi motion pattern dari feature JS (sin/cos/random/rotate)
// - Deteksi subject dari nama variabel + komentar + string
// - Generate title/description/keywords yang mengikuti kaidah Adobe Stock

// ============================================================
// 1. COLOR ANALYSIS
// ============================================================

function rgbToHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)); break;
      case g: h = ((b - r) / d + 2); break;
      case b: h = ((r - g) / d + 4); break;
    }
    h *= 60;
  }
  return { h, s, l };
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3
    ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function hueToColorName({ h, s, l }) {
  if (s < 0.12) {
    if (l < 0.15) return 'black';
    if (l > 0.9) return 'white';
    if (l < 0.35) return 'dark gray';
    if (l > 0.65) return 'light gray';
    return 'gray';
  }
  if (l < 0.08) return 'black';
  if (l > 0.95) return 'white';

  const isDark = l < 0.35;
  const isLight = l > 0.75;
  const isNeon = s > 0.75 && l > 0.5;
  const isPastel = s < 0.4 && l > 0.7;

  let base;
  if (h < 12 || h >= 348) base = 'red';
  else if (h < 42) base = 'orange';
  else if (h < 68) base = 'yellow';
  else if (h < 150) base = 'green';
  else if (h < 195) base = 'cyan';
  else if (h < 255) base = 'blue';
  else if (h < 290) base = 'purple';
  else if (h < 330) base = 'magenta';
  else base = 'pink';

  if (isNeon) return `neon ${base}`;
  if (isPastel) return `pastel ${base}`;
  if (isDark) return `dark ${base}`;
  if (isLight) return `light ${base}`;
  return base;
}

export function extractColors(code) {
  if (!code) return { palette: [], dominant: null, isDark: false, isVibrant: false };

  const hexes = (code.match(/#[0-9a-fA-F]{3,6}\b/g) || []).map((h) => {
    if (h.length === 4) {
      return '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
    }
    return h.toLowerCase();
  });

  const rgbs = (code.match(/rgba?\s*\(\s*\d+[^)]*\)/gi) || []).map((m) => {
    const nums = m.match(/[\d.]+/g) || [];
    if (nums.length >= 3) {
      return { r: +nums[0], g: +nums[1], b: +nums[2] };
    }
    return null;
  }).filter(Boolean);

  const colors = [
    ...hexes.map(hexToRgb),
    ...rgbs,
  ];

  if (colors.length === 0) {
    return { palette: [], dominant: null, isDark: true, isVibrant: false };
  }

  const named = colors.map((c) => {
    const hsl = rgbToHsl(c);
    return { ...hsl, name: hueToColorName(hsl) };
  });

  // Hitung frekuensi
  const counts = {};
  named.forEach((n) => {
    counts[n.name] = (counts[n.name] || 0) + 1;
  });

  const palette = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .filter((n) => n !== 'black' && n !== 'white')
    .slice(0, 5);

  const darkness = named.filter((n) => n.l < 0.25).length / named.length;
  const vibrancy = named.filter((n) => n.s > 0.6).length / named.length;

  return {
    palette,
    dominant: palette[0] || null,
    isDark: darkness > 0.4,
    isVibrant: vibrancy > 0.5,
  };
}

// ============================================================
// 2. MOTION PATTERN DETECTION
// ============================================================

export function detectMotion(code) {
  if (!code) return [];
  const motions = new Set();
  const c = code.toLowerCase();

  // Oscillation / wave
  if (/Math\.sin|Math\.cos/.test(code)) motions.add('wave');
  if (/Math\.sin[^;]*Math\.cos/.test(code)) motions.add('oscillation');
  if (/Math\.sin\(/.test(code) && /t\s*\/\s*\d+/.test(code)) motions.add('loop');
  
  // Rotation
  if (/\.rotate\s*\(/.test(code) || /rotation\s*[+=]/.test(c)) motions.add('rotation');
  
  // Particle / spawn
  if (/particles?\b/i.test(code) && /Math\.random/.test(code)) {
    motions.add('particle');
    motions.add('flowing');
  }
  if (/Math\.random\(\)/.test(code) && /for\s*\(/.test(code)) motions.add('generative');
  
  // Falling / rising
  if (/\bvy\b|\bspeedY\b|\bdy\b/i.test(code) && />=\s*\w*\.height/.test(code)) {
    motions.add('falling');
  }
  if (/\bvy\b|\bspeedY\b/i.test(code) && /<\s*0/.test(code)) motions.add('rising');
  
  // Scroll / pan
  if (/\.translate/.test(code) && /-\s*\w*\.width/.test(code)) motions.add('scrolling');
  
  // Pulse
  if (/Math\.sin/.test(code) && /scale\s*[+\-*]/.test(c)) motions.add('pulse');
  if (/breath|pulse|heartbeat/i.test(code)) motions.add('pulse');
  
  // Explosion / burst
  if (/burst|explod/i.test(code)) motions.add('burst');
  
  // Flow / liquid
  if (/noise|perlin|simplex/i.test(code)) motions.add('organic');
  if (/fluid|liquid|flow/i.test(code)) motions.add('flowing');
  
  // Wave / ripple
  if (/wave|ripple/.test(code.toLowerCase())) motions.add('wave');
  
  // Spiral / vortex
  if (/spiral|vortex|helix/.test(code.toLowerCase())) motions.add('spiral');
  
  // Rotation continuous (loop)
  if (/t\s*\/\s*\d+[^;]*Math\.PI/.test(code)) motions.add('loop');
  
  // Default: still motion graphic
  if (motions.size === 0 && /requestAnimationFrame/.test(code)) {
    motions.add('animation');
  }

  return Array.from(motions);
}

// ============================================================
// 3. SUBJECT DETECTION
// ============================================================

const SUBJECT_PATTERNS = [
  { keys: ['particle', 'particles'], kw: ['particles', 'particle system'] },
  { keys: ['ribbon', 'ribbons', 'streamer'], kw: ['ribbon', 'flowing'] },
  { keys: ['star', 'stars'], kw: ['stars', 'sparkle'] },
  { keys: ['bubble', 'bubbles'], kw: ['bubbles'] },
  { keys: ['line', 'lines'], kw: ['lines', 'line art'] },
  { keys: ['wave', 'waves'], kw: ['wave', 'waves'] },
  { keys: ['spiral', 'vortex', 'helix'], kw: ['spiral', 'vortex'] },
  { keys: ['fluid', 'liquid'], kw: ['fluid', 'liquid'] },
  { keys: ['smoke', 'fog'], kw: ['smoke', 'fog'] },
  { keys: ['fire', 'flame'], kw: ['fire', 'flame'] },
  { keys: ['network', 'node', 'nodes'], kw: ['network', 'connect'] },
  { keys: ['grid', 'mesh'], kw: ['grid', 'mesh'] },
  { keys: ['sphere', 'orb'], kw: ['sphere', 'orb'] },
  { keys: ['cube', 'box'], kw: ['cube', '3d'] },
  { keys: ['geometric'], kw: ['geometric', 'shape'] },
  { keys: ['light', 'glow', 'glowing'], kw: ['light', 'glow'] },
  { keys: ['neon'], kw: ['neon', 'glowing'] },
  { keys: ['glass', 'crystal'], kw: ['glass', 'crystal'] },
  { keys: ['water', 'drop', 'rain'], kw: ['water', 'rain'] },
  { keys: ['flower', 'bloom', 'petal'], kw: ['flower', 'bloom'] },
  { keys: ['snow', 'ice'], kw: ['snow', 'ice'] },
  { keys: ['heart', 'love'], kw: ['heart', 'love'] },
  { keys: ['butterfly', 'birds', 'bird'], kw: ['butterfly', 'bird'] },
  { keys: ['circle', 'circles', 'dot', 'dots'], kw: ['circles', 'dots'] },
  { keys: ['shape', 'shapes', 'polygon', 'triangle'], kw: ['shapes', 'geometric'] },
  { keys: ['shape', 'shapes', 'polygon', 'triangle'], kw: ['shapes', 'geometric'] },
  { keys: ['cloud', 'sky'], kw: ['clouds', 'sky'] },
  { keys: ['galaxy', 'space', 'cosmic'], kw: ['space', 'galaxy'] },
  { keys: ['tech', 'digital', 'data'], kw: ['technology', 'digital'] },
  { keys: ['frame', 'border', 'template'], kw: ['template', 'frame'] },
  { keys: ['title', 'lower third', 'intro'], kw: ['intro', 'title'] },
];

export function detectSubjects(code) {
  if (!code) return [];
  const subjects = new Set();
  const c = code.toLowerCase();

  SUBJECT_PATTERNS.forEach(({ keys, kw }) => {
    const matched = keys.some((k) => c.includes(k));
    if (matched) kw.forEach((w) => subjects.add(w));
  });

  return Array.from(subjects);
}

// ============================================================
// 4. STYLE DETECTION
// ============================================================

export function detectStyle(code, colors) {
  const styles = new Set();
  if (!code) return [];

  // Style cues from code
  if (/createRadialGradient|createLinearGradient/.test(code)) styles.add('gradient');
  if (/shadowBlur|shadowColor/.test(code)) styles.add('glowing');
  if (/globalAlpha|rgba\([^)]*,\s*0\./.test(code)) styles.add('translucent');
  if (/filter\s*=|blur\(/.test(code)) styles.add('blur');
  if (/composite|screen|multiply/.test(code)) styles.add('blending');

  // Color-derived style
  if (colors?.isDark) styles.add('dark');
  if (colors?.isDark && colors?.isVibrant) styles.add('cinematic');
  if (colors?.isVibrant) styles.add('vivid');
  if (!colors?.isDark && colors?.isVibrant) styles.add('vibrant');
  if (colors?.palette?.some((c) => c.includes('neon'))) styles.add('neon');
  if (colors?.palette?.some((c) => c.includes('pastel'))) styles.add('pastel');

  // Complexity
  const lineCount = code.split('\n').length;
  if (lineCount < 80) styles.add('minimal');
  else if (lineCount > 400) styles.add('complex');

  // 3D / perspective
  if (/perspective|z-index.*transform|matrix3d/.test(code)) styles.add('3d');

  // WebGL / heavy render
  if (/webgl|three\.js|threejs/i.test(code)) styles.add('3d');

  return Array.from(styles);
}

// ============================================================
// 5. BUILD METADATA
// ============================================================

const FORMAT_KEYWORDS = {
  video: ['motion graphics', 'video background', 'moving background', 'animation', 'loop', 'seamless loop'],
  image: ['still image', 'digital art', 'illustration', 'graphic design', 'digital illustration'],
};

const USAGE_KEYWORDS = {
  video: ['corporate', 'business', 'presentation', 'intro', 'opener', 'social media', 'youtube', 'broadcast'],
  image: ['presentation', 'web design', 'banner', 'poster', 'social media', 'marketing', 'promotion'],
};

export function buildMetadata({ code, settings, mode = 'video' }) {
  const colors = extractColors(code);
  const motions = detectMotion(code);
  const subjects = detectSubjects(code);
  const styles = detectStyle(code, colors);

  const isVertical = settings.height > settings.width;
  const isSquare = settings.width === settings.height;
  const isWide = settings.width / settings.height > 1.8;
  const is4K = settings.width >= 3840 || settings.height >= 3840;

  const orientation = isVertical ? 'vertical' : isSquare ? 'square' : isWide ? 'widescreen' : 'horizontal';

  // === BUILD TITLE (max 70 chars) ===
  // Struktur: [Color] [Subject] [Motion] [Orientation] [Context]
  const colorPart = colors.dominant && colors.dominant !== 'black' && colors.dominant !== 'white'
    ? colors.dominant.replace(/^(dark|light|neon|pastel) /, '').trim()
    : null;
  const subjectPart = subjects.length > 0 ? subjects.slice(0, 2).join(' ') : 'abstract';
  const motionPart = motions.length > 0 ? motions[0] : 'motion';

  const parts = [];
  if (colorPart) parts.push(colorPart.charAt(0).toUpperCase() + colorPart.slice(1));
  parts.push(subjectPart);
  parts.push('motion');
  parts.push(mode === 'image' ? 'graphic' : 'background');
  if (isVertical) parts.push('vertical');
  else if (isSquare) parts.push('square');

  let title = parts.join(' ');
  // Pad ke minimum ~30 chars, max 70
  if (title.length > 70) title = title.slice(0, 67) + '...';
  if (title.length < 25) {
    title += mode === 'image' ? ' digital illustration' : ' loop animation';
  }

  // === BUILD DESCRIPTION ===
  const styleWords = styles.slice(0, 3).join(' ');
  const colorWords = colors.palette.slice(0, 3).join(', ') || 'colorful';
  const motionWords = motions.slice(0, 3).join(', ') || 'smooth';
  const subjectWords = subjects.length > 0 ? subjects.slice(0, 3).join(', ') : 'abstract shapes';

  const description =
    `Abstract ${subjectWords} ${mode === 'image' ? 'still image' : 'motion graphics'} with ${motionWords} ` +
    `movement in ${colorWords} color palette. ${styleWords ? styleWords.charAt(0).toUpperCase() + styleWords.slice(1) + ' style. ' : ''}` +
    `${orientation.charAt(0).toUpperCase() + orientation.slice(1)} ${settings.width}×${settings.height}${mode === 'video' ? ` ${settings.fps}fps` : ''}. ` +
    `Perfect for corporate presentations, business intros, social media content, broadcast, YouTube, and creative projects.`;

  // === BUILD KEYWORDS (max 49) ===
  const kw = new Set();

  // Subjects (high priority)
  subjects.slice(0, 5).forEach((s) => kw.add(s));

  // Color
  colors.palette.slice(0, 4).forEach((c) => kw.add(c.replace(/^(dark|light) /, '')));

  // Motion
  motions.slice(0, 4).forEach((m) => kw.add(m));

  // Style
  styles.slice(0, 5).forEach((s) => kw.add(s));

  // Mode-specific
  if (mode === 'video') {
    FORMAT_KEYWORDS.video.forEach((k) => kw.add(k));
    if (settings.transparent) {
      kw.add('transparent');
      kw.add('alpha channel');
      kw.add('overlay');
    }
  } else {
    FORMAT_KEYWORDS.image.forEach((k) => kw.add(k));
    if (settings.imageFormat === 'png') kw.add('transparent background');
  }

  // Usage
  USAGE_KEYWORDS[mode].slice(0, 4).forEach((k) => kw.add(k));

  // Universal high-value stock keywords
  kw.add('abstract background');
  kw.add('motion background');
  kw.add('digital art');
  kw.add('computer generated');
  kw.add('cgi');
  kw.add('modern');
  kw.add('creative');

  // Format
  if (is4K) { kw.add('4k'); kw.add('ultra hd'); }
  else kw.add('full hd');
  kw.add(orientation);
  kw.add(`${settings.width}x${settings.height}`);

  // Trim to 49
  const keywords = Array.from(kw).slice(0, 49).join(', ');

  return {
    title: title.trim(),
    description: description.trim(),
    keywords,
    features: { colors, motions, subjects, styles },
  };
}
