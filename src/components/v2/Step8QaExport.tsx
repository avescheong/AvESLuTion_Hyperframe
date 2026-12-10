import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Code2,
  Columns2,
  Copy,
  ExternalLink,
  FileCode2,
  FolderOpen,
  Gauge,
  Loader2,
  Monitor,
  PackageCheck,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Video,
  Volume2,
  Wrench,
  Zap,
} from 'lucide-react';
import type { LivingProject, LivingQaCheck, NativeAspectKey } from '../../types/livingHyperframe';
import { ensureDualAspectSets } from '../../utils/livingCatalog';
import {
  buildProductionSplitZip,
  buildSelfContainedOfflineHtml,
  buildStandalonePreviewZip,
  generateLivingEmbedSnippet,
  runLivingQaGate,
  type LivingEmbedTarget,
} from '../../utils/livingExporter';
import { formatBytes, sanitizeSlug } from '../../utils/hyperframeMath';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import {
  DRIVE_FOLDER_CHANGED_EVENT,
  DriveAuthExpiredError,
  findExistingDriveFile,
  getSelectedDriveFolder,
  openGoogleDrivePicker,
  setSelectedDriveFolder,
  uploadBinaryResumableToDrive,
  type SelectedDriveFolder,
} from '../../utils/googleDriveSync';
import { saveLastDriveAction } from '../../utils/driveActionChooser';
import type { WorkspaceUiMode } from '../../utils/studioWorkspaceUtils';
import {
  WEB_OPTIMIZER_PRESETS,
  optimizeProjectPlatesForExport,
  type OptimizedProjectResult,
  type WebOptimizerPreset,
} from '../../utils/exportOptimizer';
import { recordLivingLoopVideo } from '../../utils/livingLoopVideoExporter';

type DriveExportTarget = 'netlify-zip' | 'standalone-zip' | 'offline-html';

interface PendingDriveExportConfirm {
  target: DriveExportTarget;
  fileName: string;
  destination: SelectedDriveFolder;
  existingFileId?: string;
}

interface ClosedLoopServerStatus {
  built?: boolean;
  liveUrl?: string;
  driveBridgeConfigured: boolean;
  oauthRefreshConfigured?: boolean;
  serviceAccountConfigured?: boolean;
}

interface ServerBridgePublishResult {
  liveUrl: string;
  buildHash?: string;
  uploadedCount?: number;
}

interface Step8QaExportProps {
  project: LivingProject;
  uiMode?: WorkspaceUiMode;
  driveUser?: GoogleAccountProfile | null;
  driveToken?: string | null;
  isGoogleSigningIn?: boolean;
  onGoogleSignIn?: () => void;
  onOpenDriveSync?: () => void;
  onDriveTokenExpired?: () => void;
  onProjectDriveSynced?: (projectId: string, syncedAtMs: number) => void;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onSaveAsTemplate: () => void;
  onNotify: (msg: string) => void;
}

