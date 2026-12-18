// src/utils/htmlTransform.js
// Transformasi HTML animasi agar selalu render dengan background transparan.
//
// Strategi:
// 1. Suntik CSS !important memaksa html/body/canvas transparan
// 2. Monkey-patch HTMLCanvasElement.getContext → paksa alpha:true
// 3. Monkey-patch CanvasRenderingContext2D.fillRect → konversi full-canvas solid fill
//    menjadi clearRect (karena fillRect penuh canvas = background, bukan konten)
//
// Hanya diterapkan saat user mengaktifkan opsi "Transparent Background".
// HTML yang sudah transparan (mis. animasi pakai clearRect) tetap bekerja normal
// karena patch ini no-op untuk kode tersebut.

const STYLE_ID = '__vynora_transparent_style__';
const SCRIPT_ID = '__vynora_transparent_script__';

const STYLE_TAG = `<style id="${STYLE_ID}">
html, body {
  background: transparent !important;
  background-color: transparent !important;
}
canvas {
  background: transparent !important;
  background-color: transparent !important;
}
</style>`;

const SCRIPT_TAG = `<script id="${SCRIPT_ID}">
(function () {
  try {
    // ---- 1. Paksa alpha:true pada semua 2D context ----
    var origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === '2d') {
        attrs = attrs ? Object.assign({}, attrs, { alpha: true }) : { alpha: true };
      }
      return origGetContext.call(this, type, attrs);
    };

    // ---- 2. Deteksi warna opaque (tidak transparan) ----
    function isOpaqueColor(style) {
      if (typeof style !== 'string') return false;
      var s = style.trim().toLowerCase();
      if (/^#[0-9a-f]{3}$/.test(s)) return true;
      if (/^#[0-9a-f]{6}$/.test(s)) return true;
      if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(7, 9) === 'ff';
      if (/^rgb\\(/.test(s)) return true;
      if (/^rgba\\(/.test(s)) {
        var m = s.match(/,\\s*([\\d.]+)\\s*\\)$/);
        if (m) return parseFloat(m[1]) >= 0.99;
        return true;
      }
      if (/^[a-z]+$/.test(s)) return true;
      return false;
    }

    // ---- 3. Konversi full-canvas solid fillRect → clearRect ----
    var origFillRect = CanvasRenderingContext2D.prototype.fillRect;
    var origClearRect = CanvasRenderingContext2D.prototype.clearRect;

    CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
      var c = this.canvas;
      if (!c) return origFillRect.apply(this, arguments);

      // Heuristik full canvas (toleransi 1px)
      var isFullCanvas =
        x <= 1 && y <= 1 &&
        (x + w) >= (c.width - 1) &&
        (y + h) >= (c.height - 1);

      if (isFullCanvas && isOpaqueColor(this.fillStyle)) {
        // Ganti dengan clear untuk transparansi
        return origClearRect.call(this, 0, 0, c.width, c.height);
      }
      return origFillRect.apply(this, arguments);
    };
  } catch (e) {
    if (typeof console !== 'undefined') {
      console.warn('[vynora] transparency patch failed:', e);
    }
  }
})();
<\/script>`;

const INJECTED = STYLE_TAG + '\n' + SCRIPT_TAG;

/**
 * Transformasi HTML agar render dengan background transparan.
 * @param {string} html
 * @returns {string}
 */
export function transformHtmlForTransparency(html) {
  if (!html || typeof html !== 'string' || !html.trim()) return html;

  // Idempotent: sudah pernah ditransformasi
  if (html.indexOf(STYLE_ID) !== -1) return html;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/(<head[^>]*>)/i, function (m) {
      return m + '\n' + INJECTED;
    });
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/(<html[^>]*>)/i, function (m) {
      return m + '\n<head>\n' + INJECTED + '\n</head>';
    });
  }
  // Fallback: fragment HTML
  return INJECTED + '\n' + html;
}
