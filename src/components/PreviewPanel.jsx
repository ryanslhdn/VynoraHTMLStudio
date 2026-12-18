import { useEffect, useState } from 'react';
import {
  Play, Pause, RotateCcw, RefreshCw, AlertTriangle,
  SkipBack, SkipForward, StepBack, StepForward, Camera,
} from 'lucide-react';
import { formatTimecode } from '../utils/format.js';

export default function PreviewPanel({
  previewCanvasRef,
  isReady,
  error,
  duration,
  currentTime,
  onScrub,
  aspectRatio,
  settings,
  onReload,
  onQuickSnapshot,
  isExporting = false,
}) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!isReady) setPlaying(false);
  }, [isReady]);

  useEffect(() => {
    if (!playing) return;
    if (!isReady) return;
    if (duration <= 0) return;

    let raf;
    let cancelled = false;
    const startWall = performance.now();
    const startT = currentTime;

    const loop = () => {
      if (cancelled) return;
      const elapsed = (performance.now() - startWall) / 1000;
      const t = startT + elapsed;
      if (t >= duration) {
        setPlaying(false);
        onScrub(duration, { forwardOnly: true });
        return;
      }
      onScrub(t, { forwardOnly: true });
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration, isReady]);

  function handleReset() {
    setPlaying(false);
    onScrub(0);
  }

  function handleSliderChange(e) {
    if (playing) setPlaying(false);
    onScrub(Number(e.target.value));
  }

  function step(delta) {
    if (playing) setPlaying(false);
    const next = Math.max(0, Math.min(duration, currentTime + delta));
    onScrub(next);
  }

  const fps = settings.fps || 60;

  return (
    <div className="card">
      <div className="preview-stage">
        <div
          className="preview-canvas-wrap"
          style={{ aspectRatio: String(aspectRatio) }}
        >
          <canvas ref={previewCanvasRef} className="preview-canvas" />
        </div>

        <div className="preview-status">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="status-badge">
              {settings.width}×{settings.height}
            </span>
            <span className="status-badge">{fps} FPS</span>
            {settings.transparent && (
              <span className="status-badge" style={{ color: 'var(--accent)' }}>
                Alpha
              </span>
            )}
          </div>
          {error && (
            <span
              style={{
                color: 'var(--danger)',
                fontWeight: 500,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <AlertTriangle size={12} />
              {error}
            </span>
          )}
          {!isReady && !error && (
            <span style={{ color: 'var(--text-muted)' }}>Menyiapkan preview…</span>
          )}
        </div>
      </div>

      <div className="timeline">
        <button
          className="timeline-play"
          onClick={() => setPlaying((p) => !p)}
          disabled={!isReady}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? (
            <Pause size={14} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
          )}
        </button>

        <input
          type="range"
          className="timeline-slider"
          min={0}
          max={duration}
          step={0.01}
          value={Math.min(currentTime, duration)}
          onChange={handleSliderChange}
          disabled={!isReady}
        />

        <div className="timeline-time">
          {formatTimecode(Math.min(currentTime, duration))}
          <span className="sep">/</span>
          {formatTimecode(duration)}
        </div>

        <div className="stepper-group">
          <button
            className="btn btn-sm btn-icon"
            onClick={() => step(-1)}
            title="Mundur 1 detik"
            disabled={!isReady || currentTime <= 0}
          >
            <SkipBack size={12} />
          </button>
          <button
            className="btn btn-sm btn-icon"
            onClick={() => step(-1 / fps)}
            title="Mundur 1 frame"
            disabled={!isReady || currentTime <= 0}
          >
            <StepBack size={12} />
          </button>
          <button
            className="btn btn-sm btn-icon"
            onClick={() => step(1 / fps)}
            title="Maju 1 frame"
            disabled={!isReady || currentTime >= duration}
          >
            <StepForward size={12} />
          </button>
          <button
            className="btn btn-sm btn-icon"
            onClick={() => step(1)}
            title="Maju 1 detik"
            disabled={!isReady || currentTime >= duration}
          >
            <SkipForward size={12} />
          </button>
        </div>

        <button
          className="btn btn-sm btn-icon"
          onClick={handleReset}
          title="Reset ke awal"
          disabled={!isReady || currentTime === 0}
        >
          <RotateCcw size={13} />
        </button>

        {onQuickSnapshot && (
          <button
            className="btn btn-sm btn-icon"
            onClick={() => onQuickSnapshot(currentTime)}
            title="Snapshot PNG cepat (resolusi saat ini)"
            disabled={!isReady || isExporting}
          >
            <Camera size={13} />
          </button>
        )}

        {onReload && (
          <button
            className="btn btn-sm btn-icon"
            onClick={onReload}
            title="Reload preview"
          >
            <RefreshCw size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
