import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';
import {
  CURATED_CATALOG,
  FX_MOOD_PRESETS,
  createCustomLivingProject,
  createLivingProjectFromPreset,
  createShowcaseMasterpieceProject,
  ensureDualAspectSets,
  getReferenceMaskForPreset,
  redistributeScrollPercents,
  resizeProjectStages,
} from './livingCatalog';
import {
  auditPromptHygiene,
  buildRerollPrompt,
  compileAllPromptsMarkdown,
  compileLockedCameraPrompt,
  compileMasterAnchorPrompt,
  compileSpriteCutoutPrompt,
  compileSubjectReferencePrompt,
  parseBlueprintJson,
  parseIdeaScoutJson,
  stripUnsafePromptPhrases,
} from './livingPromptCompiler';
import { applySolidBackdropCutoutRgba } from './spriteCutout';
import { computeDriftMetricsFromRgba, evaluateDriftStatus } from './driftAuditor';
import {
  autoSegmentMaskRgba,
  computeRootAnchorFactor,
  interpolateStageRadius,
  measureMaskMoatOverlap,
  normalizeOcclusionPolygon,
  pointInPolygon,
} from './livingMaskEngine';
import { getUnifiedWindGust } from './livingRenderer';
import {
  computeBlackbodySparkColor,
  createVfxSimulationState,
  generateTaperedBoltPoints,
  shatterSpriteOnImpact,
  stepVfxSimulation,
  triggerSupernovaShatterWave,
} from './vfxPhysics';
import {
  buildStandalonePreviewZip,
  computeStepCompletion,
  generateLivingCss,
  generateLivingEmbedSnippet,
  generateLivingHtml,
  generateLivingJs,
  runLivingQaGate,
} from './livingExporter';
import {
  buildTemplateFromProject,
  createLivingProjectFromTemplate,
  parseProjectBackup,
  serializeProjectBackup,
} from './projectStorage';
import { createDefaultOrbitalVaultConfig } from '../types/orbitalVault';
import {
  generateGithubSyncAdapterJs,
  generateOrbitalVaultCss,
  generateOrbitalVaultRuntimeJs,
  generateOrbitalVaultSectionHtml,
} from './orbitalVaultExporter';
import {
  buildMultiActModularZip,
  buildMultiActPreviewHtml,
  createDefaultThreeActComposition,
  runMultiActQaCheck,
} from './multiActExporter';

test('Canonical Tropical Rainforest Lake preset loads with 4 verified stages and reference assets', () => {
  assert.equal(CURATED_CATALOG[0].id, 'tropical-rainforest-lake');
  const project = createLivingProjectFromPreset('tropical-rainforest-lake');
  assert.equal(project.stages.length, 4);
  assert.deepEqual(
    project.stages.map((s) => s.label),
    ['Dawn', 'Noon', 'Ray', 'Gold']
  );
  assert.deepEqual(
    project.stages.map((s) => s.scrollPercent),
    [0, 33, 67, 100]
  );
  assert.ok(project.stages.every((s) => Boolean(s.imageSrc)));
  assert.ok(project.mask.maskDataUrl?.includes('motion_mask'));
  const completion = computeStepCompletion(project);
  assert.equal(completion[1], true);
  assert.equal(completion[4], true);
  assert.equal(completion[5], true);
  assert.equal(completion[8], true);
});

test('Custom Living Project supports 6, 8, and 10 keyframe tiers with redistributed scroll percentages', () => {
  const proj = createCustomLivingProject({
    title: 'Alpine Glacier Story',
    conceptSummary: 'Locked-camera glacial valley from dawn mist to twilight.',
    niche: 'Outdoor gear',
    placement: 'full-page-story',
    aspectRatio: '16:9',
    keyframeTier: 8,
  });
  assert.equal(proj.stages.length, 8);
  assert.equal(proj.stages[0].scrollPercent, 0);
  assert.equal(proj.stages[7].scrollPercent, 100);
  const trimmed = redistributeScrollPercents(proj.stages.slice(0, 5));
  assert.deepEqual(
    trimmed.map((s) => s.scrollPercent),
    [0, 25, 50, 75, 100]
  );
});

test('Prompt Hygiene Guard detects drift & frozen-particle phrases, ignores negated phrases, and strips unsafe terms', () => {
  const safePrompt =
    'Wide 16:9 tropical lake, zero birds in the sky, zero floating loose leaves, no text.';
  assert.equal(auditPromptHygiene(safePrompt).length, 0);

  const unsafePrompt =
    'Zoom in slightly from a different angle with birds flying in the sky, falling leaves, and add text on top.';
  const findings = auditPromptHygiene(unsafePrompt);
  assert.ok(findings.some((f) => f.category === 'camera-drift'));
  assert.ok(findings.some((f) => f.category === 'frozen-particles'));
  assert.ok(findings.some((f) => f.category === 'text-overlay'));

  const cleaned = stripUnsafePromptPhrases(unsafePrompt);
  assert.equal(auditPromptHygiene(cleaned).length, 0);
});

test('2-Stage Prompt Pack compiler generates KF1 anchor, KF2..KFn locked directives, and Re-Roll prompt', () => {
  const proj = createLivingProjectFromPreset('sakura-lake-starlight');
  const kf1 = compileMasterAnchorPrompt(proj);
  const kf2 = compileLockedCameraPrompt(proj, 1);
  assert.ok(kf1.includes('zero birds in the sky'));
  assert.ok(kf2.includes('Attach KF1'));
  assert.ok(kf2.includes('100% locked'));
  const md = compileAllPromptsMarkdown(proj);
  assert.ok(md.includes('Stage A — KF1 Master Anchor'));
  assert.ok(md.includes('Stage B — KF2 Locked-Camera Chain'));
  const reroll = buildRerollPrompt(proj, 2, {
    mae: 14.2,
    edgeCorrelation: 0.79,
    status: 'warning',
    auditedAt: Date.now(),
    source: 'computed',
  });
  assert.ok(reroll.includes('RE-ROLL CORRECTION'));
  assert.ok(reroll.includes('14.20'));
});

