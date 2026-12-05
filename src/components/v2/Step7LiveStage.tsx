import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Monitor,
  Pause,
  Play,
  Smartphone,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import { LivingHyperframeRenderer } from '../../utils/livingRenderer';

interface Step7LiveStageProps {
  project: LivingProject;
  onPrevStep: () => void;
  onNextStep: () => void;
}

export function Step7LiveStage({
  project,
  onPrevStep,
  onNextStep,
}: Step7LiveStageProps) {
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [playbackMode, setPlaybackMode] = useState<'scrub' | 'breathe'>('scrub');
  const [slotOverlayMode, setSlotOverlayMode] = useState<'wordless' | 'website'>('wordless');
  const [progress, setProgress] = useState(0);

  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<LivingHyperframeRenderer | null>(null);

  const keyframeSources = useMemo(
    () => project.stages.map((s) => s.imageSrc || ''),
    [project.stages]
  );

  const stageMaxIdx = Math.max(1, project.stages.length - 1);
  const activeStageIdx = Math.min(stageMaxIdx, Math.round(progress * stageMaxIdx));
  const activeStage = project.stages[activeStageIdx] ?? project.stages[0];

  // Mount renderer once
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const renderer = new LivingHyperframeRenderer(glCanvas, fxCanvas, {
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress,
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

  // Re-measure canvas when viewport mode changes
  useEffect(() => {
    const id = requestAnimationFrame(() => rendererRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [viewportMode]);

  // Sync renderer config
  useEffect(() => {
    rendererRef.current?.updateConfig({
      keyframeSources,
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: project.fx,
      progress,
    });
  }, [keyframeSources, progress, project.fx, project.mask]);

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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
      {/* Header & Stage Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 7 of 8 · Interactive Live Stage &amp; Drop-In Slot Audition
          </p>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
            {project.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop / Mobile Toggle */}
          <div
            role="group"
            aria-label="Preview viewport"
            className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => setViewportMode('desktop')}
              aria-pressed={viewportMode === 'desktop'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                viewportMode === 'desktop'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop 16:9</span>
            </button>
            <button
              type="button"
              onClick={() => setViewportMode('mobile')}
              aria-pressed={viewportMode === 'mobile'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                viewportMode === 'mobile'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile 9:16</span>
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
                <span>Auto-Breathe On</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-blue-600" />
                <span>Scroll-Scrub</span>
              </>
            )}
          </button>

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
                <span>Sample Website Overlay</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                <span>Wordless Clean Mode</span>
              </>
            )}
          </button>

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

      {/* Full-Bleed Sticky Scroll Audition Stage */}
      <div className="flex justify-center">
        <div
          className={`relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden shadow-lg transition-all duration-300 ${
            viewportMode === 'mobile'
              ? 'w-[360px] h-[640px]'
              : 'w-full h-[560px]'
          }`}
        >
          {/* Top-Center Unobtrusive Stage Pill Bar (pinned inside frame, zero clipping) */}
          <nav
            aria-label="Live stage chapters"
            className="absolute top-3.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/75 border border-white/25 shadow-md"
          >
            {project.stages.map((st, idx) => {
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
            className="w-full h-full overflow-y-auto relative"
          >
            <div style={{ height: `${project.scrollRunwayVh}%` }} className="relative w-full">
              <div
                className="sticky top-0 left-0 w-full overflow-hidden"
                style={{ height: viewportMode === 'mobile' ? '640px' : '560px' }}
              >
                <canvas
                  ref={glCanvasRef}
                  data-testid="live-stage-gl-canvas"
                  className="absolute inset-0 w-full h-full block"
                />
                <canvas
                  ref={fxCanvasRef}
                  data-testid="live-stage-fx-canvas"
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                />

                {/* Drop-In Slot (#hero-slot): Wordless Clean vs Sample Website Overlay */}
                {slotOverlayMode === 'website' && (
                  <div className="absolute inset-0 z-10 flex flex-col justify-between p-5 sm:p-7 pointer-events-none">
                    {/* Frosted Glass Website Navbar */}
                    <div className="mt-12 mx-auto w-full max-w-3xl rounded-xl bg-slate-950/45 backdrop-blur-md border border-white/20 px-4 py-2.5 flex items-center justify-between text-white">
                      <span className="font-display text-sm font-bold tracking-tight">
                        Sanctuary Atelier
                      </span>
                      <div className="hidden sm:flex items-center gap-5 text-xs text-white/90">
                        <span>Retreats</span>
                        <span>Architecture</span>
                        <span>Journal</span>
                      </div>
                      <span className="px-3 py-1 rounded-md bg-white text-slate-950 text-xs font-semibold">
                        Reserve
                      </span>
                    </div>

                    {/* Editorial Copy inside Safe-Zone Upper-Center Sky Pocket */}
                    <div className="my-auto pb-16 text-center max-w-xl mx-auto px-5 py-4 rounded-2xl bg-slate-950/28 backdrop-blur-[2px]">
                      <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-white/95 drop-shadow">
                        {activeStage?.label} · {Math.round(progress * 100)}% Scroll Chapter
                      </p>
                      <h2 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight mt-2 drop-shadow-[0_2px_14px_rgba(0,0,0,0.55)]">
                        Still Water, Living Light
                      </h2>
                      <p className="text-xs sm:text-sm text-white/95 mt-2.5 max-w-md mx-auto drop-shadow-[0_1px_8px_rgba(0,0,0,0.6)]">
                        Verify headline legibility inside the locked sky copy pocket while real painted water, grasses, and canopy breathe below.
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
      <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
          <span className="font-semibold text-slate-900 dark:text-white">
            {activeStage?.label || 'Stage 1'}
          </span>
          <span>·</span>
          <span>{Math.round(progress * 100)}%</span>
          <span>·</span>
          <span>{project.scrollRunwayVh}vh sticky</span>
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
          Slot: {slotOverlayMode === 'wordless' ? 'Wordless (#hero-slot empty)' : 'Sample Website Overlay'}
        </span>
      </div>
    </div>
  );
}
