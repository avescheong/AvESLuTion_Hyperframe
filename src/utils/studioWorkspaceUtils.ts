import type { GuidedStepId, LivingProject } from '../types/livingHyperframe';
import type { MultiActCompositionConfig } from './multiActExporter';
import { sanitizeSlug } from './hyperframeMath';

export const MAX_PROJECT_HISTORY = 25;
const LAST_STEPS_STORAGE_KEY = 'aveslution_hf_v3_last_steps';

export interface ProjectHistoryState<T> {
  past: T[];
  future: T[];
}

export function createEmptyHistory<T>(): ProjectHistoryState<T> {
  return { past: [], future: [] };
}

export function pushHistorySnapshot<T>(
  history: ProjectHistoryState<T>,
  snapshot: T,
  maxSize: number = MAX_PROJECT_HISTORY
): ProjectHistoryState<T> {
  const safeMax = Math.max(1, maxSize);
  const nextPast = [...history.past, snapshot];
  return {
    past: nextPast.length > safeMax ? nextPast.slice(nextPast.length - safeMax) : nextPast,
    future: [],
  };
}

export function popUndo<T>(
  history: ProjectHistoryState<T>,
  current: T,
  maxSize: number = MAX_PROJECT_HISTORY
): { snapshot: T; nextHistory: ProjectHistoryState<T> } | null {
  if (history.past.length === 0) return null;
  const snapshot = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const nextFuture = [current, ...history.future].slice(0, Math.max(1, maxSize));
  return {
    snapshot,
    nextHistory: { past: nextPast, future: nextFuture },
  };
}

export function popRedo<T>(
  history: ProjectHistoryState<T>,
  current: T,
  maxSize: number = MAX_PROJECT_HISTORY
): { snapshot: T; nextHistory: ProjectHistoryState<T> } | null {
  if (history.future.length === 0) return null;
  const snapshot = history.future[0];
  const nextFuture = history.future.slice(1);
  const nextPast = [...history.past, current].slice(-Math.max(1, maxSize));
  return {
    snapshot,
    nextHistory: { past: nextPast, future: nextFuture },
  };
}

export function cloneProjectSnapshot(project: LivingProject): LivingProject {
  try {
    return structuredClone(project);
  } catch {
    return JSON.parse(JSON.stringify(project)) as LivingProject;
  }
}

export function normalizeProjectTitle(
  rawTitle: string,
  fallbackTitle: string
): { title: string; slug: string } {
  const clean = rawTitle.trim().replace(/\s+/g, ' ');
  const title = clean || fallbackTitle.trim() || 'Untitled Project';
  const slug = sanitizeSlug(title) || 'hyperframe-project';
  return { title, slug };
}

export function filterProjectsByQuery(
  projects: LivingProject[],
  query: string
): LivingProject[] {
  const q = query.trim().toLowerCase();
  if (!q) return projects;
  return projects.filter((proj) => {
    const haystack = [proj.title, proj.slug, proj.niche, proj.conceptSummary]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function isValidStepId(value: unknown): value is GuidedStepId {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 8
  );
}

export function getSavedStepForProject(
  projectId: string,
  storage?: Pick<Storage, 'getItem'> | null
): GuidedStepId {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return 1;
    const raw = store.getItem(LAST_STEPS_STORAGE_KEY);
    if (!raw) return 1;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const candidate = parsed?.[projectId];
    return isValidStepId(candidate) ? candidate : 1;
  } catch {
    return 1;
  }
}

export function saveStepForProject(
  projectId: string,
  step: GuidedStepId,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): void {
  if (!projectId || !isValidStepId(step)) return;
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    let map: Record<string, GuidedStepId> = {};
    const raw = store.getItem(LAST_STEPS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        map = { ...(parsed as Record<string, GuidedStepId>) };
      }
    }
    map[projectId] = step;
    // Keep the stored map compact (last 40 project entries)
    const keys = Object.keys(map);
    if (keys.length > 40) {
      for (const oldKey of keys.slice(0, keys.length - 40)) {
        delete map[oldKey];
      }
    }
    store.setItem(LAST_STEPS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export type WorkspaceUiMode = 'simple' | 'advanced';

const UI_MODE_STORAGE_KEY = 'aveslution_hf_v3_ui_mode';

export function getSavedUiMode(
  storage?: Pick<Storage, 'getItem'> | null
): WorkspaceUiMode {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return 'simple';
    const raw = store.getItem(UI_MODE_STORAGE_KEY);
    return raw === 'advanced' ? 'advanced' : 'simple';
  } catch {
    return 'simple';
  }
}

export function saveUiMode(
  mode: WorkspaceUiMode,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    store.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage quota errors
  }
}

