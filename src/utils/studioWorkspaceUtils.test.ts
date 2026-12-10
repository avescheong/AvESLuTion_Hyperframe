import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeFocalCoverCropRect } from './driftAuditor';
import { createShowcaseMasterpieceProject } from './livingCatalog';
import { createDefaultThreeActComposition, generateCompositionJson } from './multiActExporter';
import { parseCompositionBackup } from './projectStorage';
import {
  computeOptimizationSavings,
  computeResizedDimensions,
  optimizeProjectPlatesForExport,
} from './exportOptimizer';
import {
  buildLoopVideoFilename,
  evaluateLoopSweepProgress,
  getLoopVideoDimensions,
} from './livingLoopVideoExporter';
import {
  cloneProjectSnapshot,
  computeKeyboardScrubProgress,
  createEmptyHistory,
  filterProjectsByQuery,
  findNextPasteSlotIndex,
  findSyncableActIds,
  getDriveSyncTimestamps,
  getSavedStepForProject,
  getSavedUiMode,
  hasUnpushedDriveEdits,
  isActOutOfSync,
  isStudioJsonImportFile,
  normalizeProjectTitle,
  popRedo,
  popUndo,
  pushHistorySnapshot,
  recordProjectDriveSynced,
  reorderStageMedia,
  resolveAltStepJump,
  resolveStep5PaintShortcut,
  saveStepForProject,
  saveUiMode,
  syncActSlotWithProject,
} from './studioWorkspaceUtils';