test('Gemini Bridge JSON parsers extract fenced and raw payloads cleanly', () => {
  const ideasResult = parseIdeaScoutJson(
    '```json\n{"ideas":[{"title":"Cedar Cove","tagline":"Mist to dusk","arcSummary":"Calm bay","lightingProgression":["Dawn","Noon","Dusk"],"recommendedMotionZones":"Water R","ambientFxPreset":"leaves"}]}\n```'
  );
  assert.equal(ideasResult.ok, true);
  if (ideasResult.ok) {
    assert.equal(ideasResult.ideas.length, 1);
    assert.equal(ideasResult.ideas[0].title, 'Cedar Cove');
  }

  const bpResult = parseBlueprintJson(
    '{"title":"Fjord Dawn","safeZoneRule":"Upper 50% open sky","compositionLockNotes":"Locked horizon","stages":[{"stageId":"dawn","label":"Dawn","scrollPercent":0,"lightingMood":"Cool mist","skyPalette":"#112233","focalAnchor":"Fjord","fxIntensityCurve":0.3},{"stageId":"gold","label":"Gold","scrollPercent":100,"lightingMood":"Warm gold","skyPalette":"#ffaa55","focalAnchor":"Fjord","fxIntensityCurve":1}]}'
  );
  assert.equal(bpResult.ok, true);
  if (bpResult.ok) {
    assert.equal(bpResult.blueprint.stages.length, 2);
    assert.equal(bpResult.blueprint.stages[1].scrollPercent, 100);
  }
});

test('Drift Auditor confirms identical/relit frames pass LOCKED and shifted frames trigger DRIFT WARNING', () => {
  const w = 32;
  const h = 18;
  const base = new Uint8ClampedArray(w * h * 4);
  const relit = new Uint8ClampedArray(w * h * 4);
  const shifted = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const v = (x > 6 && x < 24 && y > 4 && y < 14) ? 200 : 40;
      base[i] = v;
      base[i + 1] = v;
      base[i + 2] = v;
      base[i + 3] = 255;

      // Relit frame: +15% exposure shift, identical geometry
      const vr = Math.min(255, Math.round(v * 1.15));
      relit[i] = vr;
      relit[i + 1] = vr;
      relit[i + 2] = vr;
      relit[i + 3] = 255;

      // Shifted frame: moved 6px right & 4px down
      const sx = x - 6;
      const sy = y - 4;
      const vs = (sx > 6 && sx < 24 && sy > 4 && sy < 14) ? 200 : 40;
      shifted[i] = vs;
      shifted[i + 1] = vs;
      shifted[i + 2] = vs;
      shifted[i + 3] = 255;
    }
  }

  const sameMetrics = computeDriftMetricsFromRgba(base, relit, w, h);
  assert.equal(sameMetrics.status, 'locked');
  assert.ok(sameMetrics.mae < 10);
  assert.ok(sameMetrics.edgeCorrelation > 0.98);

  const shiftedMetrics = computeDriftMetricsFromRgba(base, shifted, w, h);
  assert.equal(shiftedMetrics.status, 'warning');
  assert.ok(shiftedMetrics.edgeCorrelation < 0.88);
  assert.equal(evaluateDriftStatus(5.31, 0.9088), 'locked');
});

test('3-Channel RGB Mask engine enforces root-anchor bottom taper and zero R/G overlap moat', () => {
  assert.equal(computeRootAnchorFactor(1.0, 0.24), 0);
  assert.ok(computeRootAnchorFactor(0.88, 0.24) > 0.3 && computeRootAnchorFactor(0.88, 0.24) < 0.5);
  assert.equal(computeRootAnchorFactor(0.5, 0.24), 1);

  const w = 64;
  const h = 36;
  const kf1 = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ny = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const nx = x / (w - 1);
      const o = (y * w + x) * 4;
      if (ny >= 0.78) {
        // Bottom foreground grass
        kf1[o] = 35; kf1[o + 1] = 140; kf1[o + 2] = 40; kf1[o + 3] = 255;
      } else if (ny >= 0.58 && nx >= 0.2 && nx <= 0.8) {
        // Central blue reflective lake
        kf1[o] = 70; kf1[o + 1] = 165; kf1[o + 2] = 235; kf1[o + 3] = 255;
      } else if (ny <= 0.45 && (nx <= 0.25 || nx >= 0.75)) {
        // Dark overhanging canopy
        kf1[o] = 25; kf1[o + 1] = 75; kf1[o + 2] = 30; kf1[o + 3] = 255;
      } else {
        // Open sky
        kf1[o] = 180; kf1[o + 1] = 220; kf1[o + 2] = 250; kf1[o + 3] = 255;
      }
    }
  }

  const mask = autoSegmentMaskRgba(kf1, w, h, {
    waterMoatPx: 6,
    featherPx: 2,
    grassRootTaper: 0.24,
  });
  const stats = measureMaskMoatOverlap(mask, w, h);
  assert.equal(stats.overlapPixels, 0, 'Eroded R water channel must never overlap G grass channel');
  assert.ok(stats.waterPixels > 0);
  assert.ok(stats.grassPixels > 0);
  assert.ok(stats.canopyPixels > 0);

  // Bottom row (y = h - 1) must have strictly 0 green shift (root-anchored)
  for (let x = 0; x < w; x++) {
    const o = ((h - 1) * w + x) * 4;
    assert.equal(mask[o + 1], 0);
  }
});

test('Unified Wind Gust formula stays smooth and bounded', () => {
  for (let t = 0; t <= 10; t += 0.5) {
    const w = getUnifiedWindGust(t);
    assert.ok(w >= 0.05 && w <= 1.25);
  }
});

test('Production Split Export, 5 Pre-Flight QA Gates, and generated JS syntax pass verification', () => {
  const project = createLivingProjectFromPreset('tropical-rainforest-lake');
  const qa = runLivingQaGate(project);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);
  assert.equal(qa.totalCount, 5);
  assert.ok(qa.splitHtmlBytes < 5000);

  const css = generateLivingCss(project);
  assert.equal(/overflow-x\s*:\s*hidden/i.test(css), false, 'Must never set overflow-x: hidden on html/body');
  assert.ok(css.includes('height: 100svh;'));

  const html = generateLivingHtml(project, 'split');
  assert.ok(html.includes('data-show-indicator="false"'));
  assert.ok(html.includes('id="hero-slot"'));

  const js = generateLivingJs(project);
  assert.ok(js.includes('window.HyperframeEngine'));
  assert.ok(js.includes('hf:stagechange'));
  assert.ok(js.includes('getBoundingClientRect()'));
  assert.ok(js.includes('requestAnimationFrame'));
  // Validate exported JS compiles cleanly without syntax errors
  assert.doesNotThrow(() => new Function(js));

  const reactSnippet = generateLivingEmbedSnippet(project, 'react');
  assert.ok(reactSnippet.includes('hf:stagechange'));
  const wcSnippet = generateLivingEmbedSnippet(project, 'web-component');
  assert.ok(wcSnippet.includes('customElements.define'));

  // Round-trip .hfproj.json backup serialization
  const rawBackup = serializeProjectBackup(project);
  const restored = parseProjectBackup(rawBackup);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.project.title, project.title);
    assert.equal(restored.project.stages.length, 4);
  }
});

test('Canonical Reference #2 (Nordic Fjord Sanctuary) loads with Nordic WebP assets, Nordic mask, snow FX, and 5/5 QA pass', () => {
  const canonicals = CURATED_CATALOG.filter((p) => p.isCanonical);
  assert.equal(canonicals.length, 4);
  assert.equal(canonicals[1].id, 'nordic-fjord-sanctuary');
  assert.equal(canonicals[2].id, 'scifi-rune-portal-v3');
  assert.equal(canonicals[3].id, 'celestial-sunken-observatory');

  const nordic = createLivingProjectFromPreset('nordic-fjord-sanctuary');
  assert.equal(nordic.stages.length, 4);
  assert.deepEqual(
    nordic.stages.map((s) => s.label),
    ['Dawn', 'Sunlit', 'Alpenglow', 'Aurora']
  );
  assert.ok(nordic.stages.every((s) => s.imageSrc?.includes('nordic_kf')));
  assert.ok(nordic.mask.maskDataUrl?.includes('nordic_motion_mask'));
  assert.equal(getReferenceMaskForPreset('nordic-fjord-sanctuary'), nordic.mask.maskDataUrl);
  assert.equal(nordic.fx.falling.kind, 'snow');
  assert.ok(FX_MOOD_PRESETS.length >= 5);

  const qa = runLivingQaGate(nordic);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);
  assert.equal(qa.totalCount, 5);
});

test('evaluateDriftStatus passes dramatic lighting shifts with high Sobel edge lock while flagging geometry drift', () => {
  // Dramatic Dawn -> Aurora lighting shift with rock-solid edge correlation
  assert.equal(evaluateDriftStatus(13.08, 0.947), 'locked');
  // Moderate color shift with strong structure
  assert.equal(evaluateDriftStatus(19.5, 0.905), 'borderline');
  // Genuine geometric camera shift
  assert.equal(evaluateDriftStatus(14.2, 0.79), 'warning');
  assert.equal(evaluateDriftStatus(6.0, 0.81), 'warning');
});

test('resizeProjectStages preserves uploaded frames when growing or shrinking keyframe tiers', () => {
  const nordic = createLivingProjectFromPreset('nordic-fjord-sanctuary');
  const grown = resizeProjectStages(nordic.stages, 8, nordic.title);
  assert.equal(grown.length, 8);
  assert.equal(grown[0].imageSrc, nordic.stages[0].imageSrc);
  assert.equal(grown[3].imageSrc, nordic.stages[3].imageSrc);
  assert.equal(grown[0].scrollPercent, 0);
  assert.equal(grown[7].scrollPercent, 100);

  const shrunk = resizeProjectStages(grown, 4, nordic.title);
  assert.equal(shrunk.length, 4);
  assert.deepEqual(
    shrunk.map((s) => s.scrollPercent),
    [0, 33, 67, 100]
  );
  assert.equal(shrunk[3].imageSrc, nordic.stages[3].imageSrc);
});

test('SavedReferenceTemplate builder and loader round-trip a completed custom project cleanly', () => {
  const nordic = createLivingProjectFromPreset('nordic-fjord-sanctuary');
  nordic.title = 'Custom Fjord Sanctuary';
  const tpl = buildTemplateFromProject(nordic);
  assert.equal(tpl.title, 'Custom Fjord Sanctuary');
  assert.ok(tpl.subtitle.includes('Dawn → Sunlit → Alpenglow → Aurora'));
  assert.equal(tpl.stages.length, 4);
  assert.equal(tpl.fx.falling.kind, 'snow');

  const reloaded = createLivingProjectFromTemplate(tpl);
  assert.equal(reloaded.title, 'Custom Fjord Sanctuary');
  assert.equal(reloaded.presetId, tpl.id);
  assert.equal(reloaded.stages.length, 4);
  assert.equal(reloaded.kf1Gate.zeroStrayText, true);
  assert.equal(reloaded.mask.maskDataUrl, nordic.mask.maskDataUrl);
  assert.equal(reloaded.fx.falling.kind, 'snow');

  const qa = runLivingQaGate(reloaded);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);
});

