import type {
  BackdropMotionMode,
  CameraEasing,
  CameraPresetId,
  ConversionSettings,
  EmbedOptions,
  MediaItem,
  MediaKind,
  NetworkProfile,
  ParallaxDirection,
  RaceFrameState,
  ReadinessCheck,
  ResizePreset,
  ResizePresetId,
  ScrimStyle,
  ScrollBackdropState,
  SequenceFrameState,
} from '../types/hyperframe';

export const RESIZE_PRESETS: ResizePreset[] = [
  { id: 'custom', label: 'Custom Dimensions', width: 0, height: 0, aspectLabel: 'Free' },
  { id: 'hero-16-9', label: 'Hero 16:9 (1920×1080)', width: 1920, height: 1080, aspectLabel: '16:9' },
  { id: 'card-4-3', label: 'Card 4:3 (1200×900)', width: 1200, height: 900, aspectLabel: '4:3' },
  { id: 'square-1-1', label: 'Square 1:1 (1080×1080)', width: 1080, height: 1080, aspectLabel: '1:1' },
  { id: 'story-9-16', label: 'Vertical 9:16 (1080×1920)', width: 1080, height: 1920, aspectLabel: '9:16' },
  { id: 'thumb-640', label: 'Compact (640×360)', width: 640, height: 360, aspectLabel: '16:9' },
];

export const AVAILABLE_BREAKPOINTS = [480, 768, 1280, 1920] as const;

export const MIN_DIMENSION = 32;
export const MAX_DIMENSION = 7680;

export interface DimensionValidation {
  valid: boolean;
  widthError?: string;
  heightError?: string;
}

export function validateDimensions(width: number, height: number): DimensionValidation {
  let widthError: string | undefined;
  let heightError: string | undefined;

  if (!Number.isFinite(width) || !Number.isInteger(width)) {
    widthError = 'Width must be a whole number';
  } else if (width < MIN_DIMENSION || width > MAX_DIMENSION) {
    widthError = `Width must be between ${MIN_DIMENSION} and ${MAX_DIMENSION} px`;
  }

  if (!Number.isFinite(height) || !Number.isInteger(height)) {
    heightError = 'Height must be a whole number';
  } else if (height < MIN_DIMENSION || height > MAX_DIMENSION) {
    heightError = `Height must be between ${MIN_DIMENSION} and ${MAX_DIMENSION} px`;
  }

  return {
    valid: !widthError && !heightError,
    widthError,
    heightError,
  };
}

