import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Pause, Play, Smartphone } from 'lucide-react';
import type { MediaItem, ViewportPreset } from '../types/hyperframe';
import {
  buildScrimCss,
  calculateScrollBackdropState,
  formatDuration,
  formatObjectPosition,
} from '../utils/hyperframeMath';

interface ScrollBackdropStageProps {
  item: MediaItem;
  compressedSrc: string;
}

export function ScrollBackdropStage({ item, compressedSrc }: ScrollBackdropStageProps) {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [ambientTimeSec, setAmbientTimeSec] = useState(0);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const duration = item.durationSec || 12.4;
  const isScrollScrub = item.settings.backdropMotion === 'scroll-scrub';

  // Reset scroll when switching assets
  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = 0;
    }
    setScrollProgress(0);
    setIsAutoScrolling(false);
  }, [item.id]);

  // Ambient loop timer for synthetic video or photo ambient drift
  useEffect(() => {
    if (isScrollScrub) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setAmbientTimeSec((prev) => (prev + dt) % duration);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isScrollScrub, duration]);

  // Sync real uploaded video element playback or scroll-scrubbed timestamp
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || item.kind !== 'video' || item.isSyntheticVideo) return;
    if (isScrollScrub) {
      vid.pause();
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        vid.currentTime = scrollProgress * vid.duration;
      }
    } else {
      vid.play().catch(() => {});
    }
  }, [isScrollScrub, scrollProgress, item.kind, item.isSyntheticVideo]);

  // Smooth auto-scroll tour so users can watch the background movie react hands-free
  useEffect(() => {
    if (!isAutoScrolling) return;
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let rafId = 0;
    const step = () => {
      const maxScroll = Math.max(1, scroller.scrollHeight - scroller.clientHeight);
      if (scroller.scrollTop >= maxScroll - 2) {
        scroller.scrollTop = 0;
      } else {
        scroller.scrollTop += 2.2;
      }
      setScrollProgress(Math.max(0, Math.min(1, scroller.scrollTop / maxScroll)));
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoScrolling]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    setScrollProgress(Math.max(0, Math.min(1, el.scrollTop / maxScroll)));
  };

  const backdropState = calculateScrollBackdropState(
    scrollProgress,
    {
      parallaxStrength: item.settings.parallaxStrength,
      parallaxDirection: item.settings.parallaxDirection,
      cameraZoomStart: item.settings.cameraZoomStart,
      cameraZoomEnd: item.settings.cameraZoomEnd,
      cameraPanX: item.settings.cameraPanX,
      cameraTiltDeg: item.settings.cameraTiltDeg,
      cameraEasing: item.settings.cameraEasing,
    },
    item.settings.backdropMotion,
    duration
  );

  // Subtle ambient drift when in ambient-loop mode
  const ambientDriftX = !isScrollScrub
    ? Math.sin((ambientTimeSec / duration) * Math.PI * 2) * 2.2
    : 0;
  const ambientScaleBoost = !isScrollScrub
    ? Math.sin((ambientTimeSec / duration) * Math.PI) * 0.035
    : 0;

  const combinedScale = Number((backdropState.scale + ambientScaleBoost).toFixed(4));
  const combinedTx = Number((backdropState.translateXPercent + ambientDriftX).toFixed(2));
  const combinedTy = backdropState.translateYPercent;
  const combinedRotate = backdropState.rotateDeg;
  const cameraTransform = `translate3d(${combinedTx}%, ${combinedTy}%, 0) scale(${combinedScale}) rotate(${combinedRotate}deg)`;
  const scrimCss = buildScrimCss(item.settings.scrimStyle, item.settings.scrimOpacity);
  const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);

  const handleScrubSlider = (pct: number) => {
    const normalized = Math.max(0, Math.min(1, pct / 100));
    setIsAutoScrolling(false);
    setScrollProgress(normalized);
    if (scrollerRef.current) {
      const maxScroll = Math.max(1, scrollerRef.current.scrollHeight - scrollerRef.current.clientHeight);
      scrollerRef.current.scrollTop = Math.round(normalized * maxScroll);
    }
  };

  return (
    <div data-testid="scroll-backdrop-stage" className="w-full max-w-4xl mx-auto space-y-2.5">
      {/* Compact Interactive Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-medium text-slate-900 whitespace-nowrap">
            {isScrollScrub ? 'Scroll-Scrubbed' : 'Ambient Loop'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span
            data-testid="backdrop-scroll-readout"
            className="font-mono tabular-nums text-slate-600 whitespace-nowrap"
          >
            Scroll {Math.round(scrollProgress * 100)}%
            {item.kind === 'video'
              ? ` · ${formatDuration(isScrollScrub ? backdropState.videoTimeSec : ambientTimeSec)} / ${formatDuration(duration)}`
              : ''}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5">
            <button
              type="button"
              onClick={() => setViewport('desktop')}
              aria-label="Desktop backdrop preview"
              aria-pressed={viewport === 'desktop'}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors ${
                viewport === 'desktop'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setViewport('mobile')}
              aria-label="Mobile backdrop preview"
              aria-pressed={viewport === 'mobile'}
              className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors ${
                viewport === 'mobile'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mobile</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsAutoScrolling((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              isAutoScrolling
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {isAutoScrolling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isAutoScrolling ? 'Pause Scroll' : 'Auto-Scroll'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Simulated Website Viewport */}
      <div className="flex justify-center">
        <div
          style={{ width: viewport === 'mobile' ? '375px' : '100%', maxWidth: '100%' }}
          className="rounded-xl overflow-hidden border border-slate-200 bg-[#080C16] transition-all duration-200"
        >
          {/* Minimal browser chrome bar */}
          <div className="px-4 py-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 text-[11px] font-mono text-slate-400">
            <span className="truncate">https://aveslution.com/launch-story</span>
            <span className="whitespace-nowrap shrink-0">Scroll inside frame ↓</span>
          </div>

            {/* Scrollable container with sticky full-bleed Hyperframe background */}
          <div
            ref={scrollerRef}
            data-testid="backdrop-scroll-container"
            onScroll={handleScroll}
            onWheel={() => {
              if (isAutoScrolling) setIsAutoScrolling(false);
            }}
            className="relative h-[410px] overflow-y-auto scroll-smooth"
          >
            {/* Sticky cinematic background layer */}
            <div className="sticky top-0 h-[410px] w-full overflow-hidden z-0">
              {item.kind === 'video' && !item.isSyntheticVideo ? (
                <video
                  ref={videoRef}
                  src={item.sourceUrl}
                  poster={compressedSrc}
                  muted
                  loop={!isScrollScrub}
                  playsInline
                  style={{
                    objectFit: 'cover',
                    objectPosition: objectPos,
                    transform: cameraTransform,
                  }}
                  className="w-full h-full block transition-transform duration-75 will-change-transform"
                />
              ) : (
                <img
                  src={compressedSrc}
                  alt={item.altText}
                  referrerPolicy="no-referrer"
                  style={{
                    objectFit: 'cover',
                    objectPosition: objectPos,
                    transform: cameraTransform,
                  }}
                  className="w-full h-full block transition-transform duration-75 will-change-transform"
                />
              )}

              {/* Configurable contrast scrim for foreground typography legibility */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none transition-all duration-150"
                style={{ background: scrimCss }}
              />

              {/* Subtle scroll progress bar at bottom edge of sticky viewport */}
              <div className="absolute bottom-0 inset-x-0 h-0.5 bg-white/15">
                <div
                  className="h-full bg-white/85"
                  style={{ width: `${Math.round(scrollProgress * 100)}%` }}
                />
              </div>
            </div>

            {/* Foreground website chapters scrolling seamlessly over the sticky movie/photo */}
            <div className="relative z-10 -mt-[410px] text-white">
              <div className="min-h-[380px] px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl">
                <p className="text-xs font-mono text-white/75 mb-2">
                  01 · AvESLuTion Hyperframe Backdrop
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance">
                  Your media plays smoothly behind every scroll chapter.
                </h3>
                <p className="mt-3 text-sm text-white/85 leading-relaxed">
                  Scroll down inside this preview to feel how foreground copy glides cleanly over
                  your compressed Hyperframe without jank or layout shift.
                </p>
              </div>

              <div className="min-h-[360px] px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl">
                <p className="text-xs font-mono text-white/75 mb-2">
                  02 · Parallax Depth ({item.settings.parallaxStrength}% · {item.settings.parallaxDirection === 'up' ? 'Inverted' : 'Standard'})
                </p>
                <h4 className="font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight">
                  Tune camera glide, zoom travel, pan, and tilt in real time.
                </h4>
                <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                  Adjust scroll parallax depth, start/end zoom, horizontal pan, tilt, and easing in
                  the inspector on the right to dial in exact cinema movement.
                </p>
              </div>

              <div className="min-h-[340px] px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl">
                <p className="text-xs font-mono text-white/75 mb-2">
                  03 · Cross-Platform Ready
                </p>
                <h4 className="font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight">
                  Export sticky HTML5, React, or Web Component code.
                </h4>
                <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                  Includes automatic prefers-reduced-motion fallback, edge-safe overscan math,
                  muted playsinline video compatibility, and instant blur-up loading.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Direct scroll timeline scrubber + live camera axis telemetry */}
      <div className="flex flex-wrap items-center gap-3 px-1">
        <label
          htmlFor="backdrop-scroll-scrubber"
          className="text-xs text-slate-500 whitespace-nowrap"
        >
          Scroll Position
        </label>
        <input
          id="backdrop-scroll-scrubber"
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(scrollProgress * 100)}
          onChange={(e) => handleScrubSlider(Number(e.target.value))}
          className="hf-slider flex-1 min-w-[140px]"
        />
        <span
          data-testid="camera-telemetry-readout"
          className="font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap"
        >
          {combinedScale.toFixed(2)}× · Y {combinedTy >= 0 ? '+' : ''}
          {combinedTy.toFixed(1)}%
          {Math.abs(combinedTx) >= 0.1 ? ` · X ${combinedTx >= 0 ? '+' : ''}${combinedTx.toFixed(1)}%` : ''}
          {Math.abs(combinedRotate) >= 0.05
            ? ` · ${combinedRotate >= 0 ? '+' : ''}${combinedRotate.toFixed(1)}°`
            : ''}
        </span>
      </div>
    </div>
  );
}