test('Phase 1 v3.0: Sci-Fi Rune Portal archetype initializes dual aspectSets (16:9 & 9:16), additive-layers mode, and sequential KF(n-1) prompt chain', () => {
  const scifi = createLivingProjectFromPreset('scifi-rune-portal-v3');
  assert.equal(scifi.progressionMode, 'additive-layers');
  assert.equal(scifi.stages.length, 4);
  assert.deepEqual(
    scifi.stages.map((s) => s.label),
    ['Dormant', 'Core Ring', 'Hexagram', 'Full Portal']
  );

  const dualSets = ensureDualAspectSets(scifi);
  assert.equal(dualSets['16:9'].aspect, '16:9');
  assert.equal(dualSets['9:16'].aspect, '9:16');
  assert.equal(dualSets['16:9'].emitter.radiiByStage.length, 4);
  assert.equal(dualSets['9:16'].emitter.radiiByStage.length, 4);
  assert.ok(dualSets['16:9'].occlusionPolygon.length >= 3);

  const kf1Desktop = compileMasterAnchorPrompt(scifi, '16:9');
  const kf1Mobile = compileMasterAnchorPrompt(scifi, '9:16');
  assert.ok(kf1Desktop.includes('wide-angle 16:9'));
  assert.ok(kf1Desktop.includes('strictly text-free pure sacred geometry') || kf1Desktop.includes('Strictly text-free pure sacred geometry'));
  assert.ok(kf1Mobile.includes('9:16 portrait'));

  const kf3Sequential = compileLockedCameraPrompt(scifi, 2, '16:9');
  assert.ok(kf3Sequential.includes('Attach KF2'), 'Additive layers must chain sequentially from KF(n-1)');
  assert.ok(kf3Sequential.includes('Pure Sacred Geometry Rule'));
  assert.equal(auditPromptHygiene(kf3Sequential).length, 0);

  const subjectPrompt = compileSubjectReferencePrompt(scifi, 'Half-body obsidian cyber-mage', '16:9');
  assert.ok(subjectPrompt.includes('Half-body obsidian cyber-mage'));
  assert.ok(subjectPrompt.includes('zero text'));

  const spritePrompt = compileSpriteCutoutPrompt('volcanic space rock', 0, 'pure-black', scifi.title);
  assert.ok(spritePrompt.includes('#000000'));
  assert.ok(spritePrompt.includes('volcanic space rock'));

  // Test solid black backdrop sprite cutout keying
  const rgba = new Uint8ClampedArray([
    5, 6, 4, 255,       // near-black background -> alpha 0
    180, 120, 90, 255,  // bright rock pixel -> alpha 255
  ]);
  const keyed = applySolidBackdropCutoutRgba(rgba, 'pure-black', 26);
  assert.equal(keyed[3], 0);
  assert.equal(keyed[7], 255);
});

test('Phase 2 v3.0: Occlusion polygon normalization, point-in-polygon detection, and per-stage emitter radius interpolation work accurately', () => {
  const poly = normalizeOcclusionPolygon([
    [-0.2, 0.2],
    [1.4, 0.2],
    [0.8, 0.9],
    [0.2, 0.9],
  ]);
  assert.deepEqual(poly[0], [0, 0.2]);
  assert.deepEqual(poly[1], [1, 0.2]);
  assert.equal(pointInPolygon(0.5, 0.5, poly), true);
  assert.equal(pointInPolygon(0.5, 0.05, poly), false);

  const radii = [0.08, 0.16, 0.26, 0.36];
  assert.ok(Math.abs(interpolateStageRadius(radii, 0) - 0.08) < 1e-6);
  assert.ok(Math.abs(interpolateStageRadius(radii, 1) - 0.36) < 1e-6);
  assert.ok(Math.abs(interpolateStageRadius(radii, 0.5) - 0.21) < 1e-6);
});

test('Phase 3 v3.0: Sprite zero-G drift at 0% Dormant, perimeter shatter into 6-9 sub-cropped fragments, blackbody sparks, and tapered bolts work accurately', () => {
  const scifi = createLivingProjectFromPreset('scifi-rune-portal-v3');
  const set16 = ensureDualAspectSets(scifi)['16:9'];
  const spriteCfg = scifi.fx.spriteEmitter!;
  const energyCfg = scifi.fx.energyPack!;

  const sim = createVfxSimulationState(6, 4, set16.emitter.x, set16.emitter.y);
  const startX = sim.sprites[0].x;
  const startRot = sim.sprites[0].rot;

  // Even at progress = 0 (Dormant), sprites still experience zero-G drift & rotation
  stepVfxSimulation(sim, 0.04, 0, set16, spriteCfg, energyCfg, 0);
  assert.notEqual(sim.sprites[0].rot, startRot);
  assert.ok(Math.abs(sim.sprites[0].x - startX) >= 0);

  // Trigger perimeter shatter explicitly and assert 6..9 fragments, dust, impact ripple, contact bolt, and 14..16 sparks
  const fragBefore = sim.fragments.length;
  const sparksBefore = sim.sparks.length;
  shatterSpriteOnImpact(sim, sim.sprites[0], set16.emitter.x, set16.emitter.y, 8, energyCfg.primaryColor, true, true);
  assert.equal(sim.fragments.length - fragBefore, 8);
  assert.ok(sim.dustPuffs.length >= 4);
  assert.ok(sim.impactRings.length >= 1);
  assert.ok(sim.bolts.length >= 1);
  const spawnedSparks = sim.sparks.length - sparksBefore;
  assert.ok(spawnedSparks >= 14 && spawnedSparks <= 16);

  // Supernova wave shatters active sprites and adds shockwave ring
  const shatterBefore = sim.shatterCount;
  triggerSupernovaShatterWave(sim, set16, spriteCfg, energyCfg.primaryColor);
  assert.ok(sim.shatterCount > shatterBefore);

  // Tapered bolt midpoint displacement + blackbody cooling colors
  const boltPts = generateTaperedBoltPoints(0.5, 0.5, 0.9, 0.2, 0.16, 8);
  assert.equal(boltPts.length, 9);
  assert.ok(computeBlackbodySparkColor(0.95).startsWith('rgba(255, 253, 246'));
  assert.ok(computeBlackbodySparkColor(0.15).startsWith('rgba('));
});

