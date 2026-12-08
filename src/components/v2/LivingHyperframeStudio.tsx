import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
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
  buildTemplateFromProject,
  createLivingProjectFromTemplate,
  deleteSavedTemplate,
  deleteStoredProject,
  getLastActiveProjectId,
  listSavedTemplates,
  listStoredProjects,
  parseProjectBackup,
  saveReferenceTemplate,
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
import { triggerFileDownload } from '../../utils/mediaProcessor';
import { CommandBar } from './CommandBar';
import { GoogleDriveSyncDrawer } from './GoogleDriveSyncDrawer';
import { ProjectsDrawer } from './ProjectsDrawer';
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

  const [directApiAvailable, setDirectApiAvailable] = useState(false);
  const [activeStep, setActiveStep] = useState<GuidedStepId>(1);
  const [projectsDrawerOpen, setProjectsDrawerOpen] = useState(false);
  const [driveDrawerOpen, setDriveDrawerOpen] = useState(false);
  const [driveLoginNonce, setDriveLoginNonce] = useState(0);
  const [driveUser, setDriveUser] = useState<GoogleAccountProfile | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [projects, setProjects] = useState<LivingProject[]>(() => [
    createShowcaseMasterpieceProject(),
  ]);
  const [savedTemplates, setSavedTemplates] = useState<SavedReferenceTemplate[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => projects[0].id);
  const [hydratedDb, setHydratedDb] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 3400);
  }, []);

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

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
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

  // Hydrate projects & saved reference templates from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    Promise.all([listStoredProjects(), listSavedTemplates()]).then(([stored, templates]) => {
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

      if (nextProjects.length > 0) {
        setProjects(nextProjects);
        const lastId = activeId ?? getLastActiveProjectId();
        const found = nextProjects.find((p) => p.id === lastId) ?? nextProjects[0];
        setActiveProjectId(found.id);
      } else {
        const showcase = createShowcaseMasterpieceProject();
        setProjects([showcase]);
        setActiveProjectId(showcase.id);
        saveStoredProject(showcase);
      }
      setSavedTemplates(nextTemplates);
      setHydratedDb(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [activeProjectId, projects]
  );

  // Auto-save active project to IndexedDB whenever modified after initial hydration
  useEffect(() => {
    if (!hydratedDb || !activeProject) return;
    const timer = window.setTimeout(() => {
      saveStoredProject(activeProject);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [activeProject, hydratedDb]);

  const completion = useMemo(() => computeStepCompletion(activeProject), [activeProject]);

  const handleUpdateProject = useCallback(
    (patch: Partial<LivingProject>) => {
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
    [activeProject.id]
  );

  const handleUpdateMask = useCallback(
    (patch: Partial<MotionMaskSettings>) => {
      setProjects((prev) =>
        prev.map((proj) =>
          proj.id === activeProject.id
            ? {
                ...proj,
                mask: { ...proj.mask, ...patch },
                updatedAt: Date.now(),
              }
            : proj
        )
      );
    },
    [activeProject.id]
  );

  const handleUpdateFx = useCallback(
    (patch: Partial<AmbientFxSettings>) => {
      setProjects((prev) =>
        prev.map((proj) =>
          proj.id === activeProject.id
            ? {
                ...proj,
                fx: { ...proj.fx, ...patch },
                updatedAt: Date.now(),
              }
            : proj
        )
      );
    },
    [activeProject.id]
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

  const handleImportBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseProjectBackup(text);
        if (!parsed.ok) {
          notify(parsed.error);
          return;
        }
        const imported: LivingProject = {
          ...parsed.project,
          id: `hf-v3-import-${Date.now()}`,
        };
        handleCreateProject(imported);
        setProjectsDrawerOpen(false);
        notify(`Imported project "${imported.title}".`);
      } catch {
        notify('Unable to read backup file.');
      }
    },
    [handleCreateProject, notify]
  );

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
      const remaining = projects.filter((p) => p.id !== id);
      setProjects(remaining);
      deleteStoredProject(id);
      if (activeProjectId === id && remaining[0]) {
        setActiveProjectId(remaining[0].id);
      }
      notify('Deleted project from IndexedDB.');
    },
    [activeProjectId, notify, projects]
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
      setSavedTemplates((prev) => prev.filter((t) => t.id !== templateId));
      deleteSavedTemplate(templateId);
      notify('Removed saved reference template.');
    },
    [notify]
  );

  const goToStep = (step: GuidedStepId) => {
    setActiveStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-[#080C16] text-[#0F172A] dark:text-slate-100 transition-colors">
      <CommandBar
        projectTitle={activeProject.title}
        studioMode={studioMode}
        onStudioModeChange={onStudioModeChange}
        aiMode={aiMode}
        onAiModeChange={setAiMode}
        directApiAvailable={directApiAvailable}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        activeStep={activeStep}
        onSelectStep={goToStep}
        completion={completion}
        projectCount={projects.length}
        onSaveWork={() => handleSaveWork(activeProject)}
        onOpenProjects={() => setProjectsDrawerOpen(true)}
        onOpenProductSite={onOpenProductSite}
        driveUser={driveUser}
        driveConnected={Boolean(driveUser && driveToken)}
        isSigningIn={isGoogleSigningIn}
        onGoogleSignIn={handleGoogleSignIn}
        onOpenDriveSync={() => setDriveDrawerOpen(true)}
      />

      {studioMode === 'composer' ? (
        <main className="flex-1 pb-12">
          <PageComposerView
            projects={projects}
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
            />
          )}
          {activeStep === 8 && (
            <Step8QaExport
              project={activeProject}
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
          notify(`Switched to "${proj.title}".`);
        }}
        onNewFromReference={() => {
          handleLoadPreset('tropical-rainforest-lake');
          setProjectsDrawerOpen(false);
          goToStep(1);
          notify('Created new project from Reference #1.');
        }}
        onSaveAsTemplate={handleSaveAsTemplate}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
        onExportBackup={handleSaveWork}
        onImportBackup={handleImportBackup}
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
          goToStep(1);
        }}
        onNotify={notify}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-md w-[calc(100vw-2rem)] sm:w-auto bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-slate-700 flex items-center gap-3"
        >
          <span className="leading-snug">{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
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
