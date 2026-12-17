// Menjalankan kode HTML user di dalam iframe sandbox, dengan rAF yang
// di-override agar animasi bisa dimajukan per frame (deterministik).
// Ini kunci agar hasil export selalu mulus 60 FPS, tidak drop frame.

const HOOK = `
<script>
(function () {
  window.__vynoraCallbacks = [];
  window.__vynoraNow = 0;

  // Override requestAnimationFrame: hanya antre, tidak langsung dipanggil.
  const _raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = function (cb) {
    window.__vynoraCallbacks.push(cb);
    return window.__vynoraCallbacks.length;
  };
  window.cancelAnimationFrame = function () {};

  // Override performance.now() dan Date.now() agar animasi time-based
  // ikut "waktu" yang kita kontrol.
  const _startWall = Date.now();
  window.__vynoraSetTime = function (ms) {
    window.__vynoraNow = ms;
  };
  const _perfNow = performance.now.bind(performance);
  performance.now = function () { return window.__vynoraNow; };
  const _dateNow = Date.now.bind(Date);
  Date.now = function () { return _startWall + window.__vynoraNow; };

  // Dipanggil dari parent: majukan animasi ke waktu "timeMs".
  window.__vynoraTick = function (timeMs) {
    window.__vynoraSetTime(timeMs);
    const cbs = window.__vynoraCallbacks.splice(0);
    for (const cb of cbs) {
      try { cb(timeMs); } catch (e) { console.error('[vynora] rAF error:', e); }
    }
  };

  // Promise yang resolve saat DOM siap (untuk user code yang jalanin init).
  window.__vynoraReady = new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve, { once: true });
  });
})();
<\/script>`;

function injectHook(html) {
  if (html.includes('<head>')) {
    return html.replace('<head>', '<head>' + HOOK);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (m) => m + '<head>' + HOOK + '</head>');
  }
  return HOOK + html;
}

export class IframeRunner {
  /**
   * @param {string} html
   * @param {number} width
   * @param {number} height
   */
  constructor(html, width, height) {
    this.width = width;
    this.height = height;

    this.iframe = document.createElement('iframe');
    this.iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    this.iframe.style.cssText =
      `position:fixed;left:-10000px;top:0;` +
      `width:${width}px;height:${height}px;border:0;pointer-events:none;`;
    this.iframe.srcdoc = injectHook(html);

    document.body.appendChild(this.iframe);
  }

  /** Tunggu sampai user code selesai inisialisasi. */
  async ready() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Iframe timeout')), 15_000);
      this.iframe.addEventListener(
        'load',
        () => {
          clearTimeout(timeout);
          const win = this.iframe.contentWindow;
          if (win?.__vynoraReady) win.__vynoraReady.then(resolve, resolve);
          else resolve();
        },
        { once: true }
      );
    });

    // Beri 1 tick "0" agar canvas user ter-render sekali (inisialisasi).
    try { this.iframe.contentWindow.__vynoraTick(0); } catch {}
  }

  /** Ambil user's canvas dari dalam iframe. */
  getUserCanvas() {
    const doc = this.iframe.contentDocument;
    if (!doc) throw new Error('Iframe tidak bisa diakses');
    return doc.querySelector('canvas');
  }

  /**
   * Majukan animasi ke `timeMs` dan kembalikan canvas yang sudah di-render.
   * @param {number} timeMs
   * @returns {HTMLCanvasElement}
   */
  captureAtTime(timeMs) {
    const win = this.iframe.contentWindow;
    if (!win?.__vynoraTick) throw new Error('Iframe belum siap');
    win.__vynoraTick(timeMs);

    const c = this.getUserCanvas();
    if (!c) throw new Error('Kode HTML tidak memiliki <canvas>');
    return c;
  }

  destroy() {
    this.iframe.remove();
  }
}