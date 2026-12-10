import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eraser,
  Eye,
  Loader2,
  Paintbrush,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import type { LivingProject, MotionMaskSettings } from '../../types/livingHyperframe';
import {
  createDefaultEnergyVfxPack,
  createDefaultSpriteEmitter,
  ensureDualAspectSets,
  getReferenceMaskForPreset,
} from '../../utils/livingCatalog';
import { getProjectProgressionMode } from '../../utils/livingPromptCompiler';
import { LivingHyperframeRenderer } from '../../utils/livingRenderer';
import {
  MASK_HEIGHT,
  MASK_WIDTH,
  autoSegmentMaskFromImage,
  computeRootAnchorFactor,
  measureMaskMoatOverlap,
  refineExistingMaskRgba,
} from '../../utils/livingMaskEngine';
import {
  resolveStep5PaintShortcut,
  type WorkspaceUiMode,
} from '../../utils/studioWorkspaceUtils';
import { Step5OcclusionEmitterStudio } from './Step5OcclusionEmitterStudio';

type BrushChannel = 'water' | 'grass' | 'canopy' | 'erase';
type MaskStudioTab = 'rgb-motion' | 'occlusion-25d' | 'spatial-emitter';

interface Step5MasksProps {
  project: LivingProject;
  uiMode?: WorkspaceUiMode;
  onUpdateMask: (patch: Partial<MotionMaskSettings>) => void;
  onUpdateProject?: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify: (msg: string) => void;
}

