import { useMemo, useState, useEffect, useCallback } from 'react';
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
import StockMetadataModal from './components/StockMetadataModal.jsx';
import { usePreviewRenderer } from './hooks/usePreviewRenderer.js';
import { useVideoExporter } from './hooks/useVideoExporter.js';
import { useImageExporter } from './hooks/useImageExporter.js';
import { useLocalDraft } from './hooks/useLocalDraft.js';
import { transformHtmlForTransparency } from './utils/htmlTransform.js';
import {
  ASPECTS,
  ALL_RESOLUTIONS,
  IMAGE_RESOLUTIONS,
} from './presets/adobeStock.js';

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

const DEFAULT_SETTINGS = {
  duration: 10,
  fps: 60,
  format: 'mp4',
  transparent: false,
  transparentCodec: 'mov-png',
  removeBackground: true,
  imageFormat: 'png',
  imageQuality: 0.95,
  captureTime: 0,
  bgColor: '#000000',
  skipSolidBg: true,
  chromaKeyBg: false,
  resKey: 'fhd',
  width: 1920,
  height: 1080,
  seed: 123456789,
};

function normalizeDraftSettings(draftSettings) {
  const s = { ...DEFAULT_SETTINGS, ...(draftSettings || {}) };
  if (s.format !== 'mp4' && s.format !== 'mov') {
    s.format = s.transparent ? 'mov' : 'mp4';
  }
  if (s.transparentCodec !== 'prores4444' && s.transparentCodec !== 'mov-png') {
    s.transparentCodec = 'mov-png';
  }
  if (!['png', 'jpeg'].includes(s.imageFormat)) {
    s.imageFormat = 'png';
  }
  return s;
}

