export type GuidedStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type StudioMode = 'guided' | 'composer' | 'pro';

export interface BrandLockupConfig {
  enabled: boolean;
  wordmark: string;
  tagline: string;
  preset: 'sanctuary-center' | 'cobalt-obsidian' | 'minimal-editorial';
}
export type AiMode = 'bridge' | 'direct';
export type ThemeMode = 'light' | 'dark';

export type PlacementMode = 'top-hero' | 'full-page-story' | 'product-reveal';
export type AspectRatioMode = '16:9' | '9:16' | 'responsive';
export type NativeAspectKey = '16:9' | '9:16';
export type ProgressionMode = 'lighting-only' | 'additive-layers' | 'subject-outpaint';
export type KeyframeTier = 4 | 6 | 8 | 10;
export type FallingElementKind = 'leaves' | 'petals' | 'snow' | 'embers';

export interface DriftMetrics {
  mae: number;
  edgeCorrelation: number;
  status: 'locked' | 'borderline' | 'warning';
  auditedAt: number;
  source: 'computed' | 'verified-baseline';
}

export interface KeyframeStage {
  stageId: string;
  label: string;
  scrollPercent: number;
  lightingMood: string;
  skyPalette: string;
  focalAnchor: string;
  fxIntensityCurve: number;
  headline?: string;
  subline?: string;
  customPrompt?: string;
  imageSrc?: string;
  imageBytes?: number;
  imageWidth?: number;
  imageHeight?: number;
  drift?: DriftMetrics;
  driftOverride?: boolean;
}

export interface SpatialEmitterConfig {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  radiiByStage: number[]; // normalized collision/glow radius per stage (0.04..0.48)
}

