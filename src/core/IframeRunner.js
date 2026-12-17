// Menjalankan kode HTML user di dalam iframe sandbox, dengan rAF yang
// di-override agar animasi bisa dimajukan per frame (deterministik).

const HOOK = `
<script>
(function () {
  window.__vynoraCallbacks = [];
  window.__vynoraNow = 0;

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

  window.__vynoraTick = function (timeMs) {
    window.__vynoraSetTime(timeMs);
    const cbs = window.__vynoraCallbacks.splice(0);
    for (const cb of cbs) {
      try { cb(timeMs); } catch (e) { console.error('[vynora] rAF error:', e); }
    }
  };

  window.__vynoraReady = new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve, { once: true });
  });
})();
<\/script>`;

function injectHook(html) {
  const marker = `<!-- vynora-${Date.now()}-${Math.random()} -->`;

  if (html.includes('<head>')) {
    return html.replace('<head>', '<head>' + HOOK) + marker;
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (m) => m + '<head>' + HOOK + '</head>') + marker;
  }
  return HOOK + html + marker;
}

export class IframeRunner {
  constructor(html, width, height) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.destroyed = false;

    this.iframe = document.createElement('iframe');
    this.iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    // FIX BUG #3: hilangkan visibility:hidden, cukup offscreen kiri
    this.iframe.style.cssText =
      `position:fixed;left:-10000px;top:0;` +
      `width:${this.width}px;height:${this.height}px;border:0;pointer-events:none;opacity:0;`;
    this.iframe.srcdoc = injectHook(html);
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

  captureAtTime(timeMs) {
    if (this.destroyed) throw new Error('Runner sudah di-destroy');
    const win = this.iframe.contentWindow;
    if (!win?.__vynoraTick) throw new Error('Iframe belum siap');
    win.__vynoraTick(timeMs);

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
