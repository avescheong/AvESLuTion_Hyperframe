import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileJson, X } from 'lucide-react';
import type {
  AiMode,
  AmbientFxSettings,
  GuidedStepId,
  LivingProject,
  MotionMaskSettings,
  SavedReferenceTemplate,
  StudioMode,
  ThemeMode,
} from '../../types/livingHyperframe';
import {
  SHOWCASE_MASTERPIECE_ID,
  createDefaultRadiiByStage,
  createLivingProjectFromPreset,
  createShowcaseMasterpieceProject,
  ensureDualAspectSets,
} from '../../utils/livingCatalog';
import { computeStepCompletion } from '../../utils/livingExporter';
import {
  createDefaultThreeActComposition,
  type MultiActCompositionConfig,
} from '../../utils/multiActExporter';
import {
  buildTemplateFromProject,
  createLivingProjectFromTemplate,
  deleteSavedTemplate,
  deleteStoredProject,
  getLastActiveProjectId,
  listSavedTemplates,
  listStoredProjects,
  loadSavedComposition,
  parseCompositionBackup,
  parseProjectBackup,
  saveReferenceTemplate,
  saveStoredComposition,
  saveStoredProject,
  serializeProjectBackup,
  setLastActiveProjectId,
} from '../../utils/projectStorage';
import {
  clearDriveAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  type GoogleAccountProfile,
} from '../../utils/googleDriveAuth';
import {
  cloneProjectSnapshot,
  createEmptyHistory,
  getDriveSyncTimestamps,
  getSavedStepForProject,
  getSavedUiMode,
  hasUnpushedDriveEdits,
  isStudioJsonImportFile,
  normalizeProjectTitle,
  popRedo,
  popUndo,
  pushHistorySnapshot,
  recordProjectDriveSynced,
  resolveAltStepJump,
  saveStepForProject,
  saveUiMode,
  type ProjectHistoryState,
  type WorkspaceUiMode,
} from '../../utils/studioWorkspaceUtils';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import { CommandBar, PIPELINE_STEPS } from './CommandBar';
import { GoogleDriveSyncDrawer } from './GoogleDriveSyncDrawer';
import { ProjectsDrawer } from './ProjectsDrawer';
import { ShortcutsModal } from './ShortcutsModal';
import { Step1Ideas } from './Step1Ideas';
import { Step2KfPlan } from './Step2KfPlan';
import { Step3Prompts } from './Step3Prompts';
import { Step4Keyframes } from './Step4Keyframes';
import { Step5Masks } from './Step5Masks';
import { Step6AmbientFx } from './Step6AmbientFx';
import { Step7LiveStage } from './Step7LiveStage';
import { Step8QaExport } from './Step8QaExport';
import { PageComposerView } from './PageComposerView';

const THEME_STORAGE_KEY = 'aveslution_hf_v2_theme';
const AI_MODE_STORAGE_KEY = 'aveslution_hf_v2_ai_mode';
const SHOWCASE_SEEDED_KEY = 'aveslution_hf_v3_showcase_seeded_v1';

interface LivingHyperframeStudioProps {
  studioMode: StudioMode;
  onStudioModeChange: (mode: StudioMode) => void;
  onOpenProductSite: () => void;
}

