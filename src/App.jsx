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
import { useImageExporter } from './hooks/useImageExporter.js';
import { ASPECTS, ALL_RESOLUTIONS } from './presets/adobeStock.js';

const ASPECT_ICONS = {
  '16:9': RectangleHorizontal,
  '9:16': RectangleVertical,
  '1:1': Square,
  '4:5': Smartphone,
  '21:9': Monitor,
};

const DEFAULT_VIDEO_RES_BY_ASPECT = {
  '16:9': 'fhd',
  '9:16': 'vvert',
  '1:1': 'vsq',
  '4:5': 'v45',
  '21:9': 'vcin',
};

const DEFAULT_IMAGE_RES_BY_ASPECT = {
  '16:9': 'img4mp_169',
  '9:16': 'img4mp_916',
  '1:1': 'img4mp_11',
  '4:5': 'img45_4mp',
  '21:9': 'img21_4mp',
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
  const [exportMode, setExportMode] = useState('video');

  const [settings, setSettings] = useState({
    // video
    duration: 10,
    fps: 60,
    format: 'mp4',
    transparent: false,
    // image
    imageFormat: 'png',
    imageQuality: 0.95,
    captureTime: 0,
    bgColor: '#000000',
    skipSolidBg: true,
    chromaKeyBg: false,
    // shared
    resKey: 'fhd',
    width: 1920,
    height: 1080,
  });

  const aspectRatio = useMemo(() => ASPECTS[aspect].ratio, [aspect]);

  const preview = usePreviewRenderer({
    code,
    width: settings.width,
    height: settings.height,
  });

  const videoExporter = useVideoExporter();
  const imageExporter = useImageExporter();

  const showOverlay =
    videoExporter.isRendering ||
    videoExporter.outputUrl ||
    videoExporter.error ||
    imageExporter.isExporting ||
    imageExporter.outputUrl ||
    imageExporter.error;

  const activeExporter =
    exportMode === 'video'
      ? {
          isBusy: videoExporter.isRendering,
          progress: videoExporter.progress,
          outputUrl: videoExporter.outputUrl,
          outputMeta: videoExporter.outputMeta,
          error: videoExporter.error,
          cancel: videoExporter.cancel,
          reset: videoExporter.reset,
        }
      : {
          isBusy: imageExporter.isExporting,
          progress: imageExporter.progress,
          outputUrl: imageExporter.outputUrl,
          outputMeta: imageExporter.outputMeta,
          error: imageExporter.error,
          cancel: imageExporter.cancel,
          reset: imageExporter.reset,
        };

  // Clamp currentTime kalau duration diperkecil
  useEffect(() => {
    if (currentTime > settings.duration) {
      setCurrentTime(settings.duration);
    }
  }, [settings.duration, currentTime]);

  // Saat preview selesai re-init (ganti resolusi/aspect/code),
  // re-scrub ke currentTime agar frame tidak kembali ke 0.
  useEffect(() => {
    if (preview.isReady && currentTime > 0) {
      preview.scrubTo(currentTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview.isReady]);

  function handleScrub(t) {
    setCurrentTime(t);
    preview.scrubTo(t);
    if (exportMode === 'image') {
      setSettings((s) => ({ ...s, captureTime: Number(t.toFixed(2)) }));
    }
  }

  function handleCaptureTimeChange(val) {
    const clamped = Math.max(0, Math.min(settings.duration, Number(val) || 0));
    setCurrentTime(clamped);
    preview.scrubTo(clamped);
  }

  function handleAspectClick(key) {
    if (key === aspect) return;
    setAspect(key);

    const currentRes = ALL_RESOLUTIONS.find(
      (r) => r.width === settings.width && r.height === settings.height
    );
    if (currentRes && currentRes.aspect === key) return;

    const defaultMap =
      exportMode === 'video'
        ? DEFAULT_VIDEO_RES_BY_ASPECT
        : DEFAULT_IMAGE_RES_BY_ASPECT;
    const targetKey = defaultMap[key];
    const target = ALL_RESOLUTIONS.find((r) => r.key === targetKey);
    if (target) {
      setSettings((s) => ({
        ...s,
        resKey: target.key,
        width: target.width,
        height: target.height,
      }));
    }
  }

  function handleSettingsChange(nextSettings) {
    const resolutionChanged =
      nextSettings.width !== settings.width ||
      nextSettings.height !== settings.height;

    setSettings(nextSettings);

    if (resolutionChanged) {
      const res = ALL_RESOLUTIONS.find(
        (r) =>
          r.width === nextSettings.width && r.height === nextSettings.height
      );
      if (res && res.aspect !== aspect) {
        setAspect(res.aspect);
      }
    }
  }

  function handleModeChange(nextMode) {
    if (nextMode === exportMode || showOverlay) return;
    setExportMode(nextMode);

    const defaultMap =
      nextMode === 'video'
        ? DEFAULT_VIDEO_RES_BY_ASPECT
        : DEFAULT_IMAGE_RES_BY_ASPECT;
    const targetKey = defaultMap[aspect];
    const target = ALL_RESOLUTIONS.find((r) => r.key === targetKey);

    setSettings((s) => ({
      ...s,
      ...(target
        ? { resKey: target.key, width: target.width, height: target.height }
        : {}),
      // Saat masuk image mode, sinkronkan captureTime ke currentTime
      ...(nextMode === 'image'
        ? { captureTime: Number(currentTime.toFixed(2)) }
        : {}),
    }));
  }

  function handleExport() {
    if (exportMode === 'video') {
      videoExporter.render({
        code,
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        duration: settings.duration,
        format: settings.format,
        transparent: settings.transparent,
      });
    } else {
      const isPng = settings.imageFormat === 'png';
      imageExporter.exportImage({
        code,
        width: settings.width,
        height: settings.height,
        format: settings.imageFormat,
        quality: settings.imageQuality,
        transparent: isPng,
        captureTime: settings.captureTime ?? currentTime,
        bgColor: settings.bgColor,
        skipBackground: isPng && (settings.skipSolidBg ?? true),
        removeBackground: isPng && (settings.chromaKeyBg ?? false),
      });
    }
  }

  function handleLoadSample() {
    setCode(SAMPLE);
    setCurrentTime(0);
    if (exportMode === 'image') {
      setSettings((s) => ({ ...s, captureTime: 0 }));
    }
  }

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
            mode={exportMode}
            onModeChange={handleModeChange}
            settings={settings}
            onChange={handleSettingsChange}
            onExport={handleExport}
            isExporting={activeExporter.isBusy}
            currentTime={currentTime}
            duration={settings.duration}
            onCaptureTimeChange={handleCaptureTimeChange}
            disabled={showOverlay}
          />
        </section>
      </main>

      {showOverlay && (
        <ProgressOverlay
          mode={exportMode}
          progress={activeExporter.progress}
          outputUrl={activeExporter.outputUrl}
          outputMeta={activeExporter.outputMeta}
          error={activeExporter.error}
          onClose={activeExporter.reset}
          onCancel={activeExporter.cancel}
        />
      )}
    </div>
  );
}
