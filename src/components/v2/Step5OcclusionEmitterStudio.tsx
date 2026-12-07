import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  Monitor,
  MousePointerClick,
  Paintbrush,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Zap,
} from 'lucide-react';
import type {
  AspectKeyframeSet,
  LivingProject,
  NativeAspectKey,
} from '../../types/livingHyperframe';
import {
  createDefaultRadiiByStage,
  ensureDualAspectSets,
} from '../../utils/livingCatalog';
import {
  applyOcclusionMaskToCanvas,
  normalizeOcclusionPolygon,
} from '../../utils/livingMaskEngine';

interface Step5OcclusionEmitterStudioProps {
  project: LivingProject;
  mode: 'occlusion' | 'emitter';
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onNotify: (msg: string) => void;
}

const STARTER_POLY_16X9: Array<[number, number]> = [
  [0.64, 1.0],
  [0.67, 0.72],
  [0.72, 0.56],
  [0.74, 0.34],
  [0.8, 0.25],
  [0.87, 0.27],
  [0.91, 0.42],
  [0.96, 0.62],
  [1.0, 1.0],
];

const STARTER_POLY_9X16: Array<[number, number]> = [
  [0.24, 1.0],
  [0.28, 0.78],
  [0.37, 0.64],
  [0.42, 0.49],
  [0.5, 0.44],
  [0.58, 0.49],
  [0.64, 0.64],
  [0.73, 0.78],
  [0.78, 1.0],
];

