import { formatBytes } from '../utils/format.js';

export default function ProgressOverlay({
  progress, outputUrl, outputMeta, error, onClose, onCancel,
}) {
  const pct = progress.total
    ? Math.round((progress.current / progress.total) * 100)
    : 0;

  const phaseLabel = {
    init: 'Menyiapkan…',
    'loading-iframe': 'Memuat kode HTML…',
    encoding: `Merender frame ${progress.current}/${progress.total}`,
    finalizing: 'Menyelesaikan file video…',
    done: 'Selesai!',
  }[progress.phase] || '';

  return (
    <div className="overlay">
      <div className="overlay-card">
        {error ? (
          <>
            <h3 style={{ color: 'var(--danger)' }}>Render gagal</h3>
            <p>{error}</p>
            <button className="btn" onClick={onClose}>Tutup</button>
          </>
        ) : outputUrl ? (
          <>
            <h3>✅ Video siap</h3>
            <p>
              {outputMeta.width}×{outputMeta.height} · {outputMeta.fps} FPS ·{' '}
              {outputMeta.duration}s · {formatBytes(outputMeta.size)}
            </p>
            <a
              className="download-link"
              href={outputUrl}
              download={outputMeta.filename}
            >
              ⬇ Download {outputMeta.filename}
            </a>
            <div style={{ marginTop: 12 }}>
              <button className="btn" onClick={onClose}>Tutup</button>
            </div>
          </>
        ) : (
          <>
            <h3>Merender video…</h3>
            <p>{phaseLabel}</p>
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
              <span>{pct}%</span>
              <button className="btn" onClick={onCancel}>Batalkan</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}