import React, { useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Download,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  Target,
  Unlock,
} from 'lucide-react';
import type {
  BackdropMotionMode,
  CameraEasing,
  CameraPresetId,
  ConversionSettings,
  FitMode,
  ImageOutputFormat,
  LoadingStrategy,
  MediaItem,
  OptimizationProfile,
  OutputFormat,
  ParallaxDirection,
  ResizePresetId,
  ScrimStyle,
  ScrollEngineMode,
  VideoOutputFormat,
} from '../types/hyperframe';
import {
  AVAILABLE_BREAKPOINTS,
  CAMERA_PRESETS,
  RESIZE_PRESETS,
  SEQUENCE_FRAME_PRESETS,
  applyPresetDimensions,
  calculateLockedDimension,
  estimateSequencePayloadBytes,
  formatBytes,
  getCameraPresetPatch,
  validateDimensions,
} from '../utils/hyperframeMath';

interface InspectorPanelProps {
  item: MediaItem | undefined;
  totalItems: number;
  isOptimizingBudget: boolean;
  isExportingVideo: boolean;
  onUpdateSettings: (patch: Partial<ConversionSettings>) => void;
  onUpdateAltText: (altText: string) => void;
  onOptimizeBudgetKb: (targetKb: number) => void;
  onResetItem: () => void;
  onApplyToAll: () => void;
  onOpenEmbedBuilder: () => void;
  onDownloadOutput: () => void;
}

const IMAGE_FORMATS: { id: ImageOutputFormat; label: string }[] = [
  { id: 'webp', label: 'WebP' },
  { id: 'avif', label: 'AVIF' },
  { id: 'jpeg', label: 'JPEG' },
  { id: 'png', label: 'PNG' },
];

const VIDEO_FORMATS: { id: VideoOutputFormat; label: string }[] = [
  { id: 'webm', label: 'WebM' },
  { id: 'mp4', label: 'MP4' },
  { id: 'hyperframe-poster', label: 'Poster' },
];

const FOCAL_ANCHORS: { label: string; x: number; y: number }[] = [
  { label: 'Top Left', x: 0, y: 0 },
  { label: 'Top Center', x: 50, y: 0 },
  { label: 'Top Right', x: 100, y: 0 },
  { label: 'Center Left', x: 0, y: 50 },
  { label: 'Center', x: 50, y: 50 },
  { label: 'Center Right', x: 100, y: 50 },
  { label: 'Bottom Left', x: 0, y: 100 },
  { label: 'Bottom Center', x: 50, y: 100 },
  { label: 'Bottom Right', x: 100, y: 100 },
];

