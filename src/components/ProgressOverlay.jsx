import {
  Loader2,
  CheckCircle2,
  XCircle,
  Download,
  X,
  AlertTriangle,
} from 'lucide-react';
import { formatBytes } from '../utils/format.js';

export default function ProgressOverlay({
  mode = 'video',
  progress = { current: 0, total: 0, phase: 'idle' },
  outputUrl = null,
  outputMeta = null,
  error = null,
  onClose,
  onCancel,
}) {
  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : 0;

  const phaseLabel =
    {
      init: 'Menyiapkan proses…',
      'loading-iframe': 'Memuat kode HTML…',
      'loading-ffmpeg': 'Memuat encoder FFmpeg.wasm (pertama kali ±30 MB)…',
      'capturing-frames': `Menangkap frame transparan ${progress.current}/${progress.total}`,
      'encoding-ffmpeg': `Mengode ProRes/PNG via FFmpeg (${progress.current}%)`,
      'packing-zip': `Mengemas PNG Sequence ZIP (${progress.current}%)`,
      simulating: `Mensimulasikan animasi (${progress.current}/${progress.total} frame)`,
      capturing: 'Mengambil frame…',
      encoding:
        mode === 'image'
          ? 'Mengode gambar…'
          : `Merender frame ${progress.current}/${progress.total}`,
      finalizing: 'Menyelesaikan file…',
      done: 'Selesai!',
    }[progress.phase] || 'Memproses…';

  const isImage = outputMeta?.type === 'image' || mode === 'image';
  const canDismiss = Boolean(error || outputUrl);

  return (
    <div
      className="overlay"
      onClick={canDismiss ? onClose : undefined}
      role="dialog"
      aria-modal="true"
    >
      <div className="overlay-card" onClick={(e) => e.stopPropagation()}>
        {error ? (
          <>
            <div className="overlay-icon danger">
              <XCircle size={24} />
            </div>
            <h3 className="overlay-title">Proses Gagal</h3>
            <p className="overlay-subtitle">{error}</p>
            <div className="overlay-actions">
              <button className="btn" onClick={onClose}>
                <X size={13} />
                Tutup
              </button>
            </div>
          </>
        ) : outputUrl && outputMeta ? (
          <>
            <div className="overlay-icon success">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="overlay-title">
              {isImage ? 'Gambar Siap' : 'Video Siap'}
            </h3>
            <p className="overlay-subtitle">
              {outputMeta.transparent
                ? 'True Alpha transparan — siap untuk Adobe Stock / editor'
                : 'File siap diunduh'}
            </p>

            <div className="overlay-meta">
              <span className="meta-chip">
                {outputMeta.width}×{outputMeta.height}
              </span>

              {isImage ? (
                <>
                  {typeof outputMeta.mp === 'number' && (
                    <span className="meta-chip">
                      {outputMeta.mp.toFixed(2)} MP
                    </span>
                  )}
                  <span className="meta-chip">
                    .{outputMeta.format === 'jpeg' ? 'jpg' : 'png'}
                  </span>
                  {outputMeta.transparent && (
                    <span className="meta-chip">Transparent</span>
                  )}
                  {typeof outputMeta.captureTime === 'number' && (
                    <span className="meta-chip">
                      t={outputMeta.captureTime.toFixed(2)}s
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="meta-chip">{outputMeta.fps} FPS</span>
                  <span className="meta-chip">{outputMeta.duration}s</span>
                  <span className="meta-chip">.{outputMeta.format}</span>
                  {outputMeta.codec && (
                    <span className="meta-chip">{outputMeta.codec}</span>
                  )}
                  {outputMeta.transparent && (
                    <span
                      className="meta-chip"
                      style={{
                        background: 'rgba(59, 130, 246, 0.15)',
                        borderColor: 'rgba(59, 130, 246, 0.4)',
                        color: '#60a5fa',
                      }}
                    >
                      True Alpha
                    </span>
                  )}
                  {outputMeta.greenScreen && (
                    <span
                      className="meta-chip"
                      style={{
                        background: 'rgba(0, 255, 0, 0.1)',
                        borderColor: 'rgba(0, 255, 0, 0.3)',
                        color: '#4ade80',
                      }}
                    >
                      Green Screen
                    </span>
                  )}
                  {outputMeta.adobeReady && (
                    <span
                      className="meta-chip"
                      style={{
                        background: 'var(--accent-subtle)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent-hover)',
                      }}
                    >
                      Adobe Stock
                    </span>
                  )}
                </>
              )}

              {typeof outputMeta.size === 'number' && (
                <span className="meta-chip">
                  {formatBytes(outputMeta.size)}
                </span>
              )}
            </div>

            {outputMeta.usedFallback && (
              <div
                className="warning-item"
                style={{
                  justifyContent: 'center',
                  marginBottom: 16,
                  padding: '8px 12px',
                  background: 'var(--warning-subtle)',
                  borderRadius: 8,
                  border: '1px solid rgba(245, 158, 11, 0.2)',
                }}
              >
                <AlertTriangle size={13} />
                <span>Mode kompatibilitas aktif (MediaRecorder)</span>
              </div>
            )}

            <div className="overlay-actions">
              <button className="btn" onClick={onClose}>
                <X size={13} />
                Tutup
              </button>
              <a
                className="download-btn"
                href={outputUrl}
                download={outputMeta.filename || 'vynora-output'}
              >
                <Download size={14} />
                Download
              </a>
            </div>
          </>
        ) : (
          <>
            <div className="overlay-icon">
              <Loader2 size={24} className="spinner" />
            </div>
            <h3 className="overlay-title">
              {isImage ? 'Memproses Gambar' : 'Merender Video'}
            </h3>
            <p className="overlay-subtitle">{phaseLabel}</p>

            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="progress-meta">
              <span>{pct}%</span>
              <span>
                {progress.current} / {progress.total || '—'}
              </span>
            </div>

            <div className="overlay-actions">
              <button className="btn" onClick={onCancel}>
                <X size={13} />
                Batalkan
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
