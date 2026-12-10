import type { LivingProject, SavedReferenceTemplate } from '../types/livingHyperframe';
import type { MultiActCompositionConfig } from './multiActExporter';
import { sanitizeSlug } from './hyperframeMath';

const DB_NAME = 'aveslution_hyperframe_v2';
const DB_VERSION = 3;
const STORE_NAME = 'projects';
const TEMPLATES_STORE_NAME = 'templates';
const COMPOSITIONS_STORE_NAME = 'compositions';
const ACTIVE_COMPOSITION_KEY = 'active-composition';
const ACTIVE_ID_KEY = 'aveslution_hf_v2_active_project';
const FALLBACK_LS_KEY = 'aveslution_hf_v2_projects_fallback';
const FALLBACK_TEMPLATES_LS_KEY = 'aveslution_hf_v2_templates_fallback';
const FALLBACK_COMPOSITION_LS_KEY = 'aveslution_hf_v3_active_composition_fallback';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(TEMPLATES_STORE_NAME)) {
          db.createObjectStore(TEMPLATES_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(COMPOSITIONS_STORE_NAME)) {
          db.createObjectStore(COMPOSITIONS_STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listStoredProjects(): Promise<LivingProject[]> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const list = Array.isArray(req.result) ? (req.result as LivingProject[]) : [];
          resolve(list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveStoredProject(project: LivingProject): Promise<void> {
  const stamped: LivingProject = { ...project, updatedAt: Date.now() };
  try {
    window.localStorage.setItem(ACTIVE_ID_KEY, stamped.id);
  } catch {
    // ignore
  }

  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(stamped);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  try {
    const list = await listStoredProjects();
    const filtered = list.filter((p) => p.id !== stamped.id);
    window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify([stamped, ...filtered].slice(0, 12)));
  } catch {
    // ignore quota errors
  }
}

export async function deleteStoredProject(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  try {
    const list = await listStoredProjects();
    window.localStorage.setItem(
      FALLBACK_LS_KEY,
      JSON.stringify(list.filter((p) => p.id !== id))
    );
  } catch {
    // ignore storage errors
  }
}

export function buildTemplateFromProject(project: LivingProject): SavedReferenceTemplate {
  const now = Date.now();
  const arc = project.stages.map((s) => s.label).join(' → ');
  const clonedAspectSets = project.aspectSets
    ? {
        '16:9': {
          ...project.aspectSets['16:9'],
          stages: project.aspectSets['16:9'].stages.map((st) => ({ ...st })),
          emitter: {
            ...project.aspectSets['16:9'].emitter,
            radiiByStage: [...project.aspectSets['16:9'].emitter.radiiByStage],
          },
          occlusionPolygon: project.aspectSets['16:9'].occlusionPolygon.map(
            (pt) => [pt[0], pt[1]] as [number, number]
          ),
          strikeNodes: project.aspectSets['16:9'].strikeNodes.map((n) => ({ ...n })),
        },
        '9:16': {
          ...project.aspectSets['9:16'],
          stages: project.aspectSets['9:16'].stages.map((st) => ({ ...st })),
          emitter: {
            ...project.aspectSets['9:16'].emitter,
            radiiByStage: [...project.aspectSets['9:16'].emitter.radiiByStage],
          },
          occlusionPolygon: project.aspectSets['9:16'].occlusionPolygon.map(
            (pt) => [pt[0], pt[1]] as [number, number]
          ),
          strikeNodes: project.aspectSets['9:16'].strikeNodes.map((n) => ({ ...n })),
        },
      }
    : undefined;

  return {
    id: `tpl-${sanitizeSlug(project.title) || 'reference'}-${now}`,
    title: project.title,
    subtitle: `${arc} · ${project.scrollRunwayVh}vh · Saved Reference`,
    progressionMode: project.progressionMode,
    activeAspectSet: project.activeAspectSet,
    aspectSets: clonedAspectSets,
    outpaintReferenceSrc: project.outpaintReferenceSrc ?? null,
    tactile: project.tactile ? { ...project.tactile } : undefined,
    brandLockup: project.brandLockup ? { ...project.brandLockup } : undefined,
    conceptSummary: project.conceptSummary,
    niche: project.niche,
    placement: project.placement,
    aspectRatio: project.aspectRatio,
    keyframeTier: project.keyframeTier,
    scrollRunwayVh: project.scrollRunwayVh,
    lerpFactor: project.lerpFactor,
    safeZoneRule: project.safeZoneRule,
    compositionLockNotes: project.compositionLockNotes,
    stages: project.stages.map((st) => ({ ...st })),
    mask: { ...project.mask },
    fx: {
      ...project.fx,
      clouds: { ...project.fx.clouds },
      birds: { ...project.fx.birds },
      falling: { ...project.fx.falling },
      glints: { ...project.fx.glints },
      godRays: { ...project.fx.godRays },
      cursorParallax: { ...project.fx.cursorParallax },
      spriteEmitter: project.fx.spriteEmitter
        ? {
            ...project.fx.spriteEmitter,
            sprites: project.fx.spriteEmitter.sprites.map((sp) => ({ ...sp })),
          }
        : undefined,
      energyPack: project.fx.energyPack
        ? {
            ...project.fx.energyPack,
            dielectricBolts: { ...project.fx.energyPack.dielectricBolts },
            crawlingArcs: { ...project.fx.energyPack.crawlingArcs },
            thermalSparks: { ...project.fx.energyPack.thermalSparks },
            anamorphicFlare: { ...project.fx.energyPack.anamorphicFlare },
            diamondStarFlares: { ...project.fx.energyPack.diamondStarFlares },
            volumetricNebula: { ...project.fx.energyPack.volumetricNebula },
            orbitalTracers: { ...project.fx.energyPack.orbitalTracers },
          }
        : undefined,
    },
    showIndicatorDefault: project.showIndicatorDefault,
    savedAt: now,
  };
}

export function createLivingProjectFromTemplate(template: SavedReferenceTemplate): LivingProject {
  const now = Date.now();
  const hasAllImages = template.stages.every((s) => Boolean(s.imageSrc));
  const clonedAspectSets = template.aspectSets
    ? {
        '16:9': {
          ...template.aspectSets['16:9'],
          stages: template.aspectSets['16:9'].stages.map((st) => ({ ...st })),
          emitter: {
            ...template.aspectSets['16:9'].emitter,
            radiiByStage: [...template.aspectSets['16:9'].emitter.radiiByStage],
          },
          occlusionPolygon: template.aspectSets['16:9'].occlusionPolygon.map(
            (pt) => [pt[0], pt[1]] as [number, number]
          ),
          strikeNodes: template.aspectSets['16:9'].strikeNodes.map((n) => ({ ...n })),
        },
        '9:16': {
          ...template.aspectSets['9:16'],
          stages: template.aspectSets['9:16'].stages.map((st) => ({ ...st })),
          emitter: {
            ...template.aspectSets['9:16'].emitter,
            radiiByStage: [...template.aspectSets['9:16'].emitter.radiiByStage],
          },
          occlusionPolygon: template.aspectSets['9:16'].occlusionPolygon.map(
            (pt) => [pt[0], pt[1]] as [number, number]
          ),
          strikeNodes: template.aspectSets['9:16'].strikeNodes.map((n) => ({ ...n })),
        },
      }
    : undefined;

  return {
    id: `hf-v2-tpl-${sanitizeSlug(template.title) || 'ref'}-${now}`,
    title: template.title,
    slug: sanitizeSlug(template.title) || 'saved-reference',
    presetId: template.id,
    progressionMode: template.progressionMode,
    activeAspectSet: template.activeAspectSet,
    aspectSets: clonedAspectSets,
    outpaintReferenceSrc: template.outpaintReferenceSrc ?? null,
    tactile: template.tactile ? { ...template.tactile } : undefined,
    brandLockup: template.brandLockup ? { ...template.brandLockup } : undefined,
    conceptSummary: template.conceptSummary,
    niche: template.niche,
    placement: template.placement,
    aspectRatio: template.aspectRatio,
    keyframeTier: template.keyframeTier,
    scrollRunwayVh: template.scrollRunwayVh,
    lerpFactor: template.lerpFactor,
    safeZoneRule: template.safeZoneRule,
    compositionLockNotes: template.compositionLockNotes,
    stages: template.stages.map((st) => ({ ...st })),
    kf1Gate: hasAllImages
      ? { zeroStrayText: true, cleanCopyPocket: true, zeroFrozenParticles: true }
      : { zeroStrayText: false, cleanCopyPocket: false, zeroFrozenParticles: false },
    mask: { ...template.mask },
    fx: {
      ...template.fx,
      clouds: { ...template.fx.clouds },
      birds: { ...template.fx.birds },
      falling: { ...template.fx.falling },
      glints: { ...template.fx.glints },
      godRays: { ...template.fx.godRays },
      cursorParallax: { ...template.fx.cursorParallax },
      spriteEmitter: template.fx.spriteEmitter
        ? {
            ...template.fx.spriteEmitter,
            sprites: template.fx.spriteEmitter.sprites.map((sp) => ({ ...sp })),
          }
        : undefined,
      energyPack: template.fx.energyPack
        ? {
            ...template.fx.energyPack,
            dielectricBolts: { ...template.fx.energyPack.dielectricBolts },
            crawlingArcs: { ...template.fx.energyPack.crawlingArcs },
            thermalSparks: { ...template.fx.energyPack.thermalSparks },
            anamorphicFlare: { ...template.fx.energyPack.anamorphicFlare },
            diamondStarFlares: { ...template.fx.energyPack.diamondStarFlares },
            volumetricNebula: { ...template.fx.energyPack.volumetricNebula },
            orbitalTracers: { ...template.fx.energyPack.orbitalTracers },
          }
        : undefined,
    },
    showIndicatorDefault: template.showIndicatorDefault,
    createdAt: now,
    updatedAt: now,
  };
}

export async function listSavedTemplates(): Promise<SavedReferenceTemplate[]> {
  const db = await openDb();
  if (db && db.objectStoreNames.contains(TEMPLATES_STORE_NAME)) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TEMPLATES_STORE_NAME, 'readonly');
        const req = tx.objectStore(TEMPLATES_STORE_NAME).getAll();
        req.onsuccess = () => {
          const list = Array.isArray(req.result) ? (req.result as SavedReferenceTemplate[]) : [];
          resolve(list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)));
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
  try {
    const raw = window.localStorage.getItem(FALLBACK_TEMPLATES_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveReferenceTemplate(template: SavedReferenceTemplate): Promise<void> {
  const db = await openDb();
  if (db && db.objectStoreNames.contains(TEMPLATES_STORE_NAME)) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TEMPLATES_STORE_NAME, 'readwrite');
        tx.objectStore(TEMPLATES_STORE_NAME).put(template);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    const list = await listSavedTemplates();
    const filtered = list.filter((t) => t.id !== template.id);
    window.localStorage.setItem(
      FALLBACK_TEMPLATES_LS_KEY,
      JSON.stringify([template, ...filtered].slice(0, 12))
    );
  } catch {
    // ignore quota errors
  }
}

export async function deleteSavedTemplate(id: string): Promise<void> {
  const db = await openDb();
  if (db && db.objectStoreNames.contains(TEMPLATES_STORE_NAME)) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(TEMPLATES_STORE_NAME, 'readwrite');
        tx.objectStore(TEMPLATES_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    const list = await listSavedTemplates();
    window.localStorage.setItem(
      FALLBACK_TEMPLATES_LS_KEY,
      JSON.stringify(list.filter((t) => t.id !== id))
    );
  } catch {
    // ignore
  }
}

export function getLastActiveProjectId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function setLastActiveProjectId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_ID_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function serializeProjectBackup(project: LivingProject): string {
  return JSON.stringify(
    {
      schema: 'aveslution-hyperframe-v2',
      exportedAt: new Date().toISOString(),
      project,
    },
    null,
    2
  );
}

export function parseProjectBackup(
  raw: string
): { ok: true; project: LivingProject } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const candidate = parsed?.project ?? parsed;
    if (!candidate || typeof candidate !== 'object' || !Array.isArray(candidate.stages)) {
      return { ok: false, error: 'File is not a valid .hfproj.json Hyperframe v2.0 project.' };
    }
    if (candidate.stages.length < 2) {
      return { ok: false, error: 'Project must contain at least 2 keyframe stages.' };
    }
    const hydrated: LivingProject = {
      ...candidate,
      id: typeof candidate.id === 'string' ? candidate.id : `hf-v2-import-${Date.now()}`,
      title: String(candidate.title || 'Imported Living Hyperframe'),
      updatedAt: Date.now(),
    };
    return { ok: true, project: hydrated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Unable to parse backup file.',
    };
  }
}

