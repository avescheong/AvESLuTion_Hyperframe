import type { LivingProject } from '../types/livingHyperframe';

const DB_NAME = 'aveslution_hyperframe_v2';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const ACTIVE_ID_KEY = 'aveslution_hf_v2_active_project';
const FALLBACK_LS_KEY = 'aveslution_hf_v2_projects_fallback';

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
}

export function getLastActiveProjectId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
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
