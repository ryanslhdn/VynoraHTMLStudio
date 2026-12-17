// Menjalankan kode HTML user di dalam iframe sandbox dengan:
// - rAF override (deterministik per-frame)
// - PRNG Mulberry32 untuk Math.random() (reproducible generative art)
// - Viewport & DPR dikunci ke resolusi output
// - Hook transparansi native (skip opaque full-canvas fill + clear per tick)

function buildHook(width, height, transparent, seed) {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const T = transparent ? 'true' : 'false';
  const S = (Number(seed) >>> 0) || 1;

  return `
<script>
(function () {
  window.__vynoraCallbacks = [];
  window.__vynoraNow = 0;
  window.__vynoraTransparent = ${T};

  // === Deterministic PRNG (Mulberry32) untuk Math.random() ===
  (function () {
    var a = ${S} >>> 0;
    var origRandom = Math.random;
    window.__vynoraOrigRandom = origRandom;
    window.Math.random = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();

  // === Paksa viewport internal = resolusi output ===
  try {
    Object.defineProperty(window, 'innerWidth', { get: function () { return ${W}; }, configurable: true });
    Object.defineProperty(window, 'innerHeight', { get: function () { return ${H}; }, configurable: true });
    Object.defineProperty(window, 'outerWidth', { get: function () { return ${W}; }, configurable: true });
    Object.defineProperty(window, 'outerHeight', { get: function () { return ${H}; }, configurable: true });
    Object.defineProperty(window, 'devicePixelRatio', { get: function () { return 1; }, configurable: true });
    if (window.screen) {
      try {
        Object.defineProperty(window.screen, 'width', { get: function () { return ${W}; }, configurable: true });
        Object.defineProperty(window.screen, 'height', { get: function () { return ${H}; }, configurable: true });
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
  window.__vynoraSetTime = function (ms) { window.__vynoraNow = ms; };
  window.performance.now = function () { return window.__vynoraNow; };
  window.Date.now = function () { return _startWall + window.__vynoraNow; };

  // === Patch fillRect: skip full-canvas fill HANYA JIKA OPAK (alpha >= 0.95) ===
  // Overlay semi-transparan (vignette/fade) tetap digambar.
  try {
    if (typeof CanvasRenderingContext2D !== 'undefined') {
      const proto = CanvasRenderingContext2D.prototype;
      const origFillRect = proto.fillRect;
      proto.fillRect = function (x, y, w, h) {
        if (window.__vynoraTransparent) {
          const cw = this.canvas ? this.canvas.width : 0;
          const ch = this.canvas ? this.canvas.height : 0;
          if (cw > 0 && ch > 0 && Math.abs(w) >= cw * 0.95 && Math.abs(h) >= ch * 0.95) {
            let alpha = this.globalAlpha;
            const fs = this.fillStyle;
            if (typeof fs === 'string') {
              if (fs === 'transparent') alpha = 0;
              else {
                const m = fs.match(/rgba?\([^)]*,\\s*([0-9.]+)\\)/i);
                if (m) alpha *= parseFloat(m[1]);
              }
            }
            if (alpha >= 0.95) return; // skip opaque background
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

function injectHook(html, width, height, transparent, seed) {
  const hook = buildHook(width, height, transparent, seed);
  const viewportMeta =
    `<meta name="viewport" content="width=${Math.round(width)}, height=${Math.round(height)}, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">`;
  const marker = `<!-- vynora-${Date.now()}-${Math.random()} -->`;

  let out = html;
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
   * @param {{ transparent?: boolean, seed?: number }} [options]
   */
  constructor(html, width, height, options = {}) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.transparent = !!options.transparent;
    this.seed = (Number(options.seed) >>> 0) || 1;
    this.destroyed = false;
    this.lastTickMs = 0;

    this.iframe = document.createElement('iframe');
    this.iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    this.iframe.style.cssText =
      `position:fixed;left:-10000px;top:0;` +
      `width:${this.width}px;height:${this.height}px;` +
      `max-width:none;max-height:none;border:0;pointer-events:none;opacity:0;`;
    this.iframe.srcdoc = injectHook(html, this.width, this.height, this.transparent, this.seed);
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
          const done = () => {
            try {
              win.__vynoraTick(0);
              this.lastTickMs = 0;
            } catch {}
            resolve();
          };
          if (win?.__vynoraReady) {
            win.__vynoraReady.then(done, done);
          } else {
            done();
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

  /** Tick tepat ke satu waktu (tanpa double tick jika sama). */
  tickAtTime(timeMs) {
    if (this.destroyed) throw new Error('Runner sudah di-destroy');
    const win = this.iframe.contentWindow;
    if (!win?.__vynoraTick) throw new Error('Iframe belum siap');
    if (Math.abs(timeMs - this.lastTickMs) < 0.001) return; // no double tick
    win.__vynoraTick(timeMs);
    this.lastTickMs = timeMs;
  }

  /**
   * Majukan animasi per-frame dari lastTickMs sampai targetMs.
   * Aman untuk animasi stateful & physics.
   */
  advanceTo(targetMs, fps = 60) {
    if (this.destroyed) throw new Error('Runner sudah di-destroy');
    const win = this.iframe.contentWindow;
    if (!win?.__vynoraTick) throw new Error('Iframe belum siap');

    if (targetMs < this.lastTickMs - 1) {
      throw new Error('advanceTo tidak bisa mundur — recreate runner untuk seek mundur.');
    }
    if (Math.abs(targetMs - this.lastTickMs) < 0.001) return;

    const stepMs = 1000 / Math.max(1, fps);
    let t = this.lastTickMs + stepMs;
    while (t < targetMs - 0.001) {
      win.__vynoraTick(t);
      t += stepMs;
    }
    win.__vynoraTick(targetMs);
    this.lastTickMs = targetMs;
  }

  captureAtTime(timeMs) {
    this.tickAtTime(timeMs);
    const c = this.getUserCanvas();
    if (!c) throw new Error('Kode HTML tidak memiliki <canvas>');
    return c;
  }

  captureCurrent() {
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