export function InspectorPanel({
  item,
  totalItems,
  isOptimizingBudget,
  isExportingVideo,
  onUpdateSettings,
  onUpdateAltText,
  onOptimizeBudgetKb,
  onResetItem,
  onApplyToAll,
  onOpenEmbedBuilder,
  onDownloadOutput,
}: InspectorPanelProps) {
  const [widthDraft, setWidthDraft] = useState('');
  const [heightDraft, setHeightDraft] = useState('');
  const [appliedAllFeedback, setAppliedAllFeedback] = useState(false);

  useEffect(() => {
    if (!item) return;
    setWidthDraft(String(item.settings.width));
    setHeightDraft(String(item.settings.height));
  }, [item?.id, item?.settings.width, item?.settings.height]);

  if (!item) {
    return (
      <aside className="w-full xl:w-[360px] shrink-0 bg-white border-t xl:border-t-0 xl:border-l border-slate-200 p-6">
        <p className="text-sm text-slate-500">Select an asset to configure resizing and compression.</p>
      </aside>
    );
  }

  const settings = item.settings;
  const parsedW = widthDraft.trim() === '' ? Number.NaN : Number(widthDraft);
  const parsedH = heightDraft.trim() === '' ? Number.NaN : Number(heightDraft);
  const validation = validateDimensions(parsedW, parsedH);

  const handleWidthInput = (raw: string) => {
    setWidthDraft(raw);
    const val = raw.trim() === '' ? Number.NaN : Number(raw);
    if (!Number.isInteger(val)) return;

    if (settings.lockAspect) {
      const next = calculateLockedDimension('width', val, item.originalWidth, item.originalHeight);
      setHeightDraft(String(next.height));
      if (validateDimensions(next.width, next.height).valid) {
        onUpdateSettings({ presetId: 'custom', width: next.width, height: next.height });
      }
    } else if (validateDimensions(val, settings.height).valid) {
      onUpdateSettings({ presetId: 'custom', width: val });
    }
  };

  const handleHeightInput = (raw: string) => {
    setHeightDraft(raw);
    const val = raw.trim() === '' ? Number.NaN : Number(raw);
    if (!Number.isInteger(val)) return;

    if (settings.lockAspect) {
      const next = calculateLockedDimension('height', val, item.originalWidth, item.originalHeight);
      setWidthDraft(String(next.width));
      if (validateDimensions(next.width, next.height).valid) {
        onUpdateSettings({ presetId: 'custom', width: next.width, height: next.height });
      }
    } else if (validateDimensions(settings.width, val).valid) {
      onUpdateSettings({ presetId: 'custom', height: val });
    }
  };

  const handlePresetChange = (presetId: ResizePresetId) => {
    const next = applyPresetDimensions(presetId, item.originalWidth, item.originalHeight);
    setWidthDraft(String(next.width));
    setHeightDraft(String(next.height));
    onUpdateSettings({
      presetId,
      width: next.width,
      height: next.height,
      lockAspect: next.lockAspect,
    });
  };

  const toggleBreakpoint = (bp: number) => {
    const exists = settings.breakpoints.includes(bp);
    const next = exists
      ? settings.breakpoints.filter((b) => b !== bp)
      : [...settings.breakpoints, bp].sort((a, b) => a - b);
    if (next.length === 0) return;
    onUpdateSettings({ breakpoints: next });
  };

  const handleApplyAllClick = () => {
    onApplyToAll();
    setAppliedAllFeedback(true);
    setTimeout(() => setAppliedAllFeedback(false), 1800);
  };

  const formats = item.kind === 'video' ? VIDEO_FORMATS : IMAGE_FORMATS;
  const budgetOptionsKb = item.kind === 'video' ? [150, 300, 600] : [40, 80, 150];

  return (
    <aside
      aria-label="Resize and compression inspector"
      className="w-full xl:w-[360px] xl:h-full xl:min-h-0 shrink-0 bg-white border-t xl:border-t-0 xl:border-l border-slate-200 flex flex-col"
    >
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200">
        {/* Section 1: Frame Sequence, Scroll Smoothness & Camera Rig */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Scroll Cinema &amp; Camera</h2>
            <button
              type="button"
              onClick={onResetItem}
              aria-label="Reset settings to defaults"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Scroll background playback mode"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'scroll-scrub', label: 'Scroll-Scrubbed' },
                { id: 'ambient-loop', label: 'Ambient Loop' },
              ] as { id: BackdropMotionMode; label: string }[]
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="radio"
                aria-checked={settings.backdropMotion === mode.id}
                onClick={() => onUpdateSettings({ backdropMotion: mode.id })}
                className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  settings.backdropMotion === mode.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Scroll Playback Engine & High-Density Frame Sequence */}
          <div className="space-y-3 pb-3 border-b border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Scroll Engine</span>
              <div
                role="radiogroup"
                aria-label="Scroll playback engine"
                className="inline-flex p-0.5 bg-slate-100 rounded-md gap-0.5"
              >
                {(
                  [
                    { id: 'frame-sequence', label: 'Frame Stack' },
                    { id: 'video-scrub', label: 'Video / CSS' },
                  ] as { id: ScrollEngineMode; label: string }[]
                ).map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.scrollEngine === eng.id}
                    onClick={() => onUpdateSettings({ scrollEngine: eng.id })}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      settings.scrollEngine === eng.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {eng.label}
                  </button>
                ))}
              </div>
            </div>

            {settings.scrollEngine === 'frame-sequence' && (
              <div className="space-y-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="sequence-frame-count-slider" className="text-xs text-slate-600">
                      Sequence Frames
                    </label>
                    <span
                      data-testid="sequence-frame-count-readout"
                      className="font-mono text-xs font-semibold tabular-nums text-blue-700"
                    >
                      {settings.sequenceFrameCount} frames
                    </span>
                  </div>
                  <input
                    id="sequence-frame-count-slider"
                    type="range"
                    min={24}
                    max={300}
                    step={12}
                    value={settings.sequenceFrameCount}
                    onChange={(e) =>
                      onUpdateSettings({ sequenceFrameCount: Number(e.target.value) })
                    }
                    className="hf-slider w-full"
                  />
                  <div className="mt-1.5 grid grid-cols-4 gap-1">
                    {SEQUENCE_FRAME_PRESETS.map((count) => {
                      const active = settings.sequenceFrameCount === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          onClick={() => onUpdateSettings({ sequenceFrameCount: count })}
                          aria-pressed={active}
                          className={`py-1 font-mono text-[11px] tabular-nums rounded border transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-blue-50 border-blue-600/40 text-blue-700 font-medium'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {count}f
                        </button>
                      );
                    })}
                  </div>
                  {(() => {
                    const est = estimateSequencePayloadBytes(
                      item.result?.variants[item.result.variants.length - 1]?.bytes ?? 36_000,
                      settings.sequenceFrameCount,
                      settings.quality
                    );
                    const framesPerScreen = Math.round(
                      settings.sequenceFrameCount / Math.max(1, settings.scrollRunwayVh / 100)
                    );
                    return (
                      <p className="mt-1.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        {framesPerScreen}f / screen · ~{formatBytes(est.perFrameBytes)}/f · ~
                        {formatBytes(est.totalBytes)}
                      </p>
                    );
                  })()}
                </div>

                {/* Scroll Inertia / Smoothness & Scroll Runway Length */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="scroll-damping-slider" className="text-xs text-slate-600">
                        Motion Smoothness
                      </label>
                      <span
                        data-testid="scroll-damping-readout"
                        className="font-mono text-[11px] tabular-nums text-slate-700"
                      >
                        {settings.scrollDamping}%
                      </span>
                    </div>
                    <input
                      id="scroll-damping-slider"
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={settings.scrollDamping}
                      onChange={(e) => onUpdateSettings({ scrollDamping: Number(e.target.value) })}
                      className="hf-slider w-full"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="scroll-runway-slider" className="text-xs text-slate-600">
                        Scroll Runway
                      </label>
                      <span className="font-mono text-[11px] tabular-nums text-slate-700">
                        {settings.scrollRunwayVh}vh
                      </span>
                    </div>
                    <input
                      id="scroll-runway-slider"
                      type="range"
                      min={150}
                      max={600}
                      step={10}
                      value={settings.scrollRunwayVh}
                      onChange={(e) => onUpdateSettings({ scrollRunwayVh: Number(e.target.value) })}
                      className="hf-slider w-full"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer pt-0.5">
                  <span>Sub-frame optical cross-blend (60fps)</span>
                  <input
                    type="checkbox"
                    checked={settings.frameBlending}
                    onChange={(e) => onUpdateSettings({ frameBlending: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Camera Choreography Preset */}
          <div>
            <label htmlFor="camera-preset-select" className="block text-xs text-slate-600 mb-1">
              Camera Move Preset
            </label>
            <select
              id="camera-preset-select"
              value={settings.cameraPreset}
              onChange={(e) => {
                const val = e.target.value as CameraPresetId;
                if (val === 'custom') {
                  onUpdateSettings({ cameraPreset: 'custom' });
                } else {
                  onUpdateSettings(getCameraPresetPatch(val));
                }
              }}
              className="w-full h-8 px-2.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {CAMERA_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">Custom Camera Rig</option>
            </select>
          </div>

          {/* Expanded Scroll Parallax Depth (0 - 100%) + Direction */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="parallax-strength-slider" className="text-xs font-medium text-slate-700">
                Scroll Parallax Depth
              </label>
              <span
                data-testid="parallax-depth-readout"
                className="font-mono text-xs font-semibold tabular-nums text-blue-700"
              >
                {settings.parallaxStrength}%
              </span>
            </div>
            <input
              id="parallax-strength-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={settings.parallaxStrength}
              onChange={(e) =>
                onUpdateSettings({
                  cameraPreset: 'custom',
                  parallaxStrength: Number(e.target.value),
                })
              }
              className="hf-slider w-full"
            />
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-slate-500">Parallax Travel</span>
              <div
                role="radiogroup"
                aria-label="Parallax scroll direction"
                className="inline-flex p-0.5 bg-slate-100 rounded-md gap-0.5"
              >
                {(
                  [
                    { id: 'down', label: 'Standard' },
                    { id: 'up', label: 'Inverted' },
                  ] as { id: ParallaxDirection; label: string }[]
                ).map((dir) => (
                  <button
                    key={dir.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.parallaxDirection === dir.id}
                    onClick={() =>
                      onUpdateSettings({ cameraPreset: 'custom', parallaxDirection: dir.id })
                    }
                    className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      settings.parallaxDirection === dir.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {dir.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Zoom Start / Zoom End (Push-In or Pull-Back) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="camera-zoom-start-slider" className="text-xs text-slate-600">
                  Zoom Start
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {settings.cameraZoomStart.toFixed(2)}×
                </span>
              </div>
              <input
                id="camera-zoom-start-slider"
                type="range"
                min={1}
                max={1.6}
                step={0.02}
                value={settings.cameraZoomStart}
                onChange={(e) =>
                  onUpdateSettings({
                    cameraPreset: 'custom',
                    cameraZoomStart: Number(e.target.value),
                  })
                }
                className="hf-slider w-full"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="camera-zoom-end-slider" className="text-xs text-slate-600">
                  Zoom End
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {settings.cameraZoomEnd.toFixed(2)}×
                </span>
              </div>
              <input
                id="camera-zoom-end-slider"
                type="range"
                min={1}
                max={1.6}
                step={0.02}
                value={settings.cameraZoomEnd}
                onChange={(e) =>
                  onUpdateSettings({
                    cameraPreset: 'custom',
                    cameraZoomEnd: Number(e.target.value),
                  })
                }
                className="hf-slider w-full"
              />
            </div>
          </div>

          {/* Horizontal Pan & Subtle Camera Tilt */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="camera-pan-x-slider" className="text-xs text-slate-600">
                  Horizontal Pan
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {settings.cameraPanX > 0 ? `+${settings.cameraPanX}%` : `${settings.cameraPanX}%`}
                </span>
              </div>
              <input
                id="camera-pan-x-slider"
                type="range"
                min={-25}
                max={25}
                step={1}
                value={settings.cameraPanX}
                onChange={(e) =>
                  onUpdateSettings({
                    cameraPreset: 'custom',
                    cameraPanX: Number(e.target.value),
                  })
                }
                className="hf-slider w-full"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="camera-tilt-slider" className="text-xs text-slate-600">
                  Camera Tilt
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {settings.cameraTiltDeg > 0
                    ? `+${settings.cameraTiltDeg.toFixed(1)}°`
                    : `${settings.cameraTiltDeg.toFixed(1)}°`}
                </span>
              </div>
              <input
                id="camera-tilt-slider"
                type="range"
                min={-6}
                max={6}
                step={0.5}
                value={settings.cameraTiltDeg}
                onChange={(e) =>
                  onUpdateSettings({
                    cameraPreset: 'custom',
                    cameraTiltDeg: Number(e.target.value),
                  })
                }
                className="hf-slider w-full"
              />
            </div>
          </div>

          {/* Motion Curve / Easing */}
          <div>
            <span className="block text-xs text-slate-600 mb-1.5">Motion Curve</span>
            <div
              role="radiogroup"
              aria-label="Camera motion easing curve"
              className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'linear', label: 'Linear' },
                  { id: 'ease-out', label: 'Ease Out' },
                  { id: 'ease-in-out', label: 'Smooth' },
                  { id: 'dramatic', label: 'Dramatic' },
                ] as { id: CameraEasing; label: string }[]
              ).map((curve) => (
                <button
                  key={curve.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.cameraEasing === curve.id}
                  onClick={() =>
                    onUpdateSettings({ cameraPreset: 'custom', cameraEasing: curve.id })
                  }
                  className={`py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.cameraEasing === curve.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {curve.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contrast Scrim */}
          <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
            <div>
              <label htmlFor="scrim-style-select" className="block text-xs text-slate-600 mb-1">
                Contrast Scrim
              </label>
              <select
                id="scrim-style-select"
                value={settings.scrimStyle}
                onChange={(e) => onUpdateSettings({ scrimStyle: e.target.value as ScrimStyle })}
                className="w-full h-8 px-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="dark-wash">Dark Wash</option>
                <option value="bottom-gradient">Bottom Gradient</option>
                <option value="vignette">Radial Vignette</option>
                <option value="none">None</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="scrim-opacity-slider" className="text-xs text-slate-600">
                  Scrim Depth
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {settings.scrimOpacity}%
                </span>
              </div>
              <input
                id="scrim-opacity-slider"
                type="range"
                min={0}
                max={85}
                value={settings.scrimOpacity}
                onChange={(e) => onUpdateSettings({ scrimOpacity: Number(e.target.value) })}
                className="hf-slider w-full mt-1.5"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Output Format & Compatibility */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Format &amp; Compatibility</h2>
            <span className="text-xs text-slate-500">
              {item.kind === 'video' ? 'Video Embed' : 'Image Embed'}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Output format"
            className={`grid gap-1 p-1 bg-slate-100 rounded-lg ${
              formats.length === 3 ? 'grid-cols-3' : 'grid-cols-4'
            }`}
          >
            {formats.map((fmt) => {
              const active = settings.format === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdateSettings({ format: fmt.id as OutputFormat })}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>

          {item.result?.formatFallbackNote && (
            <p className="text-xs text-amber-700 leading-snug">{item.result.formatFallbackNote}</p>
          )}

          <div className="space-y-2 pt-0.5">
            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
              <span>Cross-browser fallback chain</span>
              <input
                type="checkbox"
                checked={settings.fallbackChain}
                onChange={(e) => onUpdateSettings({ fallbackChain: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
              <span>Inline blur-up LQIP placeholder</span>
              <input
                type="checkbox"
                checked={settings.blurUpPlaceholder}
                onChange={(e) => onUpdateSettings({ blurUpPlaceholder: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </label>
          </div>
        </div>

        {/* Section 3: Resizing, Focal Framing & Breakpoints */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Resizing &amp; Focal Frame</h2>
            <button
              type="button"
              onClick={() => onUpdateSettings({ lockAspect: !settings.lockAspect })}
              aria-label={settings.lockAspect ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
              aria-pressed={settings.lockAspect}
              className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded px-1.5 py-0.5 ${
                settings.lockAspect ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {settings.lockAspect ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span>{settings.lockAspect ? 'Ratio Locked' : 'Free Ratio'}</span>
            </button>
          </div>

          <div>
            <label htmlFor="resize-preset-select" className="block text-xs text-slate-600 mb-1.5">
              Layout Preset
            </label>
            <select
              id="resize-preset-select"
              value={settings.presetId}
              onChange={(e) => handlePresetChange(e.target.value as ResizePresetId)}
              className="w-full h-9 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            >
              {RESIZE_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="resize-width-input" className="block text-xs text-slate-600 mb-1">
                Width (px)
              </label>
              <input
                id="resize-width-input"
                type="number"
                min={32}
                max={7680}
                value={widthDraft}
                onChange={(e) => handleWidthInput(e.target.value)}
                aria-invalid={Boolean(validation.widthError)}
                className={`w-full h-9 px-3 font-mono text-xs tabular-nums rounded-lg border focus:outline-none focus:ring-2 ${
                  validation.widthError
                    ? 'border-red-500 text-red-700 focus:ring-red-500/30'
                    : 'border-slate-200 text-slate-900 focus:ring-blue-600/30 focus:border-blue-600'
                }`}
              />
            </div>

            <div>
              <label htmlFor="resize-height-input" className="block text-xs text-slate-600 mb-1">
                Height (px)
              </label>
              <input
                id="resize-height-input"
                type="number"
                min={32}
                max={7680}
                value={heightDraft}
                onChange={(e) => handleHeightInput(e.target.value)}
                aria-invalid={Boolean(validation.heightError)}
                className={`w-full h-9 px-3 font-mono text-xs tabular-nums rounded-lg border focus:outline-none focus:ring-2 ${
                  validation.heightError
                    ? 'border-red-500 text-red-700 focus:ring-red-500/30'
                    : 'border-slate-200 text-slate-900 focus:ring-blue-600/30 focus:border-blue-600'
                }`}
              />
            </div>
          </div>

          {(validation.widthError || validation.heightError) && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              {validation.widthError || validation.heightError}
            </p>
          )}

          {/* Fit mode & 3x3 Focal Anchor Picker */}
          <div className="flex items-start justify-between gap-4 pt-1">
            <div className="flex-1 space-y-2">
              <span className="block text-xs text-slate-600">Crop &amp; Fit Mode</span>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['cover', 'contain', 'fill'] as FitMode[]).map((fitMode) => (
                  <button
                    key={fitMode}
                    type="button"
                    onClick={() => onUpdateSettings({ fit: fitMode })}
                    aria-pressed={settings.fit === fitMode}
                    className={`py-1.5 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                      settings.fit === fitMode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {fitMode}
                  </button>
                ))}
              </div>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                Focal Point: {settings.focalX}% / {settings.focalY}%
              </p>
            </div>

            <div className="shrink-0">
              <span className="block text-xs text-slate-600 mb-1.5 text-center">Focal Anchor</span>
              <div
                role="radiogroup"
                aria-label="Focal point anchor"
                className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {FOCAL_ANCHORS.map((anchor) => {
                  const active = settings.focalX === anchor.x && settings.focalY === anchor.y;
                  return (
                    <button
                      key={anchor.label}
                      type="button"
                      role="radio"
                      aria-label={`Focal point ${anchor.label}`}
                      aria-checked={active}
                      onClick={() => onUpdateSettings({ focalX: anchor.x, focalY: anchor.y })}
                      className={`w-5 h-5 rounded flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                        active ? 'bg-blue-600' : 'bg-white hover:bg-slate-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          active ? 'bg-white' : 'bg-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Responsive srcset breakpoints */}
          <div>
            <span className="block text-xs text-slate-600 mb-1.5">Responsive Breakpoints</span>
            <div className="grid grid-cols-4 gap-1.5">
              {AVAILABLE_BREAKPOINTS.map((bp) => {
                const active = settings.breakpoints.includes(bp);
                return (
                  <button
                    key={bp}
                    type="button"
                    onClick={() => toggleBreakpoint(bp)}
                    aria-pressed={active}
                    className={`py-1.5 font-mono text-xs tabular-nums rounded-md border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 border-blue-600/40 text-blue-700 font-medium'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {bp}w
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Section 4: Compression, Target Byte Budget & Accessibility */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <label htmlFor="compression-quality-slider" className="text-sm font-semibold text-slate-900">
              Compression Quality
            </label>
            <span
              data-testid="quality-readout"
              className="font-mono text-xs font-semibold tabular-nums text-blue-700"
            >
              {settings.quality}%
            </span>
          </div>

          <div>
            <input
              id="compression-quality-slider"
              type="range"
              min={10}
              max={100}
              step={1}
              value={settings.quality}
              onChange={(e) => onUpdateSettings({ quality: Number(e.target.value) })}
              className="hf-slider w-full"
            />
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span>Smallest (10%)</span>
              <span>Balanced (80%)</span>
              <span>Master (100%)</span>
            </div>
          </div>

          {/* One-Click Auto-Fit Byte Budget */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                <Target className="w-3.5 h-3.5 text-slate-400" />
                <span>Auto-Fit Target Size</span>
              </span>
              {isOptimizingBudget && (
                <span className="text-[11px] text-blue-600 font-mono">Solving...</span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {budgetOptionsKb.map((kb) => (
                <button
                  key={kb}
                  type="button"
                  disabled={isOptimizingBudget}
                  onClick={() => onOptimizeBudgetKb(kb)}
                  className="py-1.5 font-mono text-xs tabular-nums rounded-md border border-slate-200 bg-white text-slate-700 hover:border-blue-600/50 hover:text-blue-700 hover:bg-blue-50/50 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  ≤ {kb} KB
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-slate-600 mb-1.5">Optimization Profile</span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'fast-load', label: 'Fast Load' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'high-detail', label: 'High Detail' },
                ] as { id: OptimizationProfile; label: string }[]
              ).map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onUpdateSettings({ optimizationProfile: profile.id })}
                  aria-pressed={settings.optimizationProfile === profile.id}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.optimizationProfile === profile.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {profile.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs text-slate-600 mb-1.5">Browser Loading Priority</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'lazy', label: 'Lazy (Offscreen)' },
                  { id: 'eager', label: 'Eager (Hero LCP)' },
                ] as { id: LoadingStrategy; label: string }[]
              ).map((strat) => (
                <button
                  key={strat.id}
                  type="button"
                  onClick={() => onUpdateSettings({ loadingStrategy: strat.id })}
                  aria-pressed={settings.loadingStrategy === strat.id}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    settings.loadingStrategy === strat.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {strat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Alt text for accessibility & SEO */}
          <div>
            <label htmlFor="asset-alt-input" className="block text-xs text-slate-600 mb-1">
              Accessible Alt Description
            </label>
            <input
              id="asset-alt-input"
              type="text"
              value={item.altText}
              onChange={(e) => onUpdateAltText(e.target.value)}
              placeholder="Describe scene for screen readers..."
              className="w-full h-9 px-3 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Video playback embed toggles */}
          {item.kind === 'video' && (
            <div className="pt-2 space-y-2.5 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label htmlFor="video-fps-select" className="text-xs text-slate-700">
                  Target Frame Rate
                </label>
                <select
                  id="video-fps-select"
                  value={settings.videoFps}
                  onChange={(e) =>
                    onUpdateSettings({ videoFps: Number(e.target.value) as 24 | 30 | 60 })
                  }
                  className="h-8 px-2 font-mono text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </div>
              <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
                <span>Muted autoplay loop (mobile safe)</span>
                <input
                  type="checkbox"
                  checked={settings.videoAutoplay && settings.videoMuted && settings.videoLoop}
                  onChange={(e) =>
                    onUpdateSettings({
                      videoAutoplay: e.target.checked,
                      videoMuted: e.target.checked,
                      videoLoop: e.target.checked,
                    })
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Action footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-2 shrink-0">
        {totalItems > 1 && (
          <button
            type="button"
            onClick={handleApplyAllClick}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {appliedAllFeedback ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Applied to {totalItems} Assets</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" />
                <span>Apply Settings to All ({totalItems})</span>
              </>
            )}
          </button>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onDownloadOutput}
            disabled={!item.result || isExportingVideo}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {isExportingVideo ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              {isExportingVideo
                ? 'Recording...'
                : item.kind === 'video' && settings.format !== 'hyperframe-poster'
                ? settings.format === 'mp4'
                  ? 'Save Video'
                  : 'Save WebM'
                : 'Save File'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenEmbedBuilder}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Get Embed</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
