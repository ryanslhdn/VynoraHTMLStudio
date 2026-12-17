import { useMemo } from 'react';
import {
  RESOLUTIONS, FPS_OPTIONS, validateAdobeStock,
} from '../presets/adobeStock.js';
import { formatBytes } from '../utils/format.js';

export default function ExportPanel({
  settings, onChange, onRender, isRendering,
}) {
  const warnings = useMemo(
    () => validateAdobeStock(settings),
    [settings]
  );

  const estimatedSize = useMemo(() => {
    const bytes = settings.width * settings.height * settings.fps *
                  settings.duration * 0.1 / 8;
    return formatBytes(bytes);
  }, [settings]);

  function update(patch) { onChange({ ...settings, ...patch }); }

  return (
    <div className="card">
      <div className="card-title">
        <span>Export Settings</span>
        <span className="warn">~{estimatedSize}</span>
      </div>

      {/* Duration */}
      <div className="row">
        <label>Duration</label>
        <div className="stepper">
          <button onClick={() => update({ duration: Math.max(1, settings.duration - 1) })}>−</button>
          <input
            type="number"
            min={1}
            max={60}
            value={settings.duration}
            onChange={(e) => update({ duration: Number(e.target.value) || 1 })}
          />
          <button onClick={() => update({ duration: Math.min(60, settings.duration + 1) })}>+</button>
        </div>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>detik</span>
      </div>

      {/* Resolution */}
      <div className="row">
        <label>Resolution</label>
        <div className="pill-group">
          {RESOLUTIONS.map((r) => (
            <button
              key={r.key}
              className={`pill ${settings.resKey === r.key ? 'active' : ''}`}
              onClick={() => update({
                resKey: r.key,
                width: r.width,
                height: r.height,
              })}
            >{r.label}</button>
          ))}
        </div>
      </div>

      {/* FPS */}
      <div className="row">
        <label>Frame Rate</label>
        <div className="pill-group">
          {FPS_OPTIONS.map((f) => (
            <button
              key={f}
              className={`pill ${settings.fps === f ? 'active' : ''}`}
              onClick={() => update({ fps: f })}
            >{f} FPS</button>
          ))}
        </div>
      </div>

      {/* Transparent */}
      <div className="row">
        <label>Transparent Background</label>
        <div className="pill-group">
          <button
            className={`pill ${settings.transparent ? 'active' : ''}`}
            onClick={() => update({ transparent: true, format: 'webm' })}
          >Yes</button>
          <button
            className={`pill ${!settings.transparent ? 'active' : ''}`}
            onClick={() => update({ transparent: false })}
          >No</button>
        </div>
      </div>

      {/* Format */}
      <div className="row">
        <label>Format Video</label>
        <div className="pill-group">
          <button
            className={`pill ${settings.format === 'mp4' ? 'active' : ''}`}
            onClick={() => update({ format: 'mp4', transparent: false })}
          >.mp4</button>
          <button
            className={`pill ${settings.format === 'webm' ? 'active' : ''}`}
            onClick={() => update({ format: 'webm' })}
          >.webm</button>
        </div>
      </div>

      {warnings.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {warnings.map((w, i) => <div key={i} className="warn">⚠ {w}</div>)}
        </div>
      )}

      <button
        className="btn-primary"
        style={{ marginTop: 14 }}
        onClick={onRender}
        disabled={isRendering}
      >
        {isRendering ? 'Merender…' : 'Render Video'}
      </button>
    </div>
  );
}