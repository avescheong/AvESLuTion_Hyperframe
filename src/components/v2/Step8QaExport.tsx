import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  FileCode2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { LivingProject, LivingQaCheck } from '../../types/livingHyperframe';
import {
  buildProductionSplitZip,
  buildSelfContainedOfflineHtml,
  generateLivingEmbedSnippet,
  runLivingQaGate,
  type LivingEmbedTarget,
} from '../../utils/livingExporter';
import { formatBytes } from '../../utils/hyperframeMath';
import { triggerFileDownload } from '../../utils/mediaProcessor';

interface Step8QaExportProps {
  project: LivingProject;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onSaveAsTemplate: () => void;
  onNotify: (msg: string) => void;
}

export function Step8QaExport({
  project,
  onUpdateProject,
  onPrevStep,
  onSaveAsTemplate,
  onNotify,
}: Step8QaExportProps) {
  const [embedTarget, setEmbedTarget] = useState<LivingEmbedTarget>('html5');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isExportingHtml, setIsExportingHtml] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [savedAsTemplate, setSavedAsTemplate] = useState(false);

  const loadedCount = project.stages.filter((s) => Boolean(s.imageSrc)).length;

  const handleSaveTemplateClick = () => {
    onSaveAsTemplate();
    setSavedAsTemplate(true);
    window.setTimeout(() => setSavedAsTemplate(false), 2600);
  };

  const qaReport = useMemo(() => runLivingQaGate(project), [project]);
  const embedCode = useMemo(
    () => generateLivingEmbedSnippet(project, embedTarget),
    [embedTarget, project]
  );

  const handleAutoFix = (action: LivingQaCheck['fixAction']) => {
    if (action === 'override-drift') {
      onUpdateProject({
        stages: project.stages.map((s) => ({ ...s, driftOverride: true })),
      });
      onNotify('Approved drift override for production export.');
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
      const zipBytes = await buildProductionSplitZip(project);
      const blob = new Blob([new Uint8Array(zipBytes)], { type: 'application/zip' });
      triggerFileDownload(`${project.slug}-living-hyperframe-v2.zip`, blob);
      onNotify(
        `Exported Production Split-Asset ZIP (${formatBytes(zipBytes.byteLength)}) with WebP keyframes, RGB mask & Netlify config.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP packaging failed.');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleDownloadOfflineHtml = async () => {
    setIsExportingHtml(true);
    try {
      const html = await buildSelfContainedOfflineHtml(project);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      triggerFileDownload(`${project.slug}-offline-preview.html`, blob);
      onNotify(`Exported Self-Contained Offline Preview HTML (${formatBytes(blob.size)}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Offline HTML export failed.');
    } finally {
      setIsExportingHtml(false);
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
            Step 8 of 8 · 5 Pre-Flight QA Gates &amp; Production Website Packager
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Verify &amp; Ship Production Bundle
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Automated drift, moat, sticky-CSS, payload, and wordless accessibility checks before exporting split-asset ZIP or offline HTML.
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
            disabled={loadedCount < 2}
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

      {/* Top Export Targets Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
              RECOMMENDED PRODUCTION TARGET · SPLIT ASSETS
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
              Production Split-Asset Bundle (.zip)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              Includes <code className="font-mono">index.html</code> ({formatBytes(qaReport.splitHtmlBytes)}), <code className="font-mono">hyperframe.css</code>, <code className="font-mono">hyperframe.js</code>, <code className="font-mono">assets/kf1..kf{project.stages.length}.webp</code>, <code className="font-mono">assets/motion_mask.png</code>, <code className="font-mono">netlify.toml</code>, <code className="font-mono">_redirects</code>, and <code className="font-mono">INTEGRATION_README.md</code>.
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Est. ZIP ~{formatBytes(qaReport.estimatedZipBytes)}
            </span>
            <button
              type="button"
              onClick={handleDownloadSplitZip}
              disabled={isExportingZip || !qaReport.readyToShip}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              {isExportingZip ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
              <span>{isExportingZip ? 'Packaging ZIP...' : 'Download Production .zip'}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              ZERO-HOSTING CLIENT REVIEW · SINGLE FILE
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-1">
              Self-Contained Offline Preview (.html)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              Inlines CSS, WebGL multi-channel mask engine, 60 FPS aerial FX, and all WebP keyframes + RGB mask as base64 Data URLs. Double-click offline with zero web server required.
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={!project.showIndicatorDefault}
                onChange={(e) =>
                  onUpdateProject({ showIndicatorDefault: !e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Wordless Default (data-show-indicator=&quot;false&quot;)</span>
            </label>
            <button
              type="button"
              onClick={handleDownloadOfflineHtml}
              disabled={isExportingHtml || !qaReport.readyToShip}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap transition-colors"
            >
              {isExportingHtml ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileCode2 className="w-4 h-4" />
              )}
              <span>{isExportingHtml ? 'Inlining Assets...' : 'Download Offline .html'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 5 Automated Pre-Flight QA Gates */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              5 Automated Pre-Flight QA Gates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified programmatically against your live project keyframes, RGB mask, CSS, and JS output.
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold tabular-nums ${
              qaReport.passCount === qaReport.totalCount
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {qaReport.passCount}/{qaReport.totalCount} GATES PASSED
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

              {check.fixAction && check.fixLabel && (
                <button
                  type="button"
                  onClick={() => handleAutoFix(check.fixAction)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{check.fixLabel}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Copy-Ready Embed Snippets */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Copy-Ready Embed Snippets
            </h2>
          </div>

          <div className="flex items-center gap-2">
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
          </div>
        </div>

        <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800">
          <code>{embedCode}</code>
        </pre>
      </section>
    </div>
  );
}
