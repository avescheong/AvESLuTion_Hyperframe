import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  Copy,
  Crop,
  Eye,
  FolderUp,
  Grid2x2,
  Grid3x3,
  GripVertical,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  Kf1VisualGate,
  LivingProject,
  NativeAspectKey,
} from '../../types/livingHyperframe';
import {
  auditKeyframePairInBrowser,
  normalizeImageToWebp,
  sliceContactSheetGrid,
} from '../../utils/driftAuditor';
import { ensureDualAspectSets } from '../../utils/livingCatalog';
import {
  buildRerollPrompt,
  compileLockedCameraPrompt,
  getProjectProgressionMode,
} from '../../utils/livingPromptCompiler';
import { formatBytes } from '../../utils/hyperframeMath';
import {
  findNextPasteSlotIndex,
  reorderStageMedia,
  type WorkspaceUiMode,
} from '../../utils/studioWorkspaceUtils';
import { AlignmentCompareModal } from './AlignmentCompareModal';

const SLOT_REORDER_MIME = 'application/x-hyperframe-slot';

interface Step4KeyframesProps {
  project: LivingProject;
  uiMode?: WorkspaceUiMode;
  onChangeUiMode?: (mode: WorkspaceUiMode) => void;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onJumpToPromptStudio: () => void;
  onNotify: (msg: string) => void;
}

