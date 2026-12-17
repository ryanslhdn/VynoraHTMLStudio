import { useMemo, useState, useEffect } from 'react';
import {
  Clapperboard,
  RectangleHorizontal,
  RectangleVertical,
  Square,
  Smartphone,
  Monitor,
  Github,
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

  useEffect(() => {
    const w = settings.width,
      h = settings.height;
    const target = w > h ? '16:9' : w === h ? '1:1' : '9:16';
    setAspect(target);
  }, [settings.width, settings.height]);

  useEffect(() => {
    if (currentTime > settings.duration) setCurrentTime(settings.duration);
  }, [settings.duration, currentTime]);

  function handleScrub(t) {
    setCurrentTime(t);
    preview.scrubTo(t);
  }

  function handleAspectClick(key) {
    setAspect(key);
    const r = RESOLUTIONS.find((x) => x.aspect === key);
    if (r) {
      setSettings((s) => ({
        ...s,
        resKey: r.key,
        width: r.width,
        height: r.height,
      }));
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
  }

  const showOverlay =
    exporter.isRendering || exporter.outputUrl || exporter.error;

  return (
    <div className="app">
      {/* Top Bar */}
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
          {/* Aspect Ratio Segmented Control */}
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

      {/* Main Workspace */}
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
          />

          <ExportPanel
            settings={settings}
            onChange={setSettings}
            onRender={handleRender}
            isRendering={exporter.isRendering}
          />
        </section>
      </main>

      {/* Progress Overlay */}
      {showOverlay && (
        <ProgressOverlay
          progress={exporter.progress}
          outputUrl={exporter.outputUrl}
          outputMeta={exporter.outputMeta}
          error={exporter.error}
          onClose={() => window.location.reload()}
          onCancel={exporter.cancel}
        />
      )}
    </div>
  );
}