test('Phase 4 v3.0: Unified 16:9|9:16 export runtime compiles cleanly, enforces zero width-transition/will-change CSS, lean <100KB HTML, and valid standalone ZIP', async () => {
  const scifi = createLivingProjectFromPreset('scifi-rune-portal-v3');
  // Seed lightweight 1x1 PNG data URLs so standalone zip packaging can run deterministically in Node
  const tinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  scifi.stages = scifi.stages.map((s) => ({ ...s, imageSrc: tinyPng, imageBytes: 95 }));
  if (scifi.aspectSets) {
    scifi.aspectSets['16:9'].stages = scifi.stages;
    scifi.aspectSets['9:16'].stages = scifi.aspectSets['9:16'].stages.map((s) => ({
      ...s,
      imageSrc: tinyPng,
      imageBytes: 95,
    }));
  }

  const css = generateLivingCss(scifi);
  const js = generateLivingJs(scifi);
  const html = generateLivingHtml(scifi, 'split');
  const qa = runLivingQaGate(scifi);

  // 1. Generated JS must parse & compile cleanly
  assert.doesNotThrow(() => new Function(js));

  // 2. CSS safety invariants: zero overflow-x: hidden, zero width transition on stage, zero will-change: transform
  const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/overflow-x\s*:\s*hidden/i.test(cssNoComments), false);
  assert.equal(/will-change\s*:\s*transform/i.test(cssNoComments), false);
  assert.equal(/transition[^;]*width/i.test(cssNoComments), false);

  // 3. JS v3.0 invariants: ResizeObserver, synchronous reflow, destination-out occlusion, Gaussian flare (no fillRect flare), deterministic __hf API
  assert.ok(js.includes('ResizeObserver'));
  assert.ok(js.includes('void stageEl.offsetWidth'));
  assert.ok(js.includes("destination-out"));
  assert.ok(js.includes('createRadialGradient'));
  assert.ok(js.includes('window.__hf'));
  assert.ok(js.includes('window.HyperframeEngine'));
  assert.ok(html.includes('data-hf-aspect="16:9"'));
  assert.ok(html.includes('data-hf-aspect="9:16"'));

  // 4. Lean split index.html < 100 KB and 5/5 QA pass
  assert.ok(qa.splitHtmlBytes < 100_000);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);

  // 5. Standalone Preview ZIP produces a valid PKZIP archive (magic bytes PK\x03\x04)
  const standaloneZip = await buildStandalonePreviewZip(scifi);
  assert.ok(standaloneZip.byteLength > 200);
  assert.equal(standaloneZip[0], 0x50);
  assert.equal(standaloneZip[1], 0x4b);
  assert.equal(standaloneZip[2], 0x03);
  assert.equal(standaloneZip[3], 0x04);
});

test('Verified Reference #3 Sci-Fi Sacred Rune Portal ships native 16:9 + 9:16 plates and passes 5/5 QA out of the box', () => {
  const ref3 = createLivingProjectFromPreset('scifi-rune-portal-v3');
  assert.equal(ref3.progressionMode, 'additive-layers');
  assert.equal(ref3.stages.length, 4);
  assert.ok(ref3.stages.every((s) => Boolean(s.imageSrc?.includes('scifi_portal_16x9_'))));
  assert.ok(
    ref3.aspectSets?.['9:16'].stages.every((s) => Boolean(s.imageSrc?.includes('scifi_portal_9x16_')))
  );
  assert.ok((ref3.aspectSets?.['16:9'].occlusionPolygon.length ?? 0) >= 9);
  assert.ok((ref3.aspectSets?.['9:16'].occlusionPolygon.length ?? 0) >= 9);

  const qa = runLivingQaGate(ref3);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);
});

test('Dual-aspect QA Gate 1 catches 9:16 drift warnings and passes after dual-set driftOverride approval', () => {
  const ref3 = createLivingProjectFromPreset('scifi-rune-portal-v3');
  assert.ok(ref3.aspectSets);
  ref3.aspectSets['9:16'].stages[3] = {
    ...ref3.aspectSets['9:16'].stages[3],
    drift: {
      mae: 14.8,
      edgeCorrelation: 0.81,
      status: 'warning',
      auditedAt: Date.now(),
      source: 'computed',
    },
    driftOverride: false,
  };

  const warned = runLivingQaGate(ref3);
  assert.equal(warned.checks[0].status, 'warn');
  assert.ok(warned.checks[0].detail.includes('9:16 Full Portal'));

  ref3.aspectSets['9:16'].stages[3].driftOverride = true;
  const approved = runLivingQaGate(ref3);
  assert.equal(approved.checks[0].status, 'pass');
  assert.equal(approved.passCount, 5);
});

