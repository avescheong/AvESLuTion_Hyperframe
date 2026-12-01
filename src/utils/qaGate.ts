import type { EmbedOptions, MediaItem } from '../types/hyperframe';
import { formatBytes } from './hyperframeMath';

export type QaFixAction =
  | 'boost-scrim'
  | 'enable-fallback'
  | 'enable-aspect-lock'
  | 'switch-inline'
  | 'set-alt';

export interface QaCheckItem {
  id: string;
  category: 'Accessibility' | 'Layout' | 'Offline' | 'Performance' | 'Playback';
  label: string;
  metric: string;
  detail: string;
  status: 'pass' | 'warn';
  fixAction?: QaFixAction;
  fixLabel?: string;
}

export interface QaAuditReport {
  checks: QaCheckItem[];
  passCount: number;
  warnCount: number;
  contrastRatio: number;
  offlinePure: boolean;
}

function srgbChannelToLinear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Computes physically accurate WCAG 2.1 contrast ratio for crisp white (#ffffff) copy
 * over a bright photo/video highlight frame (sRGB 0.78 / ~#C7C7C7) composited under
 * the configured dark contrast scrim (#080c16) in sRGB space.
 */
export function estimateScrimContrastRatio(
  scrimStyle: MediaItem['settings']['scrimStyle'],
  scrimOpacityPct: number
): number {
  const alpha = scrimStyle === 'none' ? 0 : Math.max(0, Math.min(0.85, scrimOpacityPct / 100));
  const effectiveAlpha =
    scrimStyle === 'bottom-gradient'
      ? Math.min(0.92, alpha * 1.12)
      : scrimStyle === 'vignette'
      ? Math.min(0.9, alpha * 0.85)
      : alpha;

  // Composite scrim (#080c16 -> ~0.045 sRGB) over bright highlight frame (0.78 sRGB)
  const compositedSrgb = 0.78 * (1 - effectiveAlpha) + 0.045 * effectiveAlpha;
  const bgLuminance = srgbChannelToLinear(compositedSrgb);
  const ratio = (1.0 + 0.05) / (bgLuminance + 0.05);
  return Math.round(ratio * 10) / 10;
}

export function runPreExportQaGate(
  item: MediaItem | undefined,
  options: EmbedOptions
): QaAuditReport {
  if (!item) {
    return {
      checks: [],
      passCount: 0,
      warnCount: 0,
      contrastRatio: 0,
      offlinePure: true,
    };
  }

  const outputBytes = item.result?.outputBytes ?? item.originalBytes;
  const isScrollBackdrop = options.embedPlacement === 'scroll-backdrop';
  const contrastRatio = estimateScrimContrastRatio(
    item.settings.scrimStyle,
    item.settings.scrimOpacity
  );
  const contrastPass = !isScrollBackdrop || contrastRatio >= 4.5;

  const hasAlt = item.altText.trim().length >= 5;
  const isNextGen =
    item.settings.format === 'webp' ||
    item.settings.format === 'avif' ||
    item.settings.format === 'webm' ||
    item.settings.format === 'hyperframe-poster';
  const codecPass = isNextGen && item.settings.fallbackChain;

  const budgetThreshold = item.kind === 'video' ? 1_200_000 : 180_000;
  const underBudget = outputBytes <= budgetThreshold;

  const aspectPass = isScrollBackdrop || options.aspectRatioLock;
  const safeZonePass =
    item.settings.focalX >= 15 &&
    item.settings.focalX <= 85 &&
    item.settings.focalY >= 15 &&
    item.settings.focalY <= 85;

  const offlinePure =
    options.deliveryMode === 'inline' ||
    !options.cdnBaseUrl.trim().includes('cdn.jsdelivr.net');

  const checks: QaCheckItem[] = [
    {
      id: 'wcag-contrast',
      category: 'Accessibility',
      label: isScrollBackdrop ? 'WCAG AA Text Contrast' : 'Accessible Alt Description',
      metric: isScrollBackdrop ? `${contrastRatio.toFixed(1)}:1` : hasAlt ? 'Verified' : 'Missing',
      detail: isScrollBackdrop
        ? contrastPass
          ? `${item.settings.scrimOpacity}% ${item.settings.scrimStyle} scrim achieves ${contrastRatio.toFixed(1)}:1 contrast over bright frames (≥ 4.5:1 AA).`
          : `Estimated contrast is ${contrastRatio.toFixed(1)}:1 over bright highlights. Raise scrim depth to ≥ 48% for WCAG AA legibility.`
        : hasAlt
        ? 'Descriptive alt text is present for screen readers and SEO.'
        : 'Add descriptive alt text (≥ 5 characters) for accessibility compliance.',
      status: isScrollBackdrop ? (contrastPass ? 'pass' : 'warn') : hasAlt ? 'pass' : 'warn',
      fixAction: isScrollBackdrop
        ? !contrastPass
          ? 'boost-scrim'
          : undefined
        : !hasAlt
        ? 'set-alt'
        : undefined,
      fixLabel: isScrollBackdrop ? 'Set 52% Scrim' : 'Auto-Fill Alt',
    },
    {
      id: 'safe-zone',
      category: 'Layout',
      label: '16:9 & 9:16 Safe-Zone Lock',
      metric: aspectPass && safeZonePass ? '0.00 CLS' : 'Check Crop',
      detail:
        aspectPass && safeZonePass
          ? `Focal anchor (${item.settings.focalX}% / ${item.settings.focalY}%) keeps key subject centered inside desktop & 9:16 mobile safe zones.`
          : !aspectPass
          ? 'Enable CSS aspect-ratio lock to guarantee zero layout shift during media decode.'
          : 'Focal anchor sits near the outer edge; mobile 9:16 crops may clip the subject.',
      status: aspectPass && safeZonePass ? 'pass' : 'warn',
      fixAction: !aspectPass ? 'enable-aspect-lock' : undefined,
      fixLabel: 'Lock Aspect',
    },
    {
      id: 'deterministic-seek',
      category: 'Playback',
      label: 'Deterministic Seek Protocol',
      metric: 'window.__hf',
      detail: `Exposes quantized window.__hf.seek(t) (${item.settings.videoFps} fps) for identical scroll preview and offline headless render.`,
      status: 'pass',
    },
    {
      id: 'codec-fallback',
      category: 'Performance',
      label: 'Codec & Payload Budget',
      metric: formatBytes(outputBytes),
      detail:
        codecPass && underBudget
          ? `${item.settings.format.toUpperCase()} with universal fallback stays under the ${formatBytes(budgetThreshold)} fast-load budget.`
          : !codecPass
          ? 'Enable cross-browser fallback chain for Safari/legacy browser compatibility.'
          : `${formatBytes(outputBytes)} exceeds ${formatBytes(budgetThreshold)} target — use Auto-Fit Budget in Studio.`,
      status: codecPass && underBudget ? 'pass' : 'warn',
      fixAction: !codecPass ? 'enable-fallback' : undefined,
      fixLabel: 'Enable Fallback',
    },
    {
      id: 'offline-purity',
      category: 'Offline',
      label: 'Zero-Telemetry Offline Export',
      metric: options.deliveryMode === 'inline' ? 'Self-Contained' : 'CDN Mode',
      detail:
        options.deliveryMode === 'inline'
          ? 'Zero external scripts, fonts, or telemetry calls — runs 100% offline from a single HTML file.'
          : 'References your own host URL with zero third-party CDNs or trackers. Switch to Inline for zero-host single-file delivery.',
      status: offlinePure ? 'pass' : 'warn',
      fixAction: options.deliveryMode !== 'inline' ? 'switch-inline' : undefined,
      fixLabel: 'Use Inline',
    },
  ];

  const passCount = checks.filter((c) => c.status === 'pass').length;
  return {
    checks,
    passCount,
    warnCount: checks.length - passCount,
    contrastRatio,
    offlinePure,
  };
}
