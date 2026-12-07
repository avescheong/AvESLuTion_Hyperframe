import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  Layers,
  Loader2,
  Monitor,
  Plus,
  Rocket,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import { CURATED_CATALOG, createLivingProjectFromPreset } from '../../utils/livingCatalog';
import { formatBytes, sanitizeSlug } from '../../utils/hyperframeMath';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import {
  buildMultiActModularZip,
  buildMultiActPreviewHtml,
  createDefaultThreeActComposition,
  runMultiActQaCheck,
  type MultiActCompositionConfig,
  type SeamBridgePreset,
} from '../../utils/multiActExporter';

interface PageComposerViewProps {
  projects: LivingProject[];
  onNotify: (msg: string) => void;
}

export function PageComposerView({ projects, onNotify }: PageComposerViewProps) {
  const [composition, setComposition] = useState<MultiActCompositionConfig>(() =>
    createDefaultThreeActComposition(projects)
  );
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
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const qa = useMemo(() => runMultiActQaCheck(composition), [composition]);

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
    }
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
    const chosen = fromProject
      ? { ...fromProject, stages: fromProject.stages.map((s) => ({ ...s })) }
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

  const handleOpenInNewTab = () => {
    const baseHref = typeof window !== 'undefined' ? window.location.origin + '/' : undefined;
    const html = buildMultiActPreviewHtml(composition, {
      baseHref,
      previewExpansion: composition.orbitalVault.githubExpansion.previewExpansion,
    });
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener');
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
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-500" />
            <span>Launch Live Preview</span>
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
                {composition.includeOrbitalVault ? ' + Act III Vault' : ''}
              </span>
            </div>
          </section>

          {/* Stacked Acts Sequencer */}
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Stacked Hyperframe Acts (1–4)
                </h2>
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
              {composition.acts.map((slot, idx) => (
                <div
                  key={slot.slotId}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-mono font-bold">
                        ACT {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {slot.project.title}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {slot.project.stages.length} KFs · {slot.project.scrollRunwayVh}vh
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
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
              ))}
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
        </div>
      </div>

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
              <span className="text-xs font-mono uppercase text-cyan-400">Live Multi-Act Stage</span>
              <span className="text-sm font-semibold text-white truncate">{composition.title}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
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
                onClick={handleOpenInNewTab}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>New Tab</span>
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
            {previewBlobUrl && (
              <iframe
                title="AvEsLuTion Multi-Act Live Preview"
                src={previewBlobUrl}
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
