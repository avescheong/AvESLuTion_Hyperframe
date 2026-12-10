import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  Eye,
  Layers,
  Loader2,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Server,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import { CURATED_CATALOG, createLivingProjectFromPreset } from '../../utils/livingCatalog';
import { formatBytes, sanitizeSlug } from '../../utils/hyperframeMath';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import {
  DRIVE_FOLDER_CHANGED_EVENT,
  DriveAuthExpiredError,
  findExistingDriveFile,
  getSelectedDriveFolder,
  openGoogleDrivePicker,
  saveJsonToDrive,
  setSelectedDriveFolder,
  uploadBinaryResumableToDrive,
  type SelectedDriveFolder,
} from '../../utils/googleDriveSync';
import {
  buildMultiActModularZip,
  buildMultiActPreviewHtml,
  createDefaultThreeActComposition,
  generateCompositionJson,
  generateStudioManifestJson,
  runMultiActQaCheck,
  type MultiActCompositionConfig,
  type SeamBridgePreset,
} from '../../utils/multiActExporter';
import { generateVaultManifestJson } from '../../utils/orbitalVaultExporter';
import {
  findSyncableActIds,
  isActOutOfSync,
  syncActSlotWithProject,
} from '../../utils/studioWorkspaceUtils';
import { GoogleSignInButton } from './GoogleDriveSyncDrawer';

interface PageComposerViewProps {
  projects: LivingProject[];
  composition: MultiActCompositionConfig;
  onCompositionChange: React.Dispatch<React.SetStateAction<MultiActCompositionConfig>>;
  onEditActInStudio?: (project: LivingProject) => void;
  onNotify: (msg: string) => void;
  driveUser?: GoogleAccountProfile | null;
  driveToken?: string | null;
  onGoogleSignIn?: () => void;
  onOpenDriveSync?: () => void;
  onDriveTokenExpired?: () => void;
}

