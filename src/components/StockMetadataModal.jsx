import { useMemo, useState } from 'react';
import { X, Copy, Check, FileText, Sparkles } from 'lucide-react';

const STOPWORDS = new Set([
  'function', 'const', 'let', 'var', 'return', 'if', 'else', 'for', 'while',
  'true', 'false', 'null', 'undefined', 'canvas', 'context', 'getcontext',
  'requestanimationframe', 'document', 'window', 'math', 'style', 'class',
  'div', 'span', 'body', 'html', 'head', 'script', 'width', 'height',
  'fillstyle', 'fillrect', 'beginpath', 'arc', 'stroke', 'linewidth',
  'createradialgradient', 'createLineargradient'.toLowerCase(), 'addcolorstop',
  'globalalpha', 'save', 'restore', 'translate', 'rotate', 'scale', 'color',
  'typeof', 'new', 'this', 'from', 'import', 'export', 'default', 'switch',
  'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'in', 'of',
  'instanceof', 'delete', 'void', 'yield', 'async', 'await', 'static', 'class',
  'extends', 'super', 'implements', 'interface', 'package', 'private',
  'protected', 'public', 'enum', 'export', 'const', 'let', 'var',
]);

function extractKeywordsFromCode(code) {
  const found = new Set();
  if (!code) return found;

  // Ambil kata-kata bermakna dari string & komentar
  const stringMatches = code.match(/['"`]([^'"`]{3,40})['"`]/g) || [];
  stringMatches.forEach((s) => {
    const cleaned = s.slice(1, -1).trim().toLowerCase();
    if (/^[a-z][a-z0-9\s-]{2,}$/.test(cleaned) && !STOPWORDS.has(cleaned)) {
      cleaned.split(/\s+/).forEach((w) => {
        if (w.length >= 3 && !STOPWORDS.has(w)) found.add(w);
      });
    }
  });

  // Warna hex → tema
  const hexes = code.match(/#[0-9a-fA-F]{6}/g) || [];
  if (hexes.length >= 1) found.add('colorful');
  if (hexes.length >= 3) found.add('gradient');

  // Keyword populer dari konteks kode
  const map = [
    [/particle/i, 'particle'],
    [/ribbon/i, 'ribbon'],
    [/wave|sine|sin\(/i, 'wave'],
    [/star|sparkle/i, 'sparkle'],
    [/line/i, 'lines'],
    [/circle|arc\(/i, 'circle'],
    [/grid/i, 'grid'],
    [/fluid|noise|perlin/i, 'fluid'],
    [/neon|glow|shadow/i, 'neon'],
    [/3d|perspective/i, '3d'],
    [/spiral|helix/i, 'spiral'],
    [/fractal|mandelbrot/i, 'fractal'],
    [/rain|fall/i, 'falling'],
    [/rotat/i, 'rotation'],
    [/pulse/i, 'pulse'],
    [/vignette/i, 'vignette'],
    [/loop/i, 'loop'],
  ];
  map.forEach(([regex, kw]) => { if (regex.test(code)) found.add(kw); });

  return found;
}

function buildMetadata({ code, settings, mode }) {
  const found = extractKeywordsFromCode(code);
  const isVertical = settings.height > settings.width;
  const isSquare = settings.width === settings.height;
  const is4k = settings.width >= 3840 || settings.height >= 3840;

  const kwList = new Set([
    'abstract', 'background', 'motion', 'animation', 'digital',
    'modern', 'design', 'creative', 'graphic', 'backdrop',
  ]);

  found.forEach((k) => kwList.add(k));

  if (isVertical) { kwList.add('vertical'); kwList.add('mobile'); kwList.add('story'); }
  if (isSquare) { kwList.add('square'); }
  if (is4k) { kwList.add('4k'); kwList.add('ultra hd'); }
  if (settings.fps === 60) { kwList.add('60fps'); kwList.add('smooth'); }
  if (settings.transparent) { kwList.add('transparent'); kwList.add('alpha'); kwList.add('overlay'); }
  if (mode === 'image') { kwList.add('still'); }

  // Format & resolusi
  kwList.add(`${settings.width}x${settings.height}`);

  const styleWords = [];
  if (found.has('neon')) styleWords.push('Neon');
  if (found.has('particle')) styleWords.push('Particle');
  if (found.has('ribbon')) styleWords.push('Ribbon');
  if (found.has('wave')) styleWords.push('Wave');
  if (found.has('fluid')) styleWords.push('Fluid');
  if (found.has('grid')) styleWords.push('Grid');
  if (found.has('spiral')) styleWords.push('Spiral');
  if (found.has('3d')) styleWords.push('3D');

  const lead = styleWords.length ? styleWords.join(' ') : 'Abstract Motion';
  const orientation = isVertical ? 'Vertical' : isSquare ? 'Square' : 'Horizontal';
  const resTag = is4k ? '4K' : 'FHD';

  const title = `${lead} ${orientation} Background Animation | Vynora Studio ${resTag}`.slice(0, 70);

  const description =
    `${lead} animated background loop. High-quality ${orientation.toLowerCase()} ` +
    `${settings.width}x${settings.height}${settings.fps ? ` ${settings.fps}fps` : ''} ` +
    `${mode === 'image' ? 'still image' : 'motion graphic'} suitable for corporate presentations, ` +
    `social media, broadcast, intros, and creative projects. Rendered with Vynora Studio.`;

  const keywords = Array.from(kwList).slice(0, 49).join(', ');

  return { title, description, keywords };
}

export default function StockMetadataModal({ open, onClose, code, settings, mode }) {
  const [copied, setCopied] = useState(null);

  const meta = useMemo(
    () => (open ? buildMetadata({ code, settings, mode }) : null),
    [open, code, settings, mode]
  );

  if (!open) return null;

  async function copy(text, key) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      alert('Clipboard diblokir browser.');
    }
  }

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="overlay-card"
        style={{ maxWidth: 560, textAlign: 'left' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 15 }}>
            <FileText size={18} />
            Adobe Stock Metadata
          </div>
          <button className="btn btn-sm btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={14} />
          </button>
        </div>

        <p className="overlay-subtitle" style={{ marginBottom: 14, textAlign: 'left' }}>
          Auto-generated berdasarkan analisis kode & settings. Copy ke halaman upload Adobe Stock.
        </p>

        {[
          { key: 'title', label: 'Title (max 70 chars)', value: meta.title },
          { key: 'description', label: 'Description', value: meta.description },
          { key: 'keywords', label: 'Keywords (comma-separated, max 49)', value: meta.keywords },
        ].map(({ key, label, value }) => (
          <div key={key} style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span className="settings-label" style={{ margin: 0 }}>{label}</span>
              <button
                className="btn btn-sm"
                onClick={() => copy(value, key)}
              >
                {copied === key ? <Check size={12} /> : <Copy size={12} />}
                <span className="btn-label">{copied === key ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <textarea
              className="field"
              readOnly
              value={value}
              rows={key === 'description' ? 3 : 2}
              style={{
                width: '100%',
                height: 'auto',
                fontFamily: 'var(--font-sans)',
                padding: 8,
                resize: 'vertical',
              }}
            />
          </div>
        ))}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
          <button className="btn" onClick={onClose}>Tutup</button>
        </div>
      </div>
    </div>
  );
}