describe('Studio workspace convenience utilities', () => {
  it('supports bounded undo and redo stacks and clears redo on new edits', () => {
    let history = createEmptyHistory<string>();
    history = pushHistorySnapshot(history, 'v1', 2);
    history = pushHistorySnapshot(history, 'v2', 2);
    history = pushHistorySnapshot(history, 'v3', 2);
    assert.deepEqual(history.past, ['v2', 'v3']);
    assert.deepEqual(history.future, []);

    const u1 = popUndo(history, 'v4', 2);
    assert.ok(u1);
    assert.equal(u1.snapshot, 'v3');
    assert.deepEqual(u1.nextHistory.past, ['v2']);
    assert.deepEqual(u1.nextHistory.future, ['v4']);

    const r1 = popRedo(u1.nextHistory, u1.snapshot, 2);
    assert.ok(r1);
    assert.equal(r1.snapshot, 'v4');
    assert.deepEqual(r1.nextHistory.past, ['v2', 'v3']);
    assert.deepEqual(r1.nextHistory.future, []);

    // Pushing after undo discards redo branch
    const afterBranch = pushHistorySnapshot(u1.nextHistory, 'v3-edited', 2);
    assert.deepEqual(afterBranch.future, []);
    assert.equal(popUndo(createEmptyHistory<string>(), 'v0'), null);
    assert.equal(popRedo(createEmptyHistory<string>(), 'v0'), null);
  });

  it('deep-clones project snapshots safely without mutating the original', () => {
    const project = createShowcaseMasterpieceProject();
    const copy = cloneProjectSnapshot(project);
    copy.title = 'Mutated Copy';
    copy.stages[0].label = 'Changed Stage';
    assert.notEqual(project.title, copy.title);
    assert.notEqual(project.stages[0].label, copy.stages[0].label);
  });

  it('normalizes project titles and generates clean slugs with fallback', () => {
    assert.deepEqual(normalizeProjectTitle('  Aurora   Fjord 2026! ', 'Fallback'), {
      title: 'Aurora Fjord 2026!',
      slug: 'aurora-fjord-2026',
    });
    assert.deepEqual(normalizeProjectTitle('   ', 'Celestial Observatory'), {
      title: 'Celestial Observatory',
      slug: 'celestial-observatory',
    });
  });

  it('filters projects case-insensitively across title, slug, niche, and summary', () => {
    const p1 = createShowcaseMasterpieceProject();
    const p2 = {
      ...cloneProjectSnapshot(p1),
      id: 'proj-nordic',
      title: 'Nordic Fjord Dawn',
      slug: 'nordic-fjord-dawn',
      niche: 'Boutique Arctic Hotel',
      conceptSummary: 'Snowfall over calm mountain fjord',
    };

    assert.equal(filterProjectsByQuery([p1, p2], '').length, 2);
    assert.deepEqual(
      filterProjectsByQuery([p1, p2], 'arctic').map((p) => p.id),
      ['proj-nordic']
    );
    assert.deepEqual(
      filterProjectsByQuery([p1, p2], 'observatory').map((p) => p.id),
      [p1.id]
    );
    assert.equal(filterProjectsByQuery([p1, p2], 'nonexistent-xyz').length, 0);
  });

  it('remembers and validates the last active step per project', () => {
    const map = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, val: string) => {
        map.set(key, val);
      },
    };

    assert.equal(getSavedStepForProject('proj-a', mockStorage), 1);
    saveStepForProject('proj-a', 6, mockStorage);
    saveStepForProject('proj-b', 3, mockStorage);
    assert.equal(getSavedStepForProject('proj-a', mockStorage), 6);
    assert.equal(getSavedStepForProject('proj-b', mockStorage), 3);

    // Invalid stored values fall back safely to Step 1
    mockStorage.setItem('aveslution_hf_v3_last_steps', JSON.stringify({ 'proj-a': 99 }));
    assert.equal(getSavedStepForProject('proj-a', mockStorage), 1);
  });

  it('persists simple/advanced UI mode preference and defaults to simple', () => {
    const map = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, val: string) => {
        map.set(key, val);
      },
    };
    assert.equal(getSavedUiMode(mockStorage), 'simple');
    saveUiMode('advanced', mockStorage);
    assert.equal(getSavedUiMode(mockStorage), 'advanced');
    saveUiMode('simple', mockStorage);
    assert.equal(getSavedUiMode(mockStorage), 'simple');
  });

  it('swaps keyframe media payloads during drag-reorder while keeping stage labels anchored', () => {
    const stages = [
      { stageId: 'kf1', label: '0% Dawn', imageSrc: 'img-1', imageBytes: 100, drift: { status: 'pass' } },
      { stageId: 'kf2', label: '50% Noon', imageSrc: 'img-2', imageBytes: 200, drift: { status: 'pass' } },
      { stageId: 'kf3', label: '100% Dusk', imageSrc: 'img-3', imageBytes: 300, drift: { status: 'warn' }, driftOverride: true },
    ];

    // Reordering slots 1 <-> 2 preserves stage labels and KF1 drift while resetting swapped drift
    const swappedMid = reorderStageMedia(stages, 1, 2);
    assert.equal(swappedMid[1].label, '50% Noon');
    assert.equal(swappedMid[1].imageSrc, 'img-3');
    assert.equal(swappedMid[2].label, '100% Dusk');
    assert.equal(swappedMid[2].imageSrc, 'img-2');
    assert.deepEqual(swappedMid[0].drift, { status: 'pass' });
    assert.equal(swappedMid[1].drift, undefined);
    assert.equal(swappedMid[2].drift, undefined);
    assert.equal(swappedMid[2].driftOverride, false);

    // Moving KF1 clears drift across all stages so every beat re-audits against new anchor
    const swappedAnchor = reorderStageMedia(stages, 0, 1);
    assert.equal(swappedAnchor[0].imageSrc, 'img-2');
    assert.equal(swappedAnchor[1].imageSrc, 'img-1');
    assert.equal(swappedAnchor[2].drift, undefined);
  });

  it('computes clamped keyboard scrub progress for Step 7 shortcuts', () => {
    assert.equal(computeKeyboardScrubProgress(0.2, 'ArrowRight', false), 0.25);
    assert.equal(computeKeyboardScrubProgress(0.2, 'ArrowRight', true), 0.21);
    assert.equal(computeKeyboardScrubProgress(0.02, 'ArrowLeft', false), 0);
    assert.equal(computeKeyboardScrubProgress(0.98, 'ArrowRight', false), 1);
    assert.equal(computeKeyboardScrubProgress(0.45, 'Home'), 0);
    assert.equal(computeKeyboardScrubProgress(0.45, 'End'), 1);
    assert.equal(computeKeyboardScrubProgress(0.45, 'KeyA'), null);
  });

  it('computes focal-point cover crop rects for 16:9 to 9:16 mobile adaptation', () => {
    // 1376x768 (16:9-ish) -> 720x1280 (9:16): sw = 768 * (720/1280) = 432, maxOffset = 944
    const leftCrop = computeFocalCoverCropRect(1376, 768, 720, 1280, 0, 0.5);
    assert.deepEqual(leftCrop, { sx: 0, sy: 0, sw: 432, sh: 768 });

    const centerCrop = computeFocalCoverCropRect(1376, 768, 720, 1280, 0.5, 0.5);
    assert.deepEqual(centerCrop, { sx: 472, sy: 0, sw: 432, sh: 768 });

    const rightCrop = computeFocalCoverCropRect(1376, 768, 720, 1280, 1, 0.5);
    assert.deepEqual(rightCrop, { sx: 944, sy: 0, sw: 432, sh: 768 });

    // Clamps out-of-range focal values cleanly
    const clampedCrop = computeFocalCoverCropRect(1376, 768, 720, 1280, 2.5, -1);
    assert.deepEqual(clampedCrop, { sx: 944, sy: 0, sw: 432, sh: 768 });

    // Portrait source cropped into landscape target uses vertical focalY
    const vertCrop = computeFocalCoverCropRect(720, 1280, 1280, 720, 0.5, 0.25);
    assert.equal(vertCrop.sx, 0);
    assert.equal(vertCrop.sw, 720);
    assert.equal(vertCrop.sh, 405);
    assert.equal(vertCrop.sy, 218.75);
  });

  it('detects JSON project/composition drop files without intercepting images', () => {
    assert.equal(isStudioJsonImportFile('sanctuary.hfproj.json', 'application/json'), true);
    assert.equal(isStudioJsonImportFile('composition.hfcomp.json', ''), true);
    assert.equal(isStudioJsonImportFile('backup.JSON', 'text/plain'), true);
    assert.equal(isStudioJsonImportFile('frame-kf1.webp', 'image/webp'), false);
    assert.equal(isStudioJsonImportFile('keyframe.png', 'image/png'), false);
    assert.equal(isStudioJsonImportFile('photo.jpg', ''), false);
  });

  it('parses canonical and raw .hfcomp.json multi-act composition backups safely', () => {
    const project = createShowcaseMasterpieceProject();
    const comp = createDefaultThreeActComposition([project]);
    const serialized = generateCompositionJson(comp);

    const parsedWrapped = parseCompositionBackup(serialized);
    assert.equal(parsedWrapped.ok, true);
    if (parsedWrapped.ok) {
      assert.equal(parsedWrapped.composition.title, comp.title);
      assert.equal(parsedWrapped.composition.acts.length, comp.acts.length);
    }

    const parsedDirect = parseCompositionBackup(JSON.stringify(comp));
    assert.equal(parsedDirect.ok, true);

    const parsedInvalid = parseCompositionBackup('{"hello":"world"}');
    assert.equal(parsedInvalid.ok, false);
  });

  it('detects out-of-sync Page Composer acts and syncs latest Studio edits cleanly', () => {
    const studioProject = createShowcaseMasterpieceProject();
    const comp = createDefaultThreeActComposition([studioProject]);
    const matchingSlot = comp.acts.find((a) => a.project.id === studioProject.id);
    assert.ok(matchingSlot);

    // Initially synchronized
    assert.equal(isActOutOfSync(matchingSlot.project, studioProject), false);
    assert.deepEqual(findSyncableActIds(comp, [studioProject]), []);

    // Simulate editing project in Guided Studio
    const editedProject = {
      ...cloneProjectSnapshot(studioProject),
      title: 'Celestial Observatory Updated',
      updatedAt: (studioProject.updatedAt || 0) + 5000,
    };
    assert.equal(isActOutOfSync(matchingSlot.project, editedProject), true);
    assert.deepEqual(findSyncableActIds(comp, [editedProject]), [matchingSlot.slotId]);

    // Syncing updates the slot project while keeping slotId, navLabel, and bridgeAfter intact
    const synced = syncActSlotWithProject(comp, matchingSlot.slotId, editedProject);
    const updatedSlot = synced.acts.find((a) => a.slotId === matchingSlot.slotId);
    assert.ok(updatedSlot);
    assert.equal(updatedSlot.project.title, 'Celestial Observatory Updated');
    assert.equal(updatedSlot.navLabel, matchingSlot.navLabel);
    assert.equal(updatedSlot.bridgeAfter, matchingSlot.bridgeAfter);
    assert.deepEqual(findSyncableActIds(synced, [editedProject]), []);
  });

  it('auto-advances to the next empty paste slot and wraps cleanly before falling back sequentially', () => {
    // Empty slots after current index -> picks next empty slot
    assert.equal(
      findNextPasteSlotIndex(
        [{ imageSrc: 'kf1' }, {}, { imageSrc: 'kf3' }, {}],
        0
      ),
      1
    );
    assert.equal(
      findNextPasteSlotIndex(
        [{ imageSrc: 'kf1' }, { imageSrc: 'kf2' }, { imageSrc: 'kf3' }, {}],
        1
      ),
      3
    );
    // Wraps back to earlier empty slot if trailing slots are already filled
    assert.equal(
      findNextPasteSlotIndex(
        [{ imageSrc: 'kf1' }, {}, { imageSrc: 'kf3' }, { imageSrc: 'kf4' }],
        2,
        1
      ),
      1
    );
    // All slots filled -> steps sequentially up to final index
    assert.equal(
      findNextPasteSlotIndex(
        [{ imageSrc: 'kf1' }, { imageSrc: 'kf2' }, { imageSrc: 'kf3' }],
        1
      ),
      2
    );
    assert.equal(
      findNextPasteSlotIndex(
        [{ imageSrc: 'kf1' }, { imageSrc: 'kf2' }, { imageSrc: 'kf3' }],
        2
      ),
      2
    );
  });

  it('resolves Step 5 paint hotkeys and routes Ctrl+Z to mask brushstroke undo', () => {
    assert.equal(resolveStep5PaintShortcut({ key: '1' }), 'water');
    assert.equal(resolveStep5PaintShortcut({ key: '2' }), 'grass');
    assert.equal(resolveStep5PaintShortcut({ key: '3' }), 'canopy');
    assert.equal(resolveStep5PaintShortcut({ key: 'e' }), 'erase');
    assert.equal(resolveStep5PaintShortcut({ key: 'E' }), 'erase');
    assert.equal(resolveStep5PaintShortcut({ key: '4' }), 'erase');
    assert.equal(resolveStep5PaintShortcut({ key: '[' }), 'brush-smaller');
    assert.equal(resolveStep5PaintShortcut({ key: ']' }), 'brush-larger');
    assert.equal(resolveStep5PaintShortcut({ key: 'p' }), 'toggle-live-preview');
    assert.equal(resolveStep5PaintShortcut({ key: 'z', ctrlKey: true }), 'undo-mask');
    assert.equal(resolveStep5PaintShortcut({ key: 'Z', metaKey: true }), 'undo-mask');
    assert.equal(resolveStep5PaintShortcut({ key: 'z', ctrlKey: true, shiftKey: true }), null);
    assert.equal(resolveStep5PaintShortcut({ key: '1', altKey: true }), null);
  });

  it('resolves Alt+1 through Alt+8 quick step jumps across Windows/Linux and macOS', () => {
    assert.equal(resolveAltStepJump({ key: '1', altKey: true }), 1);
    assert.equal(resolveAltStepJump({ key: '5', altKey: true }), 5);
    assert.equal(resolveAltStepJump({ key: '8', altKey: true }), 8);
    // macOS Option+Number emits special characters in key, so Digit1..Digit8 code works too
    assert.equal(resolveAltStepJump({ key: '∞', code: 'Digit5', altKey: true }), 5);
    assert.equal(resolveAltStepJump({ key: '9', code: 'Digit9', altKey: true }), null);
    assert.equal(resolveAltStepJump({ key: '5', altKey: false }), null);
    assert.equal(resolveAltStepJump({ key: '5', altKey: true, ctrlKey: true }), null);
  });

  it('evaluates smooth 0 -> 1 -> 0 loop video sweep curve, dimensions, and filenames', () => {
    assert.ok(Math.abs(evaluateLoopSweepProgress(0) - 0) < 1e-6);
    assert.ok(Math.abs(evaluateLoopSweepProgress(0.25) - 0.5) < 1e-6);
    assert.ok(Math.abs(evaluateLoopSweepProgress(0.5) - 1) < 1e-6);
    assert.ok(Math.abs(evaluateLoopSweepProgress(0.75) - 0.5) < 1e-6);
    assert.ok(Math.abs(evaluateLoopSweepProgress(1) - 0) < 1e-6);
    assert.equal(evaluateLoopSweepProgress(-0.5), 0);
    assert.equal(evaluateLoopSweepProgress(1.5), 0);

    assert.deepEqual(getLoopVideoDimensions('16:9'), { width: 1280, height: 720 });
    assert.deepEqual(getLoopVideoDimensions('9:16'), { width: 720, height: 1280 });

    assert.equal(
      buildLoopVideoFilename('Celestial Observatory', '16:9', 'video/webm;codecs=vp9', 6),
      'celestial-observatory-16x9-6s-loop.webm'
    );
    assert.equal(
      buildLoopVideoFilename('Celestial Observatory', '9:16', 'video/mp4', 6),
      'celestial-observatory-9x16-6s-loop.mp4'
    );
  });

  it('computes WebP optimizer savings and aspect-preserving downscaled dimensions', () => {
    assert.deepEqual(computeOptimizationSavings(1_000_000, 680_000), {
      originalBytes: 1_000_000,
      optimizedBytes: 680_000,
      savedBytes: 320_000,
      savedPercent: 32,
    });
    // Never reports negative savings
    assert.deepEqual(computeOptimizationSavings(100_000, 120_000), {
      originalBytes: 100_000,
      optimizedBytes: 120_000,
      savedBytes: 0,
      savedPercent: 0,
    });
    // Preserves aspect ratio and never upscales
    assert.deepEqual(computeResizedDimensions(1920, 1080, 1440), { width: 1440, height: 810 });
    assert.deepEqual(computeResizedDimensions(1024, 576, 1440), { width: 1024, height: 576 });
  });

  it('optimizes project plates non-destructively and never replaces plates with larger output', async () => {
    const project = createShowcaseMasterpieceProject();
    const originalFirstSrc = project.stages[0].imageSrc;

    // Mock re-encoder: shrinks 16:9 plates by 40%, but returns larger bytes for 9:16 so those keep originals
    const result = await optimizeProjectPlatesForExport(project, 'balanced', async (src, opts) => {
      const origBytes = 200_000;
      const isMobile = opts.maxWidth <= 900;
      return {
        originalBytes: origBytes,
        reencoded: {
          dataUrl: `data:image/webp;base64,opt-${src.slice(-6)}`,
          bytes: isMobile ? 250_000 : 120_000,
          width: isMobile ? 720 : 1440,
          height: isMobile ? 1280 : 810,
        },
      };
    });

    // Source project stays completely untouched
    assert.equal(project.stages[0].imageSrc, originalFirstSrc);
    // 16:9 plates adopted smaller WebP output
    assert.ok(result.project.stages[0].imageSrc?.startsWith('data:image/webp;base64,opt-'));
    assert.equal(result.project.stages[0].imageBytes, 120_000);
    // 9:16 plates kept original source because mock re-encode was larger
    assert.equal(
      result.project.aspectSets?.['9:16'].stages[0].imageSrc,
      project.aspectSets?.['9:16'].stages[0].imageSrc
    );
    assert.equal(result.summary.savedBytes, 4 * 80_000);
    assert.ok(result.summary.savedPercent > 0);
  });

  it('tracks Google Drive sync freshness and flags unpushed local edits accurately', () => {
    const map = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, val: string) => {
        map.set(key, val);
      },
    };

    // Never synced -> should NOT show noisy Unpushed edits warning
    assert.equal(
      hasUnpushedDriveEdits({ id: 'proj-1', updatedAt: 1000 }, getDriveSyncTimestamps(mockStorage)),
      false
    );

    // Right after Drive sync -> clean
    const synced1 = recordProjectDriveSynced('proj-1', 2000, mockStorage);
    assert.equal(hasUnpushedDriveEdits({ id: 'proj-1', updatedAt: 2000 }, synced1), false);

    // Local edit after Drive sync -> flagged as unpushed
    assert.equal(hasUnpushedDriveEdits({ id: 'proj-1', updatedAt: 2500 }, synced1), true);

    // Pushing again clears the indicator
    const synced2 = recordProjectDriveSynced('proj-1', 3000, mockStorage);
    assert.equal(hasUnpushedDriveEdits({ id: 'proj-1', updatedAt: 2500 }, synced2), false);
  });
});

