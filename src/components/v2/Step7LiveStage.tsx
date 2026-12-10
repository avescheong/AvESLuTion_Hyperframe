import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Columns2,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Pause,
  Play,
  Smartphone,
  Square,
  Video,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { LivingProject, NativeAspectKey } from '../../types/livingHyperframe';
import { ensureDualAspectSets } from '../../utils/livingCatalog';
import { formatBytes } from '../../utils/hyperframeMath';
import { recordLivingLoopVideo } from '../../utils/livingLoopVideoExporter';
import { LivingHyperframeRenderer } from '../../utils/livingRenderer';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import { computeKeyboardScrubProgress } from '../../utils/studioWorkspaceUtils';
import { VfxAudioSynth } from '../../utils/vfxAudioSynth';

interface Step7LiveStageProps {
  project: LivingProject;
  onUpdateProject?: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify?: (msg: string) => void;
}

export function Step7LiveStage({
  project,
  onUpdateProject: _onUpdateProject,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step7LiveStageProps) {
  const [aspectMode, setAspectMode] = useState<NativeAspectKey>(
    project.activeAspectSet || '16:9'
  );
  const [playbackMode, setPlaybackMode] = useState<'scrub' | 'breathe'>('scrub');
  const [slotOverlayMode, setSlotOverlayMode] = useState<'wordless' | 'website'>('wordless');
  const [progress, setProgress] = useState(0);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [wipePercent, setWipePercent] = useState(50);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [isCharging, setIsCharging] = useState(false);
  const [chargeDisplay, setChargeDisplay] = useState(0);
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [recordProgressPct, setRecordProgressPct] = useState(0);
  const recordAbortRef = useRef<AbortController | null>(null);

  const stageShellRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<LivingHyperframeRenderer | null>(null);
  const audioRef = useRef<VfxAudioSynth | null>(null);
  const chargeLevelRef = useRef(0);
  const isChargingRef = useRef(false);
  const draggingWipeRef = useRef(false);

  const aspectSets = useMemo(() => ensureDualAspectSets(project), [project]);
  const activeAspectSet = aspectSets[aspectMode];
  const hasNativeMobileFrames = aspectSets['9:16'].stages.some((s) => Boolean(s.imageSrc));
  const usingNativeSet = aspectMode === '16:9' || hasNativeMobileFrames;

  const activeStages = useMemo(() => {
    if (aspectMode === '9:16' && !hasNativeMobileFrames) {
      return aspectSets['16:9'].stages;
    }
    return activeAspectSet.stages;
  }, [activeAspectSet.stages, aspectMode, aspectSets, hasNativeMobileFrames]);

  const keyframeSources = useMemo(
    () => activeStages.map((s) => s.imageSrc || ''),
    [activeStages]
  );

  const stageMaxIdx = Math.max(1, activeStages.length - 1);
  const activeStageIdx = Math.min(stageMaxIdx, Math.round(progress * stageMaxIdx));
  const activeStage = activeStages[activeStageIdx] ?? activeStages[0];

  const hasActiveVfxPack = Boolean(
    project.fx.spriteEmitter?.enabled || project.fx.energyPack?.enabled
  );
  const tactile = {
    gravityChargeVortex:
      Boolean(project.tactile?.gravityChargeVortex) || hasActiveVfxPack,
    beforeAfterWipe: project.tactile?.beforeAfterWipe ?? true,
    webAudioSynth:
      Boolean(project.tactile?.webAudioSynth) || hasActiveVfxPack,
  };
  const showBeforeAfter = true;

  // Mount audio synth & WebGL/2D renderer once
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const synth = new VfxAudioSynth();
    audioRef.current = synth;

    const renderer = new LivingHyperframeRenderer(glCanvas, fxCanvas, {
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress,
      aspectSet: activeAspectSet,
      chargeLevel: 0,
      onShatterEvent: () => synth.triggerShatterBoom(0.85),
      onBoltEvent: () => synth.triggerBoltSnap(0.65),
    });
    rendererRef.current = renderer;

    // ResizeObserver guarantees instant crisp DPR re-measurement on aspect switch
    let ro: ResizeObserver | null = null;
    const shell = stageShellRef.current;
    if (typeof ResizeObserver !== 'undefined' && shell) {
      ro = new ResizeObserver(() => {
        renderer.resize();
      });
      ro.observe(shell);
    }

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      renderer.destroy();
      rendererRef.current = null;
      synth.destroy();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync aspectMode when switching to a different project while staying on Step 7
  useEffect(() => {
    setAspectMode(project.activeAspectSet || '16:9');
  }, [project.id, project.activeAspectSet]);

  // Instant aspect switch: synchronous reflow (void offsetWidth) + immediate resize, ZERO width transition
  useEffect(() => {
    const shell = stageShellRef.current;
    if (shell) {
      void shell.offsetWidth;
    }
    rendererRef.current?.resize();
  }, [aspectMode]);

  // Sync renderer config & audio energy
  useEffect(() => {
    rendererRef.current?.updateConfig({
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress,
      aspectSet: activeAspectSet,
      chargeLevel: chargeLevelRef.current,
      onShatterEvent: () => audioRef.current?.triggerShatterBoom(0.85),
      onBoltEvent: () => audioRef.current?.triggerBoltSnap(0.65),
    });
    audioRef.current?.updateEnergy(progress, chargeLevelRef.current);
  }, [activeAspectSet, keyframeSources, progress, project.fx, project.mask]);

  // Auto-breathe loop
  useEffect(() => {
    if (playbackMode !== 'breathe') return;
    let rafId = 0;
    const start = performance.now();
    const initialPhase = Math.asin(Math.max(-1, Math.min(1, progress * 2 - 1)));
    const tick = (now: number) => {
      const elapsed = (now - start) * 0.001;
      const next = 0.5 + 0.5 * Math.sin(elapsed * 0.42 + initialPhase);
      setProgress(next);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackMode]);

  const progressRef = useRef(progress);
  progressRef.current = progress;

  // Keyboard shortcuts on Live Stage: Space toggles Auto-Breathe, Arrows/Home/End scrub progress
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
          return;
        }
        e.preventDefault();
        setPlaybackMode((m) => (m === 'scrub' ? 'breathe' : 'scrub'));
        return;
      }

      const nextProgress = computeKeyboardScrubProgress(progressRef.current, e.key, e.shiftKey);
      if (nextProgress !== null) {
        e.preventDefault();
        setPlaybackMode('scrub');
        setProgress(nextProgress);
        const scroller = scrollContainerRef.current;
        if (scroller) {
          const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
          scroller.scrollTop = nextProgress * maxScroll;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Hold-to-Charge Kinetic Gravity Vortex rAF driver
  useEffect(() => {
    if (!isCharging) return;
    isChargingRef.current = true;
    let rafId = 0;
    let last = performance.now();
    let uiTick = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      const next = Math.min(1, chargeLevelRef.current + dt * 0.65);
      chargeLevelRef.current = next;
      rendererRef.current?.setChargeLevel(next);
      audioRef.current?.updateEnergy(progressRef.current, next);

      uiTick += dt;
      if (uiTick > 0.05 || next >= 1) {
        uiTick = 0;
        setChargeDisplay(Math.round(next * 100));
      }
      if (isChargingRef.current) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      isChargingRef.current = false;
      cancelAnimationFrame(rafId);
    };
  }, [isCharging]);

  const startCharge = () => {
    if (!tactile.gravityChargeVortex) return;
    setIsCharging(true);
  };

  const releaseCharge = () => {
    if (!isChargingRef.current && chargeLevelRef.current <= 0.02) return;
    const hadCharge = chargeLevelRef.current;
    isChargingRef.current = false;
    setIsCharging(false);
    chargeLevelRef.current = 0;
    setChargeDisplay(0);
    rendererRef.current?.setChargeLevel(0);
    if (hadCharge > 0.18) {
      rendererRef.current?.triggerSupernovaWave();
      audioRef.current?.triggerSupernovaWave();
    }
    audioRef.current?.updateEnergy(progressRef.current, 0);
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    const ok = audioRef.current?.setEnabled(next) ?? false;
    setSoundEnabled(ok);
    if (ok) {
      audioRef.current?.updateEnergy(progress, chargeLevelRef.current);
      audioRef.current?.triggerBoltSnap(0.5);
    }
  };

  const handleStageJump = (idx: number) => {
    const target = idx / stageMaxIdx;
    setPlaybackMode('scrub');
    setProgress(target);
    const scroller = scrollContainerRef.current;
    if (scroller) {
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
      scroller.scrollTop = target * maxScroll;
    }
  };

  const updateWipeFromClientX = (clientX: number) => {
    const shell = stageShellRef.current;
    if (!shell) return;
    const rect = shell.getBoundingClientRect();
    const pct = Math.max(5, Math.min(95, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    setWipePercent(pct);
  };

  useEffect(() => {
    return () => {
      recordAbortRef.current?.abort();
    };
  }, []);

  const handleRecordLoopClip = async () => {
    if (isRecordingClip) {
      recordAbortRef.current?.abort();
      return;
    }
    const controller = new AbortController();
    recordAbortRef.current = controller;
    setIsRecordingClip(true);
    setRecordProgressPct(2);
    try {
      const result = await recordLivingLoopVideo(project, {
        aspect: aspectMode,
        durationSec: 6,
        fps: 24,
        signal: controller.signal,
        onProgress: (pct) => setRecordProgressPct(pct),
      });
      triggerFileDownload(result.filename, result.blob);
      onNotify?.(
        `Recorded ${result.durationSec}s ${aspectMode} loop video (${formatBytes(result.blob.size)}): ${result.filename}`
      );
    } catch (err) {
      if (controller.signal.aborted) {
        onNotify?.('Loop video recording cancelled.');
      } else {
        onNotify?.(err instanceof Error ? err.message : 'Unable to record loop video.');
      }
    } finally {
      recordAbortRef.current = null;
      setIsRecordingClip(false);
      setRecordProgressPct(0);
    }
  };

  const emitterX = (activeAspectSet.emitter?.x ?? 0.5) * 100;
  const emitterY = (activeAspectSet.emitter?.y ?? 0.45) * 100;
  const primaryColor = project.fx.energyPack?.primaryColor || '#7af0ff';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
      {/* Header & Stage Controls */}
      <div className="space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Step 7 of 8 · Tactile Dual-Aspect Live Stage &amp; Drop-In Audition
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {project.title}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrevStep}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={onNextStep}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
            >
              <span>Run 8. QA &amp; Export</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Instant 16:9 | 9:16 Native Aspect Switcher */}
          <div
            role="group"
            aria-label="Preview aspect ratio"
            className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => setAspectMode('16:9')}
              aria-pressed={aspectMode === '16:9'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                aspectMode === '16:9'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>16:9 Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setAspectMode('9:16')}
              aria-pressed={aspectMode === '9:16'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                aspectMode === '9:16'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>9:16 Mobile</span>
            </button>
          </div>

          {/* Scroll-Scrub vs Auto-Breathe */}
          <button
            type="button"
            onClick={() =>
              setPlaybackMode((m) => (m === 'scrub' ? 'breathe' : 'scrub'))
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {playbackMode === 'breathe' ? (
              <>
                <Pause className="w-3.5 h-3.5 text-blue-600" />
                <span>Auto-Breathe</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-blue-600" />
                <span>Scroll-Scrub</span>
              </>
            )}
          </button>

          {/* Before/After VFX Wipe Curtain */}
          {showBeforeAfter && (
            <button
              type="button"
              onClick={() => setCompareEnabled((v) => !v)}
              aria-pressed={compareEnabled}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                compareEnabled
                  ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>{compareEnabled ? 'Wipe Active' : 'Before / After'}</span>
            </button>
          )}

          {/* Hold-to-Charge Gravity Vortex */}
          {tactile.gravityChargeVortex && (
            <button
              type="button"
              onPointerDown={startCharge}
              onPointerUp={releaseCharge}
              onPointerLeave={releaseCharge}
              onPointerCancel={releaseCharge}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 select-none ${
                isCharging
                  ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{isCharging ? `Charging ${chargeDisplay}%` : 'Hold Charge'}</span>
            </button>
          )}

          {/* Zero-Asset Web Audio Synth (Muted by Default) */}
          {tactile.webAudioSynth && (
            <button
              type="button"
              onClick={handleToggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute VFX audio synth' : 'Unmute VFX audio synth'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
              }`}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Audio On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>Audio Muted</span>
                </>
              )}
            </button>
          )}

          {/* Wordless Clean Mode vs Sample Website Overlay */}
          <button
            type="button"
            onClick={() =>
              setSlotOverlayMode((m) => (m === 'wordless' ? 'website' : 'wordless'))
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {slotOverlayMode === 'wordless' ? (
              <>
                <Eye className="w-3.5 h-3.5 text-emerald-600" />
                <span>Site Overlay</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                <span>Wordless</span>
              </>
            )}
          </button>

          {/* 1-Click Shareable 6s Loop Video Recorder */}
          <button
            type="button"
            onClick={handleRecordLoopClip}
            data-testid="step7-record-loop-btn"
            title={
              isRecordingClip
                ? 'Click to cancel video recording'
                : `Record a smooth 6-second 0% → 100% → 0% ${aspectMode} loop video for client sharing`
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
              isRecordingClip
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                : 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
            }`}
          >
            {isRecordingClip ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Recording {recordProgressPct}%</span>
                <Square className="w-2.5 h-2.5 fill-current ml-0.5" />
              </>
            ) : (
              <>
                <Video className="w-3.5 h-3.5" />
                <span>Record 6s Loop Video</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Full-Bleed Sticky Scroll Audition Stage — ZERO CSS width transitions, native 1.00x crisp scale */}
      <div className="flex justify-center">
        <div
          ref={stageShellRef}
          data-aspect={aspectMode}
          onPointerMove={(e) => {
            if (draggingWipeRef.current) {
              updateWipeFromClientX(e.clientX);
            }
          }}
          onPointerUp={() => {
            draggingWipeRef.current = false;
            releaseCharge();
          }}
          onPointerLeave={() => {
            draggingWipeRef.current = false;
            releaseCharge();
          }}
          onPointerCancel={() => {
            draggingWipeRef.current = false;
            releaseCharge();
          }}
          className={`relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden shadow-lg ${
            aspectMode === '9:16' ? 'w-[360px] h-[640px]' : 'w-full h-[560px]'
          }`}
        >
          {/* Top-Center Unobtrusive Stage Pill Bar */}
          <nav
            aria-label="Live stage chapters"
            className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 max-w-[calc(100%-1.5rem)] overflow-x-auto no-scrollbar px-2 py-1 rounded-full bg-slate-950/75 border border-white/25 shadow-md"
          >
            {activeStages.map((st, idx) => {
              const isSelected = idx === activeStageIdx;
              return (
                <button
                  key={`${st.stageId}-${idx}`}
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => handleStageJump(idx)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${
                    isSelected
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-white/85 hover:text-white hover:bg-white/15'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </nav>

          {/* Aspect Source Tag */}
          <div className="absolute bottom-3 left-3 z-20 px-2 py-0.5 rounded bg-slate-950/70 border border-white/15 text-[10px] font-mono text-white/85 pointer-events-none">
            {aspectMode} · {usingNativeSet ? 'Native Plates (1.00x)' : 'Smart-Cropped 16:9 Fallback'}
          </div>

          {/* Scrollable Sticky Runway Simulator */}
          <div
            ref={scrollContainerRef}
            onScroll={(e) => {
              if (playbackMode !== 'scrub') return;
              const el = e.currentTarget;
              const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
              setProgress(Math.max(0, Math.min(1, el.scrollTop / maxScroll)));
            }}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
              rendererRef.current?.setPointerNormalized(nx);
            }}
            onPointerDown={(e) => {
              if (compareEnabled) return;
              if (e.button === 0 && tactile.gravityChargeVortex) {
                startCharge();
              }
            }}
            className="w-full h-full overflow-y-auto relative"
          >
            <div style={{ height: `${project.scrollRunwayVh}%` }} className="relative w-full">
              <div
                className="sticky top-0 left-0 w-full overflow-hidden"
                style={{ height: aspectMode === '9:16' ? '640px' : '560px' }}
              >
                <canvas
                  ref={glCanvasRef}
                  data-testid="live-stage-gl-canvas"
                  className="absolute inset-0 w-full h-full block"
                />
                <canvas
                  ref={fxCanvasRef}
                  data-testid="live-stage-fx-canvas"
                  style={
                    compareEnabled
                      ? { clipPath: `inset(0 0 0 ${wipePercent}%)` }
                      : undefined
                  }
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                />

                {/* Radial Gravity Vortex Charge Ring Overlay */}
                {isCharging && (
                  <div
                    className="absolute inset-0 z-20 pointer-events-none"
                    aria-hidden="true"
                  >
                    <svg
                      className="absolute -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${emitterX}%`, top: `${emitterY}%` }}
                      width="136"
                      height="136"
                      viewBox="0 0 136 136"
                    >
                      <circle
                        cx="68"
                        cy="68"
                        r="54"
                        fill="none"
                        stroke="rgba(255,255,255,0.22)"
                        strokeWidth="4"
                      />
                      <circle
                        cx="68"
                        cy="68"
                        r="54"
                        fill="none"
                        stroke={primaryColor}
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={339.3}
                        strokeDashoffset={339.3 * (1 - chargeDisplay / 100)}
                        transform="rotate(-90 68 68)"
                      />
                    </svg>
                  </div>
                )}

                {/* Draggable Before/After VFX Wipe Curtain */}
                {compareEnabled && (
                  <div
                    className="absolute inset-y-0 z-25"
                    style={{ left: `${wipePercent}%` }}
                  >
                    <div className="absolute inset-y-0 -left-px w-0.5 bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)] pointer-events-none" />
                    <button
                      type="button"
                      aria-label="Drag before and after VFX comparison divider"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        draggingWipeRef.current = true;
                        updateWipeFromClientX(e.clientX);
                      }}
                      onPointerMove={(e) => {
                        if (draggingWipeRef.current) {
                          e.stopPropagation();
                          updateWipeFromClientX(e.clientX);
                        }
                      }}
                      onPointerUp={(e) => {
                        draggingWipeRef.current = false;
                        e.currentTarget.releasePointerCapture?.(e.pointerId);
                      }}
                      onPointerCancel={() => {
                        draggingWipeRef.current = false;
                      }}
                      className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/90 border-2 border-cyan-300 text-cyan-200 flex items-center justify-center shadow-lg cursor-ew-resize"
                    >
                      <Columns2 className="w-4 h-4" />
                    </button>
                    <span className="absolute top-14 -left-24 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono text-white/90 whitespace-nowrap pointer-events-none">
                      RAW BASE
                    </span>
                    <span className="absolute top-14 left-3 px-2 py-0.5 rounded bg-cyan-950/85 border border-cyan-400/40 text-[10px] font-mono text-cyan-200 whitespace-nowrap pointer-events-none">
                      LIVE VFX
                    </span>
                  </div>
                )}

                {/* Drop-In Slot (#hero-slot): Wordless Clean vs Sample Website Overlay */}
                {slotOverlayMode === 'website' && (
                  <div className="absolute inset-0 z-10 flex flex-col justify-between p-5 sm:p-7 pointer-events-none">
                    <div className="mt-12 mx-auto w-full max-w-3xl rounded-xl bg-slate-950/45 backdrop-blur-md border border-white/20 px-4 py-2.5 flex items-center justify-between text-white">
                      <span className="font-display text-sm font-bold tracking-tight">
                        HyperFrame Studio
                      </span>
                      <div className="hidden sm:flex items-center gap-5 text-xs text-white/90">
                        <span>Overview</span>
                        <span>Showcase</span>
                        <span>Deploy</span>
                      </div>
                      <span className="px-3 py-1 rounded-md bg-white text-slate-950 text-xs font-semibold">
                        Launch
                      </span>
                    </div>

                    <div className="my-auto pb-16 text-center max-w-xl mx-auto px-5 py-4 rounded-2xl bg-slate-950/28 backdrop-blur-[2px]">
                      <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-white/95 drop-shadow">
                        {activeStage?.label} · {Math.round(progress * 100)}% Scroll Chapter
                      </p>
                      <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-2 drop-shadow-[0_2px_14px_rgba(0,0,0,0.55)]">
                        {project.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-white/95 mt-2.5 max-w-md mx-auto drop-shadow-[0_1px_8px_rgba(0,0,0,0.6)]">
                        Verify headline legibility inside your safe-zone copy pocket while real locked-camera lighting and 2.5D VFX stay alive behind it.
                      </p>
                    </div>

                    <div />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Precision Scrub Bar */}
      <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeStage?.label || 'Stage 1'}
            </span>
            <span>·</span>
            <span>{Math.round(progress * 100)}%</span>
            <span>·</span>
            <span>Scroll Length: {project.scrollRunwayVh}vh</span>
          </div>
          <input
            type="range"
            aria-label="Live stage manual scroll scrubber"
            min={0}
            max={1}
            step={0.005}
            value={progress}
            onChange={(e) => {
              setPlaybackMode('scrub');
              const val = Number(e.target.value);
              setProgress(val);
              const scroller = scrollContainerRef.current;
              if (scroller) {
                const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
                scroller.scrollTop = val * maxScroll;
              }
            }}
            className="flex-1 hf-slider"
          />
          <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
            {tactile.gravityChargeVortex
              ? 'Hold stage to charge vortex · Release for shatter wave'
              : `Display: ${slotOverlayMode === 'wordless' ? 'Clean Mode' : 'Site Overlay'}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                Space
              </kbd>{' '}
              Play / Pause Auto-Breathe
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                ←
              </kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                →
              </kbd>{' '}
              Scrub (Shift for fine)
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                Ctrl+S
              </kbd>{' '}
              Quick Backup
            </span>
          </div>
          <span className="font-mono text-[10px]">
            {playbackMode === 'breathe' ? 'Auto-Breathe Active' : 'Manual Scrub'}
          </span>
        </div>
      </div>
    </div>
  );
}
