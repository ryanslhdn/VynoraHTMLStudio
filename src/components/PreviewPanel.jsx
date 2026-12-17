import { useEffect, useState } from 'react';
import { formatTimecode } from '../utils/format.js';

export default function PreviewPanel({
  previewCanvasRef, isReady, error,
  duration, currentTime, onScrub, aspectRatio,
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

  return (
    <div className="card">
      <div
        className="preview-wrap"
        style={{ aspectRatio: String(aspectRatio) }}
      >
        <canvas
          ref={previewCanvasRef}
          className="preview-canvas"
        />
      </div>

      <div className="timeline">
        <button
          className="btn"
          onClick={() => setPlaying((p) => !p)}
          disabled={!isReady}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <input
          type="range"
          min={0}
          max={duration}
          step={0.01}
          value={currentTime}
          onChange={(e) => onScrub(Number(e.target.value))}
          disabled={!isReady}
        />
        <div className="timecode">
          {formatTimecode(currentTime)} / {formatTimecode(duration)}
        </div>
      </div>

      {error && <div className="warn">⚠ {error}</div>}
      {!isReady && !error && (
        <div className="warn">Menyiapkan preview…</div>
      )}
    </div>
  );
}