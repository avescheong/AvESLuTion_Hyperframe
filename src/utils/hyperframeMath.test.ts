import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmbedOptions, MediaItem } from '../types/hyperframe';
import {
  applyCameraEasing,
  applyPresetDimensions,
  buildScrimCss,
  calculateLockedDimension,
  calculateLerpFactor,
  calculateRaceFrame,
  calculateResponsiveWidths,
  calculateScrollBackdropState,
  calculateSequenceFrameState,
  clampFocalPoint,
  computeSavings,
  estimateLoadTimeMs,
  estimateSequencePayloadBytes,
  evaluateEmbedReadiness,
  formatBytes,
  formatDuration,
  formatObjectPosition,
  getCameraPresetPatch,
  getDefaultSettings,
  getEffectiveQuality,
  sanitizeSlug,
  stepSmoothedProgress,
  validateDimensions,
} from './hyperframeMath';

test('validateDimensions accepts valid range and rejects out-of-bounds or non-integer values', () => {
  assert.deepEqual(validateDimensions(1280, 720), {
    valid: true,
    widthError: undefined,
    heightError: undefined,
  });

  const tooSmall = validateDimensions(16, 720);
  assert.equal(tooSmall.valid, false);
  assert.ok(tooSmall.widthError?.includes('between 32 and 7680'));
  assert.equal(tooSmall.heightError, undefined);

  const tooLarge = validateDimensions(1280, 9000);
  assert.equal(tooLarge.valid, false);
  assert.equal(tooLarge.widthError, undefined);
  assert.ok(tooLarge.heightError?.includes('between 32 and 7680'));

  const nanInput = validateDimensions(Number.NaN, 480);
  assert.equal(nanInput.valid, false);
  assert.ok(nanInput.widthError?.includes('whole number'));
});

test('focal point clamping and object-position formatting', () => {
  assert.equal(clampFocalPoint(-15), 0);
  assert.equal(clampFocalPoint(140), 100);
  assert.equal(clampFocalPoint(Number.NaN), 50);
  assert.equal(formatObjectPosition(25, 75), '25% 75%');
});

test('calculateScrollBackdropState maps scroll progress, multi-axis camera rig, easing, and edge-safe overscan', () => {
  const start = calculateScrollBackdropState(
    0,
    {
      parallaxStrength: 80,
      parallaxDirection: 'down',
      cameraZoomStart: 1.05,
      cameraZoomEnd: 1.3,
      cameraPanX: 20,
      cameraTiltDeg: 4,
      cameraEasing: 'linear',
    },
    'scroll-scrub',
    10
  );
  const mid = calculateScrollBackdropState(
    0.5,
    {
      parallaxStrength: 80,
      parallaxDirection: 'down',
      cameraZoomStart: 1.05,
      cameraZoomEnd: 1.3,
      cameraPanX: 20,
      cameraTiltDeg: 4,
      cameraEasing: 'linear',
    },
    'scroll-scrub',
    10
  );
  const end = calculateScrollBackdropState(
    1,
    {
      parallaxStrength: 80,
      parallaxDirection: 'down',
      cameraZoomStart: 1.05,
      cameraZoomEnd: 1.3,
      cameraPanX: 20,
      cameraTiltDeg: 4,
      cameraEasing: 'linear',
    },
    'scroll-scrub',
    10
  );

  assert.equal(start.videoTimeSec, 0);
  assert.equal(mid.videoTimeSec, 5);
  assert.equal(end.videoTimeSec, 10);
  assert.equal(mid.translateYPercent, 0);
  assert.equal(mid.translateXPercent, 0);
  assert.equal(mid.rotateDeg, 0);
  assert.ok(start.translateYPercent > 15);
  assert.ok(end.translateYPercent < -15);
  assert.equal(start.translateXPercent, -10);
  assert.equal(end.translateXPercent, 10);
  assert.equal(start.rotateDeg, -2);
  assert.equal(end.rotateDeg, 2);
  // Safe overscan floor guarantees edges never reveal black gaps at 80% parallax + 4 deg tilt
  assert.ok(start.scale > 1.38);

  // Inverted parallax flips Y travel direction
  const invertedStart = calculateScrollBackdropState(
    0,
    { parallaxStrength: 60, parallaxDirection: 'up', cameraEasing: 'linear' },
    'scroll-scrub',
    10
  );
  assert.ok(invertedStart.translateYPercent < 0);

  // Camera presets & easing curves behave deterministically
  const pullPreset = getCameraPresetPatch('pull-reveal');
  assert.ok(pullPreset.cameraZoomStart > pullPreset.cameraZoomEnd);
  assert.equal(pullPreset.parallaxDirection, 'up');

  assert.ok(applyCameraEasing(0.25, 'ease-out') > applyCameraEasing(0.25, 'linear'));
  assert.ok(applyCameraEasing(0.25, 'dramatic') < applyCameraEasing(0.25, 'linear'));
  assert.equal(applyCameraEasing(0.5, 'ease-in-out'), 0.5);

  assert.equal(buildScrimCss('none', 50), 'none');
  assert.ok(buildScrimCss('bottom-gradient', 40).includes('linear-gradient'));
});

test('frame-sequence lerp inertia, frame indexing, optical blending, and payload estimates work accurately', () => {
  // Higher smoothness damping produces a smaller per-frame lerp factor
  const instantLerp = calculateLerpFactor(0);
  const silkyLerp = calculateLerpFactor(75);
  const ultraLerp = calculateLerpFactor(100);
  assert.equal(instantLerp, 1);
  assert.ok(silkyLerp > ultraLerp && silkyLerp < 0.25);

  // Instant mode snaps immediately; damped mode glides smoothly toward target
  assert.equal(stepSmoothedProgress(0, 0.8, 0, 16.67), 0.8);
  const stepped = stepSmoothedProgress(0, 1, 75, 16.67);
  assert.ok(stepped > 0.02 && stepped < 0.35);
  // Snaps cleanly when within epsilon
  assert.equal(stepSmoothedProgress(0.49995, 0.5, 85, 16.67), 0.5);

  // Sequence frame state maps scroll progress onto 1..totalFrames with optional sub-frame blend alpha
  const startFrame = calculateSequenceFrameState(0, 180, true);
  assert.equal(startFrame.frameIndex, 0);
  assert.equal(startFrame.frameNumber, 1);
  assert.equal(startFrame.totalFrames, 180);

  const midBlended = calculateSequenceFrameState(0.5, 120, true);
  assert.equal(midBlended.frameIndex, 59);
  assert.equal(midBlended.nextFrameIndex, 60);
  assert.equal(midBlended.blendAlpha, 0.5);

  const midHard = calculateSequenceFrameState(0.5, 120, false);
  assert.equal(midHard.blendAlpha, 0);

  const endFrame = calculateSequenceFrameState(1, 240, true);
  assert.equal(endFrame.frameIndex, 239);
  assert.equal(endFrame.frameNumber, 240);
  assert.equal(endFrame.nextFrameIndex, 239);

  // Payload estimation scales with frame count and stays reasonable per frame
  const payload = estimateSequencePayloadBytes(64_000, 180, 78);
  assert.ok(payload.perFrameBytes >= 6_000 && payload.perFrameBytes <= 64_000);
  assert.equal(payload.totalBytes, payload.perFrameBytes * 180);
});

test('calculateLockedDimension preserves aspect ratio across width and height edits', () => {
  assert.deepEqual(calculateLockedDimension('width', 960, 1920, 1080), {
    width: 960,
    height: 540,
  });
  assert.deepEqual(calculateLockedDimension('height', 600, 1600, 1200), {
    width: 800,
    height: 600,
  });
});

test('applyPresetDimensions applies named presets and preserves original on custom', () => {
  assert.deepEqual(applyPresetDimensions('card-4-3', 1920, 1080), {
    width: 1200,
    height: 900,
    lockAspect: false,
  });
  assert.deepEqual(applyPresetDimensions('custom', 1920, 1080), {
    width: 1920,
    height: 1080,
    lockAspect: true,
  });
});

test('calculateResponsiveWidths filters out widths larger than target and sorts ascending', () => {
  assert.deepEqual(calculateResponsiveWidths(1200, [1920, 480, 1280, 768]), [480, 768, 1200]);
  assert.deepEqual(calculateResponsiveWidths(1280, [480, 768, 1280]), [480, 768, 1280]);
  assert.deepEqual(calculateResponsiveWidths(400, [480, 768]), [400]);
});

test('computeSavings calculates byte delta and percentage accurately', () => {
  const res = computeSavings(1_000_000, 250_000);
  assert.equal(res.savedBytes, 750_000);
  assert.equal(res.savedPercent, 75);
  assert.equal(res.isSmaller, true);

  const larger = computeSavings(100_000, 120_000);
  assert.equal(larger.isSmaller, false);
  assert.equal(larger.savedPercent, -20);
});

