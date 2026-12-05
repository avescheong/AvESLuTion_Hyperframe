import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Monitor,
  Smartphone,
  Tablet,
} from 'lucide-react';
import type {
  DeliveryMode,
  EmbedFramework,
  EmbedOptions,
  EmbedPlacement,
  MediaItem,
  ViewportPreset,
} from '../types/hyperframe';
import {
  generateEmbedCode,
  generateSandboxPreviewHtml,
  tokenizeCodeLine,
  type StandaloneBundleAssets,
} from '../utils/embedGenerator';
import {
  formatBytes,
} from '../utils/hyperframeMath';
import { blobUrlToDataUrl, extractVideoFrameSequence } from '../utils/mediaProcessor';
import { runPreExportQaGate, type QaFixAction } from '../utils/qaGate';

interface EmbedBuilderViewProps {
  items: MediaItem[];
  activeItem: MediaItem | undefined;
  onSelectItem: (id: string) => void;
  embedOptions: EmbedOptions;
  onUpdateOptions: (patch: Partial<EmbedOptions>) => void;
  onAutoFixQa?: (action: QaFixAction) => void;
  onExportBundle: () => void;
  onExportReleaseZip: () => void;
  isExportingBundle?: boolean;
  exportBundleLabel?: string;
}

const FRAMEWORKS: { id: EmbedFramework; label: string }[] = [
  { id: 'html5', label: 'HTML5 Responsive' },
  { id: 'iframe', label: 'Standalone Iframe' },
  { id: 'react', label: 'React / TSX' },
  { id: 'webcomponent', label: 'Web Component' },
];

const SANDBOX_WIDTHS: Record<ViewportPreset, string> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '375px',
};

const TOKEN_CLASSES: Record<string, string> = {
  tag: 'text-sky-400',
  attr: 'text-amber-300',
  string: 'text-emerald-300',
  comment: 'text-slate-500 italic',
  keyword: 'text-indigo-300 font-medium',
  plain: 'text-slate-100',
};

