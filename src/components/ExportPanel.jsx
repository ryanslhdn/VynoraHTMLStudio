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
  Image as ImageIcon,
  Camera,
  Palette,
  Layers,
  Dices,
  Package,
  FileText,
  PlayCircle,
} from 'lucide-react';
import {
  RESOLUTIONS,
  IMAGE_RESOLUTIONS,
  FPS_OPTIONS,
  validateAdobeStock,
} from '../presets/adobeStock.js';
import { formatBytes } from '../utils/format.js';

const DURATION_PRESETS = [5, 10, 15, 30, 60];

export default function ExportPanel({
  mode,
  onModeChange,
  settings,
  onChange,
  onExport,
  onBatchExport,
  onOpenMetadata,
  onSeedChange,
  isExporting,
  currentTime = 0,
  duration = 10,
  onCaptureTimeChange,
  disabled = false,
}) {
  const warnings = useMemo(
    () => validateAdobeStock({ ...settings, mode }),
    [settings, mode]
  );

  const estimatedVideoSize = useMemo(() => {
    const bytes =
      (settings.width * settings.height * settings.fps * settings.duration * 0.1) / 8;
    return formatBytes(bytes);
  }, [settings]);

  const imageMP = useMemo(
    () => (settings.width * settings.height) / 1_000_000,
    [settings.width, settings.height]
  );

  function update(patch) {
    onChange({ ...settings, ...patch });
  }

  function handleModeClick(nextMode) {
    if (disabled || nextMode === mode) return;
    onModeChange(nextMode);
  }

  function handleCaptureTimeChange(val) {
    const clamped = Math.max(0, Math.min(duration, Number(val) || 0));
    update({ captureTime: clamped });
    onCaptureTimeChange?.(clamped);
  }

  function randomizeSeed() {
    const nextSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    update({ seed: nextSeed });
    onSeedChange?.(nextSeed);
  }

  const videoFormat = settings.format === 'mov' ? 'mov' : 'mp4';
  const isTrueAlpha = settings.transparent && videoFormat === 'mov';
  const isGreenScreen = settings.transparent && videoFormat === 'mp4';
  const transparentCodec = settings.transparentCodec || 'prores4444';

  const outputSummary = isTrueAlpha
    ? `MOV ${transparentCodec === 'mov-png' ? 'PNG (RGBA)' : 'ProRes 4444'} (True Alpha)`
    : isGreenScreen
    ? 'MP4 Green Screen (#00FF00)'
    : `${videoFormat.toUpperCase()} (H.264)`;

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">
          <Sparkles size={15} className="card-title-icon" />
          Export Studio
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {onOpenMetadata && (
            <button
              className="btn btn-sm"
              onClick={onOpenMetadata}
              title="Generate metadata Adobe Stock"
              disabled={disabled}
            >
              <FileText size={12} />
              <span className="btn-label">Metadata</span>
            </button>
          )}
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--text-muted)',
            }}
          >
            {mode === 'video'
              ? `~${estimatedVideoSize}`
              : `${imageMP.toFixed(2)} MP`}
          </span>
        </div>
      </div>

      <div className="settings-section" style={{ paddingBottom: 10 }}>
        <div className="mode-tabs">
          <button
            className={`mode-tab ${mode === 'video' ? 'active' : ''}`}
            onClick={() => handleModeClick('video')}
            disabled={disabled}
          >
            <Film size={14} />
            Video
          </button>
          <button
            className={`mode-tab ${mode === 'image' ? 'active' : ''}`}
            onClick={() => handleModeClick('image')}
            disabled={disabled}
          >
            <ImageIcon size={14} />
            Image (JPEG / PNG)
          </button>
        </div>
      </div>

      <div className="settings-section">
        <div className="settings-label">
          <Dices size={12} />
          Random Seed (Deterministic)
        </div>
        <div className="settings-controls">
          <input
            className="field"
            type="number"
            min={1}
            max={4294967295}
            value={settings.seed ?? 1}
            onChange={(e) => {
              const v = Math.max(1, Number(e.target.value) >>> 0 || 1);
              update({ seed: v });
              onSeedChange?.(v);
            }}
            style={{ width: 140 }}
          />
          <button
            className="btn btn-sm"
            onClick={randomizeSeed}
            title="Randomize seed"
          >
            <Dices size={13} />
            <span className="btn-label">Acak</span>
          </button>
        </div>
      </div>

      {mode === 'video' ? (
        <>
          <div className="settings-section">
            <div className="settings-label">
              <Clock size={12} />
              Duration
            </div>
            <div className="settings-controls">
              <div className="stepper">
                <button
                  className="stepper-btn"
                  onClick={() =>
                    update({ duration: Math.max(1, settings.duration - 1) })
                  }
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
                  onClick={() =>
                    update({ duration: Math.min(60, settings.duration + 1) })
                  }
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
                    className={`pill ${
                      settings.duration === d ? 'active' : ''
                    }`}
                    onClick={() => update({ duration: d })}
                    style={{ height: 26, padding: '0 10px', fontSize: 11 }}
                  >
                    {d}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="settings-section">
            <div className="settings-label">
              <Monitor size={12} />
              Resolution
            </div>
            <div className="pill-group">
              {RESOLUTIONS.map((r) => (
                <button
                  key={r.key}
                  className={`pill ${
                    settings.resKey === r.key ? 'active' : ''
                  }`}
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

          <div className="settings-section">
            <div className="settings-label">
              <Droplet size={12} />
              Transparent Background
            </div>
            <div className="segmented">
              <button
                className={`segmented-item ${
                  settings.transparent ? 'active' : ''
                }`}
                onClick={() => update({ transparent: true })}
              >
                Yes
              </button>
              <button
                className={`segmented-item ${
                  !settings.transparent ? 'active' : ''
                }`}
                onClick={() => update({ transparent: false })}
              >
                No
              </button>
            </div>

            {settings.transparent && (
              <div className="settings-hint">
                {videoFormat === 'mov' ? (
                  <>
                    <strong style={{ color: 'var(--text)' }}>True Alpha</strong>{' '}
                    via FFmpeg.wasm. Pilih codec{' '}
                    <strong>
                      {transparentCodec === 'mov-png'
                        ? 'MOV PNG (RGBA)'
                        : 'ProRes 4444'}
                    </strong>
                    . Gunakan VLC / CapCut / Premiere untuk melihat alpha.
                  </>
                ) : (
                  <>
                    MP4 H.264 tidak mendukung alpha. Vynora memakai{' '}
                    <strong>Green Screen (#00FF00)</strong> agar valid Adobe
                    Stock dan bisa di-chroma key.
                  </>
                )}
              </div>
            )}
          </div>

          <div className="settings-section">
            <div className="settings-label">
              <FileVideo size={12} />
              Format Video
            </div>
            <div className="segmented">
              <button
                className={`segmented-item ${
                  videoFormat === 'mp4' ? 'active' : ''
                }`}
                onClick={() => update({ format: 'mp4' })}
              >
                .mp4
              </button>
              <button
                className={`segmented-item ${
                  videoFormat === 'mov' ? 'active' : ''
                }`}
                onClick={() => update({ format: 'mov' })}
              >
                .mov
              </button>
            </div>

            {isTrueAlpha && (
              <div style={{ marginTop: 10 }}>
                <div className="settings-label" style={{ marginBottom: 6 }}>
                  <Layers size={12} />
                  Codec MOV (True Alpha)
                </div>
                <div className="segmented">
                  <button
                    className={`segmented-item ${
                      transparentCodec === 'prores4444' ? 'active' : ''
                    }`}
                    onClick={() =>
                      update({ transparentCodec: 'prores4444' })
                    }
                  >
                    ProRes 4444
                  </button>
                  <button
                    className={`segmented-item ${
                      transparentCodec === 'mov-png' ? 'active' : ''
                    }`}
                    onClick={() => update({ transparentCodec: 'mov-png' })}
                  >
                    PNG (RGBA)
                  </button>
                </div>
                <div className="settings-hint" style={{ marginTop: 6 }}>
                  Jika CapCut tidak membaca alpha ProRes, pilih{' '}
                  <strong>PNG (RGBA)</strong> — alpha lebih universal.
                </div>
              </div>
            )}

            <div className="settings-hint" style={{ marginTop: 8 }}>
              Output:{' '}
              <strong style={{ color: 'var(--text)' }}>{outputSummary}</strong>
            </div>

            {isTrueAlpha && (
              <div
                className="warning-item"
                style={{
                  marginTop: 8,
                  padding: '8px 10px',
                  background: 'rgba(59, 130, 246, 0.08)',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  borderRadius: 8,
                }}
              >
                <PlayCircle size={13} style={{ color: '#60a5fa' }} />
                <span style={{ color: '#93c5fd', fontSize: 11.5 }}>
                  MOV ProRes 4444 tidak diputar native di Windows Media Player /
                  Chrome. Gunakan VLC, CapCut, Premiere, atau langsung upload ke
                  Adobe Stock.
                </span>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="settings-section">
            <div className="settings-label">
              <Camera size={12} />
              Capture Time (Frame yang diambil)
            </div>
            <div className="settings-controls">
              <div className="stepper">
                <button
                  className="stepper-btn"
                  onClick={() =>
                    handleCaptureTimeChange((settings.captureTime ?? 0) - 0.1)
                  }
                  aria-label="Kurangi waktu"
                >
                  <Minus size={12} />
                </button>
                <input
                  className="stepper-input"
                  type="number"
                  step="0.1"
                  min={0}
                  max={duration}
                  value={settings.captureTime ?? 0}
                  onChange={(e) => handleCaptureTimeChange(e.target.value)}
                />
                <button
                  className="stepper-btn"
                  onClick={() =>
                    handleCaptureTimeChange((settings.captureTime ?? 0) + 0.1)
                  }
                  aria-label="Tambah waktu"
                >
                  <Plus size={12} />
                </button>
              </div>
              <button
                className="btn btn-sm"
                onClick={() => handleCaptureTimeChange(currentTime)}
                title="Samakan dengan waktu preview saat ini"
              >
                <Camera size={12} />
                <span className="btn-label">Sync ke preview</span>
              </button>
            </div>
          </div>

          <div className="settings-section">
            <div className="settings-label">
              <Layers size={12} />
              Format Gambar
            </div>
            <div className="segmented">
              <button
                className={`segmented-item ${
                  settings.imageFormat === 'png' ? 'active' : ''
                }`}
                onClick={() => update({ imageFormat: 'png' })}
              >
                PNG Transparan
              </button>
              <button
                className={`segmented-item ${
                  settings.imageFormat === 'jpeg' ? 'active' : ''
                }`}
                onClick={() => update({ imageFormat: 'jpeg' })}
              >
                JPEG
              </button>
            </div>

            {settings.imageFormat === 'png' && (
              <div
                style={{
                  marginTop: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 11.5,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    lineHeight: 1.35,
                  }}
                >
                  <input
                    type="checkbox"
                    style={{ marginTop: 2 }}
                    checked={settings.skipSolidBg ?? true}
                    onChange={(e) =>
                      update({ skipSolidBg: e.target.checked })
                    }
                  />
                  <span>
                    <strong style={{ color: 'var(--text)' }}>
                      Auto-skip background penuh (Direkomendasikan)
                    </strong>
                    <br />
                    Melewati <code>fillRect(0,0,w,h)</code> opak agar
                    transparansi native.
                  </span>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 11.5,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    lineHeight: 1.35,
                  }}
                >
                  <input
                    type="checkbox"
                    style={{ marginTop: 2 }}
                    checked={settings.chromaKeyBg ?? false}
                    onChange={(e) =>
                      update({ chromaKeyBg: e.target.checked })
                    }
                  />
                  <span>
                    Chroma Key cadangan (soft flood-fill)
                    <br />
                    Untuk background yang digambar via gambar/CSS/WebGL.
                  </span>
                </label>
              </div>
            )}
          </div>

          <div className="settings-section">
            <div className="settings-label">
              <Monitor size={12} />
              Resolution Gambar (min 4 MP)
            </div>
            <div className="pill-group">
              {IMAGE_RESOLUTIONS.map((r) => (
                <button
                  key={r.key}
                  className={`pill ${
                    settings.resKey === r.key ? 'active' : ''
                  }`}
                  onClick={() =>
                    update({
                      resKey: r.key,
                      width: r.width,
                      height: r.height,
                    })
                  }
                  title={`${r.width}×${r.height}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="settings-hint">
              {settings.width}×{settings.height} = {imageMP.toFixed(2)} MP
            </div>
          </div>

          {settings.imageFormat === 'jpeg' && (
            <>
              <div className="settings-section">
                <div className="settings-label">
                  <Palette size={12} />
                  Background Color (JPEG)
                </div>
                <div className="settings-controls">
                  <input
                    type="color"
                    className="color-swatch"
                    value={settings.bgColor || '#000000'}
                    onChange={(e) => update({ bgColor: e.target.value })}
                    aria-label="Warna background JPEG"
                  />
                  <input
                    type="text"
                    className="field"
                    style={{ width: 100 }}
                    value={settings.bgColor || '#000000'}
                    onChange={(e) => update({ bgColor: e.target.value })}
                  />
                </div>
              </div>

              <div className="settings-section">
                <div className="settings-label">
                  <Sparkles size={12} />
                  JPEG Quality:{' '}
                  {Math.round((settings.imageQuality ?? 0.95) * 100)}%
                </div>
                <input
                  type="range"
                  className="timeline-slider"
                  style={{ width: '100%' }}
                  min={0.5}
                  max={1}
                  step={0.01}
                  value={settings.imageQuality ?? 0.95}
                  onChange={(e) =>
                    update({ imageQuality: Number(e.target.value) })
                  }
                />
              </div>
            </>
          )}
        </>
      )}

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

      <div className="render-footer">
        <div className="render-info">
          {settings.width}×{settings.height}
          <br />
          {mode === 'video'
            ? `${settings.fps} FPS · ${settings.duration}s · ${outputSummary}`
            : `${imageMP.toFixed(2)} MP · ${
                settings.imageFormat === 'jpeg' ? '.jpg' : '.png'
              }${settings.imageFormat === 'png' ? ' (alpha)' : ''} @ ${Number(
                settings.captureTime ?? 0
              ).toFixed(2)}s`}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            minWidth: 170,
          }}
        >
          <button
            className="btn btn-primary"
            onClick={onExport}
            disabled={isExporting || disabled}
          >
            <Sparkles size={14} />
            {isExporting
              ? 'Memproses…'
              : mode === 'video'
              ? 'Render Video'
              : 'Export Image'}
          </button>
          {onBatchExport && (
            <button
              className="btn btn-sm"
              onClick={onBatchExport}
              disabled={isExporting || disabled}
              title="Export MP4 + MOV Alpha + PNG + JPEG berurutan"
            >
              <Package size={12} />
              <span className="btn-label">Batch Export (4 file)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