test('estimateLoadTimeMs scales deterministically across network profiles', () => {
  const t3g = estimateLoadTimeMs(375_000, '3g');
  const tWifi = estimateLoadTimeMs(375_000, 'wifi');
  const t4g = estimateLoadTimeMs(375_000, '4g');
  const tBroad = estimateLoadTimeMs(375_000, 'broadband');
  assert.ok(t3g > tWifi);
  assert.ok(tWifi > t4g);
  assert.ok(t4g > tBroad);
  assert.equal(estimateLoadTimeMs(0, '4g'), 0);
});

test('calculateRaceFrame tracks progressive reveal, LQIP visibility, and CLS jump', () => {
  const mid = calculateRaceFrame(250, 2000, 200);
  assert.equal(mid.hyperFinished, true);
  assert.equal(mid.rawFinished, false);
  assert.equal(mid.hyperLqipVisible, true);
  assert.equal(mid.hyperClsScore, 0);
  assert.equal(mid.rawClsScore, 0);
  assert.equal(mid.speedupMultiple, 10);

  const end = calculateRaceFrame(2100, 2000, 200);
  assert.equal(end.rawFinished, true);
  assert.equal(end.rawClsScore, 0.24);
  assert.equal(end.hyperClsScore, 0);
});

test('evaluateEmbedReadiness flags missing aspect lock, contrast scrim, or alt text', () => {
  const item: MediaItem = {
    id: 'test-1',
    name: 'hero.jpg',
    altText: 'Architectural pavilion',
    kind: 'image',
    sourceUrl: '/a.jpg',
    posterUrl: '/a.jpg',
    originalBytes: 800_000,
    originalWidth: 1920,
    originalHeight: 1080,
    settings: getDefaultSettings('image', 1920, 1080),
    status: 'converted',
    progress: 100,
    result: {
      blobUrl: '/a.webp',
      posterUrl: '/a.webp',
      inlineDataUrl: 'data:image/webp;base64,AAA',
      lqipDataUrl: 'data:image/webp;base64,BBB',
      outputBytes: 62_000,
      outputWidth: 1280,
      outputHeight: 720,
      actualMimeType: 'image/webp',
      variants: [],
      convertedAt: 1,
      processingMs: 20,
    },
  };
  const opts: EmbedOptions = {
    framework: 'html5',
    embedPlacement: 'inline-frame',
    deliveryMode: 'cdn',
    layoutMode: 'fluid',
    aspectRatioLock: true,
    includeLqip: true,
    includeFrameBorder: true,
    borderRadius: 8,
    cdnBaseUrl: 'https://cdn.example.com',
    caption: '',
    includeAllBatch: false,
  };

  const passing = evaluateEmbedReadiness(item, opts);
  assert.equal(passing.every((c) => c.status === 'pass'), true);

  const warning = evaluateEmbedReadiness(
    { ...item, altText: '' },
    { ...opts, aspectRatioLock: false }
  );
  assert.equal(warning.find((c) => c.id === 'cls')?.status, 'warn');
  assert.equal(warning.find((c) => c.id === 'contrast')?.status, 'warn');
});

test('formatBytes, formatDuration, sanitizeSlug, and profile quality work deterministically', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1_572_864), '1.50 MB');
  assert.equal(formatDuration(75), '1:15');
  assert.equal(sanitizeSlug('My Hero Banner (Final).PNG'), 'my-hero-banner-final');

  assert.ok(getEffectiveQuality(80, 'fast-load') < 80);
  assert.ok(getEffectiveQuality(80, 'high-detail') > 80);
  assert.equal(getEffectiveQuality(80, 'balanced'), 80);

  const defaults = getDefaultSettings('image', 2560, 1440);
  assert.equal(defaults.width, 1280);
  assert.equal(defaults.height, 720);
  assert.equal(defaults.focalX, 50);
  assert.equal(defaults.focalY, 50);
  assert.equal(defaults.backdropMotion, 'scroll-scrub');
  assert.equal(defaults.scrollEngine, 'frame-sequence');
  assert.equal(defaults.sequenceFrameCount, 120);
  assert.equal(defaults.scrollDamping, 75);
  assert.equal(defaults.scrollRunwayVh, 320);
  assert.equal(defaults.frameBlending, true);
  assert.equal(defaults.format, 'webp');
});
