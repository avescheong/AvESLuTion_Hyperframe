import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cloud,
  Feather,
  Leaf,
  Monitor,
  MousePointer2,
  Smartphone,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import type {
  AmbientFxSettings,
  FallingElementKind,
  LivingProject,
  NativeAspectKey,
} from '../../types/livingHyperframe';
import { LivingHyperframeRenderer } from '../../utils/livingRenderer';
import {
  FX_MOOD_PRESETS,
  createDefaultEnergyVfxPack,
  createDefaultSpriteEmitter,
  ensureDualAspectSets,
  type FxMoodPreset,
} from '../../utils/livingCatalog';
import { generateProceduralRockSprites } from '../../utils/spriteCutout';
import { Step6VfxControls } from './Step6VfxControls';

interface Step6AmbientFxProps {
  project: LivingProject;
  onUpdateFx: (patch: Partial<AmbientFxSettings>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify?: (msg: string) => void;
}

const FALLING_KINDS: { id: FallingElementKind; label: string }[] = [
  { id: 'leaves', label: 'Leaves' },
  { id: 'petals', label: 'Petals' },
  { id: 'snow', label: 'Snow' },
  { id: 'embers', label: 'Embers' },
];

export function Step6AmbientFx({
  project,
  onUpdateFx,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step6AmbientFxProps) {
  const [previewProgress, setPreviewProgress] = useState(0.67);
  const [activeMoodId, setActiveMoodId] = useState<string | null>(null);
  const [fxTab, setFxTab] = useState<'nature' | 'sprites' | 'energy'>(() =>
    project.fx.energyPack?.enabled || project.progressionMode !== 'lighting-only'
      ? 'energy'
      : 'nature'
  );

  const [previewAspect, setPreviewAspect] = useState<NativeAspectKey>('16:9');
  const dualSets = useMemo(() => ensureDualAspectSets(project), [project]);
  const activeAspectSet = dualSets[previewAspect];
  const hasNative9x16 = dualSets['9:16'].stages.some((s) => Boolean(s.imageSrc));

  useEffect(() => {
    setPreviewAspect('16:9');
    setActiveMoodId(null);
    setFxTab(
      project.fx.energyPack?.enabled || project.progressionMode !== 'lighting-only'
        ? 'energy'
        : 'nature'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const handleApplyMoodPreset = (preset: FxMoodPreset) => {
    const existingSprites = project.fx.spriteEmitter?.sprites ?? [];
    onUpdateFx({
      windBase: preset.fx.windBase,
      windGustStrength: preset.fx.windGustStrength,
      clouds: { ...preset.fx.clouds },
      birds: { ...preset.fx.birds },
      falling: { ...preset.fx.falling },
      glints: { ...preset.fx.glints },
      godRays: { ...preset.fx.godRays },
      cursorParallax: { ...preset.fx.cursorParallax },
      spriteEmitter: {
        ...createDefaultSpriteEmitter(false),
        sprites: existingSprites,
      },
      energyPack: createDefaultEnergyVfxPack(false),
    });
    setActiveMoodId(preset.id);
    setFxTab('nature');
    onNotify?.(`Applied "${preset.label}" atmosphere mood preset.`);
  };

  const handleApplyScifiVfxPreset = () => {
    const existingSprites = project.fx.spriteEmitter?.sprites ?? [];
    const sprites =
      existingSprites.length > 0 ? existingSprites : generateProceduralRockSprites();
    onUpdateFx({
      clouds: { ...project.fx.clouds, enabled: false },
      birds: { ...project.fx.birds, enabled: false },
      falling: { ...project.fx.falling, enabled: false },
      glints: { ...project.fx.glints, enabled: false },
      godRays: { ...project.fx.godRays, enabled: false },
      spriteEmitter: {
        ...createDefaultSpriteEmitter(true),
        sprites,
      },
      energyPack: createDefaultEnergyVfxPack(true),
    });
    setActiveMoodId('scifi-rune-portal');
    setFxTab('energy');
    onNotify?.('Activated Sci-Fi Rune Portal VFX Pack + Shattering Volcanic Rock Sprites.');
  };

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<LivingHyperframeRenderer | null>(null);

  const keyframeSources = useMemo(() => {
    const stages =
      previewAspect === '9:16' && !hasNative9x16
        ? dualSets['16:9'].stages
        : activeAspectSet.stages;
    return stages.map((s) => s.imageSrc || '');
  }, [activeAspectSet.stages, dualSets, hasNative9x16, previewAspect]);

  // Mount WebGL + 2D FX renderer once
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const renderer = new LivingHyperframeRenderer(glCanvas, fxCanvas, {
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress: previewProgress,
      aspectSet: activeAspectSet,
    });
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      renderer.destroy();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const wrap = stageWrapRef.current;
    if (wrap) void wrap.offsetWidth;
    rendererRef.current?.resize();
  }, [previewAspect]);

  useEffect(() => {
    rendererRef.current?.updateConfig({
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress: previewProgress,
      aspectSet: activeAspectSet,
    });
  }, [activeAspectSet, keyframeSources, previewProgress, project.fx, project.mask]);

  const stageCount = Math.max(1, project.stages.length - 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 6 of 8 · 60 FPS Living Atmosphere &amp; Unified Wind Studio
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Choreograph Aerial FX &amp; Unified Wind
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            All 6 procedural 60 FPS atmosphere layers lock to a single organic wind gust wave shared with your WebGL foliage shader.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <span>Audition 7. Live Stage</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 1-Click Atmosphere Mood Presets */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
            1-Click Atmosphere Mood Presets
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Instant starting mixes across all 6 aerial layers &amp; unified wind
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {FX_MOOD_PRESETS.map((preset) => {
            const isSelected = activeMoodId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyMoodPreset(preset)}
                className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700 text-slate-800 dark:text-slate-200'
                }`}
              >
                <div className="text-xs font-semibold truncate">{preset.label}</div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {preset.hint}
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleApplyScifiVfxPreset}
            className={`text-left px-3 py-2 rounded-lg border transition-colors ${
              activeMoodId === 'scifi-rune-portal'
                ? 'border-cyan-500 bg-cyan-50/70 dark:bg-cyan-950/40 text-slate-900 dark:text-white'
                : 'border-cyan-200 dark:border-cyan-900/60 bg-cyan-50/40 dark:bg-cyan-950/20 hover:border-cyan-400 text-slate-800 dark:text-slate-200'
            }`}
          >
            <div className="text-xs font-semibold truncate">Sci-Fi Rune Portal</div>
            <div className="text-[10px] text-cyan-700 dark:text-cyan-300 truncate mt-0.5">
              Plasma bolts + rock shatter
            </div>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live WebGL + 2D FX Stage */}
        <section className="xl:col-span-7 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Step 6 preview aspect"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewAspect === '16:9'}
                onClick={() => setPreviewAspect('16:9')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                  previewAspect === '16:9'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>16:9 Desktop</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewAspect === '9:16'}
                onClick={() => setPreviewAspect('9:16')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                  previewAspect === '9:16'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>9:16 Mobile</span>
              </button>
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {previewAspect} · Scroll {Math.round(previewProgress * 100)}%
            </span>
          </div>

          <div className="rounded-lg bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center overflow-hidden">
            <div
              ref={stageWrapRef}
              onPointerMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
                rendererRef.current?.setPointerNormalized(nx);
              }}
              className={`relative overflow-hidden bg-[#0a1324] ${
                previewAspect === '9:16' ? 'aspect-[9/16] h-[480px] w-auto' : 'aspect-video w-full'
              }`}
            >
              <canvas
                ref={glCanvasRef}
                data-testid="fx-webgl-canvas"
                className="absolute inset-0 w-full h-full block"
              />
              <canvas
                ref={fxCanvasRef}
                data-testid="fx-overlay-canvas"
                className="absolute inset-0 w-full h-full block pointer-events-none"
              />
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-slate-950/70 backdrop-blur-sm text-[11px] font-mono text-white tabular-nums">
                Scroll {Math.round(previewProgress * 100)}% · Live WebGL + 60 FPS FX
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {project.stages.map((st, idx) => {
                  const pct = idx / stageCount;
                  const active = Math.abs(previewProgress - pct) < 0.08;
                  return (
                    <button
                      key={`${st.stageId}-${idx}`}
                      type="button"
                      onClick={() => setPreviewProgress(pct)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                        active
                          ? 'bg-slate-900 dark:bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Move cursor across frame to test parallax
              </span>
            </div>

            <input
              type="range"
              aria-label="Preview scroll progress"
              min={0}
              max={1}
              step={0.01}
              value={previewProgress}
              onChange={(e) => setPreviewProgress(Number(e.target.value))}
              className="w-full hf-slider"
            />
          </div>

          {/* Unified Wind Gust Engine Formula Strip */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="wind-base-slider" className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Wind className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Unified Wind Base</span>
                </label>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {project.fx.windBase.toFixed(2)}
                </span>
              </div>
              <input
                id="wind-base-slider"
                type="range"
                min={0.2}
                max={1.2}
                step={0.05}
                value={project.fx.windBase}
                onChange={(e) => onUpdateFx({ windBase: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="wind-gust-slider" className="font-semibold text-slate-900 dark:text-white">
                  Gust Modulation Strength
                </label>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {Math.round(project.fx.windGustStrength * 100)}%
                </span>
              </div>
              <input
                id="wind-gust-slider"
                type="range"
                min={0}
                max={2}
                step={0.1}
                value={project.fx.windGustStrength}
                onChange={(e) => onUpdateFx({ windGustStrength: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>
          </div>
        </section>

        {/* Right: Modular FX Panel Switcher (Nature / Sprite Shatter / Energy VFX) */}
        <aside className="xl:col-span-5 space-y-3">
          <div
            role="tablist"
            aria-label="FX engine packs"
            className="grid grid-cols-3 gap-1 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-1.5"
          >
            {(
              [
                ['nature', 'Nature (6)'],
                ['sprites', 'Sprite Shatter'],
                ['energy', 'Energy VFX (7)'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={fxTab === tabId}
                onClick={() => setFxTab(tabId)}
                className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
                  fxTab === tabId
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {fxTab !== 'nature' ? (
            <Step6VfxControls
              fx={project.fx}
              panel={fxTab}
              onUpdateFx={onUpdateFx}
              onNotify={onNotify}
            />
          ) : (
            <>
              {/* 1. Clouds */}
              <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  1. Moving Painterly Clouds
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.clouds.enabled}
                  onChange={(e) =>
                    onUpdateFx({ clouds: { ...project.fx.clouds, enabled: e.target.checked } })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Density</span>
                  <span className="font-mono tabular-nums">{project.fx.clouds.density}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Cloud density"
                  min={0}
                  max={100}
                  value={project.fx.clouds.density}
                  onChange={(e) =>
                    onUpdateFx({ clouds: { ...project.fx.clouds, density: Number(e.target.value) } })
                  }
                  className="w-full hf-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Drift Speed</span>
                  <span className="font-mono tabular-nums">{project.fx.clouds.speed.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  aria-label="Cloud speed"
                  min={0.2}
                  max={2.4}
                  step={0.1}
                  value={project.fx.clouds.speed}
                  onChange={(e) =>
                    onUpdateFx({ clouds: { ...project.fx.clouds, speed: Number(e.target.value) } })
                  }
                  className="w-full hf-slider"
                />
              </div>
            </div>
          </div>

          {/* 2. Birds */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Feather className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  2. Soaring Wildlife (2-Depth Birds)
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.birds.enabled}
                  onChange={(e) =>
                    onUpdateFx({ birds: { ...project.fx.birds, enabled: e.target.checked } })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Flock Size</span>
                  <span className="font-mono tabular-nums">{project.fx.birds.density}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Bird flock density"
                  min={0}
                  max={100}
                  value={project.fx.birds.density}
                  onChange={(e) =>
                    onUpdateFx({ birds: { ...project.fx.birds, density: Number(e.target.value) } })
                  }
                  className="w-full hf-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Flight Speed</span>
                  <span className="font-mono tabular-nums">{project.fx.birds.speed.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  aria-label="Bird flight speed"
                  min={0.3}
                  max={2.2}
                  step={0.1}
                  value={project.fx.birds.speed}
                  onChange={(e) =>
                    onUpdateFx({ birds: { ...project.fx.birds, speed: Number(e.target.value) } })
                  }
                  className="w-full hf-slider"
                />
              </div>
            </div>
          </div>

          {/* 3. Falling Elements */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Leaf className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  3. Falling Elements (Shaded Bezier)
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.falling.enabled}
                  onChange={(e) =>
                    onUpdateFx({ falling: { ...project.fx.falling, enabled: e.target.checked } })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {FALLING_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() =>
                    onUpdateFx({ falling: { ...project.fx.falling, kind: k.id } })
                  }
                  className={`py-1 rounded text-[11px] font-medium border transition-colors ${
                    project.fx.falling.kind === k.id
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Density</span>
                  <span className="font-mono tabular-nums">{project.fx.falling.density}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Falling elements density"
                  min={0}
                  max={100}
                  value={project.fx.falling.density}
                  onChange={(e) =>
                    onUpdateFx({
                      falling: { ...project.fx.falling, density: Number(e.target.value) },
                    })
                  }
                  className="w-full hf-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Fall Speed</span>
                  <span className="font-mono tabular-nums">{project.fx.falling.speed.toFixed(1)}×</span>
                </div>
                <input
                  type="range"
                  aria-label="Falling elements speed"
                  min={0.3}
                  max={2.4}
                  step={0.1}
                  value={project.fx.falling.speed}
                  onChange={(e) =>
                    onUpdateFx({
                      falling: { ...project.fx.falling, speed: Number(e.target.value) },
                    })
                  }
                  className="w-full hf-slider"
                />
              </div>
            </div>
          </div>

          {/* 4. Open-Water Specular Glints */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  4. Open-Water Specular Glints
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.glints.enabled}
                  onChange={(e) =>
                    onUpdateFx({ glints: { ...project.fx.glints, enabled: e.target.checked } })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-500 w-16">Sparkle</span>
              <input
                type="range"
                aria-label="Water glint density"
                min={0}
                max={100}
                value={project.fx.glints.density}
                onChange={(e) =>
                  onUpdateFx({ glints: { ...project.fx.glints, density: Number(e.target.value) } })
                }
                className="flex-1 hf-slider"
              />
              <span className="font-mono text-[11px] tabular-nums w-9 text-right text-slate-700 dark:text-slate-300">
                {project.fx.glints.density}%
              </span>
            </div>
          </div>

          {/* 5. Volumetric God-Rays & Sun Motes */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sun className="w-4 h-4 text-amber-500" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  5. Volumetric God-Rays &amp; Sun Motes
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.godRays.enabled}
                  onChange={(e) =>
                    onUpdateFx({ godRays: { ...project.fx.godRays, enabled: e.target.checked } })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Intensity</span>
                  <span className="font-mono tabular-nums">{project.fx.godRays.density}%</span>
                </div>
                <input
                  type="range"
                  aria-label="God-ray intensity"
                  min={0}
                  max={100}
                  value={project.fx.godRays.density}
                  onChange={(e) =>
                    onUpdateFx({
                      godRays: { ...project.fx.godRays, density: Number(e.target.value) },
                    })
                  }
                  className="w-full hf-slider"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                  <span>Peak Scroll</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(project.fx.godRays.stagePeak * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="God-ray peak scroll stage"
                  min={0}
                  max={1}
                  step={0.02}
                  value={project.fx.godRays.stagePeak}
                  onChange={(e) =>
                    onUpdateFx({
                      godRays: { ...project.fx.godRays, stagePeak: Number(e.target.value) },
                    })
                  }
                  className="w-full hf-slider"
                />
              </div>
            </div>
          </div>

          {/* 6. Tactile Cursor Micro-Parallax */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MousePointer2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  6. Tactile Cursor Micro-Parallax
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={project.fx.cursorParallax.enabled}
                  onChange={(e) =>
                    onUpdateFx({
                      cursorParallax: {
                        ...project.fx.cursorParallax,
                        enabled: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-600 dark:text-slate-300">Active</span>
              </label>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-500 w-16">Depth</span>
              <input
                type="range"
                aria-label="Cursor micro-parallax strength"
                min={0}
                max={2}
                step={0.1}
                value={project.fx.cursorParallax.strength}
                onChange={(e) =>
                  onUpdateFx({
                    cursorParallax: {
                      ...project.fx.cursorParallax,
                      strength: Number(e.target.value),
                    },
                  })
                }
                className="flex-1 hf-slider"
              />
              <span className="font-mono text-[11px] tabular-nums w-9 text-right text-slate-700 dark:text-slate-300">
                {project.fx.cursorParallax.strength.toFixed(1)}×
              </span>
            </div>
          </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