export interface StageMediaFields {
  imageSrc?: string;
  imageBytes?: number;
  imageWidth?: number;
  imageHeight?: number;
  drift?: unknown;
  driftOverride?: boolean;
}

/**
 * Swaps only the uploaded image payload between two keyframe slots while keeping
 * each timeline beat's stage label, scrollPercent, and lighting direction anchored.
 * Clears stale drift results on affected slots (and all slots if KF1 at index 0 changed).
 */
export function reorderStageMedia<T extends StageMediaFields>(
  stages: T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= stages.length ||
    toIndex >= stages.length
  ) {
    return [...stages];
  }

  const fromStage = stages[fromIndex];
  const toStage = stages[toIndex];
  const kf1Changed = fromIndex === 0 || toIndex === 0;

  return stages.map((stage, idx) => {
    if (idx === fromIndex) {
      return {
        ...stage,
        imageSrc: toStage.imageSrc,
        imageBytes: toStage.imageBytes,
        imageWidth: toStage.imageWidth,
        imageHeight: toStage.imageHeight,
        drift: undefined,
        driftOverride: false,
      };
    }
    if (idx === toIndex) {
      return {
        ...stage,
        imageSrc: fromStage.imageSrc,
        imageBytes: fromStage.imageBytes,
        imageWidth: fromStage.imageWidth,
        imageHeight: fromStage.imageHeight,
        drift: undefined,
        driftOverride: false,
      };
    }
    if (kf1Changed) {
      return {
        ...stage,
        drift: undefined,
        driftOverride: false,
      };
    }
    return stage;
  });
}

/**
 * Computes next normalized scroll progress [0..1] for Step 7 keyboard scrubbing.
 * ArrowLeft / ArrowRight step by 5% (1% when Shift is held); Home / End jump to 0 / 1.
 */
export function computeKeyboardScrubProgress(
  current: number,
  key: string,
  shiftKey = false
): number | null {
  const safeCurrent = Number.isFinite(current) ? Math.min(1, Math.max(0, current)) : 0;
  const delta = shiftKey ? 0.01 : 0.05;
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, Math.round((safeCurrent - delta) * 1000) / 1000);
    case 'ArrowRight':
      return Math.min(1, Math.round((safeCurrent + delta) * 1000) / 1000);
    case 'Home':
      return 0;
    case 'End':
      return 1;
    default:
      return null;
  }
}

/**
 * Returns true when a dropped file is a Studio project (.hfproj.json),
 * Multi-Act composition (.hfcomp.json), or generic JSON manifest, while
 * strictly returning false for image drops so Step 3 & Step 4 dropzones stay intact.
 */
export function isStudioJsonImportFile(fileName: string, mimeType = ''): boolean {
  const lowerName = fileName.trim().toLowerCase();
  const lowerMime = mimeType.trim().toLowerCase();
  if (lowerMime.startsWith('image/')) return false;
  if (
    lowerName.endsWith('.hfproj.json') ||
    lowerName.endsWith('.hfcomp.json') ||
    lowerName.endsWith('.json')
  ) {
    return true;
  }
  return lowerMime === 'application/json' || lowerMime === 'text/json';
}

/**
 * Determines whether a Page Composer act slot's embedded project copy lags behind
 * the live project stored in Guided Studio.
 */
export function isActOutOfSync(
  actProject: LivingProject,
  studioProject: LivingProject | undefined
): boolean {
  if (!studioProject) return false;
  if ((studioProject.updatedAt || 0) > (actProject.updatedAt || 0)) {
    return true;
  }
  if (
    studioProject.title !== actProject.title ||
    studioProject.scrollRunwayVh !== actProject.scrollRunwayVh ||
    studioProject.stages.length !== actProject.stages.length
  ) {
    return true;
  }
  const studioImages = studioProject.stages.map((s) => s.imageSrc || '').join('|');
  const actImages = actProject.stages.map((s) => s.imageSrc || '').join('|');
  return studioImages !== actImages;
}

/**
 * Returns slotIds in a composition whose matching Guided Studio project has newer changes.
 */
export function findSyncableActIds(
  composition: MultiActCompositionConfig,
  studioProjects: LivingProject[]
): string[] {
  const byId = new Map(studioProjects.map((p) => [p.id, p]));
  return composition.acts
    .filter((slot) => isActOutOfSync(slot.project, byId.get(slot.project.id)))
    .map((slot) => slot.slotId);
}

/**
 * Replaces a single act slot's project payload with a deep-cloned copy of the latest
 * Guided Studio project while preserving the slot's id, navLabel, and seam bridge.
 */