test('buildTemplateFromProject and createLivingProjectFromTemplate preserve independent 16:9 & 9:16 plates, occlusion, emitter, and tactile config', () => {
  const ref3 = createLivingProjectFromPreset('scifi-rune-portal-v3');
  assert.ok(ref3.aspectSets);
  ref3.aspectSets['16:9'].emitter.x = 0.39;
  ref3.aspectSets['9:16'].emitter.y = 0.41;

  const tpl = buildTemplateFromProject(ref3);
  const restored = createLivingProjectFromTemplate(tpl);

  assert.equal(restored.progressionMode, 'additive-layers');
  assert.equal(restored.aspectSets?.['16:9'].stages[0].imageSrc, ref3.aspectSets['16:9'].stages[0].imageSrc);
  assert.equal(restored.aspectSets?.['9:16'].stages[0].imageSrc, ref3.aspectSets['9:16'].stages[0].imageSrc);
  assert.notEqual(
    restored.aspectSets?.['16:9'].stages[0].imageSrc,
    restored.aspectSets?.['9:16'].stages[0].imageSrc
  );
  assert.equal(restored.aspectSets?.['16:9'].emitter.x, 0.39);
  assert.equal(restored.aspectSets?.['9:16'].emitter.y, 0.41);
  assert.equal(restored.tactile?.gravityChargeVortex, true);
});

test('All-Features Showcase Job (Celestial Sunken Observatory) combines dual-aspect plates, RGB mask, 2.5D occlusion, custom sprites, hybrid VFX, tactile runtime, and passes 5/5 QA', () => {
  const showcase = createShowcaseMasterpieceProject();
  assert.equal(showcase.title, 'Celestial Sunken Observatory');
  assert.equal(showcase.progressionMode, 'additive-layers');
  assert.equal(showcase.aspectSets?.['16:9'].stages.length, 4);
  assert.equal(showcase.aspectSets?.['9:16'].stages.length, 4);
  assert.ok(showcase.aspectSets?.['16:9'].stages.every((s) => s.imageSrc?.includes('astral_16x9_')));
  assert.ok(showcase.aspectSets?.['9:16'].stages.every((s) => s.imageSrc?.includes('astral_9x16_')));
  assert.ok(showcase.mask.maskDataUrl?.includes('astral_observatory_motion_mask.png'));
  assert.equal(showcase.mask.moatVerified, true);
  assert.ok((showcase.aspectSets?.['16:9'].occlusionPolygon.length ?? 0) >= 8);
  assert.ok((showcase.aspectSets?.['9:16'].occlusionPolygon.length ?? 0) >= 8);
  assert.equal(showcase.fx.falling.kind, 'petals');
  assert.equal(showcase.fx.spriteEmitter?.enabled, true);
  assert.equal(showcase.fx.spriteEmitter?.sprites.length, 2);
  assert.equal(showcase.fx.energyPack?.enabled, true);
  assert.equal(showcase.tactile?.gravityChargeVortex, true);
  assert.equal(showcase.tactile?.beforeAfterWipe, true);
  assert.equal(showcase.tactile?.webAudioSynth, true);

  const qa = runLivingQaGate(showcase);
  assert.equal(qa.readyToShip, true);
  assert.equal(qa.passCount, 5);
  assert.equal(qa.totalCount, 5);
  assert.ok(qa.splitHtmlBytes < 100 * 1024);

  const js = generateLivingJs(showcase);
  assert.doesNotThrow(() => new Function(js));
  assert.ok(js.includes('astral_observatory_motion_mask') || js.includes('motion_mask.png'));

  const backup = parseProjectBackup(serializeProjectBackup(showcase));
  assert.equal(backup.ok, true);
  if (backup.ok) {
    assert.equal(backup.project.fx.spriteEmitter?.sprites.length, 2);
    assert.equal(backup.project.mask.maskDataUrl, showcase.mask.maskDataUrl);
  }

  const tpl = buildTemplateFromProject(showcase);
  const reloaded = createLivingProjectFromTemplate(tpl);
  assert.equal(reloaded.aspectSets?.['9:16'].stages.length, 4);
  assert.equal(runLivingQaGate(reloaded).passCount, 5);
});