export function PageComposerView({
  projects,
  composition,
  onCompositionChange: setComposition,
  onEditActInStudio,
  onNotify,
  driveUser = null,
  driveToken = null,
  onGoogleSignIn,
  onOpenDriveSync,
  onDriveTokenExpired,
}: PageComposerViewProps) {
  const [selectedAddId, setSelectedAddId] = useState<string>(
    () => projects[0]?.id || CURATED_CATALOG[0].id
  );
  const [isExporting, setIsExporting] = useState(false);
  const [lastExportStats, setLastExportStats] = useState<{
    zipBytes: number;
    fileCount: number;
    dedupCount: number;
    savedBytes: number;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSource, setPreviewSource] = useState<'inline' | 'self-hosted'>('inline');
  const [previewQaMode, setPreviewQaMode] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [isVmBuilding, setIsVmBuilding] = useState(false);
  const [isDrivePushing, setIsDrivePushing] = useState(false);
  const [driveDestFolder, setDriveDestFolder] = useState<SelectedDriveFolder | null>(() =>
    getSelectedDriveFolder()
  );
  const [driveSelection, setDriveSelection] = useState({
    compositionJson: true,
    studioManifest: true,
    vaultManifest: true,
    modularZip: false,
  });
  const [pendingManifestOverwrite, setPendingManifestOverwrite] = useState<{
    folder: SelectedDriveFolder;
    items: Array<{
      fileName: string;
      kind: 'json' | 'zip';
      json?: string;
      existingFileId?: string;
    }>;
  } | null>(null);
  const [vmBuildInfo, setVmBuildInfo] = useState<{
    buildHash: string;
    builtAt: string;
    fileCount: number;
    totalBytes: number;
    deduplicatedSprites: number;
    savedBytes: number;
    passCount: number;
    totalCount: number;
    liveUrl: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/closed-loop/status')
      .then(async (r) => {
        if (!r.ok) return null;
        const ct = r.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return r.json();
      })
      .then((data) => {
        if (!active || !data?.built || !data.report) return;
        const rpt = data.report;
        setVmBuildInfo({
          buildHash: String(rpt.buildHash || ''),
          builtAt: String(rpt.builtAt || ''),
          fileCount: Number(rpt.fileCount || 0),
          totalBytes: Number(rpt.totalBytes || 0),
          deduplicatedSprites: Number(rpt.deduplicatedSprites || 0),
          savedBytes: Number(rpt.savedBytes || 0),
          passCount: Number(rpt.multiActQa?.passCount || 0),
          totalCount: Number(rpt.multiActQa?.totalCount || 0),
          liveUrl: String(data.liveUrl || '/closed-loop-live/'),
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncFolder = () => setDriveDestFolder(getSelectedDriveFolder());
    window.addEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncFolder);
    return () => window.removeEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncFolder);
  }, []);

  useEffect(() => {
    if (!previewOpen && !pendingManifestOverwrite) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingManifestOverwrite) {
        setPendingManifestOverwrite(null);
      } else if (previewOpen) {
        setPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen, pendingManifestOverwrite]);

  useEffect(() => {
    const valid =
      projects.some((p) => p.id === selectedAddId) ||
      CURATED_CATALOG.some((c) => c.id === selectedAddId);
    if (!valid) {
      setSelectedAddId(projects[0]?.id || CURATED_CATALOG[0].id);
    }
  }, [projects, selectedAddId]);

  const qa = useMemo(() => runMultiActQaCheck(composition), [composition]);

  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const syncableSlotIds = useMemo(
    () => findSyncableActIds(composition, projects),
    [composition, projects]
  );

  const handleSyncSingleAct = (slotId: string, latestProject: LivingProject) => {
    setComposition((prev) => syncActSlotWithProject(prev, slotId, latestProject));
    onNotify(`Synced latest Studio changes for "${latestProject.title}".`);
  };

  const handleSyncAllActs = () => {
    if (syncableSlotIds.length === 0) return;
    setComposition((prev) => {
      let next = prev;
      for (const slot of prev.acts) {
        const latest = projectsById.get(slot.project.id);
        if (latest && isActOutOfSync(slot.project, latest)) {
          next = syncActSlotWithProject(next, slot.slotId, latest);
        }
      }
      return next;
    });
    onNotify(
      `Synced latest Studio edits into ${syncableSlotIds.length} act${syncableSlotIds.length === 1 ? '' : 's'}.`
    );
  };

  const previewHtml = useMemo(() => {
    if (!previewOpen) return '';
    const baseHref = typeof window !== 'undefined' ? window.location.origin + '/' : undefined;
    return buildMultiActPreviewHtml(composition, {
      baseHref,
      previewExpansion: composition.orbitalVault.githubExpansion.previewExpansion,
    });
  }, [composition, previewOpen]);

  const [previewBlobUrl, setPreviewBlobUrl] = useState<string>('');

  useEffect(() => {
    if (!previewHtml) {
      setPreviewBlobUrl('');
      return;
    }
    const url = URL.createObjectURL(new Blob([previewHtml], { type: 'text/html;charset=utf-8' }));
    setPreviewBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewHtml]);

  const plannedFiles = useMemo(() => {
    const list = [
      'index.html',
      'css/00-tokens.css',
      'css/01-shell-nav.css',
      'js/core/space-audio-bus.js',
      'js/core/scroll-director.js',
      'js/core/input-router.js',
      'js/main.js',
    ];
    composition.acts.forEach((slot, idx) => {
      const id = `act-${idx + 1}-${sanitizeSlug(slot.project.slug || slot.project.title) || 'act'}`;
      list.push(`css/${id}.css`);
      list.push(`js/acts/${id}.js`);
      list.push(`assets/act-${idx + 1}/kf1..kfn.webp`);
    });
    if (composition.includeOrbitalVault) {
      list.push('css/act-vault.css');
      list.push('js/acts/act-vault.js');
      list.push('js/acts/github-sync-adapter.js');
      list.push('data/vault-manifest.json');
    }
    list.push('data/composition.hfcomp.json');
    list.push('data/studio-manifest.json');
    list.push('data/qa-report.json (VM build)');
    list.push('assets/shared/sprite_*.png (deduplicated)');
    list.push('netlify.toml', '_redirects', 'INTEGRATION_README.md');
    return list;
  }, [composition]);

  const handleLoadThreeActShowcase = () => {
    setComposition(createDefaultThreeActComposition(projects));
    onNotify('Loaded 3-Act Closed-Loop Space Showcase (Portal + Observatory + Orbital Vault).');
  };

  const handleAddAct = () => {
    if (composition.acts.length >= 4) {
      onNotify('Maximum 4 stacked Hyperframe acts recommended for optimal WebGL memory budget.');
      return;
    }
    const fromProject = projects.find((p) => p.id === selectedAddId);
    const chosen: LivingProject = fromProject
      ? typeof structuredClone === 'function'
        ? structuredClone(fromProject)
        : (JSON.parse(JSON.stringify(fromProject)) as LivingProject)
      : createLivingProjectFromPreset(selectedAddId);

    const nextIdx = composition.acts.length + 1;
    setComposition((prev) => ({
      ...prev,
      acts: [
        ...prev.acts,
        {
          slotId: `slot-${Date.now()}`,
          project: chosen,
          navLabel: `Act ${nextIdx} · ${chosen.title.split(' ')[0]}`,
          bridgeAfter: 'cobalt-to-amber',
        },
      ],
    }));
    onNotify(`Added "${chosen.title}" as Act ${nextIdx}.`);
  };

  const handleMoveAct = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= composition.acts.length) return;
    setComposition((prev) => {
      const next = [...prev.acts];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, acts: next };
    });
  };

  const handleRemoveAct = (idx: number) => {
    if (composition.acts.length <= 1) return;
    setComposition((prev) => ({
      ...prev,
      acts: prev.acts.filter((_, i) => i !== idx),
    }));
  };

  const handleExportModularZip = async () => {
    setIsExporting(true);
    try {
      const res = await buildMultiActModularZip(composition);
      const slug = sanitizeSlug(composition.title) || 'aveslution-multi-act';
      triggerFileDownload(
        `${slug}-v4-modular.zip`,
        new Blob([new Uint8Array(res.zipBytes)], { type: 'application/zip' })
      );
      setLastExportStats({
        zipBytes: res.zipBytes.byteLength,
        fileCount: res.fileList.length,
        dedupCount: res.deduplicatedSprites,
        savedBytes: res.savedBytes,
      });
      onNotify(
        `Exported Modular v4.0 ZIP (${formatBytes(res.zipBytes.byteLength)}, ${res.fileList.length} files, ${res.deduplicatedSprites} deduplicated sprites).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Modular ZIP export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPreviewHtml = () => {
    const baseHref = typeof window !== 'undefined' ? window.location.origin + '/' : undefined;
    const html = buildMultiActPreviewHtml(composition, {
      baseHref,
      previewExpansion: composition.orbitalVault.githubExpansion.previewExpansion,
    });
    const slug = sanitizeSlug(composition.title) || 'aveslution-multi-act';
    triggerFileDownload(
      `${slug}-preview.html`,
      new Blob([html], { type: 'text/html;charset=utf-8' })
    );
    onNotify(`Downloaded standalone multi-act preview (${slug}-preview.html).`);
  };

  const handleRunVmClosedLoopBuild = async () => {
    setIsVmBuilding(true);
    try {
      const resp = await fetch('/api/closed-loop/build', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ composition }),
      });
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        throw new Error(
          'VM Closed-Loop API is unavailable on static hosting. Export the Modular ZIP or run the self-hosted Node server / CLI.'
        );
      }
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data.report) {
        throw new Error(data?.error || 'VM closed-loop build failed.');
      }
      const rpt = data.report;
      setVmBuildInfo({
        buildHash: String(rpt.buildHash || ''),
        builtAt: String(rpt.builtAt || ''),
        fileCount: Number(rpt.fileCount || 0),
        totalBytes: Number(rpt.totalBytes || 0),
        deduplicatedSprites: Number(rpt.deduplicatedSprites || 0),
        savedBytes: Number(rpt.savedBytes || 0),
        passCount: Number(rpt.multiActQa?.passCount || 0),
        totalCount: Number(rpt.multiActQa?.totalCount || 0),
        liveUrl: String(data.liveUrl || '/closed-loop-live/'),
      });
      onNotify(
        `Self-hosted VM build verified (${rpt.multiActQa?.passCount}/${rpt.multiActQa?.totalCount} PASS, ${rpt.fileCount} files, hash ${String(rpt.buildHash || '').slice(0, 10)}).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'VM closed-loop build failed.');
    } finally {
      setIsVmBuilding(false);
    }
  };

  const handleChooseComposerDriveFolder = async () => {
    if (!driveToken) {
      onGoogleSignIn?.();
      return;
    }
    try {
      const picked = await openGoogleDrivePicker(driveToken, {
        mode: 'folder',
        title: 'Choose where in Google Drive to save Page Composer outputs',
      });
      if (!picked) return;
      const folder: SelectedDriveFolder = { id: picked.id, name: picked.name || 'Selected Folder' };
      setSelectedDriveFolder(folder);
      setDriveDestFolder(folder);
      onNotify(`Page Composer Drive destination set to "${folder.name}".`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
      }
      onNotify(err instanceof Error ? err.message : 'Could not open Google Drive folder picker.');
    }
  };

  const executeDriveManifestPush = async (
    folder: SelectedDriveFolder,
    items: Array<{
      fileName: string;
      kind: 'json' | 'zip';
      json?: string;
      existingFileId?: string;
    }>
  ) => {
    if (!driveToken) return;
    setIsDrivePushing(true);
    try {
      for (const item of items) {
        if (item.kind === 'zip') {
          const res = await buildMultiActModularZip(composition);
          await uploadBinaryResumableToDrive(
            driveToken,
            folder.id,
            item.fileName,
            res.zipBytes,
            'application/zip',
            item.existingFileId
          );
        } else if (item.json !== undefined) {
          await saveJsonToDrive(driveToken, folder.id, item.fileName, item.json, item.existingFileId);
        }
      }
      onNotify(`Saved ${items.map((i) => i.fileName).join(', ')} to "${folder.name}" in Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
      }
      onNotify(err instanceof Error ? err.message : 'Failed to save selected files to Google Drive.');
    } finally {
      setIsDrivePushing(false);
    }
  };

  const handlePushManifestsToDrive = async () => {
    if (!driveToken) {
      onGoogleSignIn?.();
      return;
    }
    const planned: Array<{ fileName: string; kind: 'json' | 'zip'; json?: string }> = [];
    if (driveSelection.compositionJson) {
      planned.push({
        fileName: 'composition.hfcomp.json',
        kind: 'json',
        json: generateCompositionJson(composition),
      });
    }
    if (driveSelection.studioManifest) {
      planned.push({
        fileName: 'studio-manifest.json',
        kind: 'json',
        json: generateStudioManifestJson(composition),
      });
    }
    if (driveSelection.vaultManifest && composition.includeOrbitalVault) {
      planned.push({
        fileName: 'vault-manifest.json',
        kind: 'json',
        json: generateVaultManifestJson(composition.orbitalVault),
      });
    }
    if (driveSelection.modularZip) {
      const slug = sanitizeSlug(composition.title) || 'aveslution-multi-act';
      planned.push({
        fileName: `${slug}-v4-modular.zip`,
        kind: 'zip',
      });
    }
    if (planned.length === 0) {
      onNotify('Select at least one file to save to Google Drive.');
      return;
    }

    setIsDrivePushing(true);
    try {
      let folder = driveDestFolder || getSelectedDriveFolder();
      if (!folder) {
        const picked = await openGoogleDrivePicker(driveToken, {
          mode: 'folder',
          title: 'Choose destination folder in Google Drive',
        });
        if (!picked) {
          setIsDrivePushing(false);
          return;
        }
        folder = { id: picked.id, name: picked.name || 'Selected Folder' };
        setSelectedDriveFolder(folder);
        setDriveDestFolder(folder);
      }

      const itemsWithExisting = await Promise.all(
        planned.map(async (item) => {
          const existing = await findExistingDriveFile(driveToken, folder!.id, item.fileName);
          return { ...item, existingFileId: existing?.id };
        })
      );

      setPendingManifestOverwrite({ folder, items: itemsWithExisting });
      setIsDrivePushing(false);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onDriveTokenExpired?.();
      }
      onNotify(err instanceof Error ? err.message : 'Google Drive sync check failed.');
      setIsDrivePushing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            AvEsLuTion v4.0 Closed-Loop Self-Hosting · Multi-Act Page Composer
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Stack Multi-Act Experiences &amp; Orbital Product Vault
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Combine saved Hyperframe acts with radial seam bridges and the Act III Orbital / Helix Product Vault into one modular Netlify &amp; GitHub Pages ZIP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadThreeActShowcase}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>Load 3-Act Space Showcase</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPreviewSource('inline');
              setPreviewOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-500" />
            <span>Launch Live Preview</span>
          </button>
          <button
            type="button"
            onClick={handleRunVmClosedLoopBuild}
            disabled={isVmBuilding || !qa.allPassed}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-40 whitespace-nowrap"
          >
            {isVmBuilding ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Server className="w-3.5 h-3.5" />
            )}
            <span>{isVmBuilding ? 'Building VM Site...' : 'Run VM Closed-Loop Build'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportModularZip}
            disabled={isExporting || !qa.allPassed}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white whitespace-nowrap"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
            <span>{isExporting ? 'Packaging...' : 'Export Modular ZIP'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Act Sequencer + Vault Config */}
        <div className="lg:col-span-8 space-y-5">
          {/* Page Identity & Global Scroll Mode */}
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="composer-title"
                className="block text-[11px] font-mono uppercase text-slate-500 mb-1"
              >
                Composed Page Title
              </label>
              <input
                id="composer-title"
                type="text"
                value={composition.title}
                onChange={(e) => setComposition((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="composer-brand"
                className="block text-[11px] font-mono uppercase text-slate-500 mb-1"
              >
                Top Nav Wordmark
              </label>
              <input
                id="composer-brand"
                type="text"
                value={composition.brandTitle}
                onChange={(e) => setComposition((p) => ({ ...p, brandTitle: e.target.value }))}
                className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composition.pureScrollMode}
                  onChange={(e) =>
                    setComposition((p) => ({ ...p, pureScrollMode: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  Pure Scroll Mode (Mobile-safe: never freeze touchscreen scroll via pointerdown)
                </span>
              </label>
              <span className="text-[11px] font-mono text-slate-500">
                {composition.acts.length} Hyperframe Acts
                {composition.includeOrbitalVault ? ' + Act III Vault' : ''} · Auto-saved locally
              </span>
            </div>
          </section>

          {/* Stacked Acts Sequencer */}
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Stacked Hyperframe Acts (1–4)
                </h2>
                {syncableSlotIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncAllActs}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>
                      Sync All Updated ({syncableSlotIds.length})
                    </span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select project or preset to add"
                  value={selectedAddId}
                  onChange={(e) => setSelectedAddId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white max-w-[220px]"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Project: {p.title}
                    </option>
                  ))}
                  {CURATED_CATALOG.map((c) => (
                    <option key={c.id} value={c.id}>
                      Preset: {c.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddAct}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Act</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {composition.acts.map((slot, idx) => {
                const studioMatch = projectsById.get(slot.project.id);
                const outOfSync = isActOutOfSync(slot.project, studioMatch);
                return (
                <div
                  key={slot.slotId}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    outOfSync
                      ? 'border-amber-300 dark:border-amber-700/80 bg-amber-50/35 dark:bg-amber-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-mono font-bold shrink-0">
                        ACT {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {slot.project.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                        {slot.project.stages.length} KFs · {slot.project.scrollRunwayVh}vh
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {outOfSync && studioMatch && (
                        <button
                          type="button"
                          onClick={() => handleSyncSingleAct(slot.slotId, studioMatch)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Sync Latest</span>
                        </button>
                      )}
                      {onEditActInStudio && (
                        <button
                          type="button"
                          onClick={() => onEditActInStudio(studioMatch ?? slot.project)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold whitespace-nowrap"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit in Studio</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleMoveAct(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${slot.project.title} up`}
                        className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveAct(idx, 1)}
                        disabled={idx === composition.acts.length - 1}
                        aria-label={`Move ${slot.project.title} down`}
                        className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAct(idx)}
                        disabled={composition.acts.length <= 1}
                        aria-label={`Remove ${slot.project.title}`}
                        className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950 disabled:opacity-30 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-slate-500 mb-1">
                        Shell Nav Label
                      </label>
                      <input
                        type="text"
                        value={slot.navLabel}
                        onChange={(e) => {
                          const val = e.target.value;
                          setComposition((prev) => ({
                            ...prev,
                            acts: prev.acts.map((a, i) =>
                              i === idx ? { ...a, navLabel: val } : a
                            ),
                          }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono uppercase text-slate-500 mb-1">
                        Seam Transition Bridge After Act (z-index: 16)
                      </label>
                      <select
                        value={slot.bridgeAfter}
                        onChange={(e) => {
                          const val = e.target.value as SeamBridgePreset;
                          setComposition((prev) => ({
                            ...prev,
                            acts: prev.acts.map((a, i) =>
                              i === idx ? { ...a, bridgeAfter: val } : a
                            ),
                          }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                      >
                        <option value="cobalt-to-amber">Cobalt-to-Amber Radial Spill</option>
                        <option value="cyan-to-violet">Cyan-to-Violet Arcane Spill</option>
                        <option value="obsidian-fade">Obsidian Fade Seam</option>
                        <option value="none">No Seam Bridge</option>
                      </select>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </section>

          {/* Act III Orbital / Helix Product Vault Module */}
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Act III · Orbital / Helix Interactive Product Vault
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Desktop Orbital Dial + Portrait Mobile Helix Ribbon (&lt;0.82 aspect), 3D Fracture Chamber modal (z-120), &amp; GitHub auto-expansion.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={composition.includeOrbitalVault}
                  onChange={(e) =>
                    setComposition((p) => ({ ...p, includeOrbitalVault: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Include Product Vault</span>
              </label>
            </div>

            {composition.includeOrbitalVault && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-mono uppercase text-slate-500 mb-1">
                    Vault Heading
                  </label>
                  <input
                    type="text"
                    value={composition.orbitalVault.title}
                    onChange={(e) =>
                      setComposition((p) => ({
                        ...p,
                        orbitalVault: { ...p.orbitalVault, title: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 mb-1">
                    GitHub Owner
                  </label>
                  <input
                    type="text"
                    value={composition.orbitalVault.githubExpansion.owner}
                    onChange={(e) =>
                      setComposition((p) => ({
                        ...p,
                        orbitalVault: {
                          ...p.orbitalVault,
                          githubExpansion: {
                            ...p.orbitalVault.githubExpansion,
                            owner: e.target.value,
                          },
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-500 mb-1">
                    Cutoff Date
                  </label>
                  <input
                    type="text"
                    value={composition.orbitalVault.githubExpansion.cutoffDate}
                    onChange={(e) =>
                      setComposition((p) => ({
                        ...p,
                        orbitalVault: {
                          ...p.orbitalVault,
                          githubExpansion: {
                            ...p.orbitalVault.githubExpansion,
                            cutoffDate: e.target.value,
                          },
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {composition.orbitalVault.meteors.length} Flagship Meteors (M-01..M-0
                    {composition.orbitalVault.meteors.length}) +{' '}
                    {composition.orbitalVault.reserveArchetypes.length} Reserve Archetypes (M-07..M-11)
                  </span>
                  <label className="inline-flex items-center gap-2 text-xs text-cyan-700 dark:text-cyan-300 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(composition.orbitalVault.githubExpansion.previewExpansion)}
                      onChange={(e) =>
                        setComposition((p) => ({
                          ...p,
                          orbitalVault: {
                            ...p.orbitalVault,
                            githubExpansion: {
                              ...p.orbitalVault.githubExpansion,
                              previewExpansion: e.target.checked,
                            },
                          },
                        }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-cyan-600"
                    />
                    <span>Simulate Reserve Expansion (?previewExpansion=1)</span>
                  </label>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right: Closed-Loop v4.0 QA & Modular File Tree */}
        <div className="lg:col-span-4 space-y-5">
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Closed-Loop v4.0 QA
              </h2>
              <span
                className={`text-xs font-mono font-bold tabular-nums ${
                  qa.allPassed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {qa.passCount}/{qa.totalCount} PASS
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {qa.items.map((item) => (
                <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-2.5">
                  {item.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {item.label}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {lastExportStats && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300">
                Last Export: {formatBytes(lastExportStats.zipBytes)} · {lastExportStats.fileCount} files ·{' '}
                {lastExportStats.dedupCount} sprites deduplicated ({formatBytes(lastExportStats.savedBytes)} saved)
              </div>
            )}

            {vmBuildInfo && (
              <div className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-900 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-cyan-900 dark:text-cyan-200">
                  <span>Live Self-Hosted VM Build</span>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    {vmBuildInfo.passCount}/{vmBuildInfo.totalCount} PASS
                  </span>
                </div>
                <div className="text-[11px] font-mono text-cyan-800 dark:text-cyan-300 space-y-0.5">
                  <div>SHA-256: {vmBuildInfo.buildHash.slice(0, 16)}…</div>
                  <div>
                    {vmBuildInfo.fileCount} files · {formatBytes(vmBuildInfo.totalBytes)} ·{' '}
                    {vmBuildInfo.deduplicatedSprites} sprites deduplicated
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewSource('self-hosted');
                    setPreviewOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Inspect Live Self-Hosted Site</span>
                </button>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-500" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Modular ZIP Architecture
              </h2>
            </div>
            <ul className="space-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-64 overflow-y-auto">
              {plannedFiles.map((f) => (
                <li key={f} className="truncate">
                  {f}
                </li>
              ))}
            </ul>
          </section>

          {/* Google Drive User-Directed Save Card */}
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Save to Google Drive
                </h2>
              </div>
              {driveUser && driveToken && (
                <button
                  type="button"
                  onClick={handleChooseComposerDriveFolder}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline truncate max-w-[160px]"
                  title="Choose destination folder in Google Drive"
                >
                  {driveDestFolder ? `Folder: ${driveDestFolder.name}` : 'Choose Folder'}
                </button>
              )}
            </div>

            {driveUser && driveToken ? (
              <div className="space-y-3">
                <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={driveSelection.compositionJson}
                      onChange={(e) =>
                        setDriveSelection((s) => ({ ...s, compositionJson: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="font-mono text-[11px]">composition.hfcomp.json</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={driveSelection.studioManifest}
                      onChange={(e) =>
                        setDriveSelection((s) => ({ ...s, studioManifest: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="font-mono text-[11px]">studio-manifest.json</span>
                  </label>
                  {composition.includeOrbitalVault && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={driveSelection.vaultManifest}
                        onChange={(e) =>
                          setDriveSelection((s) => ({ ...s, vaultManifest: e.target.checked }))
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                      />
                      <span className="font-mono text-[11px]">vault-manifest.json</span>
                    </label>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={driveSelection.modularZip}
                      onChange={(e) =>
                        setDriveSelection((s) => ({ ...s, modularZip: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-[11px]">Complete Modular Website ZIP (.zip)</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePushManifestsToDrive}
                    disabled={isDrivePushing}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white whitespace-nowrap"
                  >
                    {isDrivePushing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>{isDrivePushing ? 'Saving...' : 'Save Selected to Drive'}</span>
                  </button>
                  {onOpenDriveSync && (
                    <button
                      type="button"
                      onClick={onOpenDriveSync}
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Browse Drive
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Sign in with Google to pick any Drive folder and choose which manifests or complete
                  website ZIP packages to save.
                </p>
                <GoogleSignInButton
                  compact
                  onClick={() => (driveUser ? onOpenDriveSync?.() : onGoogleSignIn?.())}
                  label={driveUser ? 'Reconnect Google Drive' : 'Sign in with Google'}
                />
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Explicit Confirmation Modal Before Saving / Updating Google Drive Files */}
      {pendingManifestOverwrite && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drive-manifest-overwrite-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3
                  id="drive-manifest-overwrite-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  Save selected files to Google Drive?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Destination folder:{' '}
                  <strong className="font-semibold">{pendingManifestOverwrite.folder.name}</strong>.
                  Files:{' '}
                  <span className="font-mono">
                    {pendingManifestOverwrite.items.map((i) => i.fileName).join(', ')}
                  </span>
                  {pendingManifestOverwrite.items.some((i) => i.existingFileId)
                    ? ` (will update existing: ${pendingManifestOverwrite.items
                        .filter((i) => i.existingFileId)
                        .map((i) => i.fileName)
                        .join(', ')})`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingManifestOverwrite(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingManifestOverwrite;
                  setPendingManifestOverwrite(null);
                  executeDriveManifestPush(pending.folder, pending.items);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
              >
                Confirm Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Multi-Act Interactive Preview Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Multi-Act Live Preview"
        >
          <div className="h-14 px-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-mono uppercase text-cyan-400">
                {previewSource === 'self-hosted' ? 'Self-Hosted VM Build' : 'Live Multi-Act Stage'}
              </span>
              <span className="text-sm font-semibold text-white truncate">{composition.title}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {previewSource === 'self-hosted' && (
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border border-slate-700 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={previewQaMode}
                    onChange={(e) => setPreviewQaMode(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-600 text-cyan-500"
                  />
                  <span>?qaMode=1</span>
                </label>
              )}
              <div className="inline-flex rounded-lg bg-slate-900 p-0.5 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  aria-pressed={previewViewport === 'desktop'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${
                    previewViewport === 'desktop'
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-300'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  aria-pressed={previewViewport === 'mobile'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md ${
                    previewViewport === 'mobile'
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-300'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>390x844</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleDownloadPreviewHtml}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close live preview"
                className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center p-2 sm:p-4 overflow-hidden">
            {(previewSource === 'self-hosted' ? vmBuildInfo?.liveUrl : previewBlobUrl) && (
              <iframe
                title="AvEsLuTion Multi-Act Live Preview"
                src={
                  previewSource === 'self-hosted'
                    ? `${vmBuildInfo?.liveUrl || '/closed-loop-live/'}${previewQaMode ? '?qaMode=1' : ''}`
                    : previewBlobUrl
                }
                className={`bg-slate-950 border border-slate-800 rounded-xl shadow-2xl transition-all ${
                  previewViewport === 'mobile'
                    ? 'w-[390px] h-[844px] max-h-full'
                    : 'w-full h-full'
                }`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
