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
  progress,
  outputUrl,
  outputMeta,
  error,
  onClose,
  onCancel,
}) {
  const pct = progress.total
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  const phaseLabel =
    {
      init: 'Menyiapkan…',
      'loading-iframe': 'Memuat kode HTML…',
      encoding: `Merender frame ${progress.current}/${progress.total}`,
      finalizing: 'Menyelesaikan file video…',
      done: 'Selesai!',
    }[progress.phase] || '';

  return (
    <div className="overlay" onClick={error || outputUrl ? onClose : undefined}>
      <div className="overlay-card" onClick={(e) => e.stopPropagation()}>
        {error ? (
          <>
            <div className="overlay-icon danger">
              <XCircle size={24} />
            </div>
            <h3 className="overlay-title">Render Gagal</h3>
            <p className="overlay-subtitle">{error}</p>
            <div className="overlay-actions">
              <button className="btn" onClick={onClose}>
                <X size={13} />
                Tutup
              </button>
            </div>
          </>
        ) : outputUrl ? (
          <>
            <div className="overlay-icon success">
              <CheckCircle2 size={24} />
            </div>
            <h3 className="overlay-title">Video Siap</h3>
            <p className="overlay-subtitle">File siap diunduh</p>

            <div className="overlay-meta">
              <span className="meta-chip">
                {outputMeta.width}×{outputMeta.height}
              </span>
              <span className="meta-chip">{outputMeta.fps} FPS</span>
              <span className="meta-chip">{outputMeta.duration}s</span>
              <span className="meta-chip">
                {formatBytes(outputMeta.size)}
              </span>
              <span className="meta-chip">.{outputMeta.format}</span>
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
                download={outputMeta.filename}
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
            <h3 className="overlay-title">Merender Video</h3>
            <p className="overlay-subtitle">{phaseLabel}</p>

            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="progress-meta">
              <span>{pct}%</span>
              <span>
                {progress.current} / {progress.total} frames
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
