import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Pause, Play, Smartphone } from 'lucide-react';
import type { MediaItem, ViewportPreset } from '../types/hyperframe';
import {
  buildScrimCss,
  calculateScrollBackdropState,
  calculateSequenceFrameState,
  formatDuration,
  formatObjectPosition,
  stepSmoothedProgress,
} from '../utils/hyperframeMath';

interface ScrollBackdropStageProps {
  item: MediaItem;
  compressedSrc: string;
}

export function ScrollBackdropStage({ item, compressedSrc }: ScrollBackdropStageProps) {
  const [targetProgress, setTargetProgress] = useState(0);
  const [smoothProgress, setSmoothProgress] = useState(0);
  const [isAutoScrolling, setIsAutoScrolling] = useState(false);
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [ambientTimeSec, setAmbientTimeSec] = useState(0);
  const [extractedFrames, setExtractedFrames] = useState<HTMLCanvasElement[]>([]);
  const [isExtractingFrames, setIsExtractingFrames] = useState(false);
  const [canvasReadyTick, setCanvasReadyTick] = useState(0);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const targetProgressRef = useRef(0);
  const smoothProgressRef = useRef(0);

  const duration = item.durationSec || 12.4;
  const isScrollScrub = item.settings.backdropMotion === 'scroll-scrub';
  const isFrameSequence = item.settings.scrollEngine === 'frame-sequence';

  // Reset scroll when switching assets
  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = 0;
    }
    targetProgressRef.current = 0;
    smoothProgressRef.current = 0;
    setTargetProgress(0);
    setSmoothProgress(0);
    setIsAutoScrolling(false);
  }, [item.id]);

  // Decode current image source for GPU canvas frame rendering
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        loadedImageRef.current = img;
        setCanvasReadyTick((t) => t + 1);
      }
    };
    img.src = compressedSrc;
    if (img.complete && img.naturalWidth > 0) {
      loadedImageRef.current = img;
      setCanvasReadyTick((t) => t + 1);
    }
    return () => {
      cancelled = true;
    };
  }, [compressedSrc]);

  // Keep canvas resolution crisp when viewport switches between Desktop and Mobile or resizes
  useEffect(() => {
    if (!isFrameSequence) return;
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setCanvasReadyTick((t) => t + 1);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [isFrameSequence]);

  // Extract a real decoded frame bank from uploaded user videos so scrolling scrubs frames smoothly at 60fps
  useEffect(() => {
    if (!isFrameSequence || item.kind !== 'video' || item.isSyntheticVideo || !item.sourceUrl) {
      setExtractedFrames([]);
      setIsExtractingFrames(false);
      return;
    }

    let cancelled = false;
    setIsExtractingFrames(true);

    async function extractRealVideoFrames() {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = item.sourceUrl;

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => resolve(), 5000);
        video.onloadeddata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onloadedmetadata = () => {
          if (video.readyState >= 2) {
            window.clearTimeout(timer);
            resolve();
          }
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('Video decode failed'));
        };
      });

      const seekSafely = async (time: number) => {
        if (Math.abs(video.currentTime - time) < 0.002 && video.readyState >= 2) return;
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            video.removeEventListener('seeked', finish);
            resolve();
          };
          const timer = window.setTimeout(finish, 900);
          video.addEventListener('seeked', finish, { once: true });
          try {
            video.currentTime = time;
          } catch {
            finish();
          }
        });
      };

      if (!Number.isFinite(video.duration) || video.duration <= 0.05) {
        await seekSafely(1e6);
        await seekSafely(0.001);
      }

      const vidDur = Math.max(0.5, Number.isFinite(video.duration) ? video.duration : item.durationSec || 8);
      // Sample up to 48 high-res preview keyframes in browser memory (exported bundle uses full sequenceFrameCount)
      const sampleCount = Math.min(48, Math.max(12, item.settings.sequenceFrameCount));
      const frameW = Math.min(720, video.videoWidth || 720);
      const frameH = Math.max(
        180,
        Math.round((frameW * (video.videoHeight || 405)) / Math.max(1, video.videoWidth || 720))
      );
      const bank: HTMLCanvasElement[] = [];

      for (let i = 0; i < sampleCount; i++) {
        if (cancelled) break;
        const maxSeek = Math.max(0.05, vidDur - 0.05);
        const seekTime = i === 0 ? Math.min(0.02, maxSeek) : (i / Math.max(1, sampleCount - 1)) * maxSeek;
        await seekSafely(seekTime);

        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = frameW;
        frameCanvas.height = frameH;
        const fctx = frameCanvas.getContext('2d');
        if (fctx) {
          fctx.drawImage(video, 0, 0, frameW, frameH);
          bank.push(frameCanvas);
        }
      }

      video.removeAttribute('src');
      video.load();
      if (!cancelled) {
        setExtractedFrames(bank);
        setIsExtractingFrames(false);
      }
    }

    extractRealVideoFrames().catch(() => {
      if (!cancelled) {
        setExtractedFrames([]);
        setIsExtractingFrames(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isFrameSequence, item.id, item.kind, item.isSyntheticVideo, item.sourceUrl, item.settings.sequenceFrameCount]);

  // Smooth inertia / lerp damping loop (60fps movie glide toward scroll target)
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dtMs = now - last;
      last = now;
      const target = targetProgressRef.current;
      const current = smoothProgressRef.current;
      const next = stepSmoothedProgress(
        current,
        target,
        isFrameSequence ? item.settings.scrollDamping : 0,
        dtMs
      );
      if (Math.abs(next - current) > 0.00005) {
        smoothProgressRef.current = next;
        setSmoothProgress(next);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isFrameSequence, item.settings.scrollDamping]);

  // Ambient loop timer when in ambient-loop mode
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

  // Sync native <video> element when in video-scrub engine mode
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || isFrameSequence || item.kind !== 'video' || item.isSyntheticVideo) return;
    if (isScrollScrub) {
      vid.pause();
      if (Number.isFinite(vid.duration) && vid.duration > 0) {
        vid.currentTime = smoothProgress * vid.duration;
      }
    } else {
      vid.play().catch(() => {});
    }
  }, [isFrameSequence, isScrollScrub, smoothProgress, item.kind, item.isSyntheticVideo]);

  // Smooth hands-free Auto-Scroll tour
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
        scroller.scrollTop += 2.0;
      }
      const next = Math.max(0, Math.min(1, scroller.scrollTop / maxScroll));
      targetProgressRef.current = next;
      setTargetProgress(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoScrolling]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const next = Math.max(0, Math.min(1, el.scrollTop / maxScroll));
    targetProgressRef.current = next;
    setTargetProgress(next);
  };

  const activeProgress = isScrollScrub ? smoothProgress : (ambientTimeSec / duration) % 1;

  const backdropState = calculateScrollBackdropState(
    activeProgress,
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

  const frameState = calculateSequenceFrameState(
    activeProgress,
    item.settings.sequenceFrameCount,
    item.settings.frameBlending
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

  // Render GPU-accelerated <canvas> frame sequence with optional optical sub-frame cross-blending
  useEffect(() => {
    if (!isFrameSequence) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = canvas.clientWidth || 720;
    const cssH = canvas.clientHeight || 410;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawCoverFrame = (
      source: CanvasImageSource,
      srcW: number,
      srcH: number,
      alpha: number,
      extraScale = 1,
      extraShiftX = 0
    ) => {
      if (srcW <= 0 || srcH <= 0) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(
        targetW / 2 + ((combinedTx + extraShiftX) / 100) * targetW,
        targetH / 2 + (combinedTy / 100) * targetH
      );
      ctx.rotate((combinedRotate * Math.PI) / 180);
      ctx.scale(combinedScale * extraScale * 1.01, combinedScale * extraScale * 1.01);

      const srcRatio = srcW / srcH;
      const dstRatio = targetW / targetH;
      const fx = item.settings.focalX / 100;
      const fy = item.settings.focalY / 100;
      let cropW = srcW;
      let cropH = srcH;
      let sx = 0;
      let sy = 0;
      if (srcRatio > dstRatio) {
        cropW = srcH * dstRatio;
        sx = (srcW - cropW) * fx;
      } else {
        cropH = srcW / dstRatio;
        sy = (srcH - cropH) * fy;
      }
      ctx.drawImage(source, sx, sy, cropW, cropH, -targetW / 2, -targetH / 2, targetW, targetH);
      ctx.restore();
    };

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (extractedFrames.length >= 2) {
      const bankState = calculateSequenceFrameState(
        activeProgress,
        extractedFrames.length,
        item.settings.frameBlending
      );
      const frameA = extractedFrames[bankState.frameIndex];
      const frameB = extractedFrames[bankState.nextFrameIndex];
      drawCoverFrame(frameA, frameA.width, frameA.height, 1);
      if (item.settings.frameBlending && bankState.blendAlpha > 0.01 && frameB !== frameA) {
        drawCoverFrame(frameB, frameB.width, frameB.height, bankState.blendAlpha);
      }
      return;
    }

    const img = loadedImageRef.current;
    if (img && img.naturalWidth > 0) {
      // Smooth continuous frame-quantized progression for demo video / photo frame stacks
      const quantizedProgress = item.settings.frameBlending
        ? activeProgress
        : frameState.frameIndex / Math.max(1, frameState.totalFrames - 1);
      const microGlideX = item.isSyntheticVideo ? Math.sin(quantizedProgress * Math.PI * 2) * 1.8 : 0;
      const microZoom = item.isSyntheticVideo ? 1 + Math.sin(quantizedProgress * Math.PI) * 0.03 : 1;
      drawCoverFrame(img, img.naturalWidth, img.naturalHeight, 1, microZoom, microGlideX);

      // Subtle atmospheric light progression across the frame stack for cinematic depth feel
      if (item.isSyntheticVideo) {
        const sunShift = (quantizedProgress - 0.5) * 0.14;
        const grad = ctx.createLinearGradient(0, 0, targetW, targetH);
        grad.addColorStop(0, `rgba(96, 165, 250, ${Math.max(0, 0.06 - sunShift).toFixed(3)})`);
        grad.addColorStop(1, `rgba(251, 146, 60, ${Math.max(0, 0.06 + sunShift).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, targetW, targetH);
      }
    }
  }, [
    isFrameSequence,
    activeProgress,
    extractedFrames,
    combinedScale,
    combinedTx,
    combinedTy,
    combinedRotate,
    frameState.frameIndex,
    frameState.totalFrames,
    item.settings.focalX,
    item.settings.focalY,
    item.settings.frameBlending,
    item.isSyntheticVideo,
    viewport,
    compressedSrc,
    canvasReadyTick,
  ]);

  const handleScrubSlider = (pct: number) => {
    const normalized = Math.max(0, Math.min(1, pct / 100));
    setIsAutoScrolling(false);
    targetProgressRef.current = normalized;
    setTargetProgress(normalized);
    if (scrollerRef.current) {
      const maxScroll = Math.max(1, scrollerRef.current.scrollHeight - scrollerRef.current.clientHeight);
      scrollerRef.current.scrollTop = Math.round(normalized * maxScroll);
    }
  };

  // Scale scrollable chapter runway inside the 410px simulated viewport to match scrollRunwayVh
  const stagePx = 410;
  const totalRunwayPx = Math.round((item.settings.scrollRunwayVh / 100) * stagePx);
  const chapterMinPx = Math.max(240, Math.round(totalRunwayPx / 3));
  const frameDigits = String(frameState.totalFrames).length;
  const paddedFrameNum = String(frameState.frameNumber).padStart(frameDigits, '0');

  return (
    <div data-testid="scroll-backdrop-stage" className="w-full max-w-4xl mx-auto space-y-2.5">
      {/* Compact Single-Row Interactive Controls */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-medium text-slate-900 whitespace-nowrap">
            {isFrameSequence ? 'Frame Sequence' : isScrollScrub ? 'Scroll-Scrubbed' : 'Ambient Loop'}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span
            data-testid="backdrop-scroll-readout"
            className="font-mono tabular-nums text-slate-600 whitespace-nowrap"
          >
            {isFrameSequence
              ? `Frame ${paddedFrameNum} / ${frameState.totalFrames}`
              : `Scroll ${Math.round(activeProgress * 100)}%`}
            {item.kind === 'video' && !isFrameSequence
              ? ` · ${formatDuration(isScrollScrub ? backdropState.videoTimeSec : ambientTimeSec)} / ${formatDuration(duration)}`
              : ` · ${Math.round(activeProgress * 100)}%`}
            {isExtractingFrames ? ' · Decoding...' : ''}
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
            className="relative h-[410px] overflow-y-auto"
          >
            {/* Sticky cinematic background layer */}
            <div className="sticky top-0 h-[410px] w-full overflow-hidden z-0">
              {isFrameSequence ? (
                <canvas
                  ref={canvasRef}
                  aria-label={`Scroll-driven ${item.settings.sequenceFrameCount}-frame Hyperframe canvas preview of ${item.name}`}
                  className="w-full h-full block"
                />
              ) : item.kind === 'video' && !item.isSyntheticVideo ? (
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
                  style={{ width: `${Math.round(activeProgress * 100)}%` }}
                />
              </div>
            </div>

            {/* Foreground website chapters scrolling seamlessly over the sticky movie/photo */}
            <div className="relative z-10 -mt-[410px] text-white">
              <div
                style={{ minHeight: `${chapterMinPx}px` }}
                className="px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl"
              >
                <p className="text-xs font-mono text-white/75 mb-2">
                  01 · AvESLuTion Hyperframe ({item.settings.sequenceFrameCount} Frames ·{' '}
                  {item.settings.scrollDamping}% Inertia)
                </p>
                <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-balance">
                  Silky frame-by-frame cinema playing behind every scroll.
                </h3>
                <p className="mt-3 text-sm text-white/85 leading-relaxed">
                  Scroll inside this viewport or drag the scrubber below to feel inertia-damped
                  canvas frame playback with zero keyframe stutter.
                </p>
              </div>

              <div
                style={{ minHeight: `${chapterMinPx}px` }}
                className="px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl"
              >
                <p className="text-xs font-mono text-white/75 mb-2">
                  02 · Parallax Depth ({item.settings.parallaxStrength}% ·{' '}
                  {item.settings.parallaxDirection === 'up' ? 'Inverted' : 'Standard'})
                </p>
                <h4 className="font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight">
                  Tune frame density, smoothness, zoom, pan, and tilt live.
                </h4>
                <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                  Adjust sequence frames (24–300), motion smoothness, runway height ({item.settings.scrollRunwayVh}vh),
                  and optical cross-frame blending directly from the right inspector.
                </p>
              </div>

              <div
                style={{ minHeight: `${chapterMinPx}px` }}
                className="px-7 sm:px-10 py-10 flex flex-col justify-center max-w-xl"
              >
                <p className="text-xs font-mono text-white/75 mb-2">03 · Cross-Platform Ready</p>
                <h4 className="font-display text-xl sm:text-2xl font-bold tracking-tight leading-tight">
                  Export Canvas Frame-Stack HTML5, React, or Web Component.
                </h4>
                <p className="mt-2.5 text-sm text-white/85 leading-relaxed">
                  Includes progressive frame preloading, lerp scroll damping, optical sub-frame
                  blending, edge-safe overscan math, and automatic prefers-reduced-motion fallback.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Direct scroll timeline scrubber + live camera & frame telemetry */}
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
          value={Math.round(targetProgress * 100)}
          onChange={(e) => handleScrubSlider(Number(e.target.value))}
          className="hf-slider flex-1 min-w-[140px]"
        />
        <span
          data-testid="camera-telemetry-readout"
          className="font-mono text-[11px] tabular-nums text-slate-600 whitespace-nowrap"
        >
          {combinedScale.toFixed(2)}× · Y {combinedTy >= 0 ? '+' : ''}
          {combinedTy.toFixed(1)}%
          {Math.abs(combinedTx) >= 0.1
            ? ` · X ${combinedTx >= 0 ? '+' : ''}${combinedTx.toFixed(1)}%`
            : ''}
          {Math.abs(combinedRotate) >= 0.05
            ? ` · ${combinedRotate >= 0 ? '+' : ''}${combinedRotate.toFixed(1)}°`
            : ''}
        </span>
      </div>
    </div>
  );
}
