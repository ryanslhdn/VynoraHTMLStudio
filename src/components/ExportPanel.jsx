import { useMemo } from 'react';
import {
  Clock,
  Monitor,
  Film,
  Droplet,
  FileVideo,
  Minus,
  Plus,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  RESOLUTIONS,
  FPS_OPTIONS,
  validateAdobeStock,
} from '../presets/adobeStock.js';
import { formatBytes } from '../utils/format.js';

const DURATION_PRESETS = [5, 10, 15, 30, 60];

export default function ExportPanel({
  settings,
  onChange,
  onRender,
  isRendering,
}) {
  const warnings = useMemo(() => validateAdobeStock(settings), [settings]);

  const estimatedSize = useMemo(() => {
    const bytes =
      (settings.width * settings.height * settings.fps * settings.duration * 0.1) / 8;
    return formatBytes(bytes);
  }, [settings]);

  function update(patch) {
    onChange({ ...settings, ...patch });
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          <Sparkles size={15} className="card-title-icon" />
          Export Settings
        </div>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            color: 'var(--text-muted)',
          }}
        >
          ~{estimatedSize}
        </span>
      </div>

      {/* Duration */}
      <div className="settings-section">
        <div className="settings-label">
          <Clock size={12} />
          Duration
        </div>
        <div className="settings-controls">
          <div className="stepper">
            <button
              className="stepper-btn"
              onClick={() => update({ duration: Math.max(1, settings.duration - 1) })}
              aria-label="Kurangi durasi"
            >
              <Minus size={12} />
            </button>
            <input
              className="stepper-input"
              type="number"
              min={1}
              max={60}
              value={settings.duration}
              onChange={(e) =>
                update({ duration: Number(e.target.value) || 1 })
              }
            />
            <button
              className="stepper-btn"
              onClick={() => update({ duration: Math.min(60, settings.duration + 1) })}
              aria-label="Tambah durasi"
            >
              <Plus size={12} />
            </button>
          </div>
          <span className="stepper-unit">seconds</span>

          <div className="pill-group" style={{ marginLeft: 'auto' }}>
            {DURATION_PRESETS.map((d) => (
              <button
                key={d}
                className={`pill ${settings.duration === d ? 'active' : ''}`}
                onClick={() => update({ duration: d })}
                style={{ height: 26, padding: '0 10px', fontSize: 11 }}
              >
                {d}s
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Resolution */}
      <div className="settings-section">
        <div className="settings-label">
          <Monitor size={12} />
          Resolution
        </div>
        <div className="pill-group">
          {RESOLUTIONS.map((r) => (
            <button
              key={r.key}
              className={`pill ${settings.resKey === r.key ? 'active' : ''}`}
              onClick={() =>
                update({
                  resKey: r.key,
                  width: r.width,
                  height: r.height,
                })
              }
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Frame Rate */}
      <div className="settings-section">
        <div className="settings-label">
          <Film size={12} />
          Frame Rate
        </div>
        <div className="pill-group">
          {FPS_OPTIONS.map((f) => (
            <button
              key={f}
              className={`pill ${settings.fps === f ? 'active' : ''}`}
              onClick={() => update({ fps: f })}
            >
              {f} FPS
            </button>
          ))}
        </div>
      </div>

      {/* Transparent */}
      <div className="settings-section">
        <div className="settings-label">
          <Droplet size={12} />
          Transparent Background
        </div>
        <div className="segmented">
          <button
            className={`segmented-item ${settings.transparent ? 'active' : ''}`}
            onClick={() => update({ transparent: true, format: 'webm' })}
          >
            Yes
          </button>
          <button
            className={`segmented-item ${!settings.transparent ? 'active' : ''}`}
            onClick={() => update({ transparent: false })}
          >
            No
          </button>
        </div>
        {settings.transparent && (
          <div
            style={{
              marginTop: 8,
              fontSize: 11,
              color: 'var(--text-muted)',
            }}
          >
            Background transparan hanya didukung format .webm (VP9).
          </div>
        )}
      </div>

      {/* Format */}
      <div className="settings-section">
        <div className="settings-label">
          <FileVideo size={12} />
          Format Video
        </div>
        <div className="segmented">
          <button
            className={`segmented-item ${settings.format === 'mp4' ? 'active' : ''}`}
            onClick={() => update({ format: 'mp4', transparent: false })}
          >
            .mp4
          </button>
          <button
            className={`segmented-item ${settings.format === 'webm' ? 'active' : ''}`}
            onClick={() => update({ format: 'webm' })}
          >
            .webm
          </button>
        </div>
      </div>

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="warning-list">
          {warnings.map((w, i) => (
            <div key={i} className="warning-item">
              <AlertTriangle size={13} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Render Footer */}
      <div className="render-footer">
        <div className="render-info">
          {settings.width}×{settings.height}
          <br />
          {settings.fps} FPS · {settings.duration}s · .{settings.format}
        </div>
        <button
          className="btn btn-primary"
          onClick={onRender}
          disabled={isRendering}
          style={{ minWidth: 160 }}
        >
          <Sparkles size={14} />
          {isRendering ? 'Merender…' : 'Render Video'}
        </button>
      </div>
    </div>
  );
}