export function parseCompositionBackup(
  raw: string
): { ok: true; composition: MultiActCompositionConfig } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    const candidate = parsed?.composition ?? parsed;
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      !Array.isArray(candidate.acts) ||
      candidate.acts.length === 0
    ) {
      return {
        ok: false,
        error: 'File is not a valid .hfcomp.json Multi-Act Page Composer manifest.',
      };
    }
    const validActs = candidate.acts.filter(
      (slot: unknown) =>
        slot &&
        typeof slot === 'object' &&
        'project' in slot &&
        Array.isArray((slot as { project?: { stages?: unknown[] } }).project?.stages)
    );
    if (validActs.length === 0) {
      return {
        ok: false,
        error: 'Composition file must contain at least one valid Hyperframe act.',
      };
    }
    const hydrated: MultiActCompositionConfig = {
      ...candidate,
      title: String(candidate.title || 'Imported Multi-Act Composition'),
      brandTitle: String(candidate.brandTitle || 'AvEsLuTion'),
      pureScrollMode: candidate.pureScrollMode !== false,
      includeOrbitalVault: Boolean(candidate.includeOrbitalVault),
      acts: validActs,
    };
    return { ok: true, composition: hydrated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Unable to parse composition file.',
    };
  }
}

export async function loadSavedComposition(): Promise<MultiActCompositionConfig | null> {
  const db = await openDb();
  if (db && db.objectStoreNames.contains(COMPOSITIONS_STORE_NAME)) {
    const fromIdb = await new Promise<MultiActCompositionConfig | null>((resolve) => {
      try {
        const tx = db.transaction(COMPOSITIONS_STORE_NAME, 'readonly');
        const req = tx.objectStore(COMPOSITIONS_STORE_NAME).get(ACTIVE_COMPOSITION_KEY);
        req.onsuccess = () => {
          const rec = req.result as { id: string; composition?: MultiActCompositionConfig } | undefined;
          if (rec?.composition && Array.isArray(rec.composition.acts) && rec.composition.acts.length > 0) {
            resolve(rec.composition);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) return fromIdb;
  }

  try {
    const raw = window.localStorage.getItem(FALLBACK_COMPOSITION_LS_KEY);
    if (!raw) return null;
    const parsed = parseCompositionBackup(raw);
    return parsed.ok ? parsed.composition : null;
  } catch {
    return null;
  }
}

export async function saveStoredComposition(
  composition: MultiActCompositionConfig
): Promise<void> {
  const record = {
    id: ACTIVE_COMPOSITION_KEY,
    updatedAt: Date.now(),
    composition,
  };
  const db = await openDb();
  if (db && db.objectStoreNames.contains(COMPOSITIONS_STORE_NAME)) {
    const savedToIdb = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(COMPOSITIONS_STORE_NAME, 'readwrite');
        tx.objectStore(COMPOSITIONS_STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    if (savedToIdb) return;
  }

  try {
    window.localStorage.setItem(FALLBACK_COMPOSITION_LS_KEY, JSON.stringify({ composition }));
  } catch {
    // ignore storage quota errors
  }
}