export function Step5OcclusionEmitterStudio({
  project,
  mode,
  onUpdateProject,
  onNotify,
}: Step5OcclusionEmitterStudioProps) {
  const dualSets = useMemo(() => ensureDualAspectSets(project), [project]);
  const [editAspect, setEditAspect] = useState<NativeAspectKey>('16:9');
  const [occlusionTool, setOcclusionTool] = useState<'polygon' | 'brush'>('polygon');
  const [brushRadius, setBrushRadius] = useState<number>(18);
  const [previewVfxBehind, setPreviewVfxBehind] = useState<boolean>(true);
  const [emitterClickMode, setEmitterClickMode] = useState<'center' | 'strike-node'>('center');
  const [draggingVertexIdx, setDraggingVertexIdx] = useState<number | null>(null);

  useEffect(() => {
    setEditAspect('16:9');
  }, [project.id]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenFxRef = useRef<HTMLCanvasElement | null>(null);
  const brushCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const isBrushingRef = useRef<boolean>(false);

  const count16 = dualSets['16:9'].stages.filter((s) => Boolean(s.imageSrc)).length;
  const count9 = dualSets['9:16'].stages.filter((s) => Boolean(s.imageSrc)).length;

  const currentSet = dualSets[editAspect];
  const plateSrc =
    currentSet.stages[currentSet.stages.length - 1]?.imageSrc ||
    currentSet.stages[0]?.imageSrc ||
    dualSets['16:9'].stages[0]?.imageSrc ||
    '';

  const canvasDims =
    editAspect === '9:16' ? { w: 360, h: 640 } : { w: 720, h: 405 };

  const commitSetPatch = useCallback(
    (patch: Partial<AspectKeyframeSet>) => {
      const sets = ensureDualAspectSets(project);
      const nextSet: AspectKeyframeSet = {
        ...sets[editAspect],
        ...patch,
      };
      onUpdateProject({
        aspectSets: {
          ...sets,
          [editAspect]: nextSet,
        },
      });
    },
    [editAspect, onUpdateProject, project]
  );

  // Sync brush canvas when aspect set changes
  const redrawRef = useRef<() => void>(() => {});
  useEffect(() => {
    let cancelled = false;
    const brushCanvas = brushCanvasRef.current;
    if (!brushCanvas) return;
    brushCanvas.width = canvasDims.w;
    brushCanvas.height = canvasDims.h;
    const bCtx = brushCanvas.getContext('2d');
    if (!bCtx) return;
    bCtx.clearRect(0, 0, canvasDims.w, canvasDims.h);
    if (currentSet.occlusionBrushDataUrl) {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        bCtx.clearRect(0, 0, canvasDims.w, canvasDims.h);
        bCtx.drawImage(img, 0, 0, canvasDims.w, canvasDims.h);
        redrawRef.current();
      };
      img.src = currentSet.occlusionBrushDataUrl;
    } else {
      redrawRef.current();
    }
    return () => {
      cancelled = true;
    };
  }, [canvasDims.h, canvasDims.w, currentSet.occlusionBrushDataUrl, editAspect]);

  // Draw live interactive canvas
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Background Keyframe Plate
    if (bgImgRef.current) {
      ctx.drawImage(bgImgRef.current, 0, 0, w, h);
    } else {
      const bgGrad = ctx.createRadialGradient(
        currentSet.emitter.x * w,
        currentSet.emitter.y * h,
        12,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.75
      );
      bgGrad.addColorStop(0, '#132245');
      bgGrad.addColorStop(0.55, '#0b1224');
      bgGrad.addColorStop(1, '#050812');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Test 2.5D VFX behind Foreground Occlusion Mask (destination-out + blur(2.5px) + ZERO visible outline!)
    if (mode === 'occlusion' && previewVfxBehind) {
      if (!offscreenFxRef.current) {
        offscreenFxRef.current = document.createElement('canvas');
      }
      const fxC = offscreenFxRef.current;
      if (fxC.width !== w || fxC.height !== h) {
        fxC.width = w;
        fxC.height = h;
      }
      const fxCtx = fxC.getContext('2d');
      if (fxCtx) {
        fxCtx.clearRect(0, 0, w, h);
        const cx = currentSet.emitter.x * w;
        const cy = currentSet.emitter.y * h;
        const maxR = Math.min(w, h) * (currentSet.emitter.radiiByStage[currentSet.emitter.radiiByStage.length - 1] ?? 0.34);

        // Glowing test portal + plasma beams passing behind subject
        const glow = fxCtx.createRadialGradient(cx, cy, maxR * 0.1, cx, cy, maxR * 1.45);
        glow.addColorStop(0, 'rgba(122, 240, 255, 0.85)');
        glow.addColorStop(0.45, 'rgba(34, 211, 238, 0.42)');
        glow.addColorStop(0.8, 'rgba(168, 85, 247, 0.18)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        fxCtx.fillStyle = glow;
        fxCtx.fillRect(0, 0, w, h);

        fxCtx.strokeStyle = 'rgba(122, 240, 255, 0.9)';
        fxCtx.lineWidth = 2.5;
        fxCtx.beginPath();
        fxCtx.arc(cx, cy, maxR, 0, Math.PI * 2);
        fxCtx.stroke();

        // Diagonal test lightning ray sweeping across the subject silhouette
        fxCtx.strokeStyle = 'rgba(224, 242, 254, 0.92)';
        fxCtx.lineWidth = 2;
        fxCtx.beginPath();
        fxCtx.moveTo(cx - maxR * 1.1, cy - maxR * 0.3);
        fxCtx.lineTo(cx, cy);
        fxCtx.lineTo(w * 0.94, h * 0.45);
        fxCtx.stroke();

        // Punch out foreground subject silhouette cleanly (destination-out + blur feather + ZERO outline stroke)
        applyOcclusionMaskToCanvas(
          fxCtx,
          w,
          h,
          currentSet.occlusionPolygon,
          currentSet.occlusionFeatherPx ?? 2.5,
          brushCanvasRef.current
        );

        ctx.drawImage(fxC, 0, 0);
      }
    }

    // 3. Editor Handles Overlay (editor UI only — never exported in runtime!)
    if (mode === 'occlusion') {
      const poly = currentSet.occlusionPolygon;
      if (poly.length > 0) {
        ctx.save();
        ctx.beginPath();
        poly.forEach(([nx, ny], idx) => {
          const px = nx * w;
          const py = ny * h;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        if (poly.length >= 3) {
          ctx.closePath();
          ctx.fillStyle = previewVfxBehind
            ? 'rgba(56, 189, 248, 0.08)'
            : 'rgba(56, 189, 248, 0.24)';
          ctx.fill();
        }
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.setLineDash([]);

        poly.forEach(([nx, ny], idx) => {
          ctx.beginPath();
          ctx.arc(nx * w, ny * h, 5, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 ? '#22d3ee' : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });
        ctx.restore();
      }
    } else {
      // Spatial Emitter & Per-Stage Concentric Collision Rings + Strike Nodes
      const cx = currentSet.emitter.x * w;
      const cy = currentSet.emitter.y * h;
      const minDim = Math.min(w, h);
      const colors = ['#64748b', '#22d3ee', '#38bdf8', '#c084fc', '#f472b6', '#fbbf24'];

      currentSet.emitter.radiiByStage.forEach((rNorm, idx) => {
        const radius = rNorm * minDim;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = colors[idx % colors.length];
        ctx.lineWidth = idx === currentSet.emitter.radiiByStage.length - 1 ? 2.2 : 1.4;
        ctx.setLineDash(idx === 0 ? [4, 4] : []);
        ctx.stroke();
        ctx.fillStyle = colors[idx % colors.length];
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(
          `KF${idx + 1} (${Math.round(rNorm * 100)}%)`,
          cx + radius * 0.72 + 4,
          cy - radius * 0.72
        );
        ctx.restore();
      });

      // Emitter center reticle
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy);
      ctx.lineTo(cx + 12, cy);
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx, cy + 12);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();

      // Outer discharge strike nodes
      currentSet.strikeNodes.forEach((node, idx) => {
        const nx = node.x * w;
        const ny = node.y * h;
        ctx.save();
        ctx.strokeStyle = 'rgba(122, 240, 255, 0.45)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(nx, ny, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#f59e0b';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px ui-monospace, monospace';
        ctx.fillText(`S${idx + 1}`, nx + 10, ny + 3);
        ctx.restore();
      });
    }
  }, [currentSet, mode, previewVfxBehind]);

  useEffect(() => {
    if (!plateSrc) {
      bgImgRef.current = null;
      redraw();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      bgImgRef.current = img;
      redraw();
    };
    img.src = plateSrc;
  }, [plateSrc, redraw]);

  useEffect(() => {
    redrawRef.current = redraw;
    redraw();
  }, [redraw]);

  const getNormPos = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return [nx, ny];
  };

  const paintOcclusionBrush = (nx: number, ny: number) => {
    const bCanvas = brushCanvasRef.current;
    if (!bCanvas) return;
    const bCtx = bCanvas.getContext('2d');
    if (!bCtx) return;
    bCtx.save();
    bCtx.fillStyle = '#000000';
    bCtx.beginPath();
    bCtx.arc(nx * bCanvas.width, ny * bCanvas.height, brushRadius, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
    redraw();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [nx, ny] = getNormPos(e);

    if (mode === 'occlusion') {
      if (occlusionTool === 'brush') {
        isBrushingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        paintOcclusionBrush(nx, ny);
        return;
      }

      // Polygon vertex hit test for dragging existing handle
      const hitIdx = currentSet.occlusionPolygon.findIndex(([vx, vy]) => {
        const dx = (vx - nx) * canvasDims.w;
        const dy = (vy - ny) * canvasDims.h;
        return Math.hypot(dx, dy) <= 11;
      });
      if (hitIdx >= 0) {
        setDraggingVertexIdx(hitIdx);
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }

      // Add new polygon vertex
      const nextPoly = normalizeOcclusionPolygon([...currentSet.occlusionPolygon, [nx, ny]]);
      commitSetPatch({ occlusionPolygon: nextPoly });
      return;
    }

    // Spatial Emitter Mode
    if (emitterClickMode === 'center') {
      commitSetPatch({
        emitter: {
          ...currentSet.emitter,
          x: Number(nx.toFixed(3)),
          y: Number(ny.toFixed(3)),
        },
      });
      onNotify(`Placed ${editAspect} emitter center at (${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%).`);
    } else {
      // Remove strike node if clicking near an existing one; otherwise add new node
      const existingIdx = currentSet.strikeNodes.findIndex((n) => {
        const dx = (n.x - nx) * canvasDims.w;
        const dy = (n.y - ny) * canvasDims.h;
        return Math.hypot(dx, dy) <= 13;
      });
      if (existingIdx >= 0) {
        const nextNodes = currentSet.strikeNodes.filter((_, i) => i !== existingIdx);
        commitSetPatch({ strikeNodes: nextNodes });
      } else {
        const nextNodes = [
          ...currentSet.strikeNodes,
          { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) },
        ];
        commitSetPatch({ strikeNodes: nextNodes });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [nx, ny] = getNormPos(e);
    if (mode === 'occlusion' && occlusionTool === 'brush' && isBrushingRef.current) {
      paintOcclusionBrush(nx, ny);
      return;
    }
    if (draggingVertexIdx !== null) {
      const nextPoly = currentSet.occlusionPolygon.map((pt, idx) =>
        idx === draggingVertexIdx ? ([nx, ny] as [number, number]) : pt
      );
      commitSetPatch({ occlusionPolygon: normalizeOcclusionPolygon(nextPoly) });
    }
  };

  const handlePointerUp = () => {
    if (isBrushingRef.current) {
      isBrushingRef.current = false;
      const bCanvas = brushCanvasRef.current;
      if (bCanvas) {
        commitSetPatch({ occlusionBrushDataUrl: bCanvas.toDataURL('image/png') });
      }
    }
    if (draggingVertexIdx !== null) {
      setDraggingVertexIdx(null);
    }
  };

  const handleResetEmitterRadii = () => {
    commitSetPatch({
      emitter: {
        ...currentSet.emitter,
        radiiByStage: createDefaultRadiiByStage(project.stages.length, editAspect),
      },
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Hidden occlusion brush working canvas */}
      <canvas ref={brushCanvasRef} width={canvasDims.w} height={canvasDims.h} className="hidden" />

      {/* Main Interactive Stage Canvas */}
      <section className="xl:col-span-8 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setEditAspect('16:9')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                editAspect === '16:9'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>16:9 Set ({count16}/{dualSets['16:9'].stages.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setEditAspect('9:16')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold ${
                editAspect === '9:16'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>9:16 Set ({count9}/{dualSets['9:16'].stages.length})</span>
            </button>
          </div>

          {mode === 'occlusion' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOcclusionTool('polygon')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  occlusionTool === 'polygon'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                <span>Polygon ({currentSet.occlusionPolygon.length} pts)</span>
              </button>
              <button
                type="button"
                onClick={() => setOcclusionTool('brush')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  occlusionTool === 'brush'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Paintbrush className="w-3.5 h-3.5" />
                <span>Soft Brush</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewVfxBehind((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  previewVfxBehind
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Test 2.5D VFX</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEmitterClickMode('center')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  emitterClickMode === 'center'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Click: Move Emitter Center</span>
              </button>
              <button
                type="button"
                onClick={() => setEmitterClickMode('strike-node')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  emitterClickMode === 'strike-node'
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Click: Add / Remove Strike Node ({currentSet.strikeNodes.length})</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex justify-center bg-slate-950 rounded-xl p-2 border border-slate-800">
          <canvas
            ref={canvasRef}
            width={canvasDims.w}
            height={canvasDims.h}
            data-testid={mode === 'occlusion' ? 'occlusion-mask-canvas' : 'spatial-emitter-canvas'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`rounded-lg cursor-crosshair touch-none ${
              editAspect === '9:16' ? 'max-h-[540px] w-auto' : 'w-full h-auto'
            }`}
          />
        </div>

        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {mode === 'occlusion'
            ? '2.5D Depth Rule: VFX render on an offscreen fxCanvas and punch out the foreground silhouette via destination-out + blur feather with ZERO visible outline stroke.'
            : `Emitter (${Math.round(currentSet.emitter.x * 100)}%, ${Math.round(currentSet.emitter.y * 100)}%) · Click canvas to reposition portal origin or place outer plasma strike nodes.`}
        </p>
      </section>

      {/* Right Control Panel */}
      <aside className="xl:col-span-4 space-y-4">
        {mode === 'occlusion' ? (
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Foreground Subject Occlusion ({editAspect})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Trace your character, silhouette, or foreground hero product so sprites, plasma bolts, and lens flares pass cleanly behind them.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="occlusion-feather-slider" className="text-slate-700 dark:text-slate-300 font-medium">
                  Edge Feather Blur (Zero Outline)
                </label>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {(currentSet.occlusionFeatherPx ?? 2.5).toFixed(1)}px
                </span>
              </div>
              <input
                id="occlusion-feather-slider"
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={currentSet.occlusionFeatherPx ?? 2.5}
                onChange={(e) => commitSetPatch({ occlusionFeatherPx: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>

            {occlusionTool === 'brush' && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="occlusion-brush-size" className="text-slate-700 dark:text-slate-300 font-medium">
                    Brush Size
                  </label>
                  <span className="font-mono tabular-nums">{brushRadius}px</span>
                </div>
                <input
                  id="occlusion-brush-size"
                  type="range"
                  min={6}
                  max={48}
                  step={2}
                  value={brushRadius}
                  onChange={(e) => setBrushRadius(Number(e.target.value))}
                  className="w-full hf-slider"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (currentSet.occlusionPolygon.length === 0) return;
                  commitSetPatch({
                    occlusionPolygon: currentSet.occlusionPolygon.slice(0, -1),
                  });
                }}
                disabled={currentSet.occlusionPolygon.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo Point</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  commitSetPatch({
                    occlusionPolygon: [],
                    occlusionBrushDataUrl: null,
                  });
                  onNotify(`Cleared ${editAspect} occlusion mask.`);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Mask</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                commitSetPatch({
                  occlusionPolygon:
                    editAspect === '9:16' ? STARTER_POLY_9X16 : STARTER_POLY_16X9,
                  occlusionFeatherPx: 2.5,
                });
                onNotify(`Loaded starter half-body foreground silhouette for ${editAspect}.`);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load Starter Half-Body Silhouette</span>
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Per-Stage Collision Rings ({editAspect})
              </h2>
              <button
                type="button"
                onClick={handleResetEmitterRadii}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="space-y-3">
              {project.stages.map((st, idx) => {
                const rVal = currentSet.emitter.radiiByStage[idx] ?? 0.2;
                return (
                  <div key={`${st.stageId}-${idx}`}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <label
                        htmlFor={`ring-radius-${idx}`}
                        className="text-slate-700 dark:text-slate-300 font-medium"
                      >
                        KF{idx + 1} · {st.label} Ring Radius
                      </label>
                      <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        {Math.round(rVal * 100)}%
                      </span>
                    </div>
                    <input
                      id={`ring-radius-${idx}`}
                      type="range"
                      min={0.04}
                      max={0.48}
                      step={0.01}
                      value={rVal}
                      onChange={(e) => {
                        const fallback = createDefaultRadiiByStage(project.stages.length, editAspect);
                        const nextRadii = project.stages.map(
                          (_, rIdx) => currentSet.emitter.radiiByStage[rIdx] ?? fallback[rIdx] ?? 0.2
                        );
                        nextRadii[idx] = Number(e.target.value);
                        commitSetPatch({
                          emitter: {
                            ...currentSet.emitter,
                            radiiByStage: nextRadii,
                          },
                        });
                      }}
                      className="w-full hf-slider"
                    />
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="object-pos-x" className="text-slate-700 dark:text-slate-300 font-medium">
                  Responsive Crop Anchor (object-position X)
                </label>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {Math.round((currentSet.objectPositionX ?? 0.5) * 100)}%
                </span>
              </div>
              <input
                id="object-pos-x"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={currentSet.objectPositionX ?? 0.5}
                onChange={(e) =>
                  commitSetPatch({ objectPositionX: Number(e.target.value) })
                }
                className="w-full hf-slider"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Use 100% right-anchor for right-edge half-body subjects on 16:9 so edges stay pinned flush.
              </p>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
