import { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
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
}) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let raf;
    const startWall = performance.now();
    const startT = currentTime;

    const loop = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      const t = startT + elapsed;
      if (t >= duration) {
        setPlaying(false);
        onScrub(duration);
        return;
      }
      onScrub(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration]);

  function handleReset() {
    setPlaying(false);
    onScrub(0);
  }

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
          <div style={{ display: 'flex', gap: 8 }}>
            <span className="status-badge">
              {settings.width}×{settings.height}
            </span>
            <span className="status-badge">{settings.fps} FPS</span>
            {settings.transparent && (
              <span className="status-badge" style={{ color: 'var(--accent)' }}>
                Alpha
              </span>
            )}
          </div>
          {error && (
            <span style={{ color: 'var(--danger)', fontWeight: 500 }}>
              ⚠ {error}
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
          {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />}
        </button>

        <input
          type="range"
          className="timeline-slider"
          min={0}
          max={duration}
          step={0.01}
          value={currentTime}
          onChange={(e) => onScrub(Number(e.target.value))}
          disabled={!isReady}
        />

        <div className="timeline-time">
          {formatTimecode(currentTime)}
          <span className="sep">/</span>
          {formatTimecode(duration)}
        </div>

        <button
          className="btn btn-sm btn-icon"
          onClick={handleReset}
          title="Reset ke awal"
          disabled={!isReady || currentTime === 0}
        >
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
}