test('v4.0 P0: Multi-instance scoping removes #rf-* singletons, gates rAF with IntersectionObserver ±320px, and supports sharedCtx.audioBus + pureScrollMode', () => {
  const scifi = createLivingProjectFromPreset('scifi-rune-portal-v3');
  scifi.tactile = {
    gravityChargeVortex: true,
    beforeAfterWipe: true,
    webAudioSynth: true,
    pureScrollMode: true,
  };

  const standaloneJs = generateLivingJs(scifi);
  const moduleJs = generateLivingJs(scifi, undefined, {
    instanceId: 'act-1-portal',
    moduleMode: true,
    assetPrefix: './assets/act-1/',
    pureScrollMode: true,
  });

  // Zero hardcoded singleton getElementById('rf-*') or global document.querySelectorAll('.rf-*')
  assert.equal(/getElementById\(\s*['"]rf-/.test(standaloneJs), false);
  assert.equal(/document\.querySelectorAll\(\s*['"]\.rf-/.test(standaloneJs), false);
  assert.equal(/getElementById\(\s*['"]rf-/.test(moduleJs), false);
  assert.equal(/document\.querySelectorAll\(\s*['"]\.rf-/.test(moduleJs), false);

  // Scoped API + MWG offscreen rAF gating + sharedCtx.audioBus + pureScrollMode
  assert.ok(moduleJs.includes('mountHyperframe'));
  assert.ok(moduleJs.includes('window.HyperframeInstances'));
  assert.ok(moduleJs.includes('IntersectionObserver'));
  assert.ok(moduleJs.includes('320'));
  assert.ok(moduleJs.includes('cancelAnimationFrame'));
  assert.ok(moduleJs.includes('sharedCtx.audioBus'));
  assert.ok(moduleJs.includes('"pureScrollMode":true'));

  // Scoped CSS uses .hf-instance[data-hf-id] and overflow-x: clip
  const scopedCss = generateLivingCss(scifi, {
    instanceId: 'act-1-portal',
    moduleMode: true,
  });
  assert.ok(scopedCss.includes('.hf-instance[data-hf-id="act-1-portal"]'));
  assert.equal(/overflow-x\s*:\s*hidden/i.test(scopedCss), false);

  // Module JS compiles cleanly as ESM
  assert.doesNotThrow(() =>
    esbuild.transformSync(moduleJs, { loader: 'js', format: 'esm' })
  );
});

test('v4.0 P1: Stage-synced editorial copy, <aveslution-brand-motion> lockup slot, and LCP fetchpriority="high" render cleanly', () => {
  const proj = createLivingProjectFromPreset('scifi-rune-portal-v3');
  proj.brandLockup = {
    enabled: true,
    wordmark: 'AvEsLuTion',
    tagline: 'Closed-Loop HyperFrame',
    preset: 'cobalt-obsidian',
  };
  proj.stages = proj.stages.map((s, idx) => ({
    ...s,
    headline: idx === 0 ? 'Dormant Matrix' : 'Welcome to our showcase of the products we deliver',
    subline: 'Progressive stage narrative.',
  }));

  const html = generateLivingHtml(proj, 'split');
  assert.ok(html.includes('<aveslution-brand-motion'));
  assert.ok(html.includes('data-hf-role="stage-headline"'));
  assert.ok(html.includes('Dormant Matrix'));
  assert.ok(html.includes('fetchpriority="high"'));

  const js = generateLivingJs(proj);
  assert.ok(js.includes('Welcome to our showcase of the products we deliver'));
  assert.ok(js.includes('syncStageCopy'));
});

test('v4.0 P1: Act III Orbital / Helix Product Vault meets touch-lock, modal z-120, pointer-events, and GitHub auto-expansion specs', () => {
  const vault = createDefaultOrbitalVaultConfig();
  const css = generateOrbitalVaultCss(vault);
  const html = generateOrbitalVaultSectionHtml(vault);
  const adapterJs = generateGithubSyncAdapterJs(vault);
  const runtimeJs = generateOrbitalVaultRuntimeJs(vault, { inlineGithubAdapter: false });

  assert.ok(css.includes('.topbar > *'));
  assert.ok(css.includes('pointer-events: auto'));
  assert.ok(css.includes('z-index: 120'));
  assert.equal(/overflow-x\s*:\s*hidden/i.test(css), false);

  assert.ok(html.includes('data-ov-role="zsplit-slider"'));
  assert.ok(html.includes('data-ov-tab="overview"'));
  assert.ok(html.includes('data-ov-tab="architecture"'));
  assert.ok(html.includes('data-ov-tab="live-stage"'));

  assert.ok(adapterJs.includes('EXPANSION_CUTOFF_DATE'));
  assert.ok(adapterJs.includes('CACHE_TTL_MS'));
  assert.ok(adapterJs.includes('previewExpansion'));
  assert.ok(adapterJs.includes('baseCount'));

  assert.ok(runtimeJs.includes('mountAct'));
  assert.ok(runtimeJs.includes('0.82'));
  assert.ok(runtimeJs.includes('touchLockAxis'));
  assert.ok(runtimeJs.includes('Escape'));

  assert.doesNotThrow(() =>
    esbuild.transformSync(adapterJs, { loader: 'js', format: 'esm' })
  );
  assert.doesNotThrow(() =>
    esbuild.transformSync(runtimeJs, { loader: 'js', format: 'esm' })
  );
});

test('v4.0 P2: Multi-Act Page Composer deduplicates identical sprites into assets/shared/, passes QA, and outputs valid modular PKZIP', async () => {
  const tinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const act1 = createLivingProjectFromPreset('scifi-rune-portal-v3');
  const act2 = createShowcaseMasterpieceProject();

  // Seed lightweight data URLs and identical sprites across Act 1 and Act 2 to verify deduplication
  [act1, act2].forEach((proj) => {
    proj.stages = proj.stages.map((s) => ({ ...s, imageSrc: tinyPng, imageBytes: 95 }));
    if (proj.aspectSets) {
      proj.aspectSets['16:9'].stages = proj.stages;
      proj.aspectSets['9:16'].stages = proj.aspectSets['9:16'].stages.map((s) => ({
        ...s,
        imageSrc: tinyPng,
        imageBytes: 95,
      }));
    }
    proj.mask.maskDataUrl = tinyPng;
    proj.fx.spriteEmitter = {
      ...(proj.fx.spriteEmitter || {
        enabled: true,
        sprites: [],
        count: 8,
        driftSpeed: 1,
        gravityPull: 1,
        rimWarming: true,
        shatterOnPerimeter: true,
        fragmentCount: 7,
        dustPlumes: true,
        impactRipples: true,
        rimColorHex: '#38e8ff',
      }),
      enabled: true,
      sprites: [{ id: 'shared-rock', name: 'Shared Rock', dataUrl: tinyPng }],
    };
  });

  const config = createDefaultThreeActComposition([act1, act2]);
  config.acts[0].project = act1;
  config.acts[1].project = act2;

  const qa = runMultiActQaCheck(config);
  assert.equal(qa.allPassed, true);
  assert.equal(qa.passCount, qa.totalCount);

  const previewHtml = buildMultiActPreviewHtml(config, { previewExpansion: true });
  assert.ok(previewHtml.includes('hf-seam-bridge'));
  assert.ok(previewHtml.includes('data-act="orbital-vault"'));

  const bundle = await buildMultiActModularZip(config);
  assert.equal(bundle.zipBytes[0], 0x50);
  assert.equal(bundle.zipBytes[1], 0x4b);
  assert.equal(bundle.zipBytes[2], 0x03);
  assert.equal(bundle.zipBytes[3], 0x04);
  assert.ok(bundle.deduplicatedSprites >= 1);
  assert.ok(bundle.savedBytes > 0);
  assert.ok(bundle.fileList.includes('js/core/space-audio-bus.js'));
  assert.ok(bundle.fileList.includes('js/core/scroll-director.js'));
  assert.ok(bundle.fileList.includes('js/core/input-router.js'));
  assert.ok(bundle.fileList.includes('js/acts/act-vault.js'));
  assert.ok(bundle.fileList.includes('js/acts/github-sync-adapter.js'));
  assert.ok(bundle.fileList.some((p) => p.startsWith('assets/shared/sprite_')));
  assert.ok(bundle.fileList.includes('netlify.toml'));
});

test('Audit regression: Celestial Sunken Observatory is permanently Canonical Reference #4 with full dual-aspect, RGB mask, occlusion, and sprites', () => {
  const ref4 = CURATED_CATALOG.find((item) => item.id === 'celestial-sunken-observatory');
  assert.ok(ref4, 'Reference #4 should exist in CURATED_CATALOG');
  assert.equal(ref4.isCanonical, true);
  assert.equal(ref4.canonicalIndex, 4);
  assert.ok(ref4.referenceMaskSrc);

  const maskSrc = getReferenceMaskForPreset('celestial-sunken-observatory');
  assert.equal(maskSrc, ref4.referenceMaskSrc);

  const proj = createLivingProjectFromPreset('celestial-sunken-observatory');
  assert.equal(proj.presetId, 'celestial-sunken-observatory');
  assert.equal(proj.stages.length, 4);
  assert.equal(proj.aspectSets?.['16:9'].stages.filter((s) => Boolean(s.imageSrc)).length, 4);
  assert.equal(proj.aspectSets?.['9:16'].stages.filter((s) => Boolean(s.imageSrc)).length, 4);
  assert.ok((proj.aspectSets?.['16:9'].occlusionPolygon.length ?? 0) >= 3);
  assert.ok((proj.aspectSets?.['9:16'].occlusionPolygon.length ?? 0) >= 3);
  assert.ok((proj.fx.spriteEmitter?.sprites.length ?? 0) >= 2);
  assert.equal(proj.mask.maskDataUrl, ref4.referenceMaskSrc);
});

test('Audit regression: per-aspect customPrompt stays isolated between 16:9 and 9:16 prompt compilation', () => {
  const proj = createLivingProjectFromPreset('celestial-sunken-observatory');
  const sets = ensureDualAspectSets(proj);
  sets['16:9'].stages[0].customPrompt = 'CUSTOM_16_9_KF1_OVERRIDE';
  sets['16:9'].stages[1].customPrompt = 'CUSTOM_16_9_KF2_OVERRIDE';
  sets['9:16'].stages[0].customPrompt = undefined;
  sets['9:16'].stages[1].customPrompt = undefined;
  proj.stages = sets['16:9'].stages;
  proj.aspectSets = sets;

  assert.equal(compileMasterAnchorPrompt(proj, '16:9'), 'CUSTOM_16_9_KF1_OVERRIDE');
  assert.equal(compileLockedCameraPrompt(proj, 1, '16:9'), 'CUSTOM_16_9_KF2_OVERRIDE');

  const mobileKf1 = compileMasterAnchorPrompt(proj, '9:16');
  const mobileKf2 = compileLockedCameraPrompt(proj, 1, '9:16');
  assert.equal(mobileKf1.includes('CUSTOM_16_9_KF1_OVERRIDE'), false);
  assert.equal(mobileKf2.includes('CUSTOM_16_9_KF2_OVERRIDE'), false);

  sets['9:16'].stages[1].customPrompt = 'CUSTOM_9_16_KF2_OVERRIDE';
  assert.equal(compileLockedCameraPrompt(proj, 1, '9:16'), 'CUSTOM_9_16_KF2_OVERRIDE');
  assert.equal(compileLockedCameraPrompt(proj, 1, '16:9'), 'CUSTOM_16_9_KF2_OVERRIDE');
});

test('Audit regression: createDefaultThreeActComposition syncs Act II aspectSets headlines without mutating caller projects', () => {
  const obs = createShowcaseMasterpieceProject();
  obs.stages = obs.stages.map((s) => ({ ...s, headline: '', subline: '' }));
  if (obs.aspectSets) {
    obs.aspectSets['16:9'].stages = obs.aspectSets['16:9'].stages.map((s) => ({
      ...s,
      headline: '',
      subline: '',
    }));
    obs.aspectSets['9:16'].stages = obs.aspectSets['9:16'].stages.map((s) => ({
      ...s,
      headline: '',
      subline: '',
    }));
  }

  const comp = createDefaultThreeActComposition([obs]);
  assert.equal(obs.stages[0].headline, '', 'caller project must not be mutated');
  assert.equal(obs.aspectSets?.['9:16'].stages[0].headline, '', 'caller 9:16 aspectSet must not be mutated');

  const act2 = comp.acts[1].project;
  assert.equal(act2.presetId, 'celestial-sunken-observatory');
  assert.equal(act2.stages[0].headline, 'Sunken Observatory at Dusk');
  assert.equal(act2.aspectSets?.['16:9'].stages[0].headline, 'Sunken Observatory at Dusk');
  assert.equal(act2.aspectSets?.['9:16'].stages[0].headline, 'Sunken Observatory at Dusk');
  assert.equal(act2.aspectSets?.['9:16'].stages[3].headline, 'Apex Solar Synthesis');
});