export interface StrikeNode {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface AspectKeyframeSet {
  aspect: NativeAspectKey;
  stages: KeyframeStage[];
  emitter: SpatialEmitterConfig;
  occlusionPolygon: Array<[number, number]>; // normalized 0..1 polygon vertices
  occlusionFeatherPx?: number; // default 2.5px
  occlusionBrushDataUrl?: string | null; // optional brush occlusion cutout PNG
  strikeNodes: StrikeNode[];
  objectPositionX?: number; // 0..1 anchor (e.g. 1.0 right-anchor for 16:9 half-body)
}

export interface Kf1VisualGate {
  zeroStrayText: boolean;
  cleanCopyPocket: boolean;
  zeroFrozenParticles: boolean;
}

export interface MotionMaskSettings {
  maskDataUrl: string | null;
  waterMoatPx: number;
  featherPx: number;
  waterIntensity: number;
  grassIntensity: number;
  canopyIntensity: number;
  grassRootTaper: number;
  moatVerified: boolean;
}

export interface AmbientFxLayerConfig {
  enabled: boolean;
  density: number; // 0..100
  speed: number; // 0.2..2.5
  stagePeak: number; // 0..1 (where along scroll it peaks)
}

export interface SpriteVariant {
  id: string;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
}

export interface SpriteEmitterConfig {
  enabled: boolean;
  sprites: SpriteVariant[];
  count: number; // 4..24
  driftSpeed: number; // 0.2..2.5
  gravityPull: number; // 0..2
  rimWarming: boolean;
  shatterOnPerimeter: boolean;
  fragmentCount: number; // 6..9
  dustPlumes: boolean;
  impactRipples: boolean;
  rimColorHex: string;
}

export interface EnergyVfxPackConfig {
  enabled: boolean;
  primaryColor: string;
  secondaryColor: string;
  dielectricBolts: { enabled: boolean; intensity: number };
  crawlingArcs: { enabled: boolean; intensity: number };
  thermalSparks: { enabled: boolean; intensity: number; forking: boolean };
  anamorphicFlare: { enabled: boolean; intensity: number };
  diamondStarFlares: { enabled: boolean; intensity: number };
  volumetricNebula: { enabled: boolean; intensity: number };
  orbitalTracers: { enabled: boolean; intensity: number };
}

export interface TactileRuntimeSettings {
  gravityChargeVortex: boolean;
  beforeAfterWipe: boolean;
  webAudioSynth: boolean;
  pureScrollMode?: boolean;
}

export interface AmbientFxSettings {
  windBase: number; // default 0.65
  windGustStrength: number; // default 1.0
  clouds: AmbientFxLayerConfig;
  birds: AmbientFxLayerConfig;
  falling: AmbientFxLayerConfig & {
    kind: FallingElementKind;
  };
  glints: AmbientFxLayerConfig;
  godRays: AmbientFxLayerConfig;
  cursorParallax: {
    enabled: boolean;
    strength: number; // 0..2
  };
  spriteEmitter?: SpriteEmitterConfig;
  energyPack?: EnergyVfxPackConfig;
}

export interface ScoutedIdea {
  id: string;
  title: string;
  tagline: string;
  arcSummary: string;
  lightingProgression: string[];
  recommendedMotionZones: string;
  ambientFxPreset: string;
}

export interface LivingProject {
  id: string;
  title: string;
  slug: string;
  presetId?: string;
  progressionMode?: ProgressionMode;
  activeAspectSet?: NativeAspectKey;
  aspectSets?: {
    '16:9': AspectKeyframeSet;
    '9:16': AspectKeyframeSet;
  };
  outpaintReferenceSrc?: string | null;
  tactile?: TactileRuntimeSettings;
  brandLockup?: BrandLockupConfig;
  conceptSummary: string;
  niche: string;
  placement: PlacementMode;
  aspectRatio: AspectRatioMode;
  keyframeTier: KeyframeTier;
  scrollRunwayVh: number; // 250..600
  lerpFactor: number; // 0.06..0.25
  safeZoneRule: string;
  compositionLockNotes: string;
  stages: KeyframeStage[];
  kf1Gate: Kf1VisualGate;
  mask: MotionMaskSettings;
  fx: AmbientFxSettings;
  showIndicatorDefault: boolean; // default false for wordless production slot
  updatedAt: number;
  createdAt: number;
}

export interface SavedReferenceTemplate {
  id: string;
  title: string;
  subtitle: string;
  progressionMode?: ProgressionMode;
  activeAspectSet?: NativeAspectKey;
  aspectSets?: {
    '16:9': AspectKeyframeSet;
    '9:16': AspectKeyframeSet;
  };
  outpaintReferenceSrc?: string | null;
  tactile?: TactileRuntimeSettings;
  brandLockup?: BrandLockupConfig;
  conceptSummary: string;
  niche: string;
  placement: PlacementMode;
  aspectRatio: AspectRatioMode;
  keyframeTier: KeyframeTier;
  scrollRunwayVh: number;
  lerpFactor: number;
  safeZoneRule: string;
  compositionLockNotes: string;
  stages: KeyframeStage[];
  mask: MotionMaskSettings;
  fx: AmbientFxSettings;
  showIndicatorDefault: boolean;
  savedAt: number;
}

export interface LivingQaCheck {
  id: 'camera-lock' | 'mask-moat' | 'sticky-css' | 'payload-budget' | 'wordless-a11y';
  title: string;
  status: 'pass' | 'warn' | 'fail';
  metric: string;
  detail: string;
  fixAction?: 'override-drift' | 'apply-moat' | 'enable-wordless' | 'clamp-runway';
  fixLabel?: string;
}

export interface LivingQaReport {
  readyToShip: boolean;
  passCount: number;
  totalCount: number;
  estimatedZipBytes: number;
  splitHtmlBytes: number;
  checks: LivingQaCheck[];
}

export interface StepCompletionMap {
  1: boolean;
  2: boolean;
  3: boolean;
  4: boolean;
  5: boolean;
  6: boolean;
  7: boolean;
  8: boolean;
}