export function clampFocalPoint(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatObjectPosition(focalX: number, focalY: number): string {
  return `${clampFocalPoint(focalX)}% ${clampFocalPoint(focalY)}%`;
}

export function buildScrimCss(style: ScrimStyle, opacityPct: number): string {
  const alpha = Math.max(0, Math.min(0.85, opacityPct / 100));
  if (style === 'none' || alpha <= 0) return 'none';
  if (style === 'bottom-gradient') {
    return `linear-gradient(to top, rgba(8,12,22,${Math.min(0.92, alpha + 0.14).toFixed(2)}) 0%, rgba(8,12,22,${(
      alpha * 0.6
    ).toFixed(2)}) 50%, rgba(8,12,22,${(alpha * 0.25).toFixed(2)}) 100%)`;
  }
  if (style === 'vignette') {
    return `radial-gradient(circle at center, rgba(8,12,22,${(alpha * 0.3).toFixed(2)}) 25%, rgba(8,12,22,${Math.min(
      0.92,
      alpha + 0.18
    ).toFixed(2)}) 100%)`;
  }
  return `rgba(8,12,22,${alpha.toFixed(2)})`;
}

export interface CameraPresetConfig {
  id: Exclude<CameraPresetId, 'custom'>;
  label: string;
  parallaxStrength: number;
  parallaxDirection: ParallaxDirection;
  cameraZoomStart: number;
  cameraZoomEnd: number;
  cameraPanX: number;
  cameraTiltDeg: number;
  cameraEasing: CameraEasing;
}

export const CAMERA_PRESETS: CameraPresetConfig[] = [
  {
    id: 'dolly-zoom',
    label: 'Dolly Push',
    parallaxStrength: 28,
    parallaxDirection: 'down',
    cameraZoomStart: 1.04,
    cameraZoomEnd: 1.22,
    cameraPanX: 0,
    cameraTiltDeg: 0,
    cameraEasing: 'ease-out',
  },
  {
    id: 'deep-parallax',
    label: 'Deep Parallax',
    parallaxStrength: 68,
    parallaxDirection: 'down',
    cameraZoomStart: 1.12,
    cameraZoomEnd: 1.28,
    cameraPanX: 0,
    cameraTiltDeg: 0,
    cameraEasing: 'ease-in-out',
  },
  {
    id: 'pull-reveal',
    label: 'Pull-Back Reveal',
    parallaxStrength: 36,
    parallaxDirection: 'up',
    cameraZoomStart: 1.32,
    cameraZoomEnd: 1.04,
    cameraPanX: 0,
    cameraTiltDeg: 0,
    cameraEasing: 'ease-out',
  },
  {
    id: 'horizon-pan',
    label: 'Horizon Track',
    parallaxStrength: 18,
    parallaxDirection: 'down',
    cameraZoomStart: 1.14,
    cameraZoomEnd: 1.22,
    cameraPanX: 14,
    cameraTiltDeg: 1.5,
    cameraEasing: 'ease-in-out',
  },
  {
    id: 'static-lock',
    label: 'Locked Tripod',
    parallaxStrength: 0,
    parallaxDirection: 'down',
    cameraZoomStart: 1.0,
    cameraZoomEnd: 1.0,
    cameraPanX: 0,
    cameraTiltDeg: 0,
    cameraEasing: 'linear',
  },
];

export function getCameraPresetPatch(
  presetId: Exclude<CameraPresetId, 'custom'>
): Pick<
  ConversionSettings,
  | 'cameraPreset'
  | 'parallaxStrength'
  | 'parallaxDirection'
  | 'cameraZoomStart'
  | 'cameraZoomEnd'
  | 'cameraPanX'
  | 'cameraTiltDeg'
  | 'cameraEasing'
> {
  const found = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
  return {
    cameraPreset: found.id,
    parallaxStrength: found.parallaxStrength,
    parallaxDirection: found.parallaxDirection,
    cameraZoomStart: found.cameraZoomStart,
    cameraZoomEnd: found.cameraZoomEnd,
    cameraPanX: found.cameraPanX,
    cameraTiltDeg: found.cameraTiltDeg,
    cameraEasing: found.cameraEasing,
  };
}

export function applyCameraEasing(progress: number, easing: CameraEasing): number {
  const t = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  if (easing === 'ease-out') {
    return 1 - Math.pow(1 - t, 2.2);
  }
  if (easing === 'ease-in-out') {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  if (easing === 'dramatic') {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  return t;
}

export interface CameraMotionInput {
  parallaxStrength: number;
  parallaxDirection?: ParallaxDirection;
  cameraZoomStart?: number;
  cameraZoomEnd?: number;
  cameraPanX?: number;
  cameraTiltDeg?: number;
  cameraEasing?: CameraEasing;
}

export function calculateScrollBackdropState(
  scrollProgress: number,
  parallaxOrConfig: number | CameraMotionInput,
  motionMode: BackdropMotionMode,
  durationSec = 12
): ScrollBackdropState {
  const p = Number.isFinite(scrollProgress) ? Math.max(0, Math.min(1, scrollProgress)) : 0;
  const cfg: CameraMotionInput =
    typeof parallaxOrConfig === 'number'
      ? { parallaxStrength: parallaxOrConfig }
      : parallaxOrConfig;

  const strength = Number.isFinite(cfg.parallaxStrength)
    ? Math.max(0, Math.min(100, cfg.parallaxStrength))
    : 28;
  const direction: ParallaxDirection = cfg.parallaxDirection === 'up' ? 'up' : 'down';
  const easing: CameraEasing = cfg.cameraEasing ?? 'ease-out';
  const ep = applyCameraEasing(p, easing);

  const zoomStart = Number.isFinite(cfg.cameraZoomStart)
    ? Math.max(1, Math.min(1.6, cfg.cameraZoomStart!))
    : 1.04;
  const zoomEnd = Number.isFinite(cfg.cameraZoomEnd)
    ? Math.max(1, Math.min(1.6, cfg.cameraZoomEnd!))
    : 1.04 + (motionMode === 'scroll-scrub' ? 0.14 : 0.06);
  const panXRange = Number.isFinite(cfg.cameraPanX)
    ? Math.max(-25, Math.min(25, cfg.cameraPanX!))
    : 0;
  const tiltRange = Number.isFinite(cfg.cameraTiltDeg)
    ? Math.max(-6, Math.min(6, cfg.cameraTiltDeg!))
    : 0;

  // Vertical parallax travel: up to ±24% at 100% depth, flipped when inverted
  const maxTravelY = (strength / 100) * 24;
  const dirSign = direction === 'up' ? -1 : 1;
  const translateYPercent = Math.round((0.5 - ep) * 2 * maxTravelY * dirSign * 100) / 100;

  // Horizontal camera track travel: sweeps smoothly from -panX/2 to +panX/2
  const translateXPercent = Math.round((ep - 0.5) * panXRange * 100) / 100;

  // Subtle camera roll/tilt: sweeps from -tilt/2 to +tilt/2
  const rotateDeg = Math.round((ep - 0.5) * tiltRange * 100) / 100;

  // Interpolated user zoom + automatic edge-safe overscan so parallax/pan/tilt never reveal black edges
  const rawScale = zoomStart + (zoomEnd - zoomStart) * ep;
  const minOverscanY = 1 + (maxTravelY * 2) / 100;
  const minOverscanX = 1 + Math.abs(panXRange) / 100;
  const tiltOverscan = 1 + Math.abs(tiltRange) * 0.018;
  const safeFloor = Math.max(minOverscanY, minOverscanX) * tiltOverscan;
  const scale = Math.round(Math.max(rawScale, safeFloor) * 1000) / 1000;

  const safeDuration = Math.max(0.5, Number.isFinite(durationSec) ? durationSec : 12);
  const videoTimeSec = Math.round(p * safeDuration * 100) / 100;

  return {
    clampedProgress: p,
    easedProgress: Math.round(ep * 1000) / 1000,
    videoTimeSec,
    scale,
    translateYPercent,
    translateXPercent,
    rotateDeg,
  };
}

export const SEQUENCE_FRAME_PRESETS = [60, 120, 180, 240] as const;

export function calculateLerpFactor(dampingPct: number): number {
  const d = Number.isFinite(dampingPct) ? Math.max(0, Math.min(100, dampingPct)) : 75;
  if (d <= 0) return 1;
  // Exponential feel: 50% -> ~0.22, 75% -> ~0.11, 100% -> 0.045 ultra-silky steadicam
  const normalized = d / 100;
  return Number(Math.max(0.045, Math.pow(1 - normalized * 0.78, 2.2)).toFixed(4));
}

export function stepSmoothedProgress(
  current: number,
  target: number,
  dampingPct: number,
  dtMs = 16.67
): number {
  const safeTarget = Number.isFinite(target) ? Math.max(0, Math.min(1, target)) : 0;
  const safeCurrent = Number.isFinite(current) ? Math.max(0, Math.min(1, current)) : safeTarget;
  const delta = safeTarget - safeCurrent;
  if (Math.abs(delta) < 0.00025 || dampingPct <= 0) {
    return safeTarget;
  }
  const baseLerp = calculateLerpFactor(dampingPct);
  const clampedDt = Math.max(4, Math.min(64, Number.isFinite(dtMs) ? dtMs : 16.67));
  const frameAdjusted = 1 - Math.pow(1 - baseLerp, clampedDt / 16.67);
  return Math.max(0, Math.min(1, safeCurrent + delta * frameAdjusted));
}

export function calculateSequenceFrameState(
  progress: number,
  totalFrames: number,
  enableBlending = true
): SequenceFrameState {
  const safeTotal = Math.max(2, Math.min(600, Math.round(Number.isFinite(totalFrames) ? totalFrames : 120)));
  const p = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const exact = p * (safeTotal - 1);
  const frameIndex = Math.min(safeTotal - 1, Math.floor(exact));
  const nextFrameIndex = Math.min(safeTotal - 1, frameIndex + 1);
  const rawFrac = exact - frameIndex;
  const blendAlpha = enableBlending ? Math.round(rawFrac * 1000) / 1000 : 0;

  return {
    frameIndex,
    nextFrameIndex,
    frameNumber: frameIndex + 1,
    totalFrames: safeTotal,
    blendAlpha,
  };
}

export function estimateSequencePayloadBytes(
  posterBytes: number,
  totalFrames: number,
  qualityPct: number
): { totalBytes: number; perFrameBytes: number } {
  const safeFrames = Math.max(1, Math.round(Number.isFinite(totalFrames) ? totalFrames : 120));
  const safePoster = Math.max(4096, Number.isFinite(posterBytes) ? posterBytes : 32_000);
  const qFactor = 0.45 + (Math.max(10, Math.min(100, qualityPct)) / 100) * 0.45;
  // Individual WebP/AVIF sequence frames compress tighter than hero posters (~55% of hero poster at balanced quality)
  const perFrameBytes = Math.max(4096, Math.round(safePoster * 0.58 * qFactor));
  return {
    perFrameBytes,
    totalBytes: perFrameBytes * safeFrames,
  };
}

export function calculateLockedDimension(
  changedAxis: 'width' | 'height',
  newValue: number,
  originalWidth: number,
  originalHeight: number
): { width: number; height: number } {
  if (originalWidth <= 0 || originalHeight <= 0 || !Number.isFinite(newValue) || newValue <= 0) {
    return {
      width: Math.max(1, Math.round(originalWidth || 1280)),
      height: Math.max(1, Math.round(originalHeight || 720)),
    };
  }
  const ratio = originalWidth / originalHeight;
  if (changedAxis === 'width') {
    const w = Math.round(newValue);
    const h = Math.max(1, Math.round(w / ratio));
    return { width: w, height: h };
  } else {
    const h = Math.round(newValue);
    const w = Math.max(1, Math.round(h * ratio));
    return { width: w, height: h };
  }
}

export function applyPresetDimensions(
  presetId: ResizePresetId,
  originalWidth: number,
  originalHeight: number
): { width: number; height: number; lockAspect: boolean } {
  if (presetId === 'custom') {
    return { width: originalWidth, height: originalHeight, lockAspect: true };
  }
  const preset = RESIZE_PRESETS.find((p) => p.id === presetId);
  if (!preset) {
    return { width: originalWidth, height: originalHeight, lockAspect: true };
  }
  return {
    width: preset.width,
    height: preset.height,
    lockAspect: false,
  };
}

export function calculateResponsiveWidths(
  targetWidth: number,
  selectedBreakpoints: number[]
): number[] {
  const safeTarget = Math.max(MIN_DIMENSION, Math.round(targetWidth));
  const filtered = selectedBreakpoints
    .filter((bp) => Number.isFinite(bp) && bp >= MIN_DIMENSION && bp <= safeTarget)
    .map((bp) => Math.round(bp));

  const unique = Array.from(new Set([...filtered, safeTarget]));
  unique.sort((a, b) => a - b);
  return unique;
}

export function computeSavings(originalBytes: number, outputBytes: number): {
  savedBytes: number;
  savedPercent: number;
  isSmaller: boolean;
} {
  if (originalBytes <= 0) {
    return { savedBytes: 0, savedPercent: 0, isSmaller: false };
  }
  const savedBytes = originalBytes - outputBytes;
  const savedPercent = Math.round(((savedBytes / originalBytes) * 100) * 10) / 10;
  return {
    savedBytes,
    savedPercent,
    isSmaller: savedBytes > 0,
  };
}

export function estimateLoadTimeMs(bytes: number, profile: NetworkProfile = '4g'): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;

  const profiles: Record<NetworkProfile, { bytesPerSec: number; rttMs: number }> = {
    '3g': { bytesPerSec: 187_500, rttMs: 180 },
    wifi: { bytesPerSec: 500_000, rttMs: 85 },
    '4g': { bytesPerSec: 1_500_000, rttMs: 45 },
    broadband: { bytesPerSec: 6_250_000, rttMs: 18 },
  };

  const { bytesPerSec, rttMs } = profiles[profile];
  const transferMs = (bytes / bytesPerSec) * 1000;
  return Math.round(rttMs + transferMs);
}

export function calculateRaceFrame(
  elapsedMs: number,
  rawLoadMs: number,
  hyperLoadMs: number
): RaceFrameState {
  const safeRaw = Math.max(1, rawLoadMs);
  const safeHyper = Math.max(1, hyperLoadMs);
  const safeElapsed = Math.max(0, elapsedMs);

  const rawProgress = Math.min(1, safeElapsed / safeRaw);
  const hyperProgress = Math.min(1, safeElapsed / safeHyper);
  const rawFinished = rawProgress >= 1;
  const hyperFinished = hyperProgress >= 1;
  const hyperLqipVisible = safeElapsed >= 16;
  const rawClsScore = rawFinished ? 0.24 : 0;
  const hyperClsScore = 0;
  const speedupMultiple = Math.max(1, Math.round((safeRaw / safeHyper) * 10) / 10);

  return {
    rawProgress,
    hyperProgress,
    rawFinished,
    hyperFinished,
    hyperLqipVisible,
    rawClsScore,
    hyperClsScore,
    speedupMultiple,
  };
}

export function evaluateEmbedReadiness(
  item: MediaItem | undefined,
  options: EmbedOptions
): ReadinessCheck[] {
  if (!item) return [];

  const outputBytes = item.result?.outputBytes ?? item.originalBytes;
  const isNextGen =
    item.settings.format === 'webp' ||
    item.settings.format === 'avif' ||
    item.settings.format === 'webm' ||
    item.settings.format === 'hyperframe-poster';
  const budgetThreshold = item.kind === 'video' ? 1_200_000 : 150_000;
  const underBudget = outputBytes <= budgetThreshold;
  const hasAlt = item.altText.trim().length >= 3;
  const contrastProtected =
    options.embedPlacement !== 'scroll-backdrop' ||
    (item.settings.scrimStyle !== 'none' && item.settings.scrimOpacity >= 25);

  return [
    {
      id: 'cls',
      label:
        options.embedPlacement === 'scroll-backdrop'
          ? 'Sticky Full-Bleed Backdrop'
          : 'Zero Layout Shift (CLS 0.00)',
      detail:
        options.embedPlacement === 'scroll-backdrop'
          ? `Sticky 100vh layer plays smoothly behind scrolling content (${item.settings.backdropMotion === 'scroll-scrub' ? 'scroll-scrubbed' : 'ambient loop'}).`
          : options.aspectRatioLock
          ? `CSS aspect-ratio ${item.settings.width}/${item.settings.height} reserves space before download.`
          : 'Enable CSS aspect-ratio lock to prevent content jumping on load.',
      status: options.embedPlacement === 'scroll-backdrop' || options.aspectRatioLock ? 'pass' : 'warn',
    },
    {
      id: 'codec',
      label: 'Modern Codec & Fallback',
      detail:
        isNextGen && item.settings.fallbackChain
          ? `${item.settings.format.toUpperCase()} primary with universal fallback chain active.`
          : 'Switch to WebP/AVIF/WebM with fallback enabled for widest compatibility.',
      status: isNextGen && item.settings.fallbackChain ? 'pass' : 'warn',
    },
    {
      id: 'payload',
      label: 'Fast-Load Payload Budget',
      detail: underBudget
        ? `${formatBytes(outputBytes)} fits comfortably within fast web delivery guidelines.`
        : `${formatBytes(outputBytes)} exceeds recommended ${formatBytes(budgetThreshold)} target — use Auto-Fit Budget in Studio.`,
      status: underBudget ? 'pass' : 'warn',
    },
    {
      id: 'contrast',
      label:
        options.embedPlacement === 'scroll-backdrop'
          ? 'Text Contrast Scrim & Alt'
          : 'Accessible Alt Description',
      detail:
        options.embedPlacement === 'scroll-backdrop'
          ? contrastProtected && hasAlt
            ? `${item.settings.scrimOpacity}% scrim protects foreground typography over bright frames.`
            : 'Add at least 25% contrast scrim and descriptive alt text so text stays readable while scrolling.'
          : hasAlt
          ? 'Descriptive alt text embedded for screen readers and SEO.'
          : 'Add descriptive alt text in Studio for accessibility compliance.',
      status: contrastProtected && hasAlt ? 'pass' : 'warn',
    },
  ];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function sanitizeSlug(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const slug = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'hyperframe-asset';
}

export function getDefaultSettings(
  kind: MediaKind,
  origWidth: number,
  origHeight: number
): ConversionSettings {
  const cappedWidth = Math.min(origWidth, 1280);
  const ratio = origWidth > 0 && origHeight > 0 ? origWidth / origHeight : 16 / 9;
  const cappedHeight = Math.max(MIN_DIMENSION, Math.round(cappedWidth / ratio));

  return {
    format: kind === 'video' ? 'webm' : 'webp',
    quality: 80,
    presetId: 'custom',
    width: cappedWidth,
    height: cappedHeight,
    lockAspect: true,
    fit: 'cover',
    focalX: 50,
    focalY: 50,
    breakpoints: [480, 768, 1280],
    optimizationProfile: 'balanced',
    fallbackChain: true,
    blurUpPlaceholder: true,
    loadingStrategy: 'lazy',
    backdropMotion: 'scroll-scrub',
    scrollEngine: 'frame-sequence',
    sequenceFrameCount: 120,
    scrollDamping: 75,
    scrollRunwayVh: 320,
    frameBlending: true,
    scrimStyle: 'dark-wash',
    scrimOpacity: 42,
    cameraPreset: 'dolly-zoom',
    parallaxStrength: 28,
    parallaxDirection: 'down',
    cameraZoomStart: 1.04,
    cameraZoomEnd: 1.22,
    cameraPanX: 0,
    cameraTiltDeg: 0,
    cameraEasing: 'ease-out',
    videoFps: 30,
    videoAutoplay: true,
    videoLoop: true,
    videoMuted: true,
    posterTimeSec: 0,
  };
}

export function getEffectiveQuality(
  quality: number,
  profile: ConversionSettings['optimizationProfile']
): number {
  const clamped = Math.max(10, Math.min(100, quality));
  if (profile === 'fast-load') {
    return Math.max(10, Math.round(clamped * 0.82));
  }
  if (profile === 'high-detail') {
    return Math.min(100, Math.round(clamped * 1.08));
  }
  return clamped;
}
