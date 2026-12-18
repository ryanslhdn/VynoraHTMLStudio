// src/utils/htmlTransform.js
// Transformasi HTML animasi agar selalu render dengan background transparan.
// Hanya diterapkan saat user mengaktifkan "Transparent Background: Yes".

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
    // 1. Paksa alpha:true pada semua 2D context
    var origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === '2d') {
        attrs = attrs ? Object.assign({}, attrs, { alpha: true }) : { alpha: true };
      }
      return origGetContext.call(this, type, attrs);
    };

    // 2. Deteksi warna opaque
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

    // 3. Konversi full-canvas solid fillRect -> clearRect
    var origFillRect = CanvasRenderingContext2D.prototype.fillRect;
    var origClearRect = CanvasRenderingContext2D.prototype.clearRect;

    CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
      var c = this.canvas;
      if (!c) return origFillRect.apply(this, arguments);

      var isFullCanvas =
        x <= 1 && y <= 1 &&
        (x + w) >= (c.width - 1) &&
        (y + h) >= (c.height - 1);

      if (isFullCanvas && isOpaqueColor(this.fillStyle)) {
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

export function transformHtmlForTransparency(html) {
  if (!html || typeof html !== 'string' || !html.trim()) return html;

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
  return INJECTED + '\n' + html;
}