export function Step8QaExport({
  project,
  uiMode = 'simple',
  driveUser = null,
  driveToken = null,
  isGoogleSigningIn = false,
  onGoogleSignIn,
  onOpenDriveSync,
  onDriveTokenExpired,
  onProjectDriveSynced,
  onUpdateProject,
  onPrevStep,
  onSaveAsTemplate,
  onNotify,
}: Step8QaExportProps) {
  const [embedTarget, setEmbedTarget] = useState<LivingEmbedTarget>('html5');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isExportingStandaloneZip, setIsExportingStandaloneZip] = useState(false);
  const [isExportingHtml, setIsExportingHtml] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [savedAsTemplate, setSavedAsTemplate] = useState(false);
  const [showDeveloperDetails, setShowDeveloperDetails] = useState(false);

  // Pre-export WebP payload optimizer state (non-destructive)
  const [optimizerPreset, setOptimizerPreset] = useState<WebOptimizerPreset>('original');
  const [isOptimizingPlates, setIsOptimizingPlates] = useState(false);
  const [optimizedResult, setOptimizedResult] = useState<OptimizedProjectResult | null>(null);

  // 1-Click 6s Loop Video quick export state
  const [clipAspect, setClipAspect] = useState<NativeAspectKey>(project.activeAspectSet || '16:9');
  const [isRecordingClip, setIsRecordingClip] = useState(false);
  const [recordProgressPct, setRecordProgressPct] = useState(0);
  const recordAbortRef = useRef<AbortController | null>(null);

  // Self-hosted closed-loop server bridge status & 1-click publish state
  const [serverBridgeStatus, setServerBridgeStatus] = useState<ClosedLoopServerStatus | null>(null);
  const [isPublishingViaBridge, setIsPublishingViaBridge] = useState(false);
  const [lastBridgePublish, setLastBridgePublish] = useState<ServerBridgePublishResult | null>(null);

  const [selectedFolder, setSelectedFolder] = useState<SelectedDriveFolder | null>(() =>
    getSelectedDriveFolder()
  );
  const [driveBusyTarget, setDriveBusyTarget] = useState<DriveExportTarget | 'picking' | null>(null);
  const [pendingDriveConfirm, setPendingDriveConfirm] =
    useState<PendingDriveExportConfirm | null>(null);

  const isAdvanced = uiMode === 'advanced' || showDeveloperDetails;
  const projectSlug = sanitizeSlug(project.slug || project.title) || 'hyperframe-project';

  // Detect optional self-hosted closed-loop Drive server bridge silently on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/closed-loop/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== 'object') return;
        setServerBridgeStatus({
          built: Boolean(data.built),
          liveUrl: typeof data.liveUrl === 'string' ? data.liveUrl : '/closed-loop-live/',
          driveBridgeConfigured: Boolean(data.driveBridgeConfigured),
          oauthRefreshConfigured: Boolean(data.oauthRefreshConfigured),
          serviceAccountConfigured: Boolean(data.serviceAccountConfigured),
        });
      })
      .catch(() => {
        // Static hosting fallback: no server bridge present
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Re-run WebP payload optimization whenever preset or project plates change
  useEffect(() => {
    if (optimizerPreset === 'original') {
      setOptimizedResult(null);
      setIsOptimizingPlates(false);
      return;
    }
    let cancelled = false;
    setIsOptimizingPlates(true);
    optimizeProjectPlatesForExport(project, optimizerPreset)
      .then((res) => {
        if (!cancelled) {
          setOptimizedResult(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOptimizerPreset('original');
          setOptimizedResult(null);
          onNotify(err instanceof Error ? err.message : 'Unable to optimize plates for web.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsOptimizingPlates(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [optimizerPreset, project, onNotify]);

  useEffect(() => {
    return () => {
      recordAbortRef.current?.abort();
    };
  }, []);

  const exportProject = useMemo(
    () => (optimizerPreset !== 'original' && optimizedResult ? optimizedResult.project : project),
    [optimizerPreset, optimizedResult, project]
  );

  useEffect(() => {
    const syncFolder = () => setSelectedFolder(getSelectedDriveFolder());
    window.addEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncFolder);
    return () => window.removeEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncFolder);
  }, []);

  useEffect(() => {
    if (!pendingDriveConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingDriveConfirm(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDriveConfirm]);

  const aspectSets = useMemo(() => ensureDualAspectSets(project), [project]);
  const desktopStages = aspectSets['16:9'].stages;
  const mobileStages = aspectSets['9:16'].stages;
  const desktopLoadedCount = desktopStages.filter((s) => Boolean(s.imageSrc)).length;
  const mobileLoadedCount = mobileStages.filter((s) => Boolean(s.imageSrc)).length;

  const tactile = project.tactile ?? {
    gravityChargeVortex: true,
    beforeAfterWipe: true,
    webAudioSynth: true,
    pureScrollMode: false,
  };

  const handleToggleTactile = (key: keyof typeof tactile) => {
    onUpdateProject({
      tactile: {
        ...tactile,
        [key]: !tactile[key],
      },
    });
  };

  const handleSaveTemplateClick = () => {
    onSaveAsTemplate();
    setSavedAsTemplate(true);
    window.setTimeout(() => setSavedAsTemplate(false), 2600);
  };

  const qaReport = useMemo(() => runLivingQaGate(exportProject), [exportProject]);
  const baseQaReport = useMemo(() => runLivingQaGate(project), [project]);
  const embedCode = useMemo(
    () => generateLivingEmbedSnippet(exportProject, embedTarget),
    [embedTarget, exportProject]
  );

  const handleAutoFix = (action: LivingQaCheck['fixAction']) => {
    if (action === 'override-drift') {
      const approved16 = aspectSets['16:9'].stages.map((s) => ({ ...s, driftOverride: true }));
      const approved9 = aspectSets['9:16'].stages.map((s) => ({ ...s, driftOverride: true }));
      onUpdateProject({
        stages: approved16,
        aspectSets: {
          '16:9': { ...aspectSets['16:9'], stages: approved16 },
          '9:16': { ...aspectSets['9:16'], stages: approved9 },
        },
      });
      onNotify('Approved drift override across 16:9 and 9:16 chains for production export.');
    } else if (action === 'apply-moat') {
      onUpdateProject({
        mask: { ...project.mask, waterMoatPx: 6, moatVerified: true },
      });
      onNotify('Set Auto-Erode Water Moat to 6px.');
    } else if (action === 'enable-wordless') {
      onUpdateProject({ showIndicatorDefault: false });
      onNotify('Set data-show-indicator="false" for clean wordless drop-in.');
    } else if (action === 'clamp-runway') {
      onUpdateProject({ scrollRunwayVh: 400 });
      onNotify('Clamped sticky scroll runway to 400vh.');
    }
  };

  const handleDownloadSplitZip = async () => {
    setIsExportingZip(true);
    try {
      const zipBytes = await buildProductionSplitZip(exportProject);
      const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
      triggerFileDownload(`${project.slug}-hyperframe-v3-netlify.zip`, blob);
      const optNote =
        optimizerPreset !== 'original' && optimizedResult?.summary.savedBytes
          ? ` (${WEB_OPTIMIZER_PRESETS[optimizerPreset].shortLabel}, saved ${formatBytes(optimizedResult.summary.savedBytes)})`
          : '';
      onNotify(
        `Exported Lean Split-Asset Netlify ZIP (${formatBytes(zipBytes.byteLength)})${optNote} with index.html (${formatBytes(qaReport.splitHtmlBytes)}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP packaging failed.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleDownloadStandaloneZip = async () => {
    setIsExportingStandaloneZip(true);
    try {
      const zipBytes = await buildStandalonePreviewZip(exportProject);
      const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
      triggerFileDownload(`${project.slug}-standalone-preview-v3.zip`, blob);
      onNotify(
        `Exported Standalone Preview ZIP (${formatBytes(zipBytes.byteLength)}) safe for sharing over cloud drives.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Standalone ZIP export failed.');
    } finally {
      setIsExportingStandaloneZip(false);
    }
  };

  const handleDownloadOfflineHtml = async () => {
    setIsExportingHtml(true);
    try {
      const html = await buildSelfContainedOfflineHtml(exportProject);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      triggerFileDownload(`${project.slug}-offline-preview.html`, blob);
      onNotify(`Exported Self-Contained Offline Preview HTML (${formatBytes(blob.size)}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Offline HTML export failed.');
    } finally {
      setIsExportingHtml(false);
    }
  };

  const handleRecordLoopVideo = async () => {
    if (isRecordingClip) {
      recordAbortRef.current?.abort();
      return;
    }
    const controller = new AbortController();
    recordAbortRef.current = controller;
    setIsRecordingClip(true);
    setRecordProgressPct(2);
    try {
      const result = await recordLivingLoopVideo(project, {
        aspect: clipAspect,
        durationSec: 6,
        fps: 24,
        signal: controller.signal,
        onProgress: (pct) => setRecordProgressPct(pct),
      });
      triggerFileDownload(result.filename, result.blob);
      onNotify(
        `Recorded ${result.durationSec}s ${clipAspect} loop video (${formatBytes(result.blob.size)}): ${result.filename}`
      );
    } catch (err) {
      if (controller.signal.aborted) {
        onNotify('Loop video recording cancelled.');
      } else {
        onNotify(err instanceof Error ? err.message : 'Unable to record loop video.');
      }
    } finally {
      recordAbortRef.current = null;
      setIsRecordingClip(false);
      setRecordProgressPct(0);
    }
  };

  const handlePublishViaServerBridge = async () => {
    if (isPublishingViaBridge) return;
    setIsPublishingViaBridge(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (driveToken) {
        headers.Authorization = `Bearer ${driveToken}`;
      }
      const resp = await fetch('/api/closed-loop/build-and-publish-drive', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'single',
          projectSlug,
          folderId: selectedFolder?.id || undefined,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        liveUrl?: string;
        report?: { buildHash?: string };
        published?: { uploaded?: unknown[] };
      };
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `Server bridge returned HTTP ${resp.status}.`);
      }
      const liveUrl = data.liveUrl || serverBridgeStatus?.liveUrl || '/closed-loop-live/';
      const buildHash = data.report?.buildHash;
      const uploadedCount = Array.isArray(data.published?.uploaded)
        ? data.published?.uploaded.length
        : undefined;
      setLastBridgePublish({ liveUrl, buildHash, uploadedCount });
      onProjectDriveSynced?.(project.id, Date.now());
      onNotify(
        `Published live build via Server Bridge${buildHash ? ` (#${buildHash.slice(0, 8)})` : ''}.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Server Bridge publish failed.'
      );
    } finally {
      setIsPublishingViaBridge(false);
    }
  };

  const handlePickDriveFolder = async () => {
    if (!driveToken) {
      if (driveUser && onOpenDriveSync) {
        onOpenDriveSync();
      } else {
        onGoogleSignIn?.();
      }
      return;
    }
    setDriveBusyTarget('picking');
    try {
      const picked = await openGoogleDrivePicker(driveToken, {
        mode: 'folder',
        title: 'Choose Google Drive folder for final exports',
      });
      if (!picked) return;
      const folder: SelectedDriveFolder = { id: picked.id, name: picked.name || 'Selected Folder' };
      setSelectedDriveFolder(folder);
      setSelectedFolder(folder);
      onNotify(`Google Drive export folder set to "${folder.name}".`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
        onNotify(err.message);
      } else {
        onNotify(err instanceof Error ? err.message : 'Unable to open Google Drive folder picker.');
      }
    } finally {
      setDriveBusyTarget(null);
    }
  };

  const handleRequestSaveToDrive = async (target: DriveExportTarget) => {
    if (!qaReport.readyToShip) return;
    if (!driveToken) {
      if (driveUser && onOpenDriveSync) {
        onOpenDriveSync();
      } else {
        onGoogleSignIn?.();
      }
      return;
    }

    setDriveBusyTarget(target);
    try {
      let dest = selectedFolder;
      if (!dest) {
        const picked = await openGoogleDrivePicker(driveToken, {
          mode: 'folder',
          title: 'Choose Google Drive folder to save this build',
        });
        if (!picked) return;
        dest = { id: picked.id, name: picked.name || 'Selected Folder' };
        setSelectedDriveFolder(dest);
        setSelectedFolder(dest);
      }

      const fileName =
        target === 'netlify-zip'
          ? `${projectSlug}-hyperframe-v3-netlify.zip`
          : target === 'standalone-zip'
            ? `${projectSlug}-standalone-preview-v3.zip`
            : `${projectSlug}-offline-preview.html`;

      const existing = await findExistingDriveFile(driveToken, dest.id, fileName);
      setPendingDriveConfirm({
        target,
        fileName,
        destination: dest,
        existingFileId: existing?.id,
      });
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
        onNotify(err.message);
      } else {
        onNotify(err instanceof Error ? err.message : 'Could not prepare Google Drive upload.');
      }
    } finally {
      setDriveBusyTarget(null);
    }
  };

  const handleConfirmSaveToDrive = async () => {
    if (!pendingDriveConfirm || !driveToken) return;
    const job = pendingDriveConfirm;
    setPendingDriveConfirm(null);
    setDriveBusyTarget(job.target);
    try {
      let bytes: Uint8Array;
      let mimeType: string;
      if (job.target === 'netlify-zip') {
        bytes = await buildProductionSplitZip(exportProject);
        mimeType = 'application/zip';
      } else if (job.target === 'standalone-zip') {
        bytes = await buildStandalonePreviewZip(exportProject);
        mimeType = 'application/zip';
      } else {
        const html = await buildSelfContainedOfflineHtml(exportProject);
        bytes = new TextEncoder().encode(html);
        mimeType = 'text/html; charset=UTF-8';
      }

      await uploadBinaryResumableToDrive(
        driveToken,
        job.destination.id,
        job.fileName,
        bytes,
        mimeType,
        job.existingFileId
      );
      saveLastDriveAction({
        action: 'save',
        folderName: job.destination.name,
        projectTitle: project.title,
      });
      onProjectDriveSynced?.(project.id, Date.now());
      onNotify(
        `Saved ${job.fileName} (${formatBytes(bytes.byteLength)}) to "${job.destination.name}" in Google Drive.`
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
        onNotify(err.message);
      } else {
        onNotify(err instanceof Error ? err.message : 'Google Drive upload failed.');
      }
    } finally {
      setDriveBusyTarget(null);
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopiedSnippet(true);
      onNotify(`Copied ${embedTarget.toUpperCase()} embed snippet.`);
      window.setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      onNotify('Clipboard unavailable — copy snippet manually.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 8 of 8 · Dual-Aspect Multi-Stage Visual QA &amp; v3.0 Export Packager
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Verify &amp; Ship Unified 16:9 | 9:16 Bundle
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect side-by-side 16:9 and 9:16 multi-stage alignment, toggle tactile runtime modules, and export Netlify split-asset or standalone ZIPs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Live Stage</span>
          </button>
          <button
            type="button"
            onClick={handleSaveTemplateClick}
            disabled={Math.max(desktopLoadedCount, mobileLoadedCount) < 2}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-40 text-blue-700 dark:text-blue-300 whitespace-nowrap transition-colors"
          >
            {savedAsTemplate ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5" />
            )}
            <span>
              {savedAsTemplate ? 'Saved to Step 1 Templates' : 'Save as Reference Template'}
            </span>
          </button>
        </div>
      </div>

      {/* Dual-Aspect Multi-Stage Visual QA Snapshot Strip (16:9 & 9:16 side-by-side) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Dual-Aspect Multi-Stage Visual QA Strip (KF1–KF{desktopStages.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Side-by-side audit of native 16:9 Desktop and 9:16 Mobile plate chains, camera-lock MAE scores, emitter centers, and 2.5D occlusion geometry.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              16:9: {desktopLoadedCount}/{desktopStages.length} plates · {aspectSets['16:9'].occlusionPolygon.length}v mask
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              9:16: {mobileLoadedCount}/{mobileStages.length} plates · {aspectSets['9:16'].occlusionPolygon.length}v mask
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 16:9 Desktop Strip */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5 text-blue-500" />
                <span>16:9 Desktop Chain</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Emitter ({Math.round(aspectSets['16:9'].emitter.x * 100)}%, {Math.round(aspectSets['16:9'].emitter.y * 100)}%)
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {desktopStages.map((st, idx) => (
                <div
                  key={`qa-16-${idx}`}
                  className="rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900"
                >
                  <div className="aspect-video bg-slate-950 relative">
                    {st.imageSrc ? (
                      <img
                        src={st.imageSrc}
                        alt={`16:9 KF${idx + 1} ${st.label}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-500">
                        Missing KF{idx + 1}
                      </div>
                    )}
                    <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-slate-950/80 text-[9px] font-mono text-white">
                      KF{idx + 1}
                    </span>
                  </div>
                  <div className="px-1.5 py-1 flex items-center justify-between text-[10px] font-mono text-slate-300">
                    <span className="truncate">{st.label}</span>
                    <span
                      className={`shrink-0 ${
                        idx > 0 && st.drift?.status === 'warning' && !st.driftOverride
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {idx === 0 ? 'LOCK' : st.drift ? `${st.drift.mae.toFixed(1)}` : '—'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 9:16 Mobile Strip */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-cyan-500" />
                <span>9:16 Mobile Chain</span>
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {mobileLoadedCount > 0 ? 'Native 9:16 Plates' : 'Auto Smart-Crop Fallback'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {mobileStages.map((st, idx) => {
                const fallbackSrc = desktopStages[idx]?.imageSrc;
                const displaySrc = st.imageSrc || fallbackSrc;
                return (
                  <div
                    key={`qa-9-${idx}`}
                    className="rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900"
                  >
                    <div className="aspect-[9/16] max-h-28 w-full bg-slate-950 relative">
                      {displaySrc ? (
                        <img
                          src={displaySrc}
                          alt={`9:16 KF${idx + 1} ${st.label}`}
                          className="w-full h-full object-cover"
                          style={
                            !st.imageSrc
                              ? {
                                  objectPosition: `${Math.round(
                                    (aspectSets['9:16'].objectPositionX ?? 0.5) * 100
                                  )}% 50%`,
                                }
                              : undefined
                          }
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-slate-500">
                          KF{idx + 1}
                        </div>
                      )}
                      <span className="absolute top-1 left-1 px-1 rounded bg-slate-950/80 text-[9px] font-mono text-white">
                        {st.imageSrc ? `9:16` : `CROP`}
                      </span>
                    </div>
                    <div className="px-1.5 py-1 flex items-center justify-between gap-1 text-[10px] font-mono text-slate-300">
                      <span className="truncate">{st.label}</span>
                      <span
                        className={`shrink-0 ${
                          idx > 0 && st.drift?.status === 'warning' && !st.driftOverride
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        {st.imageSrc
                          ? idx === 0
                            ? 'LOCK'
                            : st.drift
                              ? `${st.drift.mae.toFixed(1)}`
                              : 'OK'
                          : 'CROP'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Tactile Runtime Modules Configuration */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Optional Tactile Export Modules
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Bundled into both Production Split-Asset ZIP and Standalone Preview packages (audio always starts muted).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleToggleTactile('gravityChargeVortex')}
            aria-pressed={tactile.gravityChargeVortex}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              tactile.gravityChargeVortex
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Gravity Charge Vortex</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleTactile('beforeAfterWipe')}
            aria-pressed={tactile.beforeAfterWipe}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              tactile.beforeAfterWipe
                ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Before / After VFX Wipe</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleTactile('webAudioSynth')}
            aria-pressed={tactile.webAudioSynth}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              tactile.webAudioSynth
                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Web Audio Synth (Muted Default)</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleTactile('pureScrollMode')}
            aria-pressed={Boolean(tactile.pureScrollMode)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              tactile.pureScrollMode
                ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-500'
            }`}
          >
            <span>Pure Scroll Mode (Mobile-Safe)</span>
          </button>
        </div>
      </section>

      {/* Pre-Export Web Payload Optimizer & Quick 6s Loop Video Bar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          data-testid="step8-optimizer-panel"
          className="lg:col-span-7 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Gauge className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
                  Optimize for Web (Pre-Export Compressor)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {WEB_OPTIMIZER_PRESETS[optimizerPreset].description}
                </p>
              </div>
            </div>

            <div
              data-testid="step8-optimizer-savings"
              className="text-xs font-mono tabular-nums shrink-0"
            >
              {isOptimizingPlates ? (
                <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Re-encoding plates...</span>
                </span>
              ) : optimizerPreset !== 'original' && optimizedResult ? (
                optimizedResult.summary.savedBytes > 0 ? (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
                    Saved {formatBytes(optimizedResult.summary.savedBytes)} (-
                    {optimizedResult.summary.savedPercent}%)
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Already optimal ({formatBytes(optimizedResult.summary.optimizedBytes)})
                  </span>
                )
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Est. Bundle ~{formatBytes(baseQaReport.estimatedZipBytes)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Web export compression preset"
              className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
            >
              {(['original', 'balanced', 'ultra-light'] as const).map((presetId) => {
                const spec = WEB_OPTIMIZER_PRESETS[presetId];
                const active = optimizerPreset === presetId;
                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => setOptimizerPreset(presetId)}
                    aria-pressed={active}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {spec.label}
                  </button>
                );
              })}
            </div>
            {optimizerPreset !== 'original' && optimizedResult && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {formatBytes(optimizedResult.summary.originalBytes)} →{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatBytes(optimizedResult.summary.optimizedBytes)}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* 1-Click Shareable 6s Loop Video Card */}
        <div
          data-testid="step8-loop-video-panel"
          className="lg:col-span-5 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Video className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-white">
                Shareable 6s Loop Preview Clip
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Smooth 0% → 100% → 0% living WebGL + VFX clip ready for Slack, WhatsApp, or social teasers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Loop video aspect ratio"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
            >
              {(['16:9', '9:16'] as const).map((aspect) => (
                <button
                  key={aspect}
                  type="button"
                  disabled={isRecordingClip}
                  onClick={() => setClipAspect(aspect)}
                  aria-pressed={clipAspect === aspect}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    clipAspect === aspect
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {aspect === '16:9' ? (
                    <Monitor className="w-3 h-3" />
                  ) : (
                    <Smartphone className="w-3 h-3" />
                  )}
                  <span>{aspect}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRecordLoopVideo}
              data-testid="step8-record-loop-btn"
              disabled={Math.max(desktopLoadedCount, mobileLoadedCount) < 1}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border whitespace-nowrap transition-colors disabled:opacity-40 ${
                isRecordingClip
                  ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                  : 'border-blue-600 bg-blue-600 hover:bg-blue-700 text-white'
              }`}
            >
              {isRecordingClip ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Recording {recordProgressPct}%</span>
                  <Square className="w-2.5 h-2.5 fill-current ml-0.5" />
                </>
              ) : (
                <>
                  <Video className="w-3.5 h-3.5" />
                  <span>Record 6s Loop Video</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Direct Google Drive Export Destination Bar */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <CloudUpload className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              Direct Save to Google Drive:
            </span>{' '}
            <span className="text-slate-600 dark:text-slate-400">
              {driveToken && driveUser
                ? selectedFolder
                  ? `Destination folder "${selectedFolder.name}"`
                  : 'Connected — choose a folder when you click Save to Drive'
                : driveUser
                  ? 'Reconnect Google Drive to push builds directly from Step 8'
                  : 'Sign in with Google to push final ZIP or HTML builds straight to Drive'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {driveToken && driveUser ? (
            <button
              type="button"
              onClick={handlePickDriveFolder}
              disabled={driveBusyTarget !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {driveBusyTarget === 'picking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" />
              )}
              <span>{selectedFolder ? 'Change Drive Folder' : 'Choose Drive Folder'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (driveUser && onOpenDriveSync ? onOpenDriveSync() : onGoogleSignIn?.())}
              disabled={isGoogleSigningIn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>
                {isGoogleSigningIn
                  ? 'Connecting...'
                  : driveUser
                    ? 'Reconnect Drive'
                    : 'Connect Google Drive'}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Self-Hosted Closed-Loop Server Bridge 1-Click Publish Bar (visible only when configured) */}
      {serverBridgeStatus?.driveBridgeConfigured && (
        <section
          data-testid="step8-server-bridge-panel"
          className="bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/80 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Rocket className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0 text-xs">
              <div className="font-semibold text-slate-900 dark:text-white">
                Self-Hosted Server Bridge Connected
              </div>
              <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                {lastBridgePublish ? (
                  <>
                    Published live
                    {lastBridgePublish.buildHash
                      ? ` (#${lastBridgePublish.buildHash.slice(0, 8)})`
                      : ''}
                    {typeof lastBridgePublish.uploadedCount === 'number'
                      ? ` · ${lastBridgePublish.uploadedCount} Drive release artifact${lastBridgePublish.uploadedCount === 1 ? '' : 's'} updated`
                      : ''}
                    .
                  </>
                ) : (
                  'Pull latest Drive plates, run server QA, publish release artifacts, and update HANDOVER_CURRENT.md in one click.'
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {lastBridgePublish?.liveUrl && (
              <a
                href={lastBridgePublish.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Live Build</span>
              </a>
            )}
            <button
              type="button"
              onClick={handlePublishViaServerBridge}
              disabled={isPublishingViaBridge}
              data-testid="step8-server-bridge-publish"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white whitespace-nowrap transition-colors"
            >
              {isPublishingViaBridge ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Rocket className="w-3.5 h-3.5" />
              )}
              <span>
                {isPublishingViaBridge
                  ? 'Building & Publishing...'
                  : 'Publish Live via Server Bridge'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Top Export Targets Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
              RECOMMENDED PRODUCTION TARGET · NETLIFY SPLIT ASSETS
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
              Lean Split-Asset Netlify Bundle (.zip)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              {isAdvanced ? (
                <>
                  Ships tiny <code className="font-mono">index.html</code> (
                  {formatBytes(qaReport.splitHtmlBytes)} &lt; 100 KB),{' '}
                  <code className="font-mono">hyperframe.css</code>,{' '}
                  <code className="font-mono">hyperframe.js</code>, dual-aspect WebP plates, custom
                  sprites, <code className="font-mono">netlify.toml</code>, and{' '}
                  <code className="font-mono">_redirects</code>.
                </>
              ) : (
                <>
                  Ready-to-host website ZIP with optimized images, clean CSS/JS files, and Netlify
                  config ({formatBytes(qaReport.splitHtmlBytes)} HTML entry).
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Est. ZIP ~{formatBytes(qaReport.estimatedZipBytes)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSplitZip}
                disabled={isExportingZip || !qaReport.readyToShip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {isExportingZip ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Archive className="w-4 h-4" />
                )}
                <span>{isExportingZip ? 'Packaging...' : 'Download Netlify .zip'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRequestSaveToDrive('netlify-zip')}
                disabled={driveBusyTarget !== null || isGoogleSigningIn || !qaReport.readyToShip}
                title={
                  selectedFolder
                    ? `Save Netlify ZIP to "${selectedFolder.name}" in Google Drive`
                    : 'Save Netlify ZIP directly to Google Drive'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-40 text-blue-700 dark:text-blue-300 text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {driveBusyTarget === 'netlify-zip' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>Save to Google Drive</span>
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              ZERO-HOSTING CLIENT REVIEW · STANDALONE PREVIEW
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
              Standalone Preview (.zip or .html)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              {isAdvanced ? (
                <>
                  Inlines the unified 16:9 | 9:16 WebGL + 2.5D Occlusion + Sprite Shatter + Energy
                  VFX runtime and all WebP frames as base64 Data URLs. Download as a zipped preview
                  so cloud drives never strip inline scripts, or directly as{' '}
                  <code className="font-mono">.html</code>.
                </>
              ) : (
                <>
                  Self-contained preview file you can share with clients or open directly in any
                  browser without a web server.
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={!project.showIndicatorDefault}
                onChange={(e) =>
                  onUpdateProject({ showIndicatorDefault: !e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>
                Hide On-Screen Indicator (Clean Mode)
                {isAdvanced ? ' · data-show-indicator="false"' : ''}
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadStandaloneZip}
                disabled={isExportingStandaloneZip || !qaReport.readyToShip}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {isExportingStandaloneZip ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PackageCheck className="w-4 h-4" />
                )}
                <span>{isExportingStandaloneZip ? 'Zipping...' : 'Standalone .zip'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadOfflineHtml}
                disabled={isExportingHtml || !qaReport.readyToShip}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {isExportingHtml ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileCode2 className="w-4 h-4" />
                )}
                <span>{isExportingHtml ? 'Inlining...' : 'Offline .html'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRequestSaveToDrive('offline-html')}
                disabled={driveBusyTarget !== null || isGoogleSigningIn || !qaReport.readyToShip}
                title={
                  selectedFolder
                    ? `Save Offline HTML preview to "${selectedFolder.name}" in Google Drive`
                    : 'Save Offline HTML preview directly to Google Drive'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap transition-colors"
              >
                {driveBusyTarget === 'offline-html' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>Save HTML to Drive</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Automated Pre-Flight QA Gates */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isAdvanced ? '5 Automated Pre-Flight QA Gates' : '5 Pre-Flight Quality Checks'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAdvanced
                ? 'Verified programmatically against your live keyframes, occlusion/RGB masks, CSS, ResizeObserver aspect switcher, and JS output.'
                : 'Checks alignment, water safety edges, clean display defaults, scroll length, and bundle size before you export.'}
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold tabular-nums ${
              qaReport.passCount === qaReport.totalCount
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {qaReport.passCount}/{qaReport.totalCount} CHECKS PASSED
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {qaReport.checks.map((check) => (
            <div
              key={check.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                {check.status === 'pass' ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : check.status === 'warn' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {check.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {check.metric}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {check.detail}
                  </p>
                </div>
              </div>

              {check.fixAction && check.fixLabel ? (
                <button
                  type="button"
                  onClick={() => handleAutoFix(check.fixAction)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{check.fixLabel}</span>
                </button>
              ) : check.id === 'payload-budget' && check.status !== 'pass' && optimizerPreset !== 'ultra-light' ? (
                <button
                  type="button"
                  onClick={() =>
                    setOptimizerPreset(optimizerPreset === 'original' ? 'balanced' : 'ultra-light')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Gauge className="w-3.5 h-3.5" />
                  <span>
                    {optimizerPreset === 'original'
                      ? 'Optimize WebP (Balanced)'
                      : 'Switch to Ultra-Light'}
                  </span>
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Copy-Ready Embed Snippets (collapsible in Simple mode) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Copy-Ready Embed Snippets
              </h2>
              {!isAdvanced && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Optional HTML5, React, or Web Component snippets for embedding into an existing site.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {uiMode === 'simple' && (
              <button
                type="button"
                onClick={() => setShowDeveloperDetails((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap"
              >
                {showDeveloperDetails ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Hide Embed Code</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Show Embed Code</span>
                  </>
                )}
              </button>
            )}

            {isAdvanced && (
              <>
                <div
                  role="tablist"
                  aria-label="Embed snippet framework"
                  className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
                >
                  {(
                    [
                      ['html5', 'HTML5 Section'],
                      ['react', 'React / TSX'],
                      ['web-component', 'Web Component'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={embedTarget === id}
                      onClick={() => setEmbedTarget(id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                        embedTarget === id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {copiedSnippet ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSnippet ? 'Copied' : 'Copy Code'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {isAdvanced && (
          <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800">
            <code>{embedCode}</code>
          </pre>
        )}
      </section>

      {/* Mandatory Explicit Confirmation Modal for Direct Google Drive Upload */}
      {pendingDriveConfirm && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="step8-drive-confirm-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <CloudUpload className="w-5 h-5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
              <div className="space-y-1">
                <h3
                  id="step8-drive-confirm-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {pendingDriveConfirm.existingFileId
                    ? 'Update file in Google Drive?'
                    : 'Save build to Google Drive?'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Destination folder:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {pendingDriveConfirm.destination.name}
                  </strong>
                  . File:{' '}
                  <code className="font-mono text-[11px]">{pendingDriveConfirm.fileName}</code>.
                  {pendingDriveConfirm.existingFileId
                    ? ' An existing file with this name will be updated in place.'
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDriveConfirm(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveToDrive}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700"
              >
                {pendingDriveConfirm.existingFileId ? 'Save & Update' : 'Save to Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
