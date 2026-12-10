import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Layers,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  SplitSquareHorizontal,
  X,
} from 'lucide-react';
import type { KeyframeStage, NativeAspectKey } from '../../types/livingHyperframe';

type CompareMode = 'onion' | 'blink' | 'split';

interface AlignmentCompareModalProps {
  open: boolean;
  aspect: NativeAspectKey;
  kf1: KeyframeStage | undefined;
  targetStage: KeyframeStage | undefined;
  targetIndex: number;
  showDriftMetrics: boolean;
  onClose: () => void;
  onApproveShift: (idx: number) => void;
  onCopyReroll: (idx: number) => void;
  copiedReroll: boolean;
}

export function AlignmentCompareModal({
  open,
  aspect,
  kf1,
  targetStage,
  targetIndex,
  showDriftMetrics,
  onClose,
  onApproveShift,
  onCopyReroll,
  copiedReroll,
}: AlignmentCompareModalProps) {
  const [mode, setMode] = useState<CompareMode>('onion');
  const [onionOpacity, setOnionOpacity] = useState(50);
  const [splitPercent, setSplitPercent] = useState(50);
  const [blinkShowingTarget, setBlinkShowingTarget] = useState(true);
  const [autoBlink, setAutoBlink] = useState(true);

  useEffect(() => {
    if (!open) return;
    setBlinkShowingTarget(true);
  }, [open, targetIndex]);

  useEffect(() => {
    if (!open || mode !== 'blink' || !autoBlink) return;
    const timer = window.setInterval(() => {
      setBlinkShowingTarget((prev) => !prev);
    }, 650);
    return () => window.clearInterval(timer);
  }, [open, mode, autoBlink]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === ' ' && mode === 'blink') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'BUTTON')) return;
        e.preventDefault();
        setAutoBlink(false);
        setBlinkShowingTarget((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, mode, onClose]);

  if (!open || !kf1?.imageSrc || !targetStage?.imageSrc) {
    return null;
  }

  const drift = targetStage.drift;
  const isWarning = drift?.status === 'warning' && !targetStage.driftOverride;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visual alignment compare KF${targetIndex + 1} against KF1`}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Visual Alignment Inspector · {aspect}
            </p>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              KF{targetIndex + 1} ({targetStage.label}) vs KF1 Master Anchor
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Comparison view mode"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'onion'}
                onClick={() => setMode('onion')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  mode === 'onion'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Onion Skin</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'blink'}
                onClick={() => setMode('blink')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  mode === 'blink'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Blink</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'split'}
                onClick={() => setMode('split')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                  mode === 'split'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span>Split Wipe</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close alignment compare"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Visual Compare Canvas */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div
            className={`relative mx-auto rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 select-none ${
              aspect === '9:16'
                ? 'aspect-[9/16] max-h-[56vh] w-auto'
                : 'aspect-video w-full max-h-[56vh]'
            }`}
          >
            {/* Base Anchor KF1 */}
            <img
              src={kf1.imageSrc}
              alt="KF1 Master Anchor"
              className="w-full h-full object-contain block"
              draggable={false}
            />

            {/* Overlay KF(n) */}
            {mode === 'onion' && (
              <img
                src={targetStage.imageSrc}
                alt={`KF${targetIndex + 1} overlay`}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                style={{ opacity: onionOpacity / 100 }}
                draggable={false}
              />
            )}

            {mode === 'blink' && (
              <img
                src={targetStage.imageSrc}
                alt={`KF${targetIndex + 1} blink frame`}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                style={{ opacity: blinkShowingTarget ? 1 : 0 }}
                draggable={false}
              />
            )}

            {mode === 'split' && (
              <>
                <img
                  src={targetStage.imageSrc}
                  alt={`KF${targetIndex + 1} split wipe`}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  style={{ clipPath: `inset(0 0 0 ${splitPercent}%)` }}
                  draggable={false}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(15,23,42,0.9)] pointer-events-none"
                  style={{ left: `${splitPercent}%` }}
                />
              </>
            )}

            {/* Corner Labels */}
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-slate-950/80 text-[11px] font-mono text-white pointer-events-none tabular-nums">
              {mode === 'onion' && `KF1 100% + KF${targetIndex + 1} ${onionOpacity}%`}
              {mode === 'blink' &&
                (blinkShowingTarget
                  ? `Showing: KF${targetIndex + 1} (${targetStage.label})`
                  : `Showing: KF1 (${kf1.label})`)}
              {mode === 'split' && `Left: KF1 · Right: KF${targetIndex + 1}`}
            </div>
          </div>

          {/* Mode-Specific Controls */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 flex flex-wrap items-center justify-between gap-4">
            {mode === 'onion' && (
              <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <label
                  htmlFor="compare-onion-opacity"
                  className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  KF{targetIndex + 1} Overlay Opacity
                </label>
                <input
                  id="compare-onion-opacity"
                  type="range"
                  min={0}
                  max={100}
                  value={onionOpacity}
                  onChange={(e) => setOnionOpacity(Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
                <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums w-10 text-right">
                  {onionOpacity}%
                </span>
              </div>
            )}

            {mode === 'blink' && (
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <button
                  type="button"
                  onClick={() => setAutoBlink((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {autoBlink ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{autoBlink ? 'Pause Auto-Blink' : 'Start Auto-Blink'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoBlink(false);
                    setBlinkShowingTarget((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-semibold whitespace-nowrap"
                >
                  <span>
                    Flip to {blinkShowingTarget ? 'KF1 Anchor' : `KF${targetIndex + 1}`}
                  </span>
                </button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tip: Watch static horizons and buildings — lighting should change while edges stay locked.
                </span>
              </div>
            )}

            {mode === 'split' && (
              <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                <SplitSquareHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <label
                  htmlFor="compare-split-wipe"
                  className="text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  Split Wipe Position
                </label>
                <input
                  id="compare-split-wipe"
                  type="range"
                  min={0}
                  max={100}
                  value={splitPercent}
                  onChange={(e) => setSplitPercent(Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
                <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums w-10 text-right">
                  {splitPercent}%
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer: Audit Status & Quick Decision Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-mono font-semibold ${
                isWarning
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {isWarning ? (
                <AlertTriangle className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              {isWarning
                ? 'Alignment Shift Flagged'
                : targetStage.driftOverride
                  ? 'Manually Approved'
                  : 'Camera Locked'}
            </span>
            {drift && showDriftMetrics && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                MAE {drift.mae.toFixed(2)} / 255 · Edge Corr {drift.edgeCorrelation.toFixed(4)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isWarning && (
              <>
                <button
                  type="button"
                  onClick={() => onCopyReroll(targetIndex)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  {copiedReroll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedReroll ? 'Re-Roll Copied' : 'Copy Re-Roll Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApproveShift(targetIndex);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Looks Good · Approve Shift</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
            >
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
