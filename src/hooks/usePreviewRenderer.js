import { useEffect, useRef, useState, useCallback } from 'react';
import { IframeRunner } from '../core/IframeRunner.js';

const PREVIEW_MAX_SIDE = 1280;

function getPreviewSize(width, height) {
  const longest = Math.max(width, height);
  if (longest <= PREVIEW_MAX_SIDE) return { w: width, h: height };
  const scale = PREVIEW_MAX_SIDE / longest;
  return {
    w: Math.max(2, Math.round(width * scale)),
    h: Math.max(2, Math.round(height * scale)),
  };
}

export function usePreviewRenderer({ code, width, height, seed = 1, transparent = false }) {
  const runnerRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const latestRef = useRef({ code, width, height, seed, transparent });
  latestRef.current = { code, width, height, seed, transparent };

  const runnerReadyRef = useRef(false);
  const pendingSeekRef = useRef(null); // { tSec, forwardOnly }
  const reinitBusyRef = useRef(false);

  const { w: pw, h: ph } = getPreviewSize(width, height);

  const drawCurrent = useCallback(() => {
    const runner = runnerRef.current;
    const outCanvas = previewCanvasRef.current;
    if (!runner || !outCanvas) return;
    try {
      const userCanvas = runner.captureCurrent();
      if (outCanvas.width !== pw) outCanvas.width = pw;
      if (outCanvas.height !== ph) outCanvas.height = ph;
      const ctx = outCanvas.getContext('2d');
      ctx.clearRect(0, 0, pw, ph);
      ctx.drawImage(userCanvas, 0, 0, pw, ph);
    } catch (e) {
      setError(e.message);
    }
  }, [pw, ph]);

  const fastForwardAndDraw = useCallback(
    (runner, tSec) => {
      try {
        const targetMs = Math.max(0, tSec * 1000);
        if (targetMs >= runner.lastTickMs - 1) {
          const ok = runner.advanceTo(targetMs, 60);
          if (!ok) return false;
        } else {
          return false;
        }
        drawCurrent();
        return true;
      } catch (e) {
        setError(e.message);
        return false;
      }
    },
    [drawCurrent]
  );

  const recreateRunner = useCallback(
    async (targetSec) => {
      if (reinitBusyRef.current) {
        pendingSeekRef.current = { tSec: targetSec, forwardOnly: false };
        return;
      }

      reinitBusyRef.current = true;
      runnerReadyRef.current = false;
      setIsReady(false);
      setError(null);

      if (runnerRef.current) {
        try { runnerRef.current.destroy(); } catch {}
        runnerRef.current = null;
      }

      const { code: c, width: w, height: h, seed: s, transparent: tr } =
        latestRef.current;

      if (!c?.trim()) {
        reinitBusyRef.current = false;
        return;
      }

      const { w: pw2, h: ph2 } = getPreviewSize(w, h);
      const runner = new IframeRunner(c, pw2, ph2, {
        transparent: tr,
        seed: s,
      });
      runnerRef.current = runner;

      let readyOk = false;
      try {
        await runner.ready();
        readyOk = true;
      } catch (e) {
        if (runnerRef.current === runner) {
          setError(e?.message || String(e));
        }
      }

      if (readyOk && runnerRef.current === runner) {
        runnerReadyRef.current = true;
        setIsReady(true);

        const targetMs = Math.max(0, (targetSec ?? 0) * 1000);
        if (targetMs > 0) {
          const steps = Math.round(targetMs / (1000 / 60));
          for (let i = 1; i <= steps; i++) {
            runner.tickAtTime((i / 60) * 1000);
            if (i % 30 === 0) await new Promise((r) => setTimeout(r, 0));
          }
          runner.tickAtTime(targetMs);
        }
        drawCurrent();
      }

      reinitBusyRef.current = false;

      if (pendingSeekRef.current !== null) {
        const next = pendingSeekRef.current;
        pendingSeekRef.current = null;

        if (
          next.forwardOnly &&
          runnerRef.current &&
          runnerReadyRef.current &&
          runnerRef.current.readyState
        ) {
          const targetMs = Math.max(0, next.tSec * 1000);
          if (targetMs >= runnerRef.current.lastTickMs - 1) {
            fastForwardAndDraw(runnerRef.current, next.tSec);
          }
        } else {
          recreateRunner(next.tSec);
        }
      }
    },
    [drawCurrent, fastForwardAndDraw]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      runnerReadyRef.current = false;
      if (runnerRef.current) {
        try { runnerRef.current.destroy(); } catch {}
        runnerRef.current = null;
      }

      setIsReady(false);
      setError(null);

      if (!code?.trim()) return;

      const { w, h } = getPreviewSize(width, height);
      const runner = new IframeRunner(code, w, h, {
        transparent,
        seed,
      });
      runnerRef.current = runner;

      try {
        await runner.ready();
        if (cancelled || runnerRef.current !== runner) return;
        runnerReadyRef.current = true;
        setIsReady(true);

        const pending = pendingSeekRef.current;
        if (pending !== null) {
          pendingSeekRef.current = null;
          const targetMs = Math.max(0, pending.tSec * 1000);
          if (targetMs >= runner.lastTickMs - 1) {
            try { runner.advanceTo(targetMs, 60); } catch {}
          }
        }
        drawCurrent();
      } catch (e) {
        if (!cancelled) setError(e?.message || String(e));
      }
    })();

    return () => {
      cancelled = true;
      runnerReadyRef.current = false;
      if (runnerRef.current) {
        try { runnerRef.current.destroy(); } catch {}
        runnerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, width, height, seed, transparent, reloadToken]);

  const scrubTo = useCallback(
    (tSec, opts = {}) => {
      const { forwardOnly = false } = opts;
      const runner = runnerRef.current;

      if (!runner || !runnerReadyRef.current || !runner.readyState) {
        pendingSeekRef.current = { tSec, forwardOnly };
        return;
      }

      const targetMs = Math.max(0, tSec * 1000);
      if (targetMs >= runner.lastTickMs - 1) {
        fastForwardAndDraw(runner, tSec);
      } else if (!forwardOnly) {
        recreateRunner(tSec);
      }
      // Jika forwardOnly dan target sedikit di belakang lastTickMs (jitter rAF),
      // abaikan — jangan recreate iframe agar tidak kedap-kedip.
    },
    [fastForwardAndDraw, recreateRunner]
  );

  const reload = useCallback(() => {
    setReloadToken((t) => t + 1);
  }, []);

  return {
    previewCanvasRef,
    isReady,
    error,
    scrubTo,
    reload,
  };
}
