import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNetlifyConfigFiles,
  createDefaultComposition,
  evaluateCompositionAt,
  generateMultiSceneStoryHtml,
  getCompositionTotalDuration,
  parseComposition,
  projectHotspotToViewport,
  quantizeTime,
  serializeComposition,
  viewportPointToHotspot,
} from './compositionEngine.ts';
import { estimateScrimContrastRatio, runPreExportQaGate } from './qaGate.ts';
import { createInitialSampleItems } from './sampleMedia.ts';
import {
  buildCanvasColorFilter,
  COLOR_GRADE_PRESETS,
  getColorGradePreset,
  resolveColorGrade,
} from './shaderTransitions.ts';
import type { EmbedOptions } from '../types/hyperframe.ts';

const DEFAULT_EMBED: EmbedOptions = {
  framework: 'html5',
  embedPlacement: 'scroll-backdrop',
  deliveryMode: 'cdn',
  layoutMode: 'fluid',
  aspectRatioLock: true,
  includeLqip: true,
  includeFrameBorder: true,
  borderRadius: 8,
  cdnBaseUrl: 'https://cdn.aveslution.com/hyperframes',
  caption: '',
  includeAllBatch: false,
};

test('quantizeTime snaps timestamps deterministically to frame grid', () => {
  assert.equal(quantizeTime(1.016, 30), 1);
  assert.equal(quantizeTime(1.0334, 30), Math.round(1.0334 * 30) / 30);
  assert.equal(quantizeTime(-2, 30), 0);
  assert.equal(quantizeTime(2.5, 60), 2.5);
});

test('evaluateCompositionAt resolves active scenes and shader transition windows accurately', () => {
  const items = createInitialSampleItems();
  const comp = createDefaultComposition(items);
  assert.equal(comp.scenes.length, 3);
  assert.equal(getCompositionTotalDuration(comp), 12);

  // Midpoint of Scene 1 (no transition yet)
  const mid1 = evaluateCompositionAt(comp, 1.5);
  assert.ok(mid1);
  assert.equal(mid1.sceneIndex, 0);
  assert.equal(mid1.transitionActive, false);
  assert.equal(mid1.transitionProgress, 0);

  // Inside 1.0s transition at end of Scene 1 (t = 3.5s -> 50% transition)
  const trans1 = evaluateCompositionAt(comp, 3.5);
  assert.ok(trans1);
  assert.equal(trans1.sceneIndex, 0);
  assert.equal(trans1.nextSceneIndex, 1);
  assert.equal(trans1.transitionActive, true);
  assert.ok(Math.abs(trans1.transitionProgress - 0.5) < 0.05);

  // Scene 3 at t = 9.0s
  const scene3 = evaluateCompositionAt(comp, 9.0);
  assert.ok(scene3);
  assert.equal(scene3.sceneIndex, 2);
});

test('projectHotspotToViewport and viewportPointToHotspot round-trip accurately under zoom, pan, and tilt', () => {
  const cam = {
    scale: 1.24,
    translateXPercent: 8.5,
    translateYPercent: -5.2,
    rotateDeg: -3.5,
  };
  const original = { x: 34.5, y: 41.2 };
  const projected = projectHotspotToViewport(original, cam, 16 / 9);
  assert.equal(projected.visible, true);
  assert.notEqual(projected.x, original.x);
  assert.notEqual(projected.y, original.y);

  const inverted = viewportPointToHotspot({ x: projected.x, y: projected.y }, cam, 16 / 9);
  assert.ok(Math.abs(inverted.x - original.x) < 0.25);
  assert.ok(Math.abs(inverted.y - original.y) < 0.25);
});

test('COLOR_GRADE_PRESETS and resolveColorGrade clamp out-of-range values safely', () => {
  assert.equal(COLOR_GRADE_PRESETS.length, 5);
  const kodak = getColorGradePreset('warm-kodak');
  assert.equal(kodak.preset, 'warm-kodak');
  assert.ok(kodak.warmth > 0);
  assert.ok(kodak.grain > 0);

  const clamped = resolveColorGrade({
    preset: 'noir-matte',
    exposure: 4,
    contrast: -5,
    saturation: 9,
    warmth: -9,
    grain: 5,
  });
  assert.equal(clamped.exposure, 0.5);
  assert.equal(clamped.contrast, 0.7);
  assert.equal(clamped.saturation, 1.6);
  assert.equal(clamped.warmth, -0.4);
  assert.equal(clamped.grain, 0.35);

  const cssFilter = buildCanvasColorFilter(kodak);
  assert.ok(cssFilter.includes('brightness('));
  assert.ok(cssFilter.includes('contrast('));
  assert.ok(cssFilter.includes('sepia('));
});

test('serializeComposition and parseComposition round-trip colorGrade, hotspots, and backward-compatible JSON', () => {
  const items = createInitialSampleItems();
  const comp = createDefaultComposition(items);
  const json = serializeComposition(comp);
  const parsed = parseComposition(json);

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.composition.id, comp.id);
    assert.equal(parsed.composition.scenes.length, comp.scenes.length);
    assert.equal(parsed.composition.scenes[0].transitionOut, comp.scenes[0].transitionOut);
    assert.equal(parsed.composition.scenes[0].colorGrade.preset, 'cobalt-cinema');
    assert.ok(parsed.composition.scenes[0].hotspots.length >= 2);
    assert.equal(parsed.composition.scenes[0].hotspots[1].actionType, 'jump-scene');
  }

  // Backward compatibility: older .hfproj without colorGrade or hotspots
  const legacyParsed = parseComposition(
    JSON.stringify({
      title: 'Legacy',
      scenes: [{ id: 's1', mediaItemId: 'm1', headline: 'Hi' }],
    })
  );
  assert.equal(legacyParsed.ok, true);
  if (legacyParsed.ok) {
    assert.equal(legacyParsed.composition.scenes[0].colorGrade.preset, 'neutral');
    assert.deepEqual(legacyParsed.composition.scenes[0].hotspots, []);
  }

  const bad = parseComposition('{"scenes": []}');
  assert.equal(bad.ok, false);
});