const SAMPLE = `<!DOCTYPE html>
<html>
<head>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { overflow: hidden; background: transparent; }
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
  ctx.clearRect(0, 0, c.width, c.height);

  const cx = c.width / 2, cy = c.height / 2;
  const r = Math.min(c.width, c.height) * 0.28;

  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
  g.addColorStop(0, 'hsl(' + (s * 40 % 360) + ', 80%, 60%)');
  g.addColorStop(1, 'transparent');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
  ctx.fill();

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

function triggerDownload(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export default function App() {
  const { draft, save } = useLocalDraft();

  const [code, setCode] = useState(draft?.code || SAMPLE);
  const [aspect, setAspect] = useState(draft?.aspect || '16:9');
  const [currentTime, setCurrentTime] = useState(0);
  const [exportMode, setExportMode] = useState(draft?.exportMode || 'video');
  const [settings, setSettings] = useState(() =>
    normalizeDraftSettings(draft?.settings)
  );
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [batchState, setBatchState] = useState(null);

  const aspectRatio = useMemo(() => ASPECTS[aspect]?.ratio || 16 / 9, [aspect]);

  useEffect(() => {
    const id = setTimeout(() => {
      save({ code, aspect, exportMode, settings });
    }, 400);
    return () => clearTimeout(id);
  }, [code, aspect, exportMode, settings, save]);

  // ---- Transformasi HTML untuk transparansi otomatis ----
  // Saat video mode + transparent=yes, HTML disuntik patch agar render
  // benar-benar transparan meski kode aslinya pakai background solid.
  const transformedCode = useMemo(() => {
    if (exportMode === 'video' && settings.transparent) {
      return transformHtmlForTransparency(code);
    }
    return code;
  }, [code, exportMode, settings.transparent]);

  const preview = usePreviewRenderer({
    code: transformedCode,
    width: settings.width,
    height: settings.height,
    seed: settings.seed ?? 1,
    transparent:
      exportMode === 'video'
        ? settings.transparent
        : settings.imageFormat === 'png',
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

  useEffect(() => {
    if (currentTime > settings.duration) {
      setCurrentTime(settings.duration);
    }
  }, [settings.duration, currentTime]);

  useEffect(() => {
    if (preview.isReady && currentTime > 0) {
      preview.scrubTo(currentTime);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview.isReady]);

  const handleScrub = useCallback(
    (t) => {
      setCurrentTime(t);
      preview.scrubTo(t);
      if (exportMode === 'image') {
        setSettings((s) => ({ ...s, captureTime: Number(t.toFixed(2)) }));
      }
    },
    [preview, exportMode]
  );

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
        (r) => r.width === nextSettings.width && r.height === nextSettings.height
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
      ...(nextMode === 'image'
        ? { captureTime: Number(currentTime.toFixed(2)) }
        : {}),
    }));
  }

  function handleExport() {
    if (exportMode === 'video') {
      videoExporter.render({
        code: transformedCode,
        width: settings.width,
        height: settings.height,
        fps: settings.fps,
        duration: settings.duration,
        format: settings.format === 'mov' ? 'mov' : 'mp4',
        transparent: settings.transparent,
        transparentCodec: settings.transparentCodec || 'mov-png',
        removeBackground: settings.removeBackground ?? true,
        seed: settings.seed ?? 1,
      });
    } else {
      const isPng = settings.imageFormat === 'png';
      imageExporter.exportImage({
        code: transformedCode,
        width: settings.width,
        height: settings.height,
        format: settings.imageFormat,
        quality: settings.imageQuality,
        transparent: isPng,
        captureTime: settings.captureTime ?? currentTime,
        bgColor: settings.bgColor,
        skipBackground: isPng && (settings.skipSolidBg ?? true),
        removeBackground: isPng && (settings.chromaKeyBg ?? false),
        seed: settings.seed ?? 1,
      });
    }
  }

  async function handleQuickSnapshot(atTime) {
    if (videoExporter.isRendering || imageExporter.isExporting) return;
    await imageExporter.exportImage({
      code: transformedCode,
      width: settings.width,
      height: settings.height,
      format: 'png',
      quality: 1,
      transparent: true,
      captureTime: Number((atTime ?? currentTime).toFixed(2)),
      bgColor: settings.bgColor,
      skipBackground: settings.skipSolidBg ?? true,
      removeBackground: settings.chromaKeyBg ?? false,
      seed: settings.seed ?? 1,
    });
  }

  async function handleBatchExport() {
    if (videoExporter.isRendering || imageExporter.isExporting) return;

    const imgRes =
      IMAGE_RESOLUTIONS.find((r) => r.aspect === aspect) ||
      IMAGE_RESOLUTIONS[0];

    const jobs = [
      { type: 'video', format: 'mp4', transparent: false, label: 'MP4 Opaque' },
      {
        type: 'video',
        format: 'mov',
        transparent: true,
        transparentCodec: 'mov-png',
        removeBackground: settings.removeBackground ?? true,
        label: 'MOV PNG RGBA Alpha',
      },
      {
        type: 'video',
        format: 'mov',
        transparent: true,
        transparentCodec: 'prores4444',
        removeBackground: settings.removeBackground ?? true,
        label: 'MOV ProRes 4444 Alpha',
      },
      {
        type: 'image',
        format: 'png',
        transparent: true,
        label: 'PNG Transparent',
        width: imgRes.width,
        height: imgRes.height,
      },
      {
        type: 'image',
        format: 'jpeg',
        transparent: false,
        label: 'JPEG',
        width: imgRes.width,
        height: imgRes.height,
      },
    ];

    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      setBatchState({
        active: true,
        index: i + 1,
        total: jobs.length,
        label: job.label,
      });

      let result = null;

      if (job.type === 'video') {
        // Job video transparan → transformasi HTML agar bebas background solid
        const codeForVideo = job.transparent
          ? transformHtmlForTransparency(code)
          : code;
        result = await videoExporter.render({
          code: codeForVideo,
          width: settings.width,
          height: settings.height,
          fps: settings.fps,
          duration: settings.duration,
          format: job.format,
          transparent: job.transparent,
          transparentCodec: job.transparentCodec || settings.transparentCodec,
          removeBackground: job.removeBackground ?? settings.removeBackground ?? true,
          seed: settings.seed ?? 1,
        });
      } else {
        // Job image pakai kode asli (pixel removal dipakai untuk PNG alpha)
        result = await imageExporter.exportImage({
          code,
          width: job.width || settings.width,
          height: job.height || settings.height,
          format: job.format,
          quality: settings.imageQuality,
          transparent: job.transparent,
          captureTime: settings.captureTime ?? currentTime,
          bgColor: settings.bgColor,
          skipBackground: job.transparent && (settings.skipSolidBg ?? true),
          removeBackground: job.transparent && (settings.chromaKeyBg ?? false),
          seed: settings.seed ?? 1,
        });
      }

      if (result?.blob && result?.meta?.filename) {
        const url = URL.createObjectURL(result.blob);
        triggerDownload(url, result.meta.filename);
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    }

    setBatchState(null);
    videoExporter.reset();
    imageExporter.reset();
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
            onQuickSnapshot={handleQuickSnapshot}
            isExporting={activeExporter.isBusy}
          />

          <ExportPanel
            mode={exportMode}
            onModeChange={handleModeChange}
            settings={settings}
            onChange={handleSettingsChange}
            onExport={handleExport}
            onBatchExport={handleBatchExport}
            onOpenMetadata={() => setMetadataOpen(true)}
            onSeedChange={() => {}}
            isExporting={activeExporter.isBusy}
            currentTime={currentTime}
            duration={settings.duration}
            onCaptureTimeChange={handleCaptureTimeChange}
            disabled={showOverlay || !!batchState}
          />
        </section>
      </main>

      {batchState?.active && (
        <div
          style={{
            position: 'fixed',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            borderRadius: 999,
            padding: '8px 16px',
            fontSize: 12,
            color: 'var(--text)',
            zIndex: 900,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          Batch Export {batchState.index}/{batchState.total}: {batchState.label}
        </div>
      )}

      {showOverlay && !batchState?.active && (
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

      <StockMetadataModal
        open={metadataOpen}
        onClose={() => setMetadataOpen(false)}
        code={code}
        settings={settings}
        mode={exportMode}
        previewCanvasRef={preview.previewCanvasRef}
      />
    </div>
  );
}