export function Step5Masks({
  project,
  uiMode = 'simple',
  onUpdateMask,
  onUpdateProject,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step5MasksProps) {
  const [studioTab, setStudioTab] = useState<MaskStudioTab>(() =>
    getProjectProgressionMode(project) === 'lighting-only'
      ? 'rgb-motion'
      : 'occlusion-25d'
  );
  const [showAdvancedTabs, setShowAdvancedTabs] = useState(
    () => getProjectProgressionMode(project) !== 'lighting-only'
  );
  const [brush, setBrush] = useState<BrushChannel>('water');
  const [brushSize, setBrushSize] = useState(14);
  const [overlayOpacity, setOverlayOpacity] = useState(0.62);
  const [isAutoSegmenting, setIsAutoSegmenting] = useState(false);
  const [loupeCoords, setLoupeCoords] = useState<{ nx: number; ny: number }>({
    nx: 0.5,
    ny: 0.77,
  });
  const [overlapCount, setOverlapCount] = useState(0);
  const [undoDepth, setUndoDepth] = useState(0);
  const [previewMotionLive, setPreviewMotionLive] = useState(false);

  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveGlCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveFxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRendererRef = useRef<LivingHyperframeRenderer | null>(null);
  const kf1ImgRef = useRef<HTMLImageElement | null>(null);
  const isDrawingRef = useRef(false);
  const undoStackRef = useRef<ImageData[]>([]);

  const kf1Src = project.stages[0]?.imageSrc || '';
  const referenceMaskSrc = getReferenceMaskForPreset(project.presetId);
  const dualSets = useMemo(() => ensureDualAspectSets(project), [project]);
  const livePreviewFx = useMemo(
    () => ({
      ...project.fx,
      clouds: { ...project.fx.clouds, enabled: false },
      birds: { ...project.fx.birds, enabled: false },
      falling: { ...project.fx.falling, enabled: false },
      glints: { ...project.fx.glints, enabled: false },
      godRays: { ...project.fx.godRays, enabled: false },
      spriteEmitter: createDefaultSpriteEmitter(false),
      energyPack: createDefaultEnergyVfxPack(false),
    }),
    [project.fx]
  );

  useEffect(() => {
    undoStackRef.current = [];
    setUndoDepth(0);
    setPreviewMotionLive(false);
    const isLightingOnly = getProjectProgressionMode(project) === 'lighting-only';
    setStudioTab(isLightingOnly ? 'rgb-motion' : 'occlusion-25d');
    setShowAdvancedTabs(!isLightingOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const redrawComposite = useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    const dispCanvas = displayCanvasRef.current;
    const loupeCanvas = loupeCanvasRef.current;
    if (!maskCanvas || !dispCanvas) return;

    const dCtx = dispCanvas.getContext('2d');
    if (!dCtx) return;

    dCtx.clearRect(0, 0, dispCanvas.width, dispCanvas.height);
    if (kf1ImgRef.current) {
      dCtx.drawImage(kf1ImgRef.current, 0, 0, dispCanvas.width, dispCanvas.height);
    } else {
      dCtx.fillStyle = '#0f172a';
      dCtx.fillRect(0, 0, dispCanvas.width, dispCanvas.height);
    }

    dCtx.save();
    dCtx.globalAlpha = overlayOpacity;
    dCtx.globalCompositeOperation = 'screen';
    dCtx.drawImage(maskCanvas, 0, 0, dispCanvas.width, dispCanvas.height);
    dCtx.restore();

    // Draw crosshair target on main canvas for Loupe
    const cx = loupeCoords.nx * dispCanvas.width;
    const cy = loupeCoords.ny * dispCanvas.height;
    dCtx.save();
    dCtx.strokeStyle = 'rgba(255,255,255,0.85)';
    dCtx.lineWidth = 1.5;
    dCtx.strokeRect(cx - 28, cy - 16, 56, 32);
    dCtx.restore();

    // Draw Live 2x Loupe Inspector
    if (loupeCanvas) {
      const lCtx = loupeCanvas.getContext('2d');
      if (lCtx) {
        const lw = loupeCanvas.width;
        const lh = loupeCanvas.height;
        lCtx.clearRect(0, 0, lw, lh);
        const zoom = 2.6;
        const sw = dispCanvas.width / zoom;
        const sh = dispCanvas.height / zoom;
        const sx = Math.max(0, Math.min(dispCanvas.width - sw, cx - sw / 2));
        const sy = Math.max(0, Math.min(dispCanvas.height - sh, cy - sh / 2));

        if (kf1ImgRef.current) {
          lCtx.drawImage(
            kf1ImgRef.current,
            (sx / dispCanvas.width) * kf1ImgRef.current.naturalWidth,
            (sy / dispCanvas.height) * kf1ImgRef.current.naturalHeight,
            (sw / dispCanvas.width) * kf1ImgRef.current.naturalWidth,
            (sh / dispCanvas.height) * kf1ImgRef.current.naturalHeight,
            0,
            0,
            lw,
            lh
          );
        }
        lCtx.save();
        lCtx.globalAlpha = Math.min(0.85, overlayOpacity + 0.12);
        lCtx.globalCompositeOperation = 'screen';
        lCtx.drawImage(
          maskCanvas,
          (sx / dispCanvas.width) * MASK_WIDTH,
          (sy / dispCanvas.height) * MASK_HEIGHT,
          (sw / dispCanvas.width) * MASK_WIDTH,
          (sh / dispCanvas.height) * MASK_HEIGHT,
          0,
          0,
          lw,
          lh
        );
        lCtx.restore();

        // Center reticle
        lCtx.strokeStyle = 'rgba(255,255,255,0.6)';
        lCtx.lineWidth = 1;
        lCtx.beginPath();
        lCtx.moveTo(lw / 2 - 8, lh / 2);
        lCtx.lineTo(lw / 2 + 8, lh / 2);
        lCtx.moveTo(lw / 2, lh / 2 - 8);
        lCtx.lineTo(lw / 2, lh / 2 + 8);
        lCtx.stroke();
      }
    }
  }, [loupeCoords.nx, loupeCoords.ny, overlayOpacity]);

  // Load KF1 image whenever RGB Motion Mask canvas is active
  useEffect(() => {
    if (studioTab !== 'rgb-motion') return;
    let cancelled = false;
    if (!kf1Src) {
      kf1ImgRef.current = null;
      redrawComposite();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      kf1ImgRef.current = img;
      redrawComposite();
    };
    img.src = kf1Src;
    return () => {
      cancelled = true;
    };
  }, [kf1Src, redrawComposite, studioTab]);

  // Load current mask into hidden 320x180 working canvas whenever RGB Motion Mask tab mounts
  useEffect(() => {
    if (studioTab !== 'rgb-motion') return;
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    let cancelled = false;
    if (!project.mask.maskDataUrl) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
      setOverlapCount(0);
      redrawComposite();
      return;
    }

    const mImg = new Image();
    mImg.crossOrigin = 'anonymous';
    mImg.onload = () => {
      if (cancelled) return;
      ctx.clearRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
      ctx.drawImage(mImg, 0, 0, MASK_WIDTH, MASK_HEIGHT);
      const data = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT).data;
      setOverlapCount(measureMaskMoatOverlap(data, MASK_WIDTH, MASK_HEIGHT).overlapPixels);
      redrawComposite();
    };
    mImg.src = project.mask.maskDataUrl;
    return () => {
      cancelled = true;
    };
  }, [project.mask.maskDataUrl, redrawComposite, studioTab]);

  useEffect(() => {
    if (studioTab !== 'rgb-motion') {
      setPreviewMotionLive(false);
      return;
    }
    if (!previewMotionLive) {
      redrawComposite();
    }
  }, [previewMotionLive, redrawComposite, studioTab]);

  // Mount / destroy inline 60 FPS Live Motion Preview renderer when toggled ON
  useEffect(() => {
    if (!previewMotionLive || studioTab !== 'rgb-motion' || !kf1Src) return;
    const glCanvas = liveGlCanvasRef.current;
    const fxCanvas = liveFxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;

    const renderer = new LivingHyperframeRenderer(glCanvas, fxCanvas, {
      keyframeSources: [kf1Src],
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: livePreviewFx,
      progress: 0,
      aspectSet: dualSets['16:9'],
    });
    liveRendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      renderer.destroy();
      liveRendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMotionLive, studioTab, kf1Src]);

  // Keep Live Motion Preview synced whenever the user adjusts Water/Grass/Canopy sliders or mask
  useEffect(() => {
    if (!previewMotionLive || !liveRendererRef.current) return;
    liveRendererRef.current.updateConfig({
      keyframeSources: [kf1Src],
      maskSource: project.mask.maskDataUrl,
      maskSettings: project.mask,
      fxSettings: livePreviewFx,
      progress: 0,
      aspectSet: dualSets['16:9'],
    });
  }, [dualSets, kf1Src, livePreviewFx, previewMotionLive, project.mask]);

  const paintAt = (nx: number, ny: number) => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const mx = Math.round(nx * MASK_WIDTH);
    const my = Math.round(ny * MASK_HEIGHT);
    const radius = Math.max(2, Math.round((brushSize / 640) * MASK_WIDTH));
    const imgData = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
    const d = imgData.data;

    const x0 = Math.max(0, mx - radius);
    const x1 = Math.min(MASK_WIDTH - 1, mx + radius);
    const y0 = Math.max(0, my - radius);
    const y1 = Math.min(MASK_HEIGHT - 1, my + radius);
    const rSq = radius * radius;

    for (let y = y0; y <= y1; y++) {
      const dy = y - my;
      const normY = y / (MASK_HEIGHT - 1);
      const rootTaper = computeRootAnchorFactor(normY, project.mask.grassRootTaper);
      for (let x = x0; x <= x1; x++) {
        const dx = x - mx;
        const distSq = dx * dx + dy * dy;
        if (distSq > rSq) continue;
        const falloff = Math.max(0, 1 - Math.sqrt(distSq) / Math.max(1, radius));
        const strength = Math.min(1, falloff * 1.45);
        const o = (y * MASK_WIDTH + x) * 4;

        if (brush === 'erase') {
          d[o] = Math.round(d[o] * (1 - strength));
          d[o + 1] = Math.round(d[o + 1] * (1 - strength));
          d[o + 2] = Math.round(d[o + 2] * (1 - strength));
        } else if (brush === 'water') {
          d[o] = Math.max(d[o], Math.round(255 * strength));
          d[o + 1] = Math.round(d[o + 1] * (1 - strength)); // enforce moat separation
        } else if (brush === 'grass') {
          d[o + 1] = Math.max(d[o + 1], Math.round(255 * strength * rootTaper));
          d[o] = Math.round(d[o] * (1 - strength)); // prevent water bleed on grass tips
        } else if (brush === 'canopy') {
          d[o + 2] = Math.max(d[o + 2], Math.round(255 * strength));
        }
        d[o + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    setOverlapCount(measureMaskMoatOverlap(d, MASK_WIDTH, MASK_HEIGHT).overlapPixels);
    redrawComposite();
  };

  const pushUndoSnapshot = useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT);
    undoStackRef.current = [...undoStackRef.current.slice(-14), snap];
    setUndoDepth(undoStackRef.current.length);
  }, []);

  const handleUndo = useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || undoStackRef.current.length === 0) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const prev = undoStackRef.current.pop();
    setUndoDepth(undoStackRef.current.length);
    if (!prev) return;
    ctx.putImageData(prev, 0, 0);
    const overlap = measureMaskMoatOverlap(prev.data, MASK_WIDTH, MASK_HEIGHT).overlapPixels;
    setOverlapCount(overlap);
    redrawComposite();
    onUpdateMask({ maskDataUrl: maskCanvas.toDataURL('image/png'), moatVerified: overlap === 0 });
    onNotify('Undid last mask edit.');
  }, [onNotify, onUpdateMask, redrawComposite]);

  const handleUploadCustomMask = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maskCanvas = maskCanvasRef.current;
        if (!maskCanvas) return;
        const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        pushUndoSnapshot();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, MASK_WIDTH, MASK_HEIGHT);
        ctx.drawImage(img, 0, 0, MASK_WIDTH, MASK_HEIGHT);
        const data = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT).data;
        const overlap = measureMaskMoatOverlap(data, MASK_WIDTH, MASK_HEIGHT).overlapPixels;
        setOverlapCount(overlap);
        redrawComposite();
        onUpdateMask({
          maskDataUrl: maskCanvas.toDataURL('image/png'),
          moatVerified: overlap === 0,
        });
        onNotify(`Loaded custom RGB mask (${file.name}).`);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onNotify('Unable to decode mask PNG file.');
    };
    img.src = url;
  };

  // Paint hotkeys (capture phase so Ctrl+Z routes to local brushstroke undo before global project undo)
  useEffect(() => {
    if (studioTab !== 'rgb-motion') return;
    const onKeyDown = (e: KeyboardEvent) => {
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
      const action = resolveStep5PaintShortcut(e);
      if (!action) return;
      if (action === 'undo-mask') {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          handleUndo();
        }
        return;
      }
      e.preventDefault();
      if (action === 'water' || action === 'grass' || action === 'canopy' || action === 'erase') {
        setBrush(action);
        setPreviewMotionLive(false);
      } else if (action === 'brush-smaller') {
        setBrushSize((s) => Math.max(6, s - 2));
      } else if (action === 'brush-larger') {
        setBrushSize((s) => Math.min(48, s + 2));
      } else if (action === 'toggle-live-preview' && kf1Src) {
        setPreviewMotionLive((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleUndo, kf1Src, studioTab]);

  const commitMaskCanvas = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const dataUrl = maskCanvas.toDataURL('image/png');
    onUpdateMask({ maskDataUrl: dataUrl, moatVerified: overlapCount === 0 });
  };

  const handlePointer = (e: React.PointerEvent<HTMLCanvasElement>, startStroke: boolean) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    setLoupeCoords({ nx, ny });
    if (startStroke) {
      pushUndoSnapshot();
      isDrawingRef.current = true;
      paintAt(nx, ny);
    } else if (isDrawingRef.current) {
      paintAt(nx, ny);
    }
  };

  const handleAutoSegment = async () => {
    if (!kf1Src) {
      onNotify('Upload KF1 in Step 4 before running Auto-Segment.');
      return;
    }
    setIsAutoSegmenting(true);
    try {
      const dataUrl = await autoSegmentMaskFromImage(kf1Src, {
        waterMoatPx: project.mask.waterMoatPx,
        featherPx: project.mask.featherPx,
        grassRootTaper: project.mask.grassRootTaper,
      });
      onUpdateMask({ maskDataUrl: dataUrl, moatVerified: true });
      onNotify('Auto-segmented 3-channel RGB mask (Water R / Grass G / Canopy B) with safety moat.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-segment failed.');
    } finally {
      setIsAutoSegmenting(false);
    }
  };

  const handleApplyMoatRefinement = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    pushUndoSnapshot();
    const current = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT).data;
    const refined = refineExistingMaskRgba(current, MASK_WIDTH, MASK_HEIGHT, {
      waterMoatPx: project.mask.waterMoatPx,
      featherPx: project.mask.featherPx,
      grassRootTaper: project.mask.grassRootTaper,
    });
    ctx.putImageData(new ImageData(new Uint8ClampedArray(refined), MASK_WIDTH, MASK_HEIGHT), 0, 0);
    const stats = measureMaskMoatOverlap(refined, MASK_WIDTH, MASK_HEIGHT);
    setOverlapCount(stats.overlapPixels);
    redrawComposite();
    onUpdateMask({
      maskDataUrl: maskCanvas.toDataURL('image/png'),
      moatVerified: stats.overlapPixels === 0,
    });
    onNotify(`Applied ${project.mask.waterMoatPx}px Auto-Erode Moat & Root-Anchor Bottom Taper.`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {studioTab === 'rgb-motion'
              ? 'Step 5 of 8 · 3-Channel RGB Living Surface Motion Studio'
              : studioTab === 'occlusion-25d'
                ? 'Step 5 of 8 · 2.5D Foreground Subject Occlusion Studio'
                : 'Step 5 of 8 · Spatial Emitter, Collision Rings & Strike Nodes'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            {studioTab === 'rgb-motion'
              ? 'Paint Real-Pixel Motion Zones'
              : studioTab === 'occlusion-25d'
                ? 'Trace 2.5D Foreground Subject Occlusion'
                : 'Place Portal Emitter & Collision Rings'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {studioTab === 'rgb-motion'
              ? uiMode === 'advanced'
                ? 'Animate actual painted artwork via a 320×180 RGB mask — Water Shimmer (R), Root-Locked Grass Sway (G), and Canopy Breeze (B).'
                : 'Paint the areas of your scene that should gently move — Water shimmer, Grass sway, and Tree canopy breeze.'
              : studioTab === 'occlusion-25d'
                ? uiMode === 'advanced'
                  ? 'Punch out your foreground character or product with destination-out blur feather and zero outline stroke so VFX pass behind them.'
                  : 'Outline your foreground subject so glowing effects pass cleanly behind them.'
                : 'Place the center of your energy effect and adjust how far particles spread on desktop and mobile.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {studioTab === 'rgb-motion' && (
            <button
              type="button"
              onClick={handleAutoSegment}
              disabled={isAutoSegmenting || !kf1Src}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white disabled:opacity-40 whitespace-nowrap"
            >
              {isAutoSegmenting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Auto-Detect Motion Zones</span>
            </button>
          )}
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
            <span>Tune 6. Ambient FX</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Step 5 Mode Switcher: Surface Motion vs Optional Advanced 2.5D Cutout & VFX Emitter */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-2">
        <div
          role="tablist"
          aria-label="Mask and spatial geometry studios"
          className="flex flex-wrap gap-1.5"
        >
          {(
            [
              [
                'rgb-motion',
                uiMode === 'advanced'
                  ? 'Nature RGB Motion Mask (R/G/B)'
                  : 'Surface Motion (Water / Grass / Canopy)',
              ],
              ...(uiMode === 'advanced' || showAdvancedTabs || studioTab !== 'rgb-motion'
                ? ([
                    [
                      'occlusion-25d',
                      uiMode === 'advanced'
                        ? '2.5D Foreground Occlusion Mask'
                        : 'Foreground Cutout (2.5D)',
                    ],
                    [
                      'spatial-emitter',
                      uiMode === 'advanced'
                        ? 'Spatial Emitter, Collision Rings & Strike Nodes'
                        : 'VFX Emitter & Rings',
                    ],
                  ] as const)
                : []),
            ] as const
          ).map(([tabId, tabLabel]) => (
            <button
              key={tabId}
              type="button"
              role="tab"
              aria-selected={studioTab === tabId}
              onClick={() => setStudioTab(tabId)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                studioTab === tabId
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {tabLabel}
            </button>
          ))}
        </div>

        {uiMode === 'simple' && (
          <button
            type="button"
            onClick={() => {
              const next = !showAdvancedTabs;
              setShowAdvancedTabs(next);
              if (!next && studioTab !== 'rgb-motion') {
                setStudioTab('rgb-motion');
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>
              {showAdvancedTabs || studioTab !== 'rgb-motion'
                ? 'Hide Advanced Cutout & Emitter'
                : 'Advanced: 2.5D Cutout & Emitter'}
            </span>
          </button>
        )}
      </div>

      {studioTab !== 'rgb-motion' && onUpdateProject ? (
        <Step5OcclusionEmitterStudio
          project={project}
          mode={studioTab === 'occlusion-25d' ? 'occlusion' : 'emitter'}
          onUpdateProject={onUpdateProject}
          onNotify={onNotify}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Interactive Mask Canvas */}
        <section className="xl:col-span-8 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          {/* Brush Toolbar + Live Motion Preview Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="RGB Mask brush channel" className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'water', label: 'Water [R]', keyHint: '1', dot: 'bg-red-500' },
                  { id: 'grass', label: 'Grass [G]', keyHint: '2', dot: 'bg-emerald-500' },
                  { id: 'canopy', label: 'Canopy [B]', keyHint: '3', dot: 'bg-blue-500' },
                  { id: 'erase', label: 'Erase', keyHint: 'E', dot: 'bg-slate-400' },
                ] as const
              ).map((tool) => {
                const active = !previewMotionLive && brush === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => {
                      setBrush(tool.id);
                      setPreviewMotionLive(false);
                    }}
                    aria-pressed={active}
                    title={`${tool.label} (Key ${tool.keyHint})`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tool.id === 'erase' ? (
                      <Eraser className="w-3.5 h-3.5" />
                    ) : (
                      <span className={`w-2.5 h-2.5 rounded-full ${tool.dot}`} />
                    )}
                    <span>{tool.label}</span>
                    <kbd
                      className={`text-[10px] font-mono px-1 rounded ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tool.keyHint}
                    </kbd>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!kf1Src}
                aria-pressed={previewMotionLive}
                onClick={() => setPreviewMotionLive((v) => !v)}
                title="Preview painted water, grass, and canopy motion live at 60 FPS (Key P)"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap disabled:opacity-40 ${
                  previewMotionLive
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                    : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60'
                }`}
              >
                {previewMotionLive ? (
                  <Paintbrush className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>{previewMotionLive ? 'Back to Paint Mask' : 'Preview Motion Live'}</span>
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={undoDepth === 0}
                title="Undo last brushstroke (Ctrl+Z)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo{undoDepth > 0 ? ` (${undoDepth})` : ''}</span>
              </button>

              <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload PNG</span>
                <input
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadCustomMask(f);
                    e.target.value = '';
                  }}
                />
              </label>

              {referenceMaskSrc && (
                <button
                  type="button"
                  onClick={() => {
                    pushUndoSnapshot();
                    onUpdateMask({ maskDataUrl: referenceMaskSrc, moatVerified: true });
                    onNotify(`Restored verified ${project.title} RGB mask.`);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Ref</span>
                </button>
              )}
            </div>
          </div>

          {/* Interactive Display Canvas + Optional Inline 60 FPS Live Motion Preview */}
          <div className="relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-video select-none">
            <canvas
              ref={maskCanvasRef}
              width={MASK_WIDTH}
              height={MASK_HEIGHT}
              className="hidden"
            />
            <canvas
              ref={displayCanvasRef}
              width={960}
              height={540}
              data-testid="mask-painter-canvas"
              onPointerDown={(e) => {
                if (previewMotionLive) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                handlePointer(e, true);
              }}
              onPointerMove={(e) => {
                if (previewMotionLive) return;
                handlePointer(e, false);
              }}
              onPointerUp={() => {
                if (isDrawingRef.current) {
                  isDrawingRef.current = false;
                  commitMaskCanvas();
                }
              }}
              onPointerCancel={() => {
                if (isDrawingRef.current) {
                  isDrawingRef.current = false;
                  commitMaskCanvas();
                }
              }}
              className={`w-full h-full block cursor-crosshair touch-none ${
                previewMotionLive ? 'hidden' : ''
              }`}
            />

            {previewMotionLive && (
              <div
                data-testid="mask-live-motion-preview"
                className="relative w-full h-full bg-slate-950"
              >
                <canvas ref={liveGlCanvasRef} className="w-full h-full block" />
                <canvas
                  ref={liveFxCanvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-950/80 border border-emerald-500/40 text-[11px] font-mono text-emerald-300 pointer-events-none">
                  LIVE MOTION PREVIEW · Adjust Water / Grass / Canopy sliders on the right
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <Paintbrush className="w-3.5 h-3.5 text-slate-400" />
              <span>Mask 320×180 PNG</span>
              <span>·</span>
              <span className={overlapCount === 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 font-semibold'}>
                R/G Shoreline Overlap: {overlapCount} px
              </span>
              <span className="hidden sm:inline text-slate-400">
                · 1–3 channels · E erase · [ ] size · P live preview · Ctrl+Z stroke undo
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Eye className="w-3.5 h-3.5" />
              <label htmlFor="mask-opacity-slider">Mask Overlay</label>
              <input
                id="mask-opacity-slider"
                type="range"
                min={0.2}
                max={0.9}
                step={0.05}
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                disabled={previewMotionLive}
                className="w-24 hf-slider disabled:opacity-40"
              />
            </div>
          </div>
        </section>

        {/* Right Column: Live 2x Loupe Inspector + Moat/Shader Sliders */}
        <aside className="xl:col-span-4 space-y-4">
          {/* Live 2x Loupe Inspector */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Live 2x Shoreline Loupe
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                x:{Math.round(loupeCoords.nx * 100)}% y:{Math.round(loupeCoords.ny * 100)}%
              </span>
            </div>
            <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-[16/9]">
              <canvas
                ref={loupeCanvasRef}
                width={384}
                height={216}
                data-testid="mask-loupe-canvas"
                className="w-full h-full block"
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Hover over the water/grass shoreline to verify a crisp dark separation moat between Red water shimmer and Green grass tips.
            </p>
          </div>

          {/* Moat & Channel Tuning Controls */}
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
              Moat &amp; Motion Calibration
            </h2>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="brush-size-slider" className="text-slate-700 dark:text-slate-300">
                  Brush Radius
                </label>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {brushSize}px
                </span>
              </div>
              <input
                id="brush-size-slider"
                type="range"
                min={6}
                max={48}
                step={2}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="w-full hf-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="water-moat-slider" className="text-slate-700 dark:text-slate-300">
                  Auto-Erode Water Moat
                </label>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                  {project.mask.waterMoatPx}px
                </span>
              </div>
              <input
                id="water-moat-slider"
                type="range"
                min={0}
                max={12}
                step={1}
                value={project.mask.waterMoatPx}
                onChange={(e) => onUpdateMask({ waterMoatPx: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="mask-feather-slider" className="text-slate-700 dark:text-slate-300">
                  Gaussian Edge Feather
                </label>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {project.mask.featherPx}px
                </span>
              </div>
              <input
                id="mask-feather-slider"
                type="range"
                min={0}
                max={8}
                step={1}
                value={project.mask.featherPx}
                onChange={(e) => onUpdateMask({ featherPx: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>

            <button
              type="button"
              onClick={handleApplyMoatRefinement}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Apply {project.mask.waterMoatPx}px Moat &amp; Root Taper</span>
            </button>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              {(
                [
                  ['waterIntensity', 'Water Shimmer [R]', project.mask.waterIntensity],
                  ['grassIntensity', 'Grass Wind Sway [G]', project.mask.grassIntensity],
                  ['canopyIntensity', 'Canopy Breeze [B]', project.mask.canopyIntensity],
                ] as const
              ).map(([key, label, value]) => (
                <div key={key}>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor={`amp-${key}`} className="text-slate-600 dark:text-slate-300">
                      {label}
                    </label>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                      {Math.round(value * 100)}%
                    </span>
                  </div>
                  <input
                    id={`amp-${key}`}
                    type="range"
                    min={0}
                    max={1.8}
                    step={0.1}
                    value={value}
                    onChange={(e) => onUpdateMask({ [key]: Number(e.target.value) })}
                    className="w-full hf-slider"
                  />
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
      )}
    </div>
  );
}
