import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Columns2,
  Film,
  Gauge,
  Monitor,
  Pause,
  Play,
  Smartphone,
  Tablet,
  Upload,
  ZoomIn,
} from 'lucide-react';
import type {
  MediaItem,
  NetworkProfile,
  PreviewMode,
  ResponsiveContext,
  ViewportPreset,
} from '../types/hyperframe';
import {
  computeSavings,
  estimateLoadTimeMs,
  formatBytes,
  formatDuration,
  formatObjectPosition,
} from '../utils/hyperframeMath';
import { NetworkRaceStage } from './NetworkRaceStage';
import { ScrollBackdropStage } from './ScrollBackdropStage';

interface PreviewStageProps {
  item: MediaItem | undefined;
  isEncoding: boolean;
  onCapturePosterTime: (timeSec: number) => void;
  onTriggerUpload: () => void;
  onLoadSamples: () => void;
}

const VIEWPORT_WIDTHS: Record<ViewportPreset, string> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '375px',
};

export function PreviewStage({
  item,
  isEncoding,
  onCapturePosterTime,
  onTriggerUpload,
  onLoadSamples,
}: PreviewStageProps) {
  const [previewMode, setPreviewMode] = useState<PreviewMode>('backdrop');
  const [splitPercent, setSplitPercent] = useState(50);
  const [zoomLevel, setZoomLevel] = useState<1 | 1.5 | 2>(1);
  const [viewportPreset, setViewportPreset] = useState<ViewportPreset>('desktop');
  const [responsiveContext, setResponsiveContext] = useState<ResponsiveContext>('hero');
  const [networkProfile, setNetworkProfile] = useState<NetworkProfile>('4g');
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  // Video playback & synthetic motion scrub state
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [posterCapturedNote, setPosterCapturedNote] = useState(false);

  const compareContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const secondaryVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setCurrentTimeSec(item?.settings.posterTimeSec ?? 0);
    setIsPlayingVideo(false);
    setZoomLevel(1);
  }, [item?.id]);

  useEffect(() => {
    setIsPlayingVideo(false);
  }, [previewMode, responsiveContext]);

  // Animate synthetic demo video timeline when playing
  useEffect(() => {
    if (!item?.isSyntheticVideo || !isPlayingVideo) return;
    const duration = item.durationSec || 12.4;
    let frameId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dt;
        return next >= duration ? 0 : next;
      });
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [item?.isSyntheticVideo, item?.durationSec, isPlayingVideo]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = compareContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(4, Math.min(96, Math.round(pct))));
  };

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMove = (e: PointerEvent) => updateSplitFromClientX(e.clientX);
    const handleUp = () => setIsDraggingSplit(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [isDraggingSplit]);

  const handleTogglePlay = () => {
    if (!item || item.kind !== 'video') return;
    if (item.isSyntheticVideo) {
      setIsPlayingVideo((prev) => !prev);
      return;
    }
    const vid = videoRef.current;
    const secVid = secondaryVideoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      if (secVid) {
        secVid.currentTime = vid.currentTime;
        secVid.play().catch(() => {});
      }
      setIsPlayingVideo(true);
    } else {
      vid.pause();
      secVid?.pause();
      setIsPlayingVideo(false);
    }
  };

  const handleScrubVideo = (nextSec: number) => {
    setCurrentTimeSec(nextSec);
    if (videoRef.current && !item?.isSyntheticVideo) {
      videoRef.current.currentTime = nextSec;
    }
    if (secondaryVideoRef.current && !item?.isSyntheticVideo) {
      secondaryVideoRef.current.currentTime = nextSec;
    }
  };

  const handleCapturePoster = () => {
    onCapturePosterTime(Number(currentTimeSec.toFixed(2)));
    setPosterCapturedNote(true);
    setTimeout(() => setPosterCapturedNote(false), 1800);
  };

  if (!item) {
    return (
      <section className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50 min-h-[460px]">
        <div className="max-w-sm">
          <Upload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            Drop photos or videos to begin
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            Turn photos or videos into fast-loading scroll-linked website backgrounds and responsive
            embeds.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Upload Media
            </button>
            <button
              type="button"
              onClick={onLoadSamples}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
            >
              Load Sample Pack
            </button>
          </div>
        </div>
      </section>
    );
  }

  const outputBytes = item.result?.outputBytes ?? item.originalBytes;
  const outputWidth = item.result?.outputWidth ?? item.settings.width;
  const outputHeight = item.result?.outputHeight ?? item.settings.height;
  const savings = computeSavings(item.originalBytes, outputBytes);
  const origLoadMs = estimateLoadTimeMs(item.originalBytes, networkProfile);
  const hyperLoadMs = estimateLoadTimeMs(outputBytes, networkProfile);

  const originalPreviewSrc = item.posterUrl || item.sourceUrl;
  const compressedPreviewSrc = item.result?.posterUrl || item.result?.blobUrl || originalPreviewSrc;
  const isRealVideo = item.kind === 'video' && !item.isSyntheticVideo && Boolean(item.sourceUrl);
  const duration = item.durationSec || 12.4;
  const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);

  const syntheticScale =
    item.isSyntheticVideo && (isPlayingVideo || currentTimeSec > 0)
      ? 1.06 + Math.sin((currentTimeSec / duration) * Math.PI) * 0.04
      : 1;
  const syntheticShiftX =
    item.isSyntheticVideo && (isPlayingVideo || currentTimeSec > 0)
      ? Math.sin((currentTimeSec / duration) * Math.PI * 2) * 2.5
      : 0;
  const combinedTransform = `scale(${(syntheticScale * zoomLevel).toFixed(3)}) translateX(${syntheticShiftX.toFixed(2)}%)`;

  return (
    <section
      aria-label="Real-time media preview"
      className="flex-1 flex flex-col min-w-0 xl:min-h-0 bg-[#F8FAFC] xl:h-full xl:overflow-hidden"
    >
      {/* Stage mode toolbar */}
      <div className="px-4 sm:px-5 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Preview modes"
          className="grid grid-cols-4 w-full sm:w-auto sm:inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === 'backdrop'}
            onClick={() => setPreviewMode('backdrop')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              previewMode === 'backdrop'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Scroll</span>
            <span className="hidden sm:inline">Scroll Backdrop</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === 'compare'}
            onClick={() => setPreviewMode('compare')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              previewMode === 'compare'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Split</span>
            <span className="hidden sm:inline">Split Compare</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === 'race'}
            onClick={() => setPreviewMode('race')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              previewMode === 'race'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gauge className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Race</span>
            <span className="hidden sm:inline">Load Race</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={previewMode === 'responsive'}
            onClick={() => setPreviewMode('responsive')}
            className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              previewMode === 'responsive'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Monitor className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">Layout</span>
            <span className="hidden sm:inline">Responsive</span>
          </button>
        </div>

        {/* Contextual secondary controls per mode */}
        <div className="flex items-center gap-3">
          {previewMode === 'compare' && (
            <div
              aria-label="Pixel inspection zoom"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
            >
              {(
                [
                  { value: 1, label: 'Fit' },
                  { value: 1.5, label: '150%' },
                  { value: 2, label: '200%' },
                ] as const
              ).map((z) => (
                <button
                  key={z.label}
                  type="button"
                  onClick={() => setZoomLevel(z.value)}
                  aria-pressed={zoomLevel === z.value}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                    zoomLevel === z.value
                      ? 'bg-white text-slate-900 shadow-xs font-medium'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {z.value === 1 && <ZoomIn className="w-3 h-3" />}
                  <span>{z.label}</span>
                </button>
              ))}
            </div>
          )}

          {previewMode === 'responsive' && (
            <div className="flex items-center gap-2">
              <div
                aria-label="Simulated viewport width"
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
              >
                {(
                  [
                    { id: 'desktop', label: 'Desktop', icon: Monitor },
                    { id: 'tablet', label: 'Tablet', icon: Tablet },
                    { id: 'mobile', label: 'Mobile', icon: Smartphone },
                  ] as const
                ).map((vp) => {
                  const Icon = vp.icon;
                  const active = viewportPreset === vp.id;
                  return (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => setViewportPreset(vp.id)}
                      aria-label={`${vp.label} viewport`}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{vp.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {isEncoding ? 'Updating preview...' : `${outputWidth} × ${outputHeight} px`}
          </span>
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 p-4 sm:p-5 flex flex-col justify-start min-h-[380px] xl:min-h-0 xl:overflow-y-auto">
        {previewMode === 'backdrop' && (
          <ScrollBackdropStage item={item} compressedSrc={compressedPreviewSrc} />
        )}

        {previewMode === 'compare' && (
          <div className="w-full max-w-4xl mx-auto">
            <div
              ref={compareContainerRef}
              data-testid="compare-stage"
              onPointerDown={(e) => {
                setIsDraggingSplit(true);
                updateSplitFromClientX(e.clientX);
              }}
              className="relative w-full aspect-[16/10] bg-[#0B0F19] rounded-xl overflow-hidden border border-slate-200 select-none cursor-ew-resize"
            >
              {/* Right / Base Layer: Compressed Hyperframe output */}
              {isRealVideo && item.settings.format !== 'hyperframe-poster' ? (
                <video
                  ref={secondaryVideoRef}
                  src={item.sourceUrl}
                  poster={compressedPreviewSrc}
                  muted
                  loop
                  playsInline
                  draggable={false}
                  style={{
                    objectFit: item.settings.fit,
                    objectPosition: objectPos,
                    transformOrigin: objectPos,
                    transform: combinedTransform,
                  }}
                  className="absolute inset-0 w-full h-full transition-transform duration-150"
                />
              ) : (
                <img
                  src={compressedPreviewSrc}
                  alt={`Compressed Hyperframe output of ${item.name}`}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  style={{
                    objectFit: item.settings.fit,
                    objectPosition: objectPos,
                    transformOrigin: objectPos,
                    transform: combinedTransform,
                  }}
                  className="absolute inset-0 w-full h-full transition-transform duration-150"
                />
              )}

              {/* Left / Clipped Layer: Original source */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
              >
                {isRealVideo ? (
                  <video
                    ref={videoRef}
                    src={item.sourceUrl}
                    poster={originalPreviewSrc}
                    muted
                    loop
                    playsInline
                    onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                    onPlay={() => setIsPlayingVideo(true)}
                    onPause={() => setIsPlayingVideo(false)}
                    style={{
                      objectFit: item.settings.fit,
                      objectPosition: objectPos,
                      transformOrigin: objectPos,
                      transform: combinedTransform,
                    }}
                    className="w-full h-full transition-transform duration-150"
                  />
                ) : (
                  <img
                    src={originalPreviewSrc}
                    alt={`Original source of ${item.name}`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    style={{
                      objectFit: item.settings.fit,
                      objectPosition: objectPos,
                      transformOrigin: objectPos,
                      transform: combinedTransform,
                    }}
                    className="w-full h-full transition-transform duration-150"
                  />
                )}
              </div>

              {/* Split divider line & handle */}
              <div
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-px bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
                style={{ left: `${splitPercent}%` }}
              >
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-slate-900 shadow-md flex items-center justify-center border border-slate-200">
                  <Columns2 className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Measured scrim labels for before/after clarity */}
              <div className="absolute top-2.5 left-2.5 px-2 sm:px-2.5 py-1 rounded bg-slate-950/75 text-white text-[11px] sm:text-xs font-mono tabular-nums pointer-events-none">
                Original<span className="hidden sm:inline"> · {formatBytes(item.originalBytes)}</span>
              </div>
              <div className="absolute top-2.5 right-2.5 px-2 sm:px-2.5 py-1 rounded bg-slate-950/75 text-white text-[11px] sm:text-xs font-mono tabular-nums pointer-events-none">
                Hyperframe
                <span className="hidden sm:inline">
                  {' '}
                  ({item.settings.format.toUpperCase()}) · {formatBytes(outputBytes)}
                </span>
              </div>
            </div>

            {/* Accessible keyboard slider for split comparison */}
            <div className="mt-3 flex items-center justify-between gap-4">
              <label
                htmlFor="compare-split-range"
                className="text-xs text-slate-500 whitespace-nowrap"
              >
                Compare Split
              </label>
              <input
                id="compare-split-range"
                type="range"
                min={4}
                max={96}
                value={splitPercent}
                onChange={(e) => setSplitPercent(Number(e.target.value))}
                className="hf-slider flex-1 max-w-xs"
              />
              <span className="text-xs font-mono tabular-nums text-slate-600 w-10 text-right">
                {splitPercent}%
              </span>
            </div>
          </div>
        )}

        {previewMode === 'race' && (
          <NetworkRaceStage
            item={item}
            originalSrc={originalPreviewSrc}
            compressedSrc={compressedPreviewSrc}
            outputBytes={outputBytes}
            outputWidth={outputWidth}
            outputHeight={outputHeight}
            networkProfile={networkProfile}
            onNetworkProfileChange={setNetworkProfile}
          />
        )}

        {previewMode === 'responsive' && (
          <div className="w-full flex flex-col items-center space-y-3">
            {/* Layout Context Selector */}
            <div
              role="radiogroup"
              aria-label="Website layout context"
              className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg gap-1"
            >
              {(
                [
                  { id: 'hero', label: 'Hero Banner' },
                  { id: 'article', label: 'Editorial Article' },
                  { id: 'product', label: 'Product Card' },
                ] as { id: ResponsiveContext; label: string }[]
              ).map((ctx) => (
                <button
                  key={ctx.id}
                  type="button"
                  role="radio"
                  aria-checked={responsiveContext === ctx.id}
                  onClick={() => setResponsiveContext(ctx.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    responsiveContext === ctx.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ctx.label}
                </button>
              ))}
            </div>

            <div
              data-testid="responsive-preview-frame"
              style={{ width: VIEWPORT_WIDTHS[viewportPreset], maxWidth: '100%' }}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden transition-all duration-200"
            >
              {/* Simulated browser chrome bar */}
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
                <span className="truncate">https://aveslution.com/{responsiveContext}-preview</span>
                <span className="whitespace-nowrap shrink-0">
                  {viewportPreset === 'desktop'
                    ? 'Desktop Fluid'
                    : viewportPreset === 'tablet'
                    ? '768 px'
                    : '375 px'}
                </span>
              </div>

              {responsiveContext === 'hero' && (
                <div className="relative w-full h-[320px] bg-[#0B0F19] overflow-hidden">
                  {isRealVideo ? (
                    <video
                      ref={videoRef}
                      src={item.sourceUrl}
                      poster={compressedPreviewSrc}
                      muted
                      loop
                      playsInline
                      onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                      onPlay={() => setIsPlayingVideo(true)}
                      onPause={() => setIsPlayingVideo(false)}
                      style={{ objectFit: 'cover', objectPosition: objectPos }}
                      className="w-full h-full block"
                    />
                  ) : (
                    <img
                      src={compressedPreviewSrc}
                      alt={item.altText}
                      referrerPolicy="no-referrer"
                      style={{ objectFit: 'cover', objectPosition: objectPos }}
                      className="w-full h-full block"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent flex flex-col justify-end p-6 text-white">
                    <p className="text-xs font-mono text-white/75 mb-1">
                      Full-Bleed Hero · Focal {item.settings.focalX}% / {item.settings.focalY}%
                    </p>
                    <h3 className="font-display text-2xl font-bold tracking-tight">
                      Responsive Background Showcase
                    </h3>
                  </div>
                </div>
              )}

              {responsiveContext === 'article' && (
                <div className="p-5 sm:p-6">
                  <p className="text-xs text-slate-500 mb-1">
                    Editorial Layout · Zero Cumulative Layout Shift
                  </p>
                  <h3 className="font-display text-lg font-bold text-slate-900 mb-4">
                    Adaptive Hyperframe Container
                  </h3>
                  <div
                    className="w-full overflow-hidden rounded-lg bg-[#0B0F19]"
                    style={{ aspectRatio: `${outputWidth} / ${outputHeight}` }}
                  >
                    {isRealVideo ? (
                      <video
                        ref={videoRef}
                        src={item.sourceUrl}
                        poster={compressedPreviewSrc}
                        muted
                        loop
                        playsInline
                        onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                        onPlay={() => setIsPlayingVideo(true)}
                        onPause={() => setIsPlayingVideo(false)}
                        style={{ objectFit: item.settings.fit, objectPosition: objectPos }}
                        className="w-full h-full block"
                      />
                    ) : (
                      <img
                        src={compressedPreviewSrc}
                        alt={item.altText}
                        referrerPolicy="no-referrer"
                        style={{ objectFit: item.settings.fit, objectPosition: objectPos }}
                        className="w-full h-full block"
                      />
                    )}
                  </div>
                  <p className="mt-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    Responsive breakpoints ({item.settings.breakpoints.join('w, ')}w) serve the exact
                    pixel density required by this {viewportPreset} viewport.
                  </p>
                </div>
              )}

              {responsiveContext === 'product' && (
                <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                  <div
                    className="w-full overflow-hidden rounded-lg bg-[#0B0F19]"
                    style={{ aspectRatio: `${outputWidth} / ${outputHeight}`, maxHeight: '260px' }}
                  >
                    {isRealVideo ? (
                      <video
                        ref={videoRef}
                        src={item.sourceUrl}
                        poster={compressedPreviewSrc}
                        muted
                        loop
                        playsInline
                        onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
                        onPlay={() => setIsPlayingVideo(true)}
                        onPause={() => setIsPlayingVideo(false)}
                        style={{ objectFit: item.settings.fit, objectPosition: objectPos }}
                        className="w-full h-full block"
                      />
                    ) : (
                      <img
                        src={compressedPreviewSrc}
                        alt={item.altText}
                        referrerPolicy="no-referrer"
                        style={{ objectFit: item.settings.fit, objectPosition: objectPos }}
                        className="w-full h-full block"
                      />
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs text-slate-500 font-mono">
                      {formatBytes(outputBytes)} · {item.settings.format.toUpperCase()}
                    </p>
                    <h3 className="font-display text-lg font-bold text-slate-900">{item.name}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.altText}</p>
                    <div className="pt-2">
                      <span className="inline-block px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg">
                        Primary Action
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Video playback & poster frame capture bar (shown for video items in compare/responsive modes) */}
        {item.kind === 'video' && previewMode !== 'backdrop' && previewMode !== 'race' && (
          <div className="mt-4 max-w-4xl w-full mx-auto bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlayingVideo ? 'Pause video preview' : 'Play video preview'}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {isPlayingVideo ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>

            <span className="font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
              {formatDuration(currentTimeSec)} / {formatDuration(duration)}
            </span>

            <label htmlFor="video-timeline-scrubber" className="sr-only">
              Video timeline position
            </label>
            <input
              id="video-timeline-scrubber"
              type="range"
              min={0}
              max={duration}
              step={0.1}
              value={Math.min(currentTimeSec, duration)}
              onChange={(e) => handleScrubVideo(Number(e.target.value))}
              className="hf-slider flex-1 min-w-[120px]"
            />

            <button
              type="button"
              onClick={handleCapturePoster}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{posterCapturedNote ? 'Poster Updated' : 'Set Poster Frame'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom real-time metrics strip (clean unboxed tabular metrics) */}
      <div className="bg-white border-t border-slate-200 px-5 py-3.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-4">
        <div>
          <div className="text-[11px] font-medium text-slate-500">Original Source</div>
          <div className="mt-0.5 font-mono text-sm font-medium text-slate-900 tabular-nums">
            {formatBytes(item.originalBytes)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            {item.originalWidth} × {item.originalHeight}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500">Hyperframe Output</div>
          <div
            data-testid="metric-output-size"
            className="mt-0.5 font-mono text-sm font-medium text-slate-900 tabular-nums"
          >
            {formatBytes(outputBytes)}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            {outputWidth} × {outputHeight} · {item.settings.format.toUpperCase()}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-medium text-slate-500">Bandwidth Saved</div>
          <div
            data-testid="metric-savings"
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              !item.result
                ? 'text-slate-400'
                : savings.isSmaller
                ? 'text-emerald-700'
                : savings.savedBytes === 0
                ? 'text-slate-600'
                : 'text-amber-700'
            }`}
          >
            {!item.result
              ? '—'
              : savings.isSmaller
              ? `-${savings.savedPercent}%`
              : savings.savedBytes === 0
              ? '0%'
              : `+${Math.abs(savings.savedPercent)}%`}
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            {!item.result
              ? 'Calculating...'
              : savings.isSmaller
              ? `${formatBytes(savings.savedBytes)} smaller`
              : savings.savedBytes === 0
              ? 'Same size'
              : 'Larger than source'}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span>Est. Load Time</span>
            <select
              aria-label="Network speed profile"
              value={networkProfile}
              onChange={(e) => setNetworkProfile(e.target.value as NetworkProfile)}
              className="bg-transparent text-slate-700 font-mono text-[11px] focus:outline-none cursor-pointer underline decoration-slate-300"
            >
              <option value="3g">3G</option>
              <option value="wifi">Wi-Fi</option>
              <option value="4g">4G</option>
              <option value="broadband">Fiber</option>
            </select>
          </div>
          <div className="mt-0.5 font-mono text-sm font-medium text-slate-900 tabular-nums">
            {hyperLoadMs} ms
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
            vs {origLoadMs} ms raw
          </div>
        </div>

        <div className="col-span-2 sm:col-span-4 lg:col-span-1">
          <div className="text-[11px] font-medium text-slate-500">Responsive Srcset</div>
          <div className="mt-0.5 font-mono text-sm font-medium text-slate-900 tabular-nums">
            {item.result?.variants.length ?? item.settings.breakpoints.length} widths
          </div>
          <div className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
            {(item.result?.variants.map((v) => `${v.width}w`) ??
              item.settings.breakpoints.map((w) => `${w}w`)
            ).join(' · ')}
          </div>
        </div>
      </div>
    </section>
  );
}
