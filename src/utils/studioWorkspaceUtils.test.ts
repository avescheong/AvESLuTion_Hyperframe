import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createShowcaseMasterpieceProject } from './livingCatalog';
import {
  cloneProjectSnapshot,
  createEmptyHistory,
  filterProjectsByQuery,
  getSavedStepForProject,
  normalizeProjectTitle,
  popRedo,
  popUndo,
  pushHistorySnapshot,
  saveStepForProject,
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
});
