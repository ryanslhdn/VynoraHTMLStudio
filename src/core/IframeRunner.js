// Menjalankan kode HTML user di dalam iframe sandbox dengan rAF yang
// di-override (deterministik) + hook transparansi native canvas.

function buildHook(width, height, transparent) {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const T = transparent ? 'true' : 'false';

  return `
<script>
(function () {
  window.__vynoraCallbacks = [];
  window.__vynoraNow = 0;
  window.__vynoraTransparent = ${T};

  // === FIX #2: Paksa ukuran viewport internal = resolusi output ===
  // Mencegah mobile clamp innerWidth ke ~980px (bikin canvas kecil lalu blur).
  try {
    Object.defineProperty(window, 'innerWidth', {
      get: function () { return ${W}; },
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      get: function () { return ${H}; },
      configurable: true,
    });
    Object.defineProperty(window, 'outerWidth', {
      get: function () { return ${W}; },
      configurable: true,
    });
    Object.defineProperty(window, 'outerHeight', {
      get: function () { return ${H}; },
      configurable: true,
    });
    Object.defineProperty(window, 'devicePixelRatio', {
      get: function () { return 1; },
      configurable: true,
    });
    if (window.screen) {
      try {
        Object.defineProperty(window.screen, 'width', {
          get: function () { return ${W}; },
          configurable: true,
        });
        Object.defineProperty(window.screen, 'height', {
          get: function () { return ${H}; },
          configurable: true,
        });
      } catch (e) {}
    }
  } catch (e) {
    console.warn('[vynora] viewport override failed:', e);
  }

  // === Hook rAF deterministik ===
  window.requestAnimationFrame = function (cb) {
    window.__vynoraCallbacks.push(cb);
    return window.__vynoraCallbacks.length;
  };
  window.cancelAnimationFrame = function () {};

  const _startWall = Date.now();
  window.__vynoraSetTime = function (ms) {
    window.__vynoraNow = ms;
  };
  window.performance.now = function () { return window.__vynoraNow; };
  window.Date.now = function () { return _startWall + window.__vynoraNow; };

  // === FIX #1: Patch fillRect untuk skip background penuh saat transparan ===
  // Background seperti ctx.fillRect(0, 0, c.width, c.height) (solid/gradient/vignette)
  // akan dilewati sehingga canvas tetap transparan native (tanpa chroma key kasar).
  try {
    if (typeof CanvasRenderingContext2D !== 'undefined') {
      const proto = CanvasRenderingContext2D.prototype;
      const origFillRect = proto.fillRect;
      proto.fillRect = function (x, y, w, h) {
        if (window.__vynoraTransparent) {
          const cw = this.canvas ? this.canvas.width : 0;
          const ch = this.canvas ? this.canvas.height : 0;
          if (
            cw > 0 && ch > 0 &&
            Math.abs(w) >= cw * 0.95 &&
            Math.abs(h) >= ch * 0.95
          ) {
            return; // skip full-canvas background fill
          }
        }
        return origFillRect.apply(this, arguments);
      };
    }
  } catch (e) {
    console.warn('[vynora] fillRect patch failed:', e);
  }

  // === Clear semua canvas sebelum tiap tick saat mode transparan (anti-smear) ===
  window.__vynoraClearCanvases = function () {
    if (!window.__vynoraTransparent) return;
    try {
      const canvases = document.getElementsByTagName('canvas');
      for (let i = 0; i < canvases.length; i++) {
        const cv = canvases[i];
        try {
          const ctx = cv.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
        } catch (e) {}
      }
    } catch (e) {}
  };

  window.__vynoraTick = function (timeMs) {
    window.__vynoraSetTime(timeMs);
    window.__vynoraClearCanvases();
    const cbs = window.__vynoraCallbacks.splice(0);
    for (let i = 0; i < cbs.length; i++) {
      try { cbs[i](timeMs); } catch (e) { console.error('[vynora] rAF error:', e); }
    }
  };

  window.__vynoraReady = new Promise(function (resolve) {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve, { once: true });
  });
})();
<\/script>`;
}

function injectHook(html, width, height, transparent) {
  const hook = buildHook(width, height, transparent);
  const viewportMeta =
    `<meta name="viewport" content="width=${Math.round(width)}, height=${Math.round(height)}, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">`;
  const marker = `<!-- vynora-${Date.now()}-${Math.random()} -->`;

  let out = html;

  // Inject hook + viewport meta ke <head>
  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, (m) => `${m}${viewportMeta}${hook}`);
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, (m) => `${m}<head>${viewportMeta}${hook}</head>`);
  } else {
    out = `${viewportMeta}${hook}${out}`;
  }

  return out + marker;
}

export class IframeRunner {
  /**
   * @param {string} html
   * @param {number} width
   * @param {number} height
   * @param {{ transparent?: boolean }} [options]
   */
  constructor(html, width, height, options = {}) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.transparent = !!options.transparent;
    this.destroyed = false;

    this.iframe = document.createElement('iframe');
    this.iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    this.iframe.style.cssText =
      `position:fixed;left:-10000px;top:0;` +
      `width:${this.width}px;height:${this.height}px;` +
      `max-width:none;max-height:none;border:0;pointer-events:none;opacity:0;`;
    this.iframe.srcdoc = injectHook(html, this.width, this.height, this.transparent);
  }

  async ready() {
    return new Promise((resolve, reject) => {
      if (this.destroyed) {
        reject(new Error('Runner sudah di-destroy'));
        return;
      }

      const timeout = setTimeout(() => {
        reject(new Error('Iframe timeout (45s) — kode mungkin punya resource eksternal yang hang'));
      }, 45_000);

      const onLoad = () => {
        clearTimeout(timeout);
        try {
          const win = this.iframe.contentWindow;
          if (win?.__vynoraReady) {
            win.__vynoraReady.then(
              () => {
                try { win.__vynoraTick(0); } catch {}
                resolve();
              },
              () => {
                try { win.__vynoraTick(0); } catch {}
                resolve();
              }
            );
          } else {
            try { win?.__vynoraTick?.(0); } catch {}
            resolve();
          }
        } catch (e) {
          reject(e);
        }
      };

      this.iframe.addEventListener('load', onLoad, { once: true });
      document.body.appendChild(this.iframe);
    });
  }

  getUserCanvas() {
    const doc = this.iframe.contentDocument;
    if (!doc) throw new Error('Iframe tidak bisa diakses');
    return doc.querySelector('canvas');
  }

  /**
   * Hanya tick ke waktu tertentu (menjalankan rAF callbacks).
   * Tidak mengembalikan canvas — pakai getUserCanvas() setelahnya
   * untuk menghindari double-tick.
   */
  tickAtTime(timeMs) {
    if (this.destroyed) throw new Error('Runner sudah di-destroy');
    const win = this.iframe.contentWindow;
    if (!win?.__vynoraTick) throw new Error('Iframe belum siap');
    win.__vynoraTick(timeMs);
  }

  /**
   * Tick ke waktu tertentu lalu kembalikan canvas user.
   * Jangan dipanggil dua kali pada timeMs yang sama untuk animasi stateful.
   */
  captureAtTime(timeMs) {
    this.tickAtTime(timeMs);
    const c = this.getUserCanvas();
    if (!c) throw new Error('Kode HTML tidak memiliki <canvas>');
    return c;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    try {
      this.iframe.remove();
    } catch {}
  }
}