export function EmbedBuilderView({
  items,
  activeItem,
  onSelectItem,
  embedOptions,
  onUpdateOptions,
  onAutoFixQa,
  onExportBundle,
  onExportReleaseZip,
  isExportingBundle = false,
  exportBundleLabel = '',
}: EmbedBuilderViewProps) {
  const [copied, setCopied] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<ViewportPreset>('desktop');
  const [previewBundleAssets, setPreviewBundleAssets] = useState<StandaloneBundleAssets | undefined>(
    undefined
  );

  // Decode real frames (or inline video) from uploaded videos so Embed Builder live preview & inline snippets actually move
  useEffect(() => {
    if (!activeItem || activeItem.kind !== 'video' || activeItem.isSyntheticVideo || !activeItem.sourceUrl) {
      setPreviewBundleAssets(undefined);
      return;
    }

    let cancelled = false;
    async function hydratePreviewVideo() {
      if (!activeItem) return;
      if (activeItem.settings.scrollEngine === 'video-scrub' || embedOptions.embedPlacement === 'inline-frame') {
        const inlineVideo = await blobUrlToDataUrl(activeItem.sourceUrl, 16 * 1024 * 1024);
        if (!cancelled && inlineVideo) {
          setPreviewBundleAssets({ inlineVideoDataUrl: inlineVideo });
          return;
        }
      }
      try {
        const previewCount = Math.min(36, Math.max(12, activeItem.settings.sequenceFrameCount));
        const extracted = await extractVideoFrameSequence(activeItem.sourceUrl, {
          frameCount: previewCount,
          maxWidth: Math.min(activeItem.settings.width, 640),
          aspectWidth: activeItem.settings.width,
          aspectHeight: activeItem.settings.height,
          fit: activeItem.settings.fit,
          focalX: activeItem.settings.focalX,
          focalY: activeItem.settings.focalY,
          quality: Math.min(activeItem.settings.quality, 72),
          fallbackDurationSec: activeItem.durationSec,
        });
        if (!cancelled) {
          setPreviewBundleAssets({ sequenceFrames: extracted.dataUrls });
        }
      } catch {
        if (!cancelled) setPreviewBundleAssets(undefined);
      }
    }

    hydratePreviewVideo();
    return () => {
      cancelled = true;
    };
  }, [
    activeItem?.id,
    activeItem?.kind,
    activeItem?.isSyntheticVideo,
    activeItem?.sourceUrl,
    activeItem?.settings.scrollEngine,
    activeItem?.settings.fit,
    activeItem?.settings.focalX,
    activeItem?.settings.focalY,
    embedOptions.embedPlacement,
  ]);

  const embedCode = useMemo(
    () => generateEmbedCode(items, activeItem, embedOptions, previewBundleAssets),
    [items, activeItem, embedOptions, previewBundleAssets]
  );

  const inlinePayloadBytes = useMemo(() => {
    if (embedOptions.includeAllBatch) {
      return items.reduce((sum, item) => sum + (item.result?.outputBytes ?? 0), 0);
    }
    return activeItem?.result?.outputBytes ?? 0;
  }, [embedOptions.includeAllBatch, items, activeItem?.result?.outputBytes]);

  // Truncate very long inline base64 data URIs ONLY in the visual code viewer so scrolling remains crisp,
  // while Copy Code and Download always export the full runnable payload!
  const displayedCodeLines = useMemo(() => {
    const visual = embedCode.replace(
      /(data:[a-z0-9/+-]+;base64,)[A-Za-z0-9+/=]{80,}/g,
      (_match, prefix: string) =>
        `${prefix}/* embedded compressed bytes (${formatBytes(inlinePayloadBytes)}) */`
    );
    return visual.split('\n');
  }, [embedCode, inlinePayloadBytes]);

  const sandboxHtml = useMemo(
    () => generateSandboxPreviewHtml(items, activeItem, embedOptions, previewBundleAssets),
    [items, activeItem, embedOptions, previewBundleAssets]
  );

  const qaReport = useMemo(
    () => runPreExportQaGate(activeItem, embedOptions),
    [activeItem, embedOptions]
  );

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = embedCode;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isScrollBackdrop = embedOptions.embedPlacement === 'scroll-backdrop';

  return (
    <div className="flex-1 p-5 lg:p-6 max-w-[1360px] w-full mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="min-w-0 max-w-xl">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Cross-Platform Embed Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Export scroll-linked full-bleed website backgrounds or responsive inline frames for
            HTML5, iframes, React, or Web Components.
          </p>
        </div>

        {/* Framework tabs */}
        <div
          role="tablist"
          aria-label="Target embed framework"
          className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1 w-full sm:w-auto shrink-0"
        >
          {FRAMEWORKS.map((fw) => {
            const active = embedOptions.framework === fw.id;
            return (
              <button
                key={fw.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onUpdateOptions({ framework: fw.id })}
                className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {fw.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Embed Configuration Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        {/* Placement & Delivery Mode Top Controls */}
        <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0 w-full lg:w-auto">
            <span className="text-xs font-semibold text-slate-700 shrink-0">Embed Mode</span>
            <div
              role="radiogroup"
              aria-label="Embed placement mode"
              className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1 w-full sm:w-auto max-w-full"
            >
              {(
                [
                  {
                    id: 'scroll-backdrop',
                    shortLabel: 'Scroll Background',
                    extraLabel: ' (Sticky 100vh)',
                  },
                  { id: 'inline-frame', shortLabel: 'Inline Media Frame', extraLabel: '' },
                ] as { id: EmbedPlacement; shortLabel: string; extraLabel: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={embedOptions.embedPlacement === mode.id}
                  onClick={() =>
                    onUpdateOptions({
                      embedPlacement: mode.id,
                      includeAllBatch: mode.id === 'scroll-backdrop' ? false : embedOptions.includeAllBatch,
                    })
                  }
                  className={`px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
                    embedOptions.embedPlacement === mode.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.shortLabel}
                  {mode.extraLabel && <span className="hidden sm:inline">{mode.extraLabel}</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 min-w-0 w-full lg:w-auto">
            <span className="text-xs font-semibold text-slate-700 shrink-0">Asset Delivery</span>
            <div
              role="radiogroup"
              aria-label="Asset delivery mode"
              className="grid grid-cols-2 sm:inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1 w-full sm:w-auto max-w-full"
            >
              {(
                [
                  { id: 'cdn', label: 'CDN Responsive' },
                  { id: 'inline', label: 'Self-Contained Inline' },
                ] as { id: DeliveryMode; label: string }[]
              ).map((delivery) => (
                <button
                  key={delivery.id}
                  type="button"
                  role="radio"
                  aria-checked={embedOptions.deliveryMode === delivery.id}
                  onClick={() => onUpdateOptions({ deliveryMode: delivery.id })}
                  className={`px-2 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center truncate ${
                    embedOptions.deliveryMode === delivery.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {delivery.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Fine-Grained Inputs Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          <div>
            <label htmlFor="embed-asset-select" className="block text-xs font-medium text-slate-700 mb-1.5">
              Target Asset
            </label>
            <select
              id="embed-asset-select"
              value={embedOptions.includeAllBatch ? '__batch__' : activeItem?.id || ''}
              onChange={(e) => {
                if (e.target.value === '__batch__') {
                  onUpdateOptions({ includeAllBatch: true, embedPlacement: 'inline-frame' });
                } else {
                  onUpdateOptions({ includeAllBatch: false });
                  onSelectItem(e.target.value);
                }
              }}
              className="w-full h-9 px-3 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.settings.width}×{item.settings.height})
                </option>
              ))}
              {items.length > 1 && (
                <option value="__batch__">All Batch Assets ({items.length} Grid)</option>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="embed-cdn-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              {embedOptions.deliveryMode === 'inline'
                ? 'Inline Data Payload (Zero-Host)'
                : 'Asset Host / CDN Base URL'}
            </label>
            {embedOptions.deliveryMode === 'inline' ? (
              <div className="h-9 px-3 flex items-center justify-between text-xs font-mono text-emerald-700 bg-emerald-50/70 border border-emerald-200 rounded-lg tabular-nums">
                <span>
                  {embedOptions.includeAllBatch ? `Embedded (${items.length} Assets)` : 'Embedded Base64'}
                </span>
                <span>{formatBytes(inlinePayloadBytes)}</span>
              </div>
            ) : (
              <input
                id="embed-cdn-input"
                type="url"
                value={embedOptions.cdnBaseUrl}
                onChange={(e) => onUpdateOptions({ cdnBaseUrl: e.target.value })}
                placeholder="https://cdn.yoursite.com/media"
                className="w-full h-9 px-3 font-mono text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            )}
          </div>

          <div>
            <label htmlFor="embed-caption-input" className="block text-xs font-medium text-slate-700 mb-1.5">
              {isScrollBackdrop ? 'Hero Foreground Headline' : 'Optional Figure Caption'}
            </label>
            <input
              id="embed-caption-input"
              type="text"
              value={embedOptions.caption}
              onChange={(e) => onUpdateOptions({ caption: e.target.value })}
              placeholder={isScrollBackdrop ? 'Headline displayed over backdrop...' : 'Describe this media frame...'}
              className="w-full h-9 px-3 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">Container &amp; Radius</span>
            <div className="flex items-center gap-2">
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                {(['fluid', 'fixed'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateOptions({ layoutMode: mode })}
                    aria-pressed={embedOptions.layoutMode === mode}
                    className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md transition-colors whitespace-nowrap ${
                      embedOptions.layoutMode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                {([0, 8, 16] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onUpdateOptions({ borderRadius: r })}
                    aria-pressed={embedOptions.borderRadius === r}
                    className={`px-2 py-1 font-mono text-xs rounded-md transition-colors whitespace-nowrap ${
                      embedOptions.borderRadius === r
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r}px
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Toggle checkboxes */}
          <div className="md:col-span-2 xl:col-span-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={embedOptions.aspectRatioLock}
                onChange={(e) => onUpdateOptions({ aspectRatioLock: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Reserve CSS aspect-ratio (zero CLS)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={embedOptions.includeLqip}
                onChange={(e) => onUpdateOptions({ includeLqip: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Include blur-up LQIP background</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={embedOptions.includeFrameBorder}
                onChange={(e) => onUpdateOptions({ includeFrameBorder: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Subtle hairline frame border</span>
            </label>
          </div>
        </div>
      </div>

      {/* 2-Column Syntax-Highlighted Code + Readiness Audit & Live Sandboxed Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="flex flex-col gap-4">
          {/* Code Pane */}
          <div className="bg-[#0B0F19] rounded-xl overflow-hidden border border-slate-800 flex flex-col flex-1">
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-slate-300 whitespace-nowrap">
                {FRAMEWORKS.find((f) => f.id === embedOptions.framework)?.label} ·{' '}
                {isScrollBackdrop ? 'Backdrop' : 'Inline'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={onExportBundle}
                  disabled={isExportingBundle}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-75 disabled:cursor-wait rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {isExportingBundle ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="tabular-nums">{exportBundleLabel || 'Packing...'}</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Save .html</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onExportReleaseZip}
                  disabled={isExportingBundle || !activeItem}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Release .zip</span>
                </button>
              </div>
            </div>

            <pre
              data-testid="embed-code-output"
              className="flex-1 p-4 overflow-auto text-xs leading-relaxed font-mono max-h-[380px]"
            >
              <code>
                {displayedCodeLines.map((line, lineIdx) => (
                  <div key={lineIdx} className="flex">
                    <span
                      aria-hidden="true"
                      className="select-none w-7 pr-3 text-right text-slate-600 tabular-nums shrink-0"
                    >
                      {lineIdx + 1}
                    </span>
                    <span className="whitespace-pre">
                      {tokenizeCodeLine(line).map((tok, tokIdx) => (
                        <span key={tokIdx} className={TOKEN_CLASSES[tok.type]}>
                          {tok.value}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>

          {/* Pre-Export QA Gate with One-Click Auto-Fix */}
          {qaReport.checks.length > 0 && (
            <div
              data-testid="pre-export-qa-gate"
              className="bg-white border border-slate-200 rounded-xl p-4"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold text-slate-900">Pre-Export QA Gate</h2>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    WCAG {qaReport.contrastRatio.toFixed(1)}:1
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-slate-500">
                  {qaReport.passCount} / {qaReport.checks.length} checks passed
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {qaReport.checks.map((check) => (
                  <div
                    key={check.id}
                    className="flex items-start justify-between gap-2 text-xs p-2.5 rounded-lg border border-slate-100 bg-slate-50/60"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {check.status === 'pass' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-slate-900">{check.label}</p>
                          {check.metric && (
                            <span className="font-mono text-[10px] tabular-nums text-slate-500">
                              {check.metric}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          {check.detail}
                        </p>
                      </div>
                    </div>
                    {check.status === 'warn' && check.fixAction && onAutoFixQa && (
                      <button
                        type="button"
                        onClick={() => onAutoFixQa(check.fixAction!)}
                        className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {check.fixLabel || 'Auto-Fix'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Sandboxed Preview Pane */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700">
              {isScrollBackdrop ? 'Live Scrollable Backdrop Preview' : 'Live Embedded Preview'}
            </span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-lg gap-0.5">
              {(
                [
                  { id: 'desktop', label: 'Desktop', icon: Monitor },
                  { id: 'tablet', label: 'Tablet', icon: Tablet },
                  { id: 'mobile', label: 'Mobile', icon: Smartphone },
                ] as const
              ).map((vp) => {
                const Icon = vp.icon;
                const active = previewViewport === vp.id;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => setPreviewViewport(vp.id)}
                    aria-label={`Preview embed at ${vp.label} width`}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{vp.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 bg-slate-100 p-4 flex justify-center overflow-auto min-h-[460px]">
            <iframe
              title="Live Hyperframe embed preview"
              srcDoc={sandboxHtml}
              sandbox="allow-scripts"
              style={{ width: SANDBOX_WIDTHS[previewViewport], maxWidth: '100%' }}
              className="bg-white rounded-lg border border-slate-200 min-h-[440px] transition-all duration-200"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