export function LivingHyperframeStudio({
  studioMode,
  onStudioModeChange,
  onOpenProductSite,
}: LivingHyperframeStudioProps) {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const [aiMode, setAiMode] = useState<AiMode>(() => {
    try {
      const saved = window.localStorage.getItem(AI_MODE_STORAGE_KEY);
      if (saved === 'direct' || saved === 'bridge') return saved;
    } catch {
      // ignore
    }
    return 'bridge';
  });

  const [uiMode, setUiMode] = useState<WorkspaceUiMode>(() => getSavedUiMode());

  const [directApiAvailable, setDirectApiAvailable] = useState(false);
  const [activeStep, setActiveStep] = useState<GuidedStepId>(() =>
    getSavedStepForProject(getLastActiveProjectId() ?? SHOWCASE_MASTERPIECE_ID)
  );
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [driveDrawerOpen, setDriveDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [driveLoginNonce, setDriveLoginNonce] = useState(0);
  const [driveUser, setDriveUser] = useState<GoogleAccountProfile | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveSyncTimestamps, setDriveSyncTimestamps] = useState<Record<string, number>>(() =>
    getDriveSyncTimestamps()
  );
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [projects, setProjects] = useState<LivingProject[]>(() => [
    createShowcaseMasterpieceProject(),
  ]);
  const [composition, setComposition] = useState<MultiActCompositionConfig>(() =>
    createDefaultThreeActComposition(projects)
  );
  const [savedTemplates, setSavedTemplates] = useState<SavedReferenceTemplate[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => projects[0].id);
  const [hydratedDb, setHydratedDb] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [globalJsonDropActive, setGlobalJsonDropActive] = useState(false);
  const [historyByProject, setHistoryByProject] = useState<
    Record<string, ProjectHistoryState<LivingProject>>
  >({});
  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveResetTimerRef = useRef<number | null>(null);
  const hasHydratedFirstSaveRef = useRef(false);
  const hasHydratedFirstCompSaveRef = useRef(false);
  const jsonDragDepthRef = useRef(0);
  const lastHistoryPushRef = useRef<{ projectId: string; at: number }>({ projectId: '', at: 0 });

  const showToast = useCallback(
    (
      message: string,
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      setToast({
        message,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        options?.durationMs ?? (options?.onAction ? 6000 : 3400)
      );
    },
    []
  );

  const notify = useCallback(
    (msg: string) => {
      showToast(msg);
    },
    [showToast]
  );

  const handleUiModeChange = useCallback(
    (nextMode: WorkspaceUiMode) => {
      setUiMode(nextMode);
      saveUiMode(nextMode);
      notify(
        nextMode === 'simple'
          ? 'Switched to Simple view (plain-English labels).'
          : 'Switched to Advanced view (all technical controls visible).'
      );
    },
    [notify]
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (profile, token) => {
        setDriveUser(profile);
        setDriveToken(token);
      },
      (signedInWithoutToken) => {
        setDriveUser(signedInWithoutToken);
        setDriveToken(null);
      }
    );
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setIsGoogleSigningIn(true);
    try {
      const res = await googleSignIn();
      setDriveUser(res.profile);
      setDriveToken(res.accessToken);
      setDriveLoginNonce((n) => n + 1);
      setDriveDrawerOpen(true);
      notify(`Signed in as ${res.profile.displayName}. Choose what you'd like to do.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsGoogleSigningIn(false);
    }
  }, [notify]);

  const handleGoogleSignOut = useCallback(async () => {
    await googleSignOut();
    setDriveUser(null);
    setDriveToken(null);
    notify('Signed out of Google account.');
  }, [notify]);

  const handleDriveTokenExpired = useCallback(() => {
    clearDriveAccessToken();
    setDriveToken(null);
  }, []);

  const handleMarkProjectDriveSynced = useCallback((projectId: string, syncedAtMs: number) => {
    setDriveSyncTimestamps(recordProjectDriveSynced(projectId, syncedAtMs));
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (saveResetTimerRef.current) window.clearTimeout(saveResetTimerRef.current);
    };
  }, []);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_MODE_STORAGE_KEY, aiMode);
    } catch {
      // ignore
    }
  }, [aiMode]);

  // Check optional server-side Direct API readiness
  useEffect(() => {
    let cancelled = false;
    fetch('/api/gemini/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.available === 'boolean') {
          setDirectApiAvailable(data.available);
        }
      })
      .catch(() => {
        // Static hosting fallback: Bridge mode works 100% client-side
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate projects, saved reference templates, and persisted Page Composer state from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    Promise.all([listStoredProjects(), listSavedTemplates(), loadSavedComposition()]).then(
      ([stored, templates, savedComp]) => {
        if (cancelled) return;
        let nextProjects = stored;
        let nextTemplates = templates;
        let activeId: string | null = null;

        let alreadySeeded = false;
        try {
          alreadySeeded = window.localStorage.getItem(SHOWCASE_SEEDED_KEY) === '1';
        } catch {
          alreadySeeded = false;
        }

        if (!alreadySeeded) {
          const showcase = createShowcaseMasterpieceProject();
          const hasShowcaseProj = nextProjects.some((p) => p.id === SHOWCASE_MASTERPIECE_ID);
          if (!hasShowcaseProj) {
            nextProjects = [showcase, ...nextProjects];
            saveStoredProject(showcase);
          }
          const showcaseTpl = buildTemplateFromProject(showcase);
          const hasShowcaseTpl = nextTemplates.some((t) => t.id === showcaseTpl.id);
          if (!hasShowcaseTpl) {
            nextTemplates = [showcaseTpl, ...nextTemplates];
            saveReferenceTemplate(showcaseTpl);
          }
          activeId = showcase.id;
          try {
            window.localStorage.setItem(SHOWCASE_SEEDED_KEY, '1');
          } catch {
            // ignore
          }
        }

        // Normalize any legacy showcase presetId to canonical Reference #4 id
        nextProjects = nextProjects.map((p) =>
          p.presetId === 'celestial-sunken-observatory-showcase'
            ? { ...p, presetId: 'celestial-sunken-observatory' }
            : p
        );

        let hydratedProjects = nextProjects;
        if (nextProjects.length > 0) {
          setProjects(nextProjects);
          const lastId = activeId ?? getLastActiveProjectId();
          const found = nextProjects.find((p) => p.id === lastId) ?? nextProjects[0];
          setActiveProjectId(found.id);
          setActiveStep(getSavedStepForProject(found.id));
        } else {
          const showcase = createShowcaseMasterpieceProject();
          hydratedProjects = [showcase];
          setProjects(hydratedProjects);
          setActiveProjectId(showcase.id);
          setActiveStep(getSavedStepForProject(showcase.id));
          saveStoredProject(showcase);
        }
        setComposition(savedComp ?? createDefaultThreeActComposition(hydratedProjects));
        setSavedTemplates(nextTemplates);
        setHydratedDb(true);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const projectsRef = useRef(projects);
  projectsRef.current = projects;

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [activeProjectId, projects]
  );

  // Auto-save active project to IndexedDB whenever modified after initial hydration
  useEffect(() => {
    if (!hydratedDb || !activeProject) return;
    if (!hasHydratedFirstSaveRef.current) {
      hasHydratedFirstSaveRef.current = true;
      return;
    }
    let cancelled = false;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      void saveStoredProject(activeProject).then(() => {
        if (cancelled) return;
        setSaveStatus('saved');
        if (saveResetTimerRef.current) window.clearTimeout(saveResetTimerRef.current);
        saveResetTimerRef.current = window.setTimeout(() => {
          setSaveStatus('idle');
        }, 2200);
      });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeProject, hydratedDb]);

  // Auto-save Page Composer composition to IndexedDB whenever modified after initial hydration
  useEffect(() => {
    if (!hydratedDb) return;
    if (!hasHydratedFirstCompSaveRef.current) {
      hasHydratedFirstCompSaveRef.current = true;
      return;
    }
    let cancelled = false;
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      void saveStoredComposition(composition).then(() => {
        if (cancelled) return;
        setSaveStatus('saved');
        if (saveResetTimerRef.current) window.clearTimeout(saveResetTimerRef.current);
        saveResetTimerRef.current = window.setTimeout(() => {
          setSaveStatus('idle');
        }, 2200);
      });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [composition, hydratedDb]);

  const activeHistory = historyByProject[activeProject.id] ?? createEmptyHistory<LivingProject>();
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  const recordHistorySnapshot = useCallback((projectToSave: LivingProject, force = false) => {
    const now = Date.now();
    const last = lastHistoryPushRef.current;
    if (!force && last.projectId === projectToSave.id && now - last.at < 650) {
      return;
    }
    lastHistoryPushRef.current = { projectId: projectToSave.id, at: now };
    const snap = cloneProjectSnapshot(projectToSave);
    setHistoryByProject((prev) => ({
      ...prev,
      [projectToSave.id]: pushHistorySnapshot(
        prev[projectToSave.id] ?? createEmptyHistory<LivingProject>(),
        snap
      ),
    }));
  }, []);

  const handleUndo = useCallback(() => {
    const current = projects.find((p) => p.id === activeProject.id);
    if (!current) return;
    const currentHistory = historyByProject[current.id] ?? createEmptyHistory<LivingProject>();
    const popped = popUndo(currentHistory, cloneProjectSnapshot(current));
    if (!popped) return;
    lastHistoryPushRef.current = { projectId: '', at: 0 };
    setHistoryByProject((prev) => ({
      ...prev,
      [current.id]: popped.nextHistory,
    }));
    setProjects((prev) =>
      prev.map((p) => (p.id === current.id ? { ...popped.snapshot, updatedAt: Date.now() } : p))
    );
    notify('Undid last change.');
  }, [activeProject.id, historyByProject, notify, projects]);

  const handleRedo = useCallback(() => {
    const current = projects.find((p) => p.id === activeProject.id);
    if (!current) return;
    const currentHistory = historyByProject[current.id] ?? createEmptyHistory<LivingProject>();
    const popped = popRedo(currentHistory, cloneProjectSnapshot(current));
    if (!popped) return;
    lastHistoryPushRef.current = { projectId: '', at: 0 };
    setHistoryByProject((prev) => ({
      ...prev,
      [current.id]: popped.nextHistory,
    }));
    setProjects((prev) =>
      prev.map((p) => (p.id === current.id ? { ...popped.snapshot, updatedAt: Date.now() } : p))
    );
    notify('Redid change.');
  }, [activeProject.id, historyByProject, notify, projects]);

  // Global keyboard shortcuts: Undo/Redo, Quick Backup (Ctrl+S), Shortcuts (?), and Alt+1..8 Quick Step Jump
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isTypingTarget = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );

      // Quick backup (Ctrl+S / Cmd+S) works anywhere
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const targetProj =
          projectsRef.current.find((p) => p.id === activeProject.id) ?? activeProject;
        const json = serializeProjectBackup(targetProj);
        triggerFileDownload(
          `${targetProj.slug || 'hyperframe'}.hfproj.json`,
          new Blob([json], { type: 'application/json;charset=utf-8' })
        );
        notify(`Saved "${targetProj.title}" backup (.hfproj.json).`);
        return;
      }

      if (isTypingTarget) return;

      // Shortcuts overlay (?)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      // Quick step jump (Alt+1 .. Alt+8)
      const jumpStep = resolveAltStepJump(e);
      if (jumpStep) {
        e.preventDefault();
        if (studioMode !== 'guided') {
          onStudioModeChange('guided');
        }
        setActiveStep(jumpStep);
        saveStepForProject(activeProject.id, jumpStep);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        const stepMeta = PIPELINE_STEPS.find((s) => s.id === jumpStep);
        notify(`Jumped to ${stepMeta?.shortLabel ?? `Step ${jumpStep}`} (Alt+${jumpStep}).`);
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (canUndo) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (canRedo) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProject, canUndo, canRedo, handleUndo, handleRedo, notify, onStudioModeChange, studioMode]);

  const completion = useMemo(() => computeStepCompletion(activeProject), [activeProject]);
  const activeProjectHasUnpushedDriveEdits = useMemo(
    () => hasUnpushedDriveEdits(activeProject, driveSyncTimestamps),
    [activeProject, driveSyncTimestamps]
  );

  const handleUpdateProject = useCallback(
    (patch: Partial<LivingProject>) => {
      const current = projectsRef.current.find((p) => p.id === activeProject.id);
      if (current) recordHistorySnapshot(current);
      setProjects((prev) =>
        prev.map((proj) => {
          if (proj.id !== activeProject.id) return proj;
          const merged: LivingProject = { ...proj, ...patch, updatedAt: Date.now() };
          // Keep both aspect sets synchronized when stages change without explicit aspectSets patch
          if (patch.stages && !patch.aspectSets) {
            const sets = ensureDualAspectSets(proj);
            const next16 = patch.stages.map((st, idx) => {
              const prev16 = sets['16:9'].stages[idx];
              return {
                ...st,
                imageSrc: st.imageSrc ?? prev16?.imageSrc,
                imageBytes: st.imageBytes ?? prev16?.imageBytes,
                imageWidth: st.imageWidth ?? prev16?.imageWidth,
                imageHeight: st.imageHeight ?? prev16?.imageHeight,
                drift: st.drift ?? prev16?.drift,
                driftOverride: st.driftOverride ?? prev16?.driftOverride,
              };
            });
            const next9 = patch.stages.map((st, idx) => {
              const prev9 = sets['9:16'].stages[idx];
              return {
                ...st,
                imageSrc: prev9?.imageSrc,
                imageBytes: prev9?.imageBytes,
                imageWidth: prev9?.imageWidth,
                imageHeight: prev9?.imageHeight,
                drift: prev9?.drift,
                driftOverride: prev9?.driftOverride,
              };
            });
            merged.stages = next16;
            const radii16 =
              sets['16:9'].emitter.radiiByStage.length === next16.length
                ? sets['16:9'].emitter.radiiByStage
                : createDefaultRadiiByStage(next16.length, '16:9');
            const radii9 =
              sets['9:16'].emitter.radiiByStage.length === next9.length
                ? sets['9:16'].emitter.radiiByStage
                : createDefaultRadiiByStage(next9.length, '9:16');
            merged.aspectSets = {
              ...sets,
              '16:9': {
                ...sets['16:9'],
                stages: next16,
                emitter: { ...sets['16:9'].emitter, radiiByStage: radii16 },
              },
              '9:16': {
                ...sets['9:16'],
                stages: next9,
                emitter: { ...sets['9:16'].emitter, radiiByStage: radii9 },
              },
            };
          } else if (patch.aspectSets && !patch.stages) {
            const has16 = patch.aspectSets['16:9'].stages.some((s) => Boolean(s.imageSrc));
            const has9 = patch.aspectSets['9:16'].stages.some((s) => Boolean(s.imageSrc));
            merged.stages = has16
              ? patch.aspectSets['16:9'].stages
              : has9
                ? patch.aspectSets['9:16'].stages
                : patch.aspectSets['16:9'].stages;
          }
          return merged;
        })
      );
    },
    [activeProject.id, recordHistorySnapshot]
  );

  const handleUpdateMask = useCallback(
    (patch: Partial<MotionMaskSettings>) => {
      const current = projectsRef.current.find((p) => p.id === activeProject.id);
      if (current) recordHistorySnapshot(current);
      setProjects((prev) =>
        prev.map((proj) => {
          if (proj.id !== activeProject.id) return proj;
          return {
            ...proj,
            mask: { ...proj.mask, ...patch },
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeProject.id, recordHistorySnapshot]
  );

  const handleUpdateFx = useCallback(
    (patch: Partial<AmbientFxSettings>) => {
      const current = projectsRef.current.find((p) => p.id === activeProject.id);
      if (current) recordHistorySnapshot(current);
      setProjects((prev) =>
        prev.map((proj) => {
          if (proj.id !== activeProject.id) return proj;
          return {
            ...proj,
            fx: { ...proj.fx, ...patch },
            updatedAt: Date.now(),
          };
        })
      );
    },
    [activeProject.id, recordHistorySnapshot]
  );

  const handleRenameProject = useCallback(
    (projectId: string, nextTitle: string) => {
      const target = projectsRef.current.find((p) => p.id === projectId);
      if (!target) return;
      const normalized = normalizeProjectTitle(nextTitle, target.title);
      if (normalized.title === target.title) return;
      recordHistorySnapshot(target, true);
      const updated: LivingProject = {
        ...target,
        title: normalized.title,
        slug: normalized.slug,
        updatedAt: Date.now(),
      };
      setProjects((prev) => prev.map((proj) => (proj.id === projectId ? updated : proj)));
      void saveStoredProject(updated);
      notify(`Renamed project to "${normalized.title}".`);
    },
    [notify, recordHistorySnapshot]
  );

  const handleCreateProject = useCallback((nextProject: LivingProject) => {
    setProjects((prev) => [nextProject, ...prev.filter((p) => p.id !== nextProject.id)]);
    setActiveProjectId(nextProject.id);
    saveStoredProject(nextProject);
  }, []);

  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const fresh = createLivingProjectFromPreset(presetId);
      handleCreateProject(fresh);
    },
    [handleCreateProject]
  );

  const handleSaveWork = useCallback(
    (target: LivingProject = activeProject) => {
      const json = serializeProjectBackup(target);
      triggerFileDownload(
        `${target.slug || 'hyperframe'}.hfproj.json`,
        new Blob([json], { type: 'application/json;charset=utf-8' })
      );
      notify(`Saved "${target.title}" backup (.hfproj.json).`);
    },
    [activeProject, notify]
  );

  const handleImportStudioJsonFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const lowerName = file.name.toLowerCase();
        const tryCompositionFirst = lowerName.endsWith('.hfcomp.json');

        if (tryCompositionFirst) {
          const compParsed = parseCompositionBackup(text);
          if (compParsed.ok) {
            setComposition(compParsed.composition);
            void saveStoredComposition(compParsed.composition);
            setProjectsDrawerOpen(false);
            onStudioModeChange('composer');
            notify(`Imported composition "${compParsed.composition.title}" into Page Composer.`);
            return;
          }
          notify(compParsed.error);
          return;
        }

        const projParsed = parseProjectBackup(text);
        if (projParsed.ok) {
          const imported: LivingProject = {
            ...projParsed.project,
            id: `hf-v3-import-${Date.now()}`,
          };
          handleCreateProject(imported);
          setProjectsDrawerOpen(false);
          onStudioModeChange('guided');
          notify(`Imported project "${imported.title}".`);
          return;
        }

        const compFallback = parseCompositionBackup(text);
        if (compFallback.ok) {
          setComposition(compFallback.composition);
          void saveStoredComposition(compFallback.composition);
          setProjectsDrawerOpen(false);
          onStudioModeChange('composer');
          notify(`Imported composition "${compFallback.composition.title}" into Page Composer.`);
          return;
        }

        notify(projParsed.error);
      } catch {
        notify('Unable to read dropped project or composition file.');
      }
    },
    [handleCreateProject, notify, onStudioModeChange]
  );

  const handleImportBackup = handleImportStudioJsonFile;

  const handleEditActInStudio = useCallback(
    (actProject: LivingProject) => {
      const existing = projectsRef.current.find((p) => p.id === actProject.id);
      if (existing) {
        setActiveProjectId(existing.id);
        setLastActiveProjectId(existing.id);
        setActiveStep(getSavedStepForProject(existing.id));
      } else {
        const cloned = cloneProjectSnapshot(actProject);
        setProjects((prev) => [cloned, ...prev]);
        setActiveProjectId(cloned.id);
        setLastActiveProjectId(cloned.id);
        setActiveStep(1);
        void saveStoredProject(cloned);
      }
      onStudioModeChange('guided');
      notify(`Editing "${actProject.title}" in Guided Studio. Return to Page Composer anytime to sync updates.`);
    },
    [notify, onStudioModeChange]
  );

  const isLikelyGlobalJsonDrag = useCallback((dt: DataTransfer | null): boolean => {
    if (!dt) return false;
    const types = Array.from(dt.types || []);
    if (!types.includes('Files')) return false;
    if (types.includes('application/x-hyperframe-slot')) return false;
    const items = Array.from(dt.items || []);
    if (items.length === 0) return false;
    // Never hijack image drops meant for Step 3 or Step 4 image slots
    if (items.some((item) => item.kind === 'file' && item.type.toLowerCase().startsWith('image/'))) {
      return false;
    }
    return items.some(
      (item) =>
        item.kind === 'file' &&
        (item.type === '' ||
          item.type === 'application/json' ||
          item.type === 'text/json' ||
          item.type === 'text/plain')
    );
  }, []);

  const handleDuplicateProject = useCallback(
    (source: LivingProject) => {
      const now = Date.now();
      let cloned: LivingProject;
      try {
        cloned = structuredClone(source);
      } catch {
        cloned = JSON.parse(JSON.stringify(source)) as LivingProject;
      }
      const copy: LivingProject = {
        ...cloned,
        id: `hf-v3-copy-${now}`,
        title: `${source.title} (Copy)`,
        slug: `${source.slug || 'hyperframe'}-copy`,
        createdAt: now,
        updatedAt: now,
      };
      handleCreateProject(copy);
      notify(`Duplicated "${source.title}".`);
    },
    [handleCreateProject, notify]
  );

  const handleDeleteProject = useCallback(
    (id: string) => {
      if (projects.length <= 1) return;
      const targetIdx = projects.findIndex((p) => p.id === id);
      const deletedProject = targetIdx >= 0 ? projects[targetIdx] : null;
      if (!deletedProject) return;
      const previousActiveId = activeProjectId;
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      deleteStoredProject(id);
      if (activeProjectId === id && remaining[0]) {
        setActiveProjectId(remaining[0].id);
        setLastActiveProjectId(remaining[0].id);
        setActiveStep(getSavedStepForProject(remaining[0].id));
      }
      showToast(`Deleted "${deletedProject.title}".`, {
        actionLabel: 'Undo',
        onAction: () => {
          setProjects((curr) => {
            if (curr.some((p) => p.id === deletedProject.id)) return curr;
            const restored = [...curr];
            restored.splice(Math.min(targetIdx, restored.length), 0, deletedProject);
            return restored;
          });
          void saveStoredProject(deletedProject);
          if (previousActiveId === deletedProject.id) {
            setActiveProjectId(deletedProject.id);
            setLastActiveProjectId(deletedProject.id);
            setActiveStep(getSavedStepForProject(deletedProject.id));
          }
          notify(`Restored "${deletedProject.title}".`);
        },
      });
    },
    [activeProjectId, notify, projects, showToast]
  );

  const handleSaveAsTemplate = useCallback(
    (source: LivingProject) => {
      const tpl = buildTemplateFromProject(source);
      setSavedTemplates((prev) => [tpl, ...prev.filter((t) => t.id !== tpl.id)]);
      saveReferenceTemplate(tpl);
      notify(`Saved "${source.title}" to Step 1 Reference Templates.`);
    },
    [notify]
  );

  const handleLoadSavedTemplate = useCallback(
    (template: SavedReferenceTemplate) => {
      const fresh = createLivingProjectFromTemplate(template);
      handleCreateProject(fresh);
      notify(`Loaded saved reference template "${template.title}".`);
    },
    [handleCreateProject, notify]
  );

  const handleDeleteSavedTemplate = useCallback(
    (templateId: string) => {
      const idx = savedTemplates.findIndex((t) => t.id === templateId);
      const removed = idx >= 0 ? savedTemplates[idx] : null;
      setSavedTemplates((prev) => prev.filter((t) => t.id !== templateId));
      deleteSavedTemplate(templateId);
      if (removed) {
        showToast(`Removed template "${removed.title}".`, {
          actionLabel: 'Undo',
          onAction: () => {
            setSavedTemplates((curr) => {
              if (curr.some((t) => t.id === removed.id)) return curr;
              const next = [...curr];
              next.splice(Math.min(idx, next.length), 0, removed);
              return next;
            });
            void saveReferenceTemplate(removed);
            notify(`Restored template "${removed.title}".`);
          },
        });
      } else {
        notify('Removed saved reference template.');
      }
    },
    [notify, savedTemplates, showToast]
  );

  const goToStep = useCallback(
    (step: GuidedStepId) => {
      setActiveStep(step);
      saveStepForProject(activeProject.id, step);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeProject.id]
  );

  return (
    <div
      onDragEnter={(e) => {
        if (!isLikelyGlobalJsonDrag(e.dataTransfer)) return;
        jsonDragDepthRef.current += 1;
        setGlobalJsonDropActive(true);
      }}
      onDragOver={(e) => {
        if (!isLikelyGlobalJsonDrag(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!globalJsonDropActive) return;
        if (!isLikelyGlobalJsonDrag(e.dataTransfer)) return;
        jsonDragDepthRef.current = Math.max(0, jsonDragDepthRef.current - 1);
        if (jsonDragDepthRef.current === 0) {
          setGlobalJsonDropActive(false);
        }
      }}
      onDrop={(e) => {
        jsonDragDepthRef.current = 0;
        setGlobalJsonDropActive(false);
        const files = Array.from(e.dataTransfer?.files || []);
        const jsonFile = files.find((f) => isStudioJsonImportFile(f.name, f.type));
        if (!jsonFile) return;
        e.preventDefault();
        e.stopPropagation();
        void handleImportStudioJsonFile(jsonFile);
      }}
      className="min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-[#080C16] text-[#0F172A] dark:text-slate-100 transition-colors"
    >
      <CommandBar
        projectTitle={activeProject.title}
        onRenameProject={(nextTitle) => handleRenameProject(activeProject.id, nextTitle)}
        studioMode={studioMode}
        onStudioModeChange={onStudioModeChange}
        aiMode={aiMode}
        onAiModeChange={setAiMode}
        uiMode={uiMode}
        onUiModeChange={handleUiModeChange}
        directApiAvailable={directApiAvailable}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        activeStep={activeStep}
        onSelectStep={goToStep}
        completion={completion}
        projectCount={projects.length}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        saveStatus={saveStatus}
        onSaveWork={() => handleSaveWork(activeProject)}
        onOpenProjects={() => setProjectsDrawerOpen(true)}
        onOpenProductSite={onOpenProductSite}
        driveUser={driveUser}
        driveConnected={Boolean(driveUser && driveToken)}
        hasUnpushedDriveEdits={activeProjectHasUnpushedDriveEdits}
        isSigningIn={isGoogleSigningIn}
        onGoogleSignIn={handleGoogleSignIn}
        onOpenDriveSync={() => setDriveDrawerOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      {studioMode === 'composer' ? (
        <main className="flex-1 pb-12">
          <PageComposerView
            projects={projects}
            composition={composition}
            onCompositionChange={setComposition}
            onEditActInStudio={handleEditActInStudio}
            onNotify={notify}
            driveUser={driveUser}
            driveToken={driveToken}
            onGoogleSignIn={handleGoogleSignIn}
            onOpenDriveSync={() => setDriveDrawerOpen(true)}
            onDriveTokenExpired={handleDriveTokenExpired}
          />
        </main>
      ) : (
        <main className="flex-1 pb-12">
          {activeStep === 1 && (
            <Step1Ideas
              project={activeProject}
              savedTemplates={savedTemplates}
              aiMode={aiMode}
              directApiAvailable={directApiAvailable}
              onUpdateProject={handleUpdateProject}
              onLoadPreset={handleLoadPreset}
              onLoadSavedTemplate={handleLoadSavedTemplate}
              onDeleteSavedTemplate={handleDeleteSavedTemplate}
              onCreateProject={handleCreateProject}
              onSwitchToBridge={() => setAiMode('bridge')}
              onNextStep={() => goToStep(2)}
              onJumpToPromptStudio={() => goToStep(3)}
              onJumpToLiveStage={() => goToStep(7)}
              onNotify={notify}
            />
          )}
          {activeStep === 2 && (
            <Step2KfPlan
              project={activeProject}
              aiMode={aiMode}
              onUpdateProject={handleUpdateProject}
              onPrevStep={() => goToStep(1)}
              onNextStep={() => goToStep(3)}
              onNotify={notify}
            />
          )}
          {activeStep === 3 && (
            <Step3Prompts
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onUpdateFx={handleUpdateFx}
              onPrevStep={() => goToStep(2)}
              onNextStep={() => goToStep(4)}
              onNotify={notify}
            />
          )}
          {activeStep === 4 && (
            <Step4Keyframes
              project={activeProject}
              uiMode={uiMode}
              onChangeUiMode={handleUiModeChange}
              onUpdateProject={handleUpdateProject}
              onPrevStep={() => goToStep(3)}
              onNextStep={() => goToStep(5)}
              onJumpToPromptStudio={() => goToStep(3)}
              onNotify={notify}
            />
          )}
          {activeStep === 5 && (
            <Step5Masks
              project={activeProject}
              uiMode={uiMode}
              onUpdateMask={handleUpdateMask}
              onUpdateProject={handleUpdateProject}
              onPrevStep={() => goToStep(4)}
              onNextStep={() => goToStep(6)}
              onNotify={notify}
            />
          )}
          {activeStep === 6 && (
            <Step6AmbientFx
              project={activeProject}
              onUpdateFx={handleUpdateFx}
              onPrevStep={() => goToStep(5)}
              onNextStep={() => goToStep(7)}
              onNotify={notify}
            />
          )}
          {activeStep === 7 && (
            <Step7LiveStage
              project={activeProject}
              onUpdateProject={handleUpdateProject}
              onPrevStep={() => goToStep(6)}
              onNextStep={() => goToStep(8)}
              onNotify={notify}
            />
          )}
          {activeStep === 8 && (
            <Step8QaExport
              project={activeProject}
              uiMode={uiMode}
              driveUser={driveUser}
              driveToken={driveToken}
              isGoogleSigningIn={isGoogleSigningIn}
              onGoogleSignIn={handleGoogleSignIn}
              onOpenDriveSync={() => setDriveDrawerOpen(true)}
              onDriveTokenExpired={handleDriveTokenExpired}
              onProjectDriveSynced={handleMarkProjectDriveSynced}
              onUpdateProject={handleUpdateProject}
              onPrevStep={() => goToStep(7)}
              onSaveAsTemplate={() => handleSaveAsTemplate(activeProject)}
              onNotify={notify}
            />
          )}
        </main>
      )}

      <ProjectsDrawer
        open={projectsDrawerOpen}
        projects={projects}
        activeProjectId={activeProject.id}
        onClose={() => setProjectsDrawerOpen(false)}
        onSelectProject={(proj) => {
          setActiveProjectId(proj.id);
          setLastActiveProjectId(proj.id);
          setActiveStep(getSavedStepForProject(proj.id));
          notify(`Switched to "${proj.title}".`);
        }}
        onRenameProject={handleRenameProject}
        onNewFromReference={() => {
          handleLoadPreset('tropical-rainforest-lake');
          setProjectsDrawerOpen(false);
          setActiveStep(1);
          notify('Created new project from Reference #1.');
        }}
        onSaveAsTemplate={handleSaveAsTemplate}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onExportBackup={handleSaveWork}
        onImportBackup={handleImportBackup}
        onOpenDriveSync={() => setDriveDrawerOpen(true)}
      />

      <GoogleDriveSyncDrawer
        open={driveDrawerOpen}
        onClose={() => setDriveDrawerOpen(false)}
        user={driveUser}
        accessToken={driveToken}
        isSigningIn={isGoogleSigningIn}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleGoogleSignOut}
        onTokenExpired={handleDriveTokenExpired}
        activeProject={activeProject}
        studioMode={studioMode}
        loginSessionId={driveLoginNonce}
        onGoToComposer={() => {
          setDriveDrawerOpen(false);
          onStudioModeChange('composer');
        }}
        onLoadDriveProject={(loaded) => {
          handleCreateProject(loaded);
          handleMarkProjectDriveSynced(loaded.id, Math.max(loaded.updatedAt || 0, Date.now()));
          goToStep(1);
        }}
        onProjectDriveSynced={handleMarkProjectDriveSynced}
        onNotify={notify}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {globalJsonDropActive && (
        <div
          aria-live="polite"
          className="fixed inset-0 z-50 pointer-events-none bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-xl border-2 border-dashed border-blue-400 bg-white dark:bg-[#0E1525] px-8 py-7 text-center shadow-2xl space-y-2">
            <FileJson className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Drop Project or Composition to Import
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Supports <span className="font-mono">.hfproj.json</span> single scenes (opens in Guided Studio) and{' '}
              <span className="font-mono">.hfcomp.json</span> multi-act builds (opens in Page Composer).
            </p>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md w-[calc(100vw-2rem)] sm:w-auto bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-slate-700 flex items-center gap-3"
        >
          <span className="leading-snug flex-1">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold shrink-0 transition-colors"
            >
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 text-slate-400 hover:text-white rounded shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