export function Step4Keyframes({
  project,
  uiMode = 'simple',
  onChangeUiMode,
  onUpdateProject,
  onPrevStep,
  onNextStep,
  onJumpToPromptStudio,
  onNotify,
}: Step4KeyframesProps) {
  const [focusedSlot, setFocusedSlot] = useState<number>(0);
  const [dragOverSlot, setDragOverSlot] = useState<number | 'batch' | null>(null);
  const [draggingSlotIdx, setDraggingSlotIdx] = useState<number | null>(null);
  const [showAdvancedMath, setShowAdvancedMath] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [isSlicing, setIsSlicing] = useState(false);
  const [isBatchUploading, setIsBatchUploading] = useState(false);
  const [copiedRerollIdx, setCopiedRerollIdx] = useState<number | null>(null);
  const [copiedStagePromptIdx, setCopiedStagePromptIdx] = useState<number | null>(null);
  const [compareSlotIdx, setCompareSlotIdx] = useState<number | null>(null);
  const [showAutoAdaptPanel, setShowAutoAdaptPanel] = useState(false);
  const [mobileFocalXPercent, setMobileFocalXPercent] = useState(50);
  const [onlyFillEmptyMobile, setOnlyFillEmptyMobile] = useState(false);
  const [isAutoAdaptingMobile, setIsAutoAdaptingMobile] = useState(false);

  const [viewAspect, setViewAspect] = useState<NativeAspectKey>('16:9');
  const showDriftMetrics = uiMode === 'advanced' || showAdvancedMath;

  useEffect(() => {
    setViewAspect('16:9');
    setFocusedSlot(0);
    setCompareSlotIdx(null);
    setShowAutoAdaptPanel(false);
  }, [project.id]);

  const dualSets = ensureDualAspectSets(project);
  const activeAspect: NativeAspectKey = viewAspect;
  const activeSet = dualSets[activeAspect];
  const activeStages = activeSet.stages;
  const progressionMode = getProjectProgressionMode(project);

  const count16x9 = dualSets['16:9'].stages.filter((s) => Boolean(s.imageSrc)).length;
  const count9x16 = dualSets['9:16'].stages.filter((s) => Boolean(s.imageSrc)).length;

  const kf1 = activeStages[0];
  const kf1GatePassed =
    Boolean(kf1?.imageSrc) &&
    project.kf1Gate.zeroStrayText &&
    project.kf1Gate.cleanCopyPocket &&
    project.kf1Gate.zeroFrozenParticles;

  const targetDims =
    activeAspect === '9:16'
      ? { w: 720, h: 1280 }
      : { w: 1376, h: 768 };

  const commitActiveSetStages = useCallback(
    (nextStages: typeof activeStages, extraPatch: Partial<LivingProject> = {}) => {
      const sets = ensureDualAspectSets(project);
      const nextAspectSets = {
        ...sets,
        [activeAspect]: {
          ...sets[activeAspect],
          stages: nextStages,
        },
      };
      const has16x9Images = nextAspectSets['16:9'].stages.some((s) => Boolean(s.imageSrc));
      onUpdateProject({
        ...extraPatch,
        stages:
          activeAspect === '16:9' || !has16x9Images
            ? nextStages
            : nextAspectSets['16:9'].stages,
        aspectSets: nextAspectSets,
      });
    },
    [activeAspect, onUpdateProject, project]
  );

  const handleSwitchAspectSet = (nextAspect: NativeAspectKey) => {
    if (nextAspect === activeAspect) return;
    setViewAspect(nextAspect);
    const nextStages = dualSets[nextAspect].stages;
    const firstEmpty = nextStages.findIndex((s) => !s.imageSrc);
    setFocusedSlot(firstEmpty >= 0 ? firstEmpty : 0);
    setCompareSlotIdx(null);
    if (nextAspect === '9:16' && count9x16 === 0 && count16x9 > 0) {
      setOnlyFillEmptyMobile(false);
      setShowAutoAdaptPanel(true);
    }
    onNotify(`Switched Step 4 Keyframe Set to native ${nextAspect}.`);
  };

  const handleAutoAdapt16x9To9x16 = async () => {
    const sets = ensureDualAspectSets(project);
    const source16 = sets['16:9'].stages;
    const current9 = sets['9:16'].stages;
    const loadedSourceCount = source16.filter((s) => Boolean(s.imageSrc)).length;
    if (loadedSourceCount === 0) {
      onNotify('Upload at least one 16:9 desktop keyframe first.');
      return;
    }

    setIsAutoAdaptingMobile(true);
    setIsAuditing(true);
    try {
      const focalX = Math.min(1, Math.max(0, mobileFocalXPercent / 100));
      let adaptedCount = 0;
      const next9Stages = await Promise.all(
        current9.map(async (st, idx) => {
          const srcStage = source16[idx];
          if (!srcStage?.imageSrc) return st;
          if (onlyFillEmptyMobile && st.imageSrc) return st;
          const cropped = await normalizeImageToWebp(
            srcStage.imageSrc,
            720,
            1280,
            0.93,
            focalX,
            0.5
          );
          adaptedCount++;
          return {
            ...st,
            imageSrc: cropped.dataUrl,
            imageBytes: cropped.bytes,
            imageWidth: cropped.width,
            imageHeight: cropped.height,
            driftOverride: false,
          };
        })
      );

      if (adaptedCount === 0) {
        onNotify('All 9:16 mobile slots already contain images. Uncheck "Only fill empty slots" to replace them.');
        return;
      }

      const anchor9 = next9Stages[0]?.imageSrc;
      const audited9Stages = anchor9
        ? await Promise.all(
            next9Stages.map(async (st, idx) => {
              if (idx === 0) {
                return {
                  ...st,
                  drift: {
                    mae: 0,
                    edgeCorrelation: 1,
                    status: 'locked' as const,
                    auditedAt: Date.now(),
                    source: 'computed' as const,
                  },
                };
              }
              if (!st.imageSrc) return st;
              try {
                const metrics = await auditKeyframePairInBrowser(anchor9, st.imageSrc, null);
                return { ...st, drift: metrics };
              } catch {
                return st;
              }
            })
          )
        : next9Stages;

      const nextAspectSets = {
        ...sets,
        '9:16': {
          ...sets['9:16'],
          stages: audited9Stages,
        },
      };
      onUpdateProject({
        aspectSets: nextAspectSets,
      });
      setViewAspect('9:16');
      setShowAutoAdaptPanel(false);
      onNotify(
        `Generated ${adaptedCount} portrait 9:16 mobile plates (720×1280 WebP, focal X ${mobileFocalXPercent}%) and audited alignment.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to auto-adapt 16:9 keyframes into 9:16 mobile crops.'
      );
    } finally {
      setIsAuditing(false);
      setIsAutoAdaptingMobile(false);
    }
  };

  const auditStagesAgainstKf1 = useCallback(
    async (stagesToAudit: typeof activeStages) => {
      const anchor = stagesToAudit[0]?.imageSrc;
      if (!anchor) return stagesToAudit;
      const maskForAudit = activeAspect === '9:16' ? null : project.mask.maskDataUrl;
      return Promise.all(
        stagesToAudit.map(async (st, idx) => {
          if (idx === 0) {
            return {
              ...st,
              drift: {
                mae: 0,
                edgeCorrelation: 1,
                status: 'locked' as const,
                auditedAt: Date.now(),
                source: 'computed' as const,
              },
            };
          }
          if (!st.imageSrc) return st;
          try {
            const metrics = await auditKeyframePairInBrowser(anchor, st.imageSrc, maskForAudit);
            const wasVerifiedBaseline = st.drift?.source === 'verified-baseline';
            return {
              ...st,
              drift: metrics,
              driftOverride:
                st.driftOverride || (wasVerifiedBaseline && metrics.status === 'warning'),
            };
          } catch {
            return st;
          }
        })
      );
    },
    [activeAspect, project.mask.maskDataUrl]
  );

  const runFullDriftAudit = useCallback(
    async (stagesOverride = activeStages) => {
      const anchor = stagesOverride[0]?.imageSrc;
      if (!anchor) return;
      setIsAuditing(true);
      try {
        const updated = await auditStagesAgainstKf1(stagesOverride);
        commitActiveSetStages(updated);
      } finally {
        setIsAuditing(false);
      }
    },
    [activeStages, auditStagesAgainstKf1, commitActiveSetStages]
  );

  const handleIngestSlotFile = useCallback(
    async (slotIdx: number, file: File | Blob) => {
      try {
        const encoded = await normalizeImageToWebp(file, targetDims.w, targetDims.h, 0.93);
        const maskForAudit = activeAspect === '9:16' ? null : project.mask.maskDataUrl;
        let nextStages = activeStages.map((st, i) =>
          i === slotIdx
            ? {
                ...st,
                imageSrc: encoded.dataUrl,
                imageBytes: encoded.bytes,
                imageWidth: encoded.width,
                imageHeight: encoded.height,
                driftOverride: false,
              }
            : st
        );

        const anchorSrc = nextStages[0]?.imageSrc;
        if (anchorSrc && slotIdx > 0) {
          const metrics = await auditKeyframePairInBrowser(
            anchorSrc,
            encoded.dataUrl,
            maskForAudit
          );
          nextStages[slotIdx] = { ...nextStages[slotIdx], drift: metrics };
        } else if (slotIdx === 0) {
          // Replacing KF1 invalidates previous drift scores on KF2..KFn; re-audit immediately
          nextStages = await auditStagesAgainstKf1(nextStages);
        }

        commitActiveSetStages(nextStages);
        const nextSlot = kf1GatePassed
          ? findNextPasteSlotIndex(nextStages, slotIdx, 0)
          : 0;
        setFocusedSlot(nextSlot);
        const hasMoreEmpty = nextStages.some((s) => !s.imageSrc);
        onNotify(
          `Encoded ${activeAspect} KF${slotIdx + 1} (${encoded.width}×${encoded.height} WebP 0.93 · ${formatBytes(encoded.bytes)}).${
            kf1GatePassed && hasMoreEmpty ? ` Next paste → KF${nextSlot + 1}.` : ''
          }`
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to decode uploaded image.');
      }
    },
    [
      activeAspect,
      activeStages,
      auditStagesAgainstKf1,
      commitActiveSetStages,
      kf1GatePassed,
      onNotify,
      project.mask.maskDataUrl,
      targetDims.h,
      targetDims.w,
    ]
  );

  const handleBatchUploadFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files)
        .filter((f) => f.type.startsWith('image/'))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (imageFiles.length === 0) {
        onNotify('Drop or select image files (WebP, PNG, JPG).');
        return;
      }
      setIsBatchUploading(true);
      setIsAuditing(true);
      try {
        const count = Math.min(imageFiles.length, activeStages.length);
        const encodedList = await Promise.all(
          imageFiles
            .slice(0, count)
            .map((f) => normalizeImageToWebp(f, targetDims.w, targetDims.h, 0.93))
        );
        const nextStages = activeStages.map((st, idx) => {
          const enc = encodedList[idx];
          if (!enc) return st;
          return {
            ...st,
            imageSrc: enc.dataUrl,
            imageBytes: enc.bytes,
            imageWidth: enc.width,
            imageHeight: enc.height,
            driftOverride: false,
          };
        });
        const auditedStages = await auditStagesAgainstKf1(nextStages);
        commitActiveSetStages(auditedStages, {
          kf1Gate:
            count >= 2
              ? { zeroStrayText: true, cleanCopyPocket: true, zeroFrozenParticles: true }
              : project.kf1Gate,
        });
        onNotify(
          `Batch-encoded & audited ${count} native ${activeAspect} WebP keyframes.`
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Batch upload failed.');
      } finally {
        setIsAuditing(false);
        setIsBatchUploading(false);
      }
    },
    [
      activeAspect,
      activeStages,
      auditStagesAgainstKf1,
      commitActiveSetStages,
      onNotify,
      project.kf1Gate,
      targetDims.h,
      targetDims.w,
    ]
  );

  const handleReorderSlots = useCallback(
    async (fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
      if (fromIdx >= activeStages.length || toIdx >= activeStages.length) return;
      if ((fromIdx > 0 || toIdx > 0) && !kf1GatePassed) return;

      const swapped = reorderStageMedia(activeStages, fromIdx, toIdx);
      setFocusedSlot(toIdx);
      commitActiveSetStages(swapped);
      onNotify(`Swapped KF${fromIdx + 1} ↔ KF${toIdx + 1} (${activeAspect}).`);

      if (swapped[0]?.imageSrc) {
        setIsAuditing(true);
        try {
          const audited = await auditStagesAgainstKf1(swapped);
          commitActiveSetStages(audited);
        } finally {
          setIsAuditing(false);
        }
      }
    },
    [activeAspect, activeStages, auditStagesAgainstKf1, commitActiveSetStages, kf1GatePassed, onNotify]
  );

  // Global Ctrl+V clipboard paste listener for active slot (ignored when typing in inputs)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const targetIdx = !kf1GatePassed ? 0 : focusedSlot;
            handleIngestSlotFile(targetIdx, blob);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [focusedSlot, handleIngestSlotFile, kf1GatePassed]);

  const handleGridSlice = async (file: File, gridSize: 2 | 3) => {
    setIsSlicing(true);
    setIsAuditing(true);
    try {
      const slices = await sliceContactSheetGrid(
        file,
        gridSize,
        gridSize,
        targetDims.w,
        targetDims.h
      );
      const nextStages = activeStages.map((st, idx) => {
        const slice = slices[idx];
        if (!slice) return st;
        return {
          ...st,
          imageSrc: slice.dataUrl,
          imageBytes: slice.bytes,
          imageWidth: slice.width,
          imageHeight: slice.height,
          driftOverride: false,
        };
      });
      const auditedStages = await auditStagesAgainstKf1(nextStages);
      commitActiveSetStages(auditedStages, {
        kf1Gate: { zeroStrayText: true, cleanCopyPocket: true, zeroFrozenParticles: true },
      });
      onNotify(
        `Sliced & audited ${gridSize}×${gridSize} contact sheet into ${Math.min(slices.length, auditedStages.length)} ${activeAspect} WebP keyframes.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Contact-sheet slicing failed.');
    } finally {
      setIsAuditing(false);
      setIsSlicing(false);
    }
  };

  const toggleGate = (key: keyof Kf1VisualGate) => {
    const nextGate = {
      ...project.kf1Gate,
      [key]: !project.kf1Gate[key],
    };
    onUpdateProject({
      kf1Gate: nextGate,
    });
    if (
      Boolean(kf1?.imageSrc) &&
      nextGate.zeroStrayText &&
      nextGate.cleanCopyPocket &&
      nextGate.zeroFrozenParticles
    ) {
      setFocusedSlot(findNextPasteSlotIndex(activeStages, 0, 1));
    }
  };

  const handleApproveAllKf1Gates = () => {
    onUpdateProject({
      kf1Gate: {
        zeroStrayText: true,
        cleanCopyPocket: true,
        zeroFrozenParticles: true,
      },
    });
    const nextEmpty = findNextPasteSlotIndex(activeStages, 0, 1);
    setFocusedSlot(nextEmpty);
    onNotify(
      `KF1 Visual Gate unlocked — Next paste → KF${nextEmpty + 1} (press Ctrl+V to fill frames sequentially).`
    );
  };

  const handleApproveStageShift = (idx: number) => {
    const nextStages = activeStages.map((st, i) =>
      i === idx ? { ...st, driftOverride: true } : st
    );
    commitActiveSetStages(nextStages);
    onNotify(`Approved lighting/layer shift for ${activeAspect} KF${idx + 1}.`);
  };

  const handleCopyReroll = async (idx: number) => {
    const prompt = buildRerollPrompt(project, idx, activeStages[idx]?.drift);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedRerollIdx(idx);
      onNotify(`Copied Re-Roll Correction Prompt for ${activeAspect} KF${idx + 1}.`);
      window.setTimeout(() => setCopiedRerollIdx(null), 2200);
    } catch {
      onNotify('Clipboard blocked.');
    }
  };

  const handleCopyStagePrompt = async (idx: number) => {
    const prompt = compileLockedCameraPrompt(project, idx, activeAspect);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedStagePromptIdx(idx);
      setFocusedSlot(idx);
      onNotify(`Copied ${activeAspect} KF${idx + 1} prompt — generate in Gemini and Ctrl+V paste back here.`);
      window.setTimeout(() => setCopiedStagePromptIdx(null), 2200);
    } catch {
      onNotify('Clipboard blocked — open Step 3 Prompt Studio to copy.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {showDriftMetrics
              ? 'Step 4 of 8 · Keyframes, Mandatory KF1 Gate & Drift Auditor'
              : 'Step 4 of 8 · Upload, Reorder & Align Scene Keyframes'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            {showDriftMetrics
              ? 'Ingest & Camera-Lock Audit Keyframes'
              : 'Upload & Order Your Scene Keyframes'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Drop images onto any slot, click a slot and press{' '}
            <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[11px]">
              Ctrl+V
            </kbd>{' '}
            to paste directly, or drag cards to reorder frames.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onJumpToPromptStudio}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Prompt Studio</span>
          </button>
          <button
            type="button"
            onClick={() => runFullDriftAudit()}
            disabled={isAuditing || !kf1?.imageSrc}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            {isAuditing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {isAuditing
                ? 'Checking Alignment...'
                : showDriftMetrics
                  ? 'Run Live Drift Audit'
                  : 'Check Alignment'}
            </span>
          </button>
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <span>Paint 5. Masks</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Native Dual-Aspect Set Switcher Bar + 1-Click 16:9 -> 9:16 Mobile Auto-Adapt */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Active Native Aspect Set:
            </span>
            <div
              role="tablist"
              aria-label="Native aspect keyframe sets"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeAspect === '16:9'}
                onClick={() => handleSwitchAspectSet('16:9')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeAspect === '16:9'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>16:9 Desktop</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  ({count16x9}/{dualSets['16:9'].stages.length})
                </span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeAspect === '9:16'}
                onClick={() => handleSwitchAspectSet('9:16')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeAspect === '9:16'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>9:16 Mobile</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">
                  ({count9x16}/{dualSets['9:16'].stages.length})
                </span>
              </button>
            </div>

            {count16x9 > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOnlyFillEmptyMobile(count9x16 > 0 && count9x16 < dualSets['9:16'].stages.length);
                  setShowAutoAdaptPanel((v) => !v);
                }}
                aria-expanded={showAutoAdaptPanel}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                  showAutoAdaptPanel
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Auto-Adapt 16:9 → 9:16</span>
              </button>
            )}
          </div>

          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Target: {targetDims.w}×{targetDims.h} WebP (q=0.93) · Chain:{' '}
            {progressionMode === 'lighting-only' ? 'KF1 → KF(n)' : 'Sequential KF(n-1) → KF(n)'}
          </div>
        </div>

        {showAutoAdaptPanel && count16x9 > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-5">
              <div className="relative aspect-video rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950">
                {dualSets['16:9'].stages[0]?.imageSrc ? (
                  <>
                    <img
                      src={dualSets['16:9'].stages[0].imageSrc}
                      alt="16:9 KF1 focal crop preview"
                      className="w-full h-full object-cover opacity-65"
                    />
                    {/* Live 9:16 vertical crop window (width = (9/16) / (16/9) = 31.64% of 16:9 frame) */}
                    <div
                      className="absolute top-0 bottom-0 border-2 border-cyan-400 bg-cyan-400/15 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] pointer-events-none transition-[left] duration-75"
                      style={{
                        width: '31.64%',
                        left: `${((100 - 31.64) * mobileFocalXPercent) / 100}%`,
                      }}
                    >
                      <span className="absolute top-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-950/85 text-[9px] font-mono font-semibold text-cyan-300 whitespace-nowrap">
                        9:16 Crop
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                    Load 16:9 KF1 to preview mobile crop frame
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-7 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  1-Click Portrait Mobile Plates from 16:9 Desktop Frames
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Automatically crops all {count16x9} loaded 16:9 keyframes into native 720×1280 portrait WebP plates and runs alignment checks against 9:16 KF1.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="mobile-focal-x"
                    className="font-medium text-slate-700 dark:text-slate-200"
                  >
                    Horizontal Focal Point (keeps subject centered on phones)
                  </label>
                  <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {mobileFocalXPercent}%
                  </span>
                </div>
                <input
                  id="mobile-focal-x"
                  type="range"
                  min={0}
                  max={100}
                  value={mobileFocalXPercent}
                  onChange={(e) => setMobileFocalXPercent(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>0% Left</span>
                  <span>50% Center</span>
                  <span>100% Right</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {count9x16 > 0 ? (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyFillEmptyMobile}
                      onChange={(e) => setOnlyFillEmptyMobile(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span>Only fill empty 9:16 slots (keep {count9x16} existing)</span>
                  </label>
                ) : (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    You can still replace any 9:16 slot individually later.
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAutoAdaptPanel(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isAutoAdaptingMobile}
                    onClick={() => void handleAutoAdapt16x9To9x16()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {isAutoAdaptingMobile ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isAutoAdaptingMobile
                        ? 'Generating 9:16 Plates...'
                        : 'Generate 9:16 Mobile Crops'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Mandatory KF1 Visual Gate + Batch Ingest & Grid Auto-Slicer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Mandatory KF1 Master Anchor Visual Gate
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verify KF1 before generating or uploading KF2–KF{project.stages.length} so geometry errors never cascade.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {Boolean(kf1?.imageSrc) && !kf1GatePassed && (
                <button
                  type="button"
                  onClick={handleApproveAllKf1Gates}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Verify All 3</span>
                </button>
              )}
              <span
                className={`text-xs font-mono font-semibold ${
                  kf1GatePassed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {kf1GatePassed ? 'GATE UNLOCKED' : 'CHECK 3 GATES'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-6">
              <div
                onClick={() => setFocusedSlot(0)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverSlot(0);
                }}
                onDragLeave={() => setDragOverSlot(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverSlot(null);
                  const files = e.dataTransfer?.files;
                  if (files && files.length > 1) {
                    handleBatchUploadFiles(files);
                  } else if (files?.[0]) {
                    handleIngestSlotFile(0, files[0]);
                  }
                }}
                className={`relative aspect-video rounded-lg overflow-hidden border-2 transition-colors bg-slate-100 dark:bg-slate-950 ${
                  dragOverSlot === 0
                    ? 'border-blue-500 ring-2 ring-blue-500/40'
                    : focusedSlot === 0
                      ? 'border-blue-600'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {kf1?.imageSrc ? (
                  <img
                    src={kf1.imageSrc}
                    alt="KF1 Master Anchor"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-2 p-4 text-center">
                    <Upload className="w-5 h-5 text-slate-400" />
                    <span>Drop, upload, or Ctrl+V paste KF1 Master Anchor</span>
                  </div>
                )}
                <label className="absolute bottom-2 right-2 cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/85 hover:bg-slate-900 text-white text-[11px] font-medium">
                  <Upload className="w-3 h-3" />
                  <span>{kf1?.imageSrc ? 'Replace KF1' : 'Upload KF1'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleIngestSlotFile(0, f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="sm:col-span-6 space-y-2.5">
              {(
                [
                  ['zeroStrayText', 'Zero stray text, logos, or watermarks in art'],
                  ['cleanCopyPocket', 'Clean open upper-center sky / copy pocket'],
                  ['zeroFrozenParticles', 'Zero frozen birds or loose floating leaves'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/60 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={project.kf1Gate[key]}
                    onChange={() => toggleGate(key)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-200">{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Fast Batch Upload + Contact-Sheet Grid Auto-Slicer */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverSlot('batch');
          }}
          onDragLeave={() => setDragOverSlot(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOverSlot(null);
            if (e.dataTransfer?.files?.length) {
              handleBatchUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`lg:col-span-4 bg-white dark:bg-[#0E1525] border rounded-xl p-5 flex flex-col justify-between gap-3.5 transition-colors ${
            dragOverSlot === 'batch'
              ? 'border-blue-500 ring-2 ring-blue-500/30'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Fast Batch Upload &amp; Grid Slicer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Select or drop all {project.stages.length} keyframes together, or slice a 2×2 / 3×3 contact sheet into {targetDims.w}×{targetDims.h} WebP automatically.
            </p>
          </div>

          <label className="cursor-pointer flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors">
            {isBatchUploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderUp className="w-4 h-4" />
            )}
            <span>
              {isBatchUploading
                ? 'Encoding Batch...'
                : `Batch Upload All ${project.stages.length} Keyframes`}
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={isBatchUploading}
              onChange={(e) => {
                if (e.target.files?.length) {
                  handleBatchUploadFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="cursor-pointer flex flex-col items-center justify-center gap-1 py-2.5 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors">
              <Grid2x2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{isSlicing ? 'Slicing...' : 'Slice 2×2 Sheet'}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={isSlicing}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleGridSlice(f, 2);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="cursor-pointer flex flex-col items-center justify-center gap-1 py-2.5 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-600 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors">
              <Grid3x3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{isSlicing ? 'Slicing...' : 'Slice 3×3 Sheet'}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={isSlicing}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleGridSlice(f, 3);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          {showDriftMetrics ? (
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Target Lock: MAE &lt; 10 · Edge Corr &gt; 0.88 (or Corr ≥ 0.92 for lighting shifts)
            </p>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Uploaded images are automatically checked for steady camera alignment against KF1.
            </p>
          )}
        </div>
      </section>

      {/* Multi-Frame Slots Grid */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {activeAspect}{' '}
              {showDriftMetrics
                ? 'Keyframe Sequence & Camera-Lock Telemetry'
                : 'Keyframe Sequence & Camera Alignment'}{' '}
              ({activeStages.filter((s) => s.imageSrc).length}/{activeStages.length} Loaded)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Drag any loaded card onto another slot to swap order, or click a card and press{' '}
              <kbd className="px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px]">
                Ctrl+V
              </kbd>{' '}
              to paste into KF{(kf1GatePassed ? focusedSlot : 0) + 1}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="step4-next-paste-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-[11px] font-mono font-semibold whitespace-nowrap"
            >
              <span>Next paste → KF{(kf1GatePassed ? focusedSlot : 0) + 1}</span>
              <kbd className="px-1 rounded bg-white/80 dark:bg-slate-900/80 text-[10px]">Ctrl+V</kbd>
            </span>
            {uiMode === 'simple' && (
              <button
                type="button"
                onClick={() => {
                  if (onChangeUiMode) {
                    setShowAdvancedMath((v) => !v);
                  } else {
                    setShowAdvancedMath((v) => !v);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showAdvancedMath ? 'Hide Drift Math' : 'Show Drift Math'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {activeStages.map((stage, idx) => {
            const isLockedOut = idx > 0 && !kf1GatePassed;
            const isFocused = (kf1GatePassed ? focusedSlot : 0) === idx;
            const isDragTarget = dragOverSlot === idx && draggingSlotIdx !== idx;
            const canDragSlot = !isLockedOut && Boolean(stage.imageSrc) && kf1GatePassed;
            const drift = stage.drift;
            const isWarning = idx > 0 && drift?.status === 'warning' && !stage.driftOverride;

            return (
              <article
                key={`${stage.stageId}-${idx}`}
                draggable={canDragSlot}
                onDragStart={(e) => {
                  if (!canDragSlot) return;
                  setDraggingSlotIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData(SLOT_REORDER_MIME, String(idx));
                  e.dataTransfer.setData('text/plain', `KF${idx + 1}`);
                }}
                onDragEnd={() => {
                  setDraggingSlotIdx(null);
                  setDragOverSlot(null);
                }}
                onClick={() => !isLockedOut && setFocusedSlot(idx)}
                onDragOver={(e) => {
                  if (isLockedOut) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = draggingSlotIdx !== null ? 'move' : 'copy';
                  setDragOverSlot(idx);
                }}
                onDragLeave={() => setDragOverSlot(null)}
                onDrop={(e) => {
                  if (isLockedOut) return;
                  e.preventDefault();
                  setDragOverSlot(null);
                  const reorderRaw = e.dataTransfer?.getData(SLOT_REORDER_MIME);
                  const fromIdx =
                    reorderRaw !== '' && reorderRaw !== undefined
                      ? Number(reorderRaw)
                      : draggingSlotIdx;
                  setDraggingSlotIdx(null);

                  if (
                    fromIdx !== null &&
                    Number.isInteger(fromIdx) &&
                    fromIdx >= 0 &&
                    fromIdx < activeStages.length
                  ) {
                    if (fromIdx !== idx) {
                      void handleReorderSlots(fromIdx, idx);
                    }
                    return;
                  }

                  const files = e.dataTransfer?.files;
                  if (files && files.length > 1) {
                    handleBatchUploadFiles(files);
                  } else if (files?.[0]) {
                    handleIngestSlotFile(idx, files[0]);
                  }
                }}
                className={`rounded-xl border bg-white dark:bg-[#0E1525] overflow-hidden flex flex-col transition-colors ${
                  draggingSlotIdx === idx
                    ? 'opacity-55 border-blue-500 border-dashed'
                    : isDragTarget
                      ? 'border-blue-500 ring-2 ring-blue-500/40'
                      : isFocused
                        ? 'border-blue-600 ring-1 ring-blue-600/30'
                        : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div
                  className={`relative bg-slate-100 dark:bg-slate-950 ${
                    activeAspect === '9:16' ? 'aspect-[9/12] max-h-72 mx-auto w-full' : 'aspect-video'
                  }`}
                >
                  {stage.imageSrc ? (
                    <img
                      src={stage.imageSrc}
                      alt={`KF${idx + 1} ${stage.label}`}
                      className={`w-full h-full ${activeAspect === '9:16' ? 'object-contain bg-slate-950' : 'object-cover'} ${isLockedOut ? 'opacity-40' : ''}`}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-xs text-slate-500 gap-1.5 p-3 text-center">
                      {isLockedOut ? (
                        <>
                          <Lock className="w-4 h-4 text-slate-400" />
                          <span>Complete KF1 Gate to unlock</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-slate-400" />
                          <span>Drop or Ctrl+V KF{idx + 1}</span>
                        </>
                      )}
                    </div>
                  )}

                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-1 pointer-events-none">
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono text-white tabular-nums truncate">
                      {canDragSlot && (
                        <GripVertical
                          className="w-3 h-3 text-slate-300 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">
                        KF{idx + 1} · {stage.label} ({stage.scrollPercent}%)
                      </span>
                    </div>
                    {isFocused && !isLockedOut && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-600/95 text-[9px] font-mono font-semibold text-white shrink-0">
                        Next paste · Ctrl+V
                      </span>
                    )}
                  </div>

                  {!isLockedOut && (
                    <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1">
                      {stage.imageSrc && kf1GatePassed ? (
                        <div className="inline-flex items-center gap-0.5 rounded bg-slate-950/80 p-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleReorderSlots(idx, idx - 1);
                            }}
                            aria-label={`Move KF${idx + 1} earlier`}
                            title={`Swap with KF${idx}`}
                            className="p-1 rounded text-white/90 hover:bg-white/15 disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeStages.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleReorderSlots(idx, idx + 1);
                            }}
                            aria-label={`Move KF${idx + 1} later`}
                            title={`Swap with KF${idx + 2}`}
                            className="p-1 rounded text-white/90 hover:bg-white/15 disabled:opacity-30"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span />
                      )}
                      <label
                        onClick={(e) => e.stopPropagation()}
                        className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900/85 hover:bg-slate-900 text-white text-[10px] font-medium"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{stage.imageSrc ? 'Replace' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleIngestSlotFile(idx, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {stage.imageWidth && stage.imageHeight
                        ? `${stage.imageWidth}×${stage.imageHeight}`
                        : `${targetDims.w}×${targetDims.h}`}
                      {stage.imageBytes ? ` · ${formatBytes(stage.imageBytes)}` : ''}
                    </span>

                    {idx === 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        ANCHOR
                      </span>
                    ) : drift ? (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold ${
                          isWarning
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isWarning ? (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        {isWarning
                          ? showDriftMetrics
                            ? 'DRIFT WARNING'
                            : 'CHECK ALIGNMENT'
                          : stage.driftOverride
                            ? 'APPROVED'
                            : showDriftMetrics
                              ? 'LOCKED'
                              : 'ALIGNED'}
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono text-slate-400">PENDING</span>
                    )}
                  </div>

                  {showDriftMetrics &&
                    (idx === 0 ? (
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 font-mono text-[11px] tabular-nums">
                        <div>
                          <span className="text-slate-400 block text-[10px]">STATIC MAE</span>
                          <span className="text-slate-900 dark:text-slate-100 font-semibold">
                            0.00 / 255
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">EDGE LOCK</span>
                          <span className="text-slate-900 dark:text-slate-100 font-semibold">
                            1.0000
                          </span>
                        </div>
                      </div>
                    ) : drift ? (
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 font-mono text-[11px] tabular-nums">
                        <div>
                          <span className="text-slate-400 block text-[10px]">STATIC MAE</span>
                          <span
                            className={
                              !isWarning
                                ? 'text-slate-900 dark:text-slate-100 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {drift.mae.toFixed(2)} / 255
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">EDGE LOCK</span>
                          <span
                            className={
                              drift.edgeCorrelation >= 0.88
                                ? 'text-slate-900 dark:text-slate-100 font-semibold'
                                : 'text-amber-600 dark:text-amber-400 font-semibold'
                            }
                          >
                            {drift.edgeCorrelation.toFixed(4)}
                          </span>
                        </div>
                      </div>
                    ) : null)}

                  {idx > 0 && stage.imageSrc && kf1?.imageSrc && !isLockedOut && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCompareSlotIdx(idx);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-900/50 text-[11px] font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Compare vs KF1 (Blink / Onion)</span>
                    </button>
                  )}

                  {isWarning && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyReroll(idx);
                        }}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                      >
                        {copiedRerollIdx === idx ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedRerollIdx === idx ? 'Copied' : 'Re-Roll'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleApproveStageShift(idx);
                        }}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-semibold"
                      >
                        <Check className="w-3 h-3" />
                        <span>Approve Shift</span>
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyStagePrompt(idx);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium"
                  >
                    {copiedStagePromptIdx === idx ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>
                      {copiedStagePromptIdx === idx
                        ? 'Prompt Copied'
                        : idx === 0
                          ? `Copy ${activeAspect} KF1 Prompt`
                          : progressionMode === 'lighting-only'
                            ? `Copy KF${idx + 1} Prompt (Ref KF1)`
                            : `Copy KF${idx + 1} Chain (Ref KF${idx})`}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <AlignmentCompareModal
        open={compareSlotIdx !== null}
        aspect={activeAspect}
        kf1={kf1}
        targetStage={compareSlotIdx !== null ? activeStages[compareSlotIdx] : undefined}
        targetIndex={compareSlotIdx ?? 1}
        showDriftMetrics={showDriftMetrics}
        onClose={() => setCompareSlotIdx(null)}
        onApproveShift={handleApproveStageShift}
        onCopyReroll={handleCopyReroll}
        copiedReroll={compareSlotIdx !== null && copiedRerollIdx === compareSlotIdx}
      />
    </div>
  );
}
