export type MediaKind = 'image' | 'video';

export type ImageOutputFormat = 'webp' | 'avif' | 'jpeg' | 'png';
export type VideoOutputFormat = 'webm' | 'mp4' | 'hyperframe-poster';
export type OutputFormat = ImageOutputFormat | VideoOutputFormat;

export type FitMode = 'cover' | 'contain' | 'fill';
export type OptimizationProfile = 'balanced' | 'high-detail' | 'fast-load';
export type LoadingStrategy = 'lazy' | 'eager';
export type WorkspaceTab = 'studio' | 'director' | 'batch' | 'embed';
export type ShaderTransitionId =
  | 'cross-dissolve'
  | 'directional-wipe'
  | 'radial-reveal'
  | 'zoom-blur'
  | 'luma-fade'
  | 'film-burn';
export type SafeZoneOverlay = 'none' | 'web-16-9' | 'social-9-16';
export type ColorGradePresetId =
  | 'neutral'
  | 'cobalt-cinema'
  | 'warm-kodak'
  | 'noir-matte'
  | 'emerald-editorial';

export interface ColorGradeSettings {
  preset: ColorGradePresetId;
  exposure: number; // -0.5 to +0.5 EV
  contrast: number; // 0.7 to 1.4
  saturation: number; // 0.0 to 1.6
  warmth: number; // -0.4 (cool) to +0.4 (warm)
  grain: number; // 0.0 to 0.35
}
export type PreviewMode = 'backdrop' | 'compare' | 'race' | 'responsive';
export type ResponsiveContext = 'hero' | 'article' | 'product';
export type ViewportPreset = 'desktop' | 'tablet' | 'mobile';
export type EmbedFramework = 'html5' | 'iframe' | 'react' | 'webcomponent';
export type DeliveryMode = 'cdn' | 'inline';
export type EmbedPlacement = 'scroll-backdrop' | 'inline-frame';
export type BackdropMotionMode = 'scroll-scrub' | 'ambient-loop';
export type ScrollEngineMode = 'frame-sequence' | 'video-scrub';
export type CameraPresetId =
  | 'dolly-zoom'
  | 'pull-reveal'
  | 'horizon-pan'
  | 'deep-parallax'
  | 'static-lock'
  | 'custom';
export type ParallaxDirection = 'down' | 'up';
export type CameraEasing = 'linear' | 'ease-out' | 'ease-in-out' | 'dramatic';
export type ScrimStyle = 'dark-wash' | 'bottom-gradient' | 'vignette' | 'none';
export type NetworkProfile = '3g' | 'wifi' | '4g' | 'broadband';
export type BatchFilter = 'all' | 'image' | 'video' | 'converted' | 'pending';

export type ResizePresetId =
  | 'custom'
  | 'hero-16-9'
  | 'card-4-3'
  | 'square-1-1'
  | 'story-9-16'
  | 'thumb-640';

export interface ResizePreset {
  id: ResizePresetId;
  label: string;
  width: number;
  height: number;
  aspectLabel: string;
}

export interface ConversionSettings {
  format: OutputFormat;
  quality: number; // 10 - 100
  presetId: ResizePresetId;
  width: number;
  height: number;
  lockAspect: boolean;
  fit: FitMode;
  focalX: number; // 0 - 100 percentage
  focalY: number; // 0 - 100 percentage
  breakpoints: number[]; // e.g., [480, 768, 1280, 1920]
  optimizationProfile: OptimizationProfile;
  fallbackChain: boolean;
  blurUpPlaceholder: boolean;
  loadingStrategy: LoadingStrategy;
  // Scroll-background cinematic, frame sequence & camera rig controls
  backdropMotion: BackdropMotionMode;
  scrollEngine: ScrollEngineMode;
  sequenceFrameCount: number; // 24 - 300 frames
  scrollDamping: number; // 0 - 100 inertia smoothness %
  scrollRunwayVh: number; // 150 - 600 vh scroll length
  frameBlending: boolean; // cross-frame optical sub-frame blend
  scrimStyle: ScrimStyle;
  scrimOpacity: number; // 0 - 85
  cameraPreset: CameraPresetId;
  parallaxStrength: number; // 0 - 100
  parallaxDirection: ParallaxDirection;
  cameraZoomStart: number; // 1.0 - 1.6
  cameraZoomEnd: number; // 1.0 - 1.6
  cameraPanX: number; // -25 to +25 (% travel)
  cameraTiltDeg: number; // -6 to +6 degrees
  cameraEasing: CameraEasing;
  // Video-specific embed controls
  videoFps: 24 | 30 | 60;
  videoAutoplay: boolean;
  videoLoop: boolean;
  videoMuted: boolean;
  posterTimeSec: number;
}

export interface ResponsiveVariant {
  width: number;
  height: number;
  bytes: number;
  url?: string;
}

export interface ConversionResult {
  blobUrl: string;
  posterUrl: string;
  inlineDataUrl: string;
  lqipDataUrl: string;
  outputBytes: number;
  outputWidth: number;
  outputHeight: number;
  actualMimeType: string;
  formatFallbackNote?: string;
  variants: ResponsiveVariant[];
  convertedAt: number;
  processingMs: number;
}

export type ConversionStatus = 'pending' | 'processing' | 'converted' | 'error';

export interface MediaItem {
  id: string;
  name: string;
  altText: string;
  kind: MediaKind;
  sourceUrl: string;
  posterUrl: string;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
  durationSec?: number;
  isDemo?: boolean;
  isSyntheticVideo?: boolean;
  settings: ConversionSettings;
  status: ConversionStatus;
  progress: number; // 0 - 100
  errorMessage?: string;
  result?: ConversionResult;
}

export interface EmbedOptions {
  framework: EmbedFramework;
  embedPlacement: EmbedPlacement;
  deliveryMode: DeliveryMode;
  layoutMode: 'fluid' | 'fixed';
  aspectRatioLock: boolean;
  includeLqip: boolean;
  includeFrameBorder: boolean;
  borderRadius: 0 | 8 | 16;
  cdnBaseUrl: string;
  caption: string;
  includeAllBatch: boolean;
}

export interface ReadinessCheck {
  id: string;
  label: string;
  detail: string;
  status: 'pass' | 'warn';
}

export interface RaceFrameState {
  rawProgress: number;
  hyperProgress: number;
  rawFinished: boolean;
  hyperFinished: boolean;
  hyperLqipVisible: boolean;
  rawClsScore: number;
  hyperClsScore: number;
  speedupMultiple: number;
}

export interface ScrollBackdropState {
  clampedProgress: number;
  easedProgress: number;
  videoTimeSec: number;
  scale: number;
  translateYPercent: number;
  translateXPercent: number;
  rotateDeg: number;
}

export interface SequenceFrameState {
  frameIndex: number;
  nextFrameIndex: number;
  frameNumber: number;
  totalFrames: number;
  blendAlpha: number;
}