test('runPreExportQaGate computes WCAG AA scrim contrast and emits targeted auto-fix actions', () => {
  const items = createInitialSampleItems();
  const coastal = items.find((i) => i.id === 'sample-coastal-reel')!;

  // Strong dark wash scrim passes WCAG AA (>= 4.5:1)
  assert.ok(estimateScrimContrastRatio('dark-wash', 52) >= 4.5);
  assert.ok(estimateScrimContrastRatio('none', 0) < 4.5);

  const weakItem = {
    ...coastal,
    settings: { ...coastal.settings, scrimStyle: 'dark-wash' as const, scrimOpacity: 10 },
  };
  const report = runPreExportQaGate(weakItem, {
    ...DEFAULT_EMBED,
    embedPlacement: 'scroll-backdrop',
  });
  const inlineReport = runPreExportQaGate(weakItem, {
    ...DEFAULT_EMBED,
    embedPlacement: 'inline-frame',
    aspectRatioLock: false,
  });

  const wcag = report.checks.find((c) => c.id === 'wcag-contrast');
  const safeZone = inlineReport.checks.find((c) => c.id === 'safe-zone');
  assert.equal(wcag?.status, 'warn');
  assert.equal(wcag?.fixAction, 'boost-scrim');
  assert.equal(safeZone?.status, 'warn');
  assert.equal(safeZone?.fixAction, 'enable-aspect-lock');
});

test('generateMultiSceneStoryHtml emits zero-CDN offline HTML with window.__hf, color grading, and interactive hotspots', () => {
  const items = createInitialSampleItems();
  const comp = createDefaultComposition(items);
  // Inject a malicious javascript: hotspot URL to verify sanitization
  comp.scenes[0].hotspots.push({
    id: 'hs-xss-test',
    x: 40,
    y: 40,
    label: 'Untrusted Link',
    detail: 'Should sanitize dangerous protocol.',
    actionType: 'link',
    href: 'javascript:alert(1)',
  });
  const html = generateMultiSceneStoryHtml(comp, items);

  assert.ok(html.includes('<!doctype html>'));
  assert.ok(html.includes('window.__hf = {'));
  assert.ok(html.includes('directional-wipe'));
  assert.ok(html.includes('hotspotsLayer'));
  assert.ok(html.includes('projectPin'));
  assert.ok(html.includes('Basalt Sea Cliffs'));
  assert.ok(html.includes('colorFilter'));
  assert.ok(html.includes('luma-fade'));
  assert.ok(html.includes('applyEase'));
  // Hotspot card sits cleanly above the HUD (bottom: 64px) and closes on scene change
  assert.ok(html.includes('bottom: 64px; right: 16px;'));
  assert.ok(html.includes("hotspotCard.classList.remove('open')"));
  assert.ok(html.includes('id="hf-headline"'));
  assert.ok(html.includes('syncChapterText(idx, sceneA'));
  assert.ok(!html.includes('javascript:alert(1)'));
  // Verify emitted inline JavaScript parses with zero SyntaxErrors
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch && scriptMatch[1].length > 200);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  // Strictly zero external CDN dependencies
  assert.ok(!html.includes('cdn.jsdelivr.net'));
  assert.ok(!html.includes('fonts.googleapis.com'));
  assert.ok(!html.includes('unpkg.com'));

  const netlify = buildNetlifyConfigFiles();
  assert.ok(netlify.netlifyToml.includes('max-age=31536000, immutable'));
  assert.ok(netlify.redirects.includes('/* /index.html 200'));
});

test('generateMultiSceneStoryHtml excludes ephemeral blob URLs and opens safe links inside card without hijacking location', () => {
  const items = createInitialSampleItems();
  const ephemeralItem = {
    ...items[0],
    id: 'upload-ephemeral-blob',
    posterUrl: 'blob:http://localhost:3000/fake-ephemeral-id',
    result: undefined,
  };
  const comp = createDefaultComposition([ephemeralItem]);
  comp.scenes[0].hotspots.push({
    id: 'hs-safe-link',
    x: 65,
    y: 45,
    label: 'Specs Portal',
    detail: 'Open full spec sheet.',
    actionType: 'link',
    href: 'https://aveslution.studio/specs',
  });

  const html = generateMultiSceneStoryHtml(comp, [ephemeralItem]);
  assert.ok(!html.includes('blob:http://localhost:3000/fake-ephemeral-id'));
  assert.ok(html.includes('id="hotspotLink" target="_blank" rel="noopener noreferrer"'));
  assert.ok(!html.includes('window.location.href = hs.href'));

  // Double-digit kicker padding in parseComposition
  const tenScenesJson = JSON.stringify({
    title: 'Ten Scenes',
    scenes: Array.from({ length: 10 }, (_, idx) => ({ id: `s-${idx + 1}` })),
  });
  const parsed = parseComposition(tenScenesJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.composition.scenes[9].kicker, '10 · Scene');
  }
});