export function syncActSlotWithProject(
  composition: MultiActCompositionConfig,
  slotId: string,
  latestProject: LivingProject
): MultiActCompositionConfig {
  return {
    ...composition,
    acts: composition.acts.map((slot) =>
      slot.slotId === slotId
        ? {
            ...slot,
            project: cloneProjectSnapshot(latestProject),
          }
        : slot
    ),
  };
}

/**
 * Picks the next best slot index to focus after dropping/pasting an image into `currentIndex`.
 * Prefers the first empty slot after `currentIndex`, wraps around to the first empty slot from
 * `minUnlockedIndex`, and falls back to the next sequential slot if all frames are already filled.
 */
export function findNextPasteSlotIndex(
  stages: ReadonlyArray<{ imageSrc?: string }>,
  currentIndex: number,
  minUnlockedIndex = 0
): number {
  const len = stages.length;
  if (len <= 0) return 0;
  const safeMin = Math.max(0, Math.min(len - 1, minUnlockedIndex));
  const safeCur = Math.max(safeMin, Math.min(len - 1, currentIndex));

  for (let i = safeCur + 1; i < len; i++) {
    if (!stages[i]?.imageSrc) return i;
  }
  for (let i = safeMin; i < safeCur; i++) {
    if (!stages[i]?.imageSrc) return i;
  }
  return Math.min(len - 1, safeCur + 1);
}

export type Step5PaintShortcutAction =
  | 'water'
  | 'grass'
  | 'canopy'
  | 'erase'
  | 'brush-smaller'
  | 'brush-larger'
  | 'toggle-live-preview'
  | 'undo-mask';

/**
 * Maps Step 5 keyboard events to RGB mask painting / preview actions.
 */
export function resolveStep5PaintShortcut(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): Step5PaintShortcutAction | null {
  if (e.altKey) return null;
  const lower = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && lower === 'z') {
    return 'undo-mask';
  }
  if (e.ctrlKey || e.metaKey) return null;
  if (e.key === '1') return 'water';
  if (e.key === '2') return 'grass';
  if (e.key === '3') return 'canopy';
  if (e.key === '4' || lower === 'e') return 'erase';
  if (e.key === '[') return 'brush-smaller';
  if (e.key === ']') return 'brush-larger';
  if (lower === 'p') return 'toggle-live-preview';
  return null;
}

/**
 * Resolves Alt+1 through Alt+8 into GuidedStepId (1..8).
 * Inspects both `key` and `code` (Digit1..Digit8) so macOS Option+Number works reliably.
 */
export function resolveAltStepJump(e: {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): GuidedStepId | null {
  if (!e.altKey || e.ctrlKey || e.metaKey) return null;
  if (e.key >= '1' && e.key <= '8') {
    return Number(e.key) as GuidedStepId;
  }
  if (e.code && /^Digit[1-8]$/.test(e.code)) {
    return Number(e.code.slice(5)) as GuidedStepId;
  }
  return null;
}

const DRIVE_SYNC_TIMESTAMPS_KEY = 'aveslution_hf_v3_drive_sync_ts';

/**
 * Reads per-project last Google Drive sync timestamps (ms since epoch).
 */
export function getDriveSyncTimestamps(
  storage?: Pick<Storage, 'getItem'> | null
): Record<string, number> {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return {};
    const raw = store.getItem(DRIVE_SYNC_TIMESTAMPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        out[id] = val;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Persists the timestamp when a project was saved to or loaded from Google Drive.
 */
export function recordProjectDriveSynced(
  projectId: string,
  syncedAtMs: number,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): Record<string, number> {
  const current = getDriveSyncTimestamps(storage);
  if (!projectId || !Number.isFinite(syncedAtMs) || syncedAtMs <= 0) {
    return current;
  }
  const next: Record<string, number> = {
    ...current,
    [projectId]: Math.round(syncedAtMs),
  };
  const keys = Object.keys(next);
  if (keys.length > 50) {
    for (const oldKey of keys.slice(0, keys.length - 50)) {
      delete next[oldKey];
    }
  }
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(DRIVE_SYNC_TIMESTAMPS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

/**
 * Returns true when a project was previously synced with Google Drive and has
 * local edits newer than the last Drive sync timestamp.
 */
export function hasUnpushedDriveEdits(
  project: Pick<LivingProject, 'id' | 'updatedAt'>,
  syncTimestamps: Record<string, number>
): boolean {
  const lastSyncedAt = syncTimestamps[project.id];
  if (!lastSyncedAt || !Number.isFinite(lastSyncedAt)) return false;
  return (project.updatedAt || 0) > lastSyncedAt;
}



