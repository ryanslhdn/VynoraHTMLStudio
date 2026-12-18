// src/utils/htmlTransform.js
// Transformasi HTML agar canvas render transparan saat Transparent = Yes.
//
// - CSS patch selalu diinjeksi (paksa html/body/canvas background transparan)
// - JS patch hanya diinjeksi jika kode BELUM transparan sendiri
//   (tidak memiliki clearRect(0,0,...) + requestAnimationFrame)
// - Paksa desynchronized:false agar capture frame tidak kedap-kedip
// - Hanya patch fillRect full-canvas opaque -> clearRect (tidak sentuh fill/stroke/drawImage)

const STYLE_ID = '__vynora_transparent_style__';
const SCRIPT_ID = '__vynora_transparent_script__';

const STYLE_TAG = `<style id="${STYLE_ID}">
html, body {
  background: transparent !important;
  background-color: transparent !important;
  margin: 0;
  overflow: hidden;
}
canvas {
  background: transparent !important;
  background-color: transparent !important;
  display: block;
}
</style>`;

const SCRIPT_TAG = `<script id="${SCRIPT_ID}">
(function () {
  try {
    var origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === '2d') {
        attrs = Object.assign({}, attrs || {}, {
          alpha: true,
          desynchronized: false
        });
      }
      return origGetContext.call(this, type, attrs);
    };

    function isOpaqueColor(style) {
      if (typeof style !== 'string') return false;
      var s = style.trim().toLowerCase();
      if (s === 'transparent') return false;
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

function injectAfterHead(html, content) {
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/(<head[^>]*>)/i, function (m) {
      return m + '\n' + content;
    });
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/(<html[^>]*>)/i, function (m) {
      return m + '\n<head>\n' + content + '\n</head>';
    });
  }
  return content + '\n' + html;
}

export function transformHtmlForTransparency(html) {
  if (!html || typeof html !== 'string' || !html.trim()) return html;
  if (html.indexOf(STYLE_ID) !== -1) return html;

  const hasFullClearRect = /clearRect\s*\(\s*0\s*,\s*0/.test(html);
  const hasAnimationLoop = /requestAnimationFrame/.test(html);

  if (hasFullClearRect && hasAnimationLoop) {
    // Kode sudah transparan sendiri (mis. leaves) -> jangan patch JS.
    return injectAfterHead(html, STYLE_TAG);
  }

  // Kode kemungkinan menggambar latar solid -> patch CSS + JS.
  return injectAfterHead(html, STYLE_TAG + '\n' + SCRIPT_TAG);
}
