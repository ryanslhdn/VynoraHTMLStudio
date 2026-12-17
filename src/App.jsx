import { useMemo, useState, useEffect } from 'react';
import {
  Clapperboard,
  RectangleHorizontal,
  RectangleVertical,
  Square,
  Smartphone,
  Monitor,
} from 'lucide-react';
import CodeEditor from './components/CodeEditor.jsx';
import PreviewPanel from './components/PreviewPanel.jsx';
import ExportPanel from './components/ExportPanel.jsx';
import ProgressOverlay from './components/ProgressOverlay.jsx';
import { usePreviewRenderer } from './hooks/usePreviewRenderer.js';
import { useVideoExporter } from './hooks/useVideoExporter.js';
import { ASPECTS, RESOLUTIONS } from './presets/adobeStock.js';

const ASPECT_ICONS = {
  '16:9': RectangleHorizontal,
  '9:16': RectangleVertical,
  '1:1': Square,
  '4:5': Smartphone,
  '21:9': Monitor,
};

// Default resolution saat user klik aspect ratio di topbar.
// Dipilih yang punya pixel count >= 2 MP agar langsung lolos Adobe Stock.
const DEFAULT_RES_BY_ASPECT = {
  '16:9': 'fhd',   // 1920x1080 = 2.07 MP
  '9:16': 'vvert', // 1080x1920 = 2.07 MP
  '1:1': 'vsq',    // 1440x1440 = 2.07 MP
  '4:5': 'v45',    // 1440x1800 = 2.59 MP
  '21:9': 'vcin',  // 2520x1080 = 2.72 MP
};

const SAMPLE = `<!DOCTYPE html>
<html>
<head>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { overflow: hidden; background: #0b1020; }
  canvas { display: block; width: 100vw; height: 100vh; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
const c = document.getElementById('c');
c.width = window.innerWidth;
c.height = window.innerHeight;
const ctx = c.getContext('2d');

function draw(t) {
  const s = t / 1000;
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, c.width, c.height);

  const cx = c.width / 2, cy = c.height / 2;
  const r = Math.min(c.width, c.height) * 0.28;

  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
  g.addColorStop(0, 'hsl(' + (s * 40 % 360) + ', 80%, 60%)');
  g.addColorStop(1, 'transparent');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.beginPath();
  ctx.arc(
    cx + Math.cos(s * 2) * r * 0.55,
    cy + Math.sin(s * 2) * r * 0.55,
    r * 0.3, 0, Math.PI * 2
  );
  ctx.fillStyle = 'hsl(' + ((s * 60 + 180) % 360) + ', 90%, 65%)';
  ctx.fill();

  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
<\/script>
</body>
</html>`;

export default function App() {
  const [code, setCode] = useState(SAMPLE);
  const [aspect, setAspect] = useState('16:9');
  const [currentTime, setCurrentTime] = useState(0);

  const [settings, setSettings] = useState({
    duration: 10,
    resKey: 'fhd',
    width: 1920,
    height: 1080,
    fps: 60,
    format: 'mp4',
    transparent: false,
  });

  const aspectRatio = useMemo(() => ASPECTS[aspect].ratio, [aspect]);

  const preview = usePreviewRenderer({
    code,
    width: settings.width,
    height: settings.height,
  });

  const exporter = useVideoExporter();

  // Reset scrub position saat resolusi berubah (aspect switch / resolusi baru)
  useEffect(() => {
    setCurrentTime(0);
  }, [settings.width, settings.height]);

  // Clamp currentTime kalau duration diperkecil
  useEffect(() => {
    if (currentTime > settings.duration) {
      setCurrentTime(settings.duration);
    }
  }, [settings.duration, currentTime]);

  function handleScrub(t) {
    setCurrentTime(t);
    preview.scrubTo(t);
  }

  // === FIX BUG #1, #2, #3 ===
  function handleAspectClick(key) {
    // Bug #3: kalau aspect sama, jangan lakukan apapun
    if (key === aspect) return;

    setAspect(key);

    // Bug #2: cek resolusi yang sekarang — kalau sudah cocok aspectnya,
    // jangan ubah resolusi (biar 4K tetap 4K, bukan turun ke FHD)
    const currentRes = RESOLUTIONS.find(
      (r) => r.width === settings.width && r.height === settings.height
    );
    if (currentRes && currentRes.aspect === key) {
      return;
    }

    // Pakai default mapping (bukan find() yang berisiko return HD)
    const defaultKey = DEFAULT_RES_BY_ASPECT[key];
    const target = RESOLUTIONS.find((r) => r.key === defaultKey);
    if (target) {
      setSettings((s) => ({
        ...s,
        resKey: target.key,
        width: target.width,
        height: target.height,
      }));
    }
  }

  // === FIX BUG #1 (passive direction) ===
  // Kalau user ubah resolusi lewat ExportPanel, sinkronkan aspect sesuai
  // resolusi. Tapi TIDAK auto-set aspect kalau tidak ada perubahan resolusi.
  function handleSettingsChange(nextSettings) {
    const resolutionChanged =
      nextSettings.width !== settings.width ||
      nextSettings.height !== settings.height;

    setSettings(nextSettings);

    if (resolutionChanged) {
      const res = RESOLUTIONS.find(
        (r) => r.width === nextSettings.width && r.height === nextSettings.height
      );
      if (res && res.aspect !== aspect) {
        setAspect(res.aspect);
      }
    }
  }

  function handleRender() {
    exporter.render({
      code,
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      duration: settings.duration,
      format: settings.format,
      transparent: settings.transparent,
    });
  }

  function handleLoadSample() {
    setCode(SAMPLE);
    setCurrentTime(0);
  }

  const showOverlay =
    exporter.isRendering || exporter.outputUrl || exporter.error;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-mark">
              <Clapperboard size={16} strokeWidth={2.5} />
            </div>
            <span>Vynora</span>
            <span className="brand-sub">Studio</span>
          </div>
        </div>

        <div className="topbar-right">
          <div className="segmented">
            {Object.entries(ASPECTS).map(([key, a]) => {
              const Icon = ASPECT_ICONS[key];
              return (
                <button
                  key={key}
                  className={`segmented-item ${aspect === key ? 'active' : ''}`}
                  onClick={() => handleAspectClick(key)}
                  title={a.label}
                >
                  <Icon size={13} />
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="workspace">
        <section className="col">
          <CodeEditor
            value={code}
            onChange={setCode}
            onLoadSample={handleLoadSample}
          />
        </section>

        <section className="col">
          <PreviewPanel
            previewCanvasRef={preview.previewCanvasRef}
            isReady={preview.isReady}
            error={preview.error}
            duration={settings.duration}
            currentTime={currentTime}
            onScrub={handleScrub}
            aspectRatio={aspectRatio}
            settings={settings}
            onReload={preview.reload}
          />

          <ExportPanel
            settings={settings}
            onChange={handleSettingsChange}
            onRender={handleRender}
            isRendering={exporter.isRendering}
          />
        </section>
      </main>

      {showOverlay && (
        <ProgressOverlay
          progress={exporter.progress}
          outputUrl={exporter.outputUrl}
          outputMeta={exporter.outputMeta}
          error={exporter.error}
          onClose={exporter.reset}
          onCancel={exporter.cancel}
        />
      )}
    </div>
  );
}
