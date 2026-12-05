import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  FileJson,
  Film,
  FolderOpen,
  Layers,
  Loader2,
  MapPin,
  Monitor,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CameraPresetId,
  ColorGradePresetId,
  ColorGradeSettings,
  MediaItem,
  SafeZoneOverlay,
  ScrimStyle,
  ViewportPreset,
} from '../types/hyperframe';
import {
  evaluateCompositionAt,
  getCompositionTotalDuration,
  getSceneRanges,
  projectHotspotToViewport,
  quantizeTime,
  viewportPointToHotspot,
  type HotspotActionType,
  type HyperframeComposition,
  type SceneHotspot,
  type StoryScene,
} from '../utils/compositionEngine';
import {
  buildScrimCss,
  CAMERA_PRESETS,
  calculateScrollBackdropState,
  getCameraPresetPatch,
  sanitizeSlug,
} from '../utils/hyperframeMath';
import {
  COLOR_GRADE_PRESETS,
  drawCanvas2DTransition,
  getColorGradePreset,
  resolveColorGrade,
  SHADER_TRANSITIONS,
  WebGLTransitionRenderer,
} from '../utils/shaderTransitions';
import { estimateScrimContrastRatio } from '../utils/qaGate';

interface StoryDirectorViewProps {
  items: MediaItem[];
  composition: HyperframeComposition;
  onUpdateComposition: (next: HyperframeComposition) => void;
  onSaveProjectJson: () => void;
  onImportProjectJson: (rawJson: string) => void;
  onExportStoryHtml: () => void;
  onRenderStoryVideo: (aspect: '16:9' | '9:16') => void;
  onCancelVideoRender?: () => void;
  isExporting?: boolean;
  isRenderingVideo?: boolean;
  videoRenderProgress?: { rendered: number; total: number } | null;
}

type InspectorTab = 'scene' | 'look' | 'pins' | 'shader';

interface InspectorFocus {
  tab: InspectorTab;
  sceneId: string;
}

declare global {
  interface Window {
    __hf?: {
      duration: number;
      fps: number;
      seek: (timeSec: number) => {
        quantizedTimeSec: number;
        sceneIndex: number;
        transitionActive: boolean;
        transitionProgress: number;
      } | null;
      getVariables: () => Record<string, string | number | boolean>;
    };
  }
}

function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export function StoryDirectorView({
  items,
  composition,
  onUpdateComposition,
  onSaveProjectJson,
  onImportProjectJson,
  onExportStoryHtml,
  onRenderStoryVideo,
  onCancelVideoRender,
  isExporting = false,
  isRenderingVideo = false,
  videoRenderProgress = null,
}: StoryDirectorViewProps) {
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [viewport, setViewport] = useState<ViewportPreset>('desktop');
  const [safeZone, setSafeZone] = useState<SafeZoneOverlay>('none');
  const [rendererEngine, setRendererEngine] = useState<'WebGL2' | 'Canvas2D'>('WebGL2');
  const [inspectorFocus, setInspectorFocus] = useState<InspectorFocus>(() => ({
    tab: 'scene',
    sceneId: composition.scenes[0]?.id ?? '',
  }));
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [openHotspotCardId, setOpenHotspotCardId] = useState<string | null>(null);
  const [isPlacingPin, setIsPlacingPin] = useState(false);
  const [imageCacheVersion, setImageCacheVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const storyboardStripRef = useRef<HTMLDivElement | null>(null);
  const glRendererRef = useRef<WebGLTransitionRenderer | null>(null);
  const imageMapRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const compositionRef = useRef(composition);
  compositionRef.current = composition;

  const totalDuration = useMemo(() => getCompositionTotalDuration(composition), [composition]);
  const sceneRanges = useMemo(() => getSceneRanges(composition), [composition]);

  // Keep inspector selection and playhead valid when scenes change
  useEffect(() => {
    const exists = composition.scenes.some((s) => s.id === inspectorFocus.sceneId);
    if (!exists && composition.scenes[0]) {
      setInspectorFocus({ tab: 'scene', sceneId: composition.scenes[0].id });
    }
  }, [composition.scenes, inspectorFocus.sceneId]);

  useEffect(() => {
    if (currentTimeSec > totalDuration) {
      setCurrentTimeSec(Math.max(0, totalDuration));
    }
  }, [currentTimeSec, totalDuration]);

  // Escape key exits pin placement mode cleanly
  useEffect(() => {
    if (!isPlacingPin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPlacingPin(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlacingPin]);

  // Preload all media item poster/optimized textures into memory for zero-jank shader transitions
  useEffect(() => {
    let cancelled = false;
    for (const item of items) {
      const src = item.result?.inlineDataUrl || item.result?.posterUrl || item.posterUrl;
      if (!src) continue;
      const existing = imageMapRef.current.get(item.id);
      if (existing && existing.src === src && existing.complete && existing.naturalWidth > 0) {
        continue;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!cancelled) {
          imageMapRef.current.set(item.id, img);
          setImageCacheVersion((v) => v + 1);
        }
      };
      img.src = src;
      imageMapRef.current.set(item.id, img);
      if (img.complete && img.naturalWidth > 0) {
        setImageCacheVersion((v) => v + 1);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [items]);

  // Initialize WebGL2 renderer once on mount (with automatic Canvas 2D fallback)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const glRenderer = new WebGLTransitionRenderer(canvas);
    if (glRenderer.isReady()) {
      glRendererRef.current = glRenderer;
      setRendererEngine('WebGL2');
    } else {
      glRendererRef.current = null;
      setRendererEngine('Canvas2D');
    }
    return () => {
      glRenderer.dispose();
      glRendererRef.current = null;
    };
  }, []);

  const evaluated = useMemo(
    () => evaluateCompositionAt(composition, currentTimeSec),
    [composition, currentTimeSec]
  );

  const activeScene = evaluated?.scene ?? composition.scenes[0];

  const activeCamState = useMemo(() => {
    if (!activeScene) {
      return {
        scale: 1,
        translateXPercent: 0,
        translateYPercent: 0,
        rotateDeg: 0,
      };
    }
    const cam = calculateScrollBackdropState(
      evaluated?.sceneLocalProgress ?? 0,
      getCameraPresetPatch(activeScene.cameraPreset),
      'scroll-scrub',
      activeScene.durationSec
    );
    return {
      scale: cam.scale,
      translateXPercent: cam.translateXPercent,
      translateYPercent: cam.translateYPercent,
      rotateDeg: cam.rotateDeg,
    };
  }, [activeScene, evaluated?.sceneLocalProgress]);

  const stageAspect = viewport === 'mobile' ? 9 / 14 : 16 / 9;

  const getTextureForScene = useCallback(
    (scene: StoryScene): HTMLImageElement | null => {
      const item = items.find((i) => i.id === scene.mediaItemId) ?? items[0];
      if (!item) return null;
      const img = imageMapRef.current.get(item.id);
      if (img && img.complete && img.naturalWidth > 0) return img;
      return null;
    },
    [items]
  );

  // On-demand deterministic frame draw (no idle GPU burn when paused)
  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      const frame = evaluateCompositionAt(compositionRef.current, timeSec);
      if (!canvas || !frame) return frame;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.clientWidth || 720;
      const cssH = canvas.clientHeight || 405;
      const targetW = Math.max(2, Math.round(cssW * dpr));
      const targetH = Math.max(2, Math.round(cssH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const imgA = getTextureForScene(frame.scene);
      const imgB = getTextureForScene(frame.nextScene) ?? imgA;
      if (!imgA || !imgB) return frame;

      const mediaA = items.find((i) => i.id === frame.scene.mediaItemId) ?? items[0];
      const mediaB = items.find((i) => i.id === frame.nextScene.mediaItemId) ?? mediaA;

      const camStateA = calculateScrollBackdropState(
        frame.sceneLocalProgress,
        getCameraPresetPatch(frame.scene.cameraPreset),
        'scroll-scrub',
        frame.scene.durationSec
      );
      const camStateB = calculateScrollBackdropState(
        frame.nextSceneLocalProgress,
        getCameraPresetPatch(frame.nextScene.cameraPreset),
        'scroll-scrub',
        frame.nextScene.durationSec
      );

      const camA = {
        scale: camStateA.scale,
        translateXPercent: camStateA.translateXPercent,
        translateYPercent: camStateA.translateYPercent,
        rotateDeg: camStateA.rotateDeg,
        focalX: mediaA?.settings.focalX ?? 50,
        focalY: mediaA?.settings.focalY ?? 50,
      };
      const camB = {
        scale: camStateB.scale,
        translateXPercent: camStateB.translateXPercent,
        translateYPercent: camStateB.translateYPercent,
        rotateDeg: camStateB.rotateDeg,
        focalX: mediaB?.settings.focalX ?? 50,
        focalY: mediaB?.settings.focalY ?? 50,
      };

      const renderParams = {
        sourceA: imgA,
        sizeA: [imgA.naturalWidth, imgA.naturalHeight] as [number, number],
        camA,
        gradeA: resolveColorGrade(frame.scene.colorGrade),
        sourceB: imgB,
        sizeB: [imgB.naturalWidth, imgB.naturalHeight] as [number, number],
        camB,
        gradeB: resolveColorGrade(frame.nextScene.colorGrade),
        transition: frame.transitionType,
        progress: frame.transitionActive ? frame.transitionProgress : 0,
        timeSec: frame.quantizedTimeSec,
        width: targetW,
        height: targetH,
      };

      if (glRendererRef.current && glRendererRef.current.isReady()) {
        glRendererRef.current.render(renderParams);
      } else {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawCanvas2DTransition(ctx, targetW, targetH, renderParams);
        }
      }
      return frame;
    },
    [getTextureForScene, items]
  );

  // Trigger on-demand render whenever time, composition, textures, or viewport changes
  useEffect(() => {
    drawFrameAt(currentTimeSec);
  }, [drawFrameAt, currentTimeSec, composition, viewport, imageCacheVersion]);

  // Expose live deterministic window.__hf protocol for headless automation & inspection
  useEffect(() => {
    window.__hf = {
      duration: totalDuration,
      fps: composition.fps,
      seek: (timeSec: number) => {
        setIsPlaying(false);
        const clamped = Math.max(0, Math.min(totalDuration, Number(timeSec) || 0));
        const q = quantizeTime(clamped, compositionRef.current.fps);
        setCurrentTimeSec(q);
        const frame = drawFrameAt(q);
        if (!frame) return null;
        return {
          quantizedTimeSec: frame.quantizedTimeSec,
          sceneIndex: frame.sceneIndex,
          transitionActive: frame.transitionActive,
          transitionProgress: frame.transitionProgress,
        };
      },
      getVariables: () => ({ ...compositionRef.current.variables }),
    };
    return () => {
      delete window.__hf;
    };
  }, [totalDuration, composition.fps, drawFrameAt]);

  // Real-time playback loop ONLY when actively playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
      last = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dtSec;
        return next >= totalDuration ? 0 : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration]);

  const handleStepFrame = (deltaFrames: number) => {
    setIsPlaying(false);
    const stepSec = deltaFrames / composition.fps;
    setCurrentTimeSec((prev) =>
      quantizeTime(Math.max(0, Math.min(totalDuration, prev + stepSec)), composition.fps)
    );
  };

  const updateScene = (sceneId: string, patch: Partial<StoryScene>) => {
    onUpdateComposition({
      ...composition,
      scenes: composition.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
    });
  };

  const updateSceneGrade = (sceneId: string, patch: Partial<ColorGradeSettings>) => {
    const target = composition.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    const nextGrade = resolveColorGrade({ ...target.colorGrade, ...patch });
    updateScene(sceneId, { colorGrade: nextGrade });
  };

  const applyGradePreset = (sceneId: string, presetId: ColorGradePresetId) => {
    updateScene(sceneId, { colorGrade: getColorGradePreset(presetId) });
  };

  const applyGradeToAllScenes = (grade: ColorGradeSettings) => {
    onUpdateComposition({
      ...composition,
      scenes: composition.scenes.map((s) => ({
        ...s,
        colorGrade: { ...grade },
      })),
    });
  };

  const addHotspotToScene = (sceneId: string, x: number, y: number) => {
    const target = composition.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    const num = (target.hotspots?.length ?? 0) + 1;
    const newHotspot: SceneHotspot = {
      id: `hs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      x,
      y,
      label: `Spatial Pin ${num}`,
      detail: 'Camera-tracked interactive callout anchored to this point in the frame.',
      actionType: 'card',
    };
    updateScene(sceneId, { hotspots: [...(target.hotspots || []), newHotspot] });
    setSelectedHotspotId(newHotspot.id);
    setOpenHotspotCardId(newHotspot.id);
    setInspectorFocus({ tab: 'pins', sceneId });
  };

  const updateHotspot = (
    sceneId: string,
    hotspotId: string,
    patch: Partial<SceneHotspot>
  ) => {
    const target = composition.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    updateScene(sceneId, {
      hotspots: (target.hotspots || []).map((h) =>
        h.id === hotspotId ? { ...h, ...patch } : h
      ),
    });
  };

  const removeHotspot = (sceneId: string, hotspotId: string) => {
    const target = composition.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    const next = (target.hotspots || []).filter((h) => h.id !== hotspotId);
    updateScene(sceneId, { hotspots: next });
    if (selectedHotspotId === hotspotId) setSelectedHotspotId(next[0]?.id ?? null);
    if (openHotspotCardId === hotspotId) setOpenHotspotCardId(null);
  };

  const moveScene = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= composition.scenes.length) return;
    const nextScenes = [...composition.scenes];
    const [moved] = nextScenes.splice(index, 1);
    nextScenes.splice(target, 0, moved);
    onUpdateComposition({ ...composition, scenes: nextScenes });
  };

  const duplicateScene = (scene: StoryScene, index: number) => {
    const copy: StoryScene = {
      ...scene,
      id: `scene-${Date.now().toString(36)}`,
      kicker: `${String(composition.scenes.length + 1).padStart(2, '0')} · Scene Copy`,
      colorGrade: { ...resolveColorGrade(scene.colorGrade) },
      hotspots: (scene.hotspots || []).map((h, i) => ({
        ...h,
        id: `hs-copy-${Date.now().toString(36)}-${i}`,
      })),
    };
    const nextScenes = [...composition.scenes];
    nextScenes.splice(index + 1, 0, copy);
    const dupStartSec = nextScenes
      .slice(0, index + 1)
      .reduce((acc, s) => acc + s.durationSec, 0);
    onUpdateComposition({ ...composition, scenes: nextScenes });
    setIsPlaying(false);
    setOpenHotspotCardId(null);
    setCurrentTimeSec(quantizeTime(dupStartSec + 0.1, composition.fps));
    setInspectorFocus({ tab: 'scene', sceneId: copy.id });
  };

  const removeScene = (sceneId: string) => {
    if (composition.scenes.length <= 1) return;
    const nextScenes = composition.scenes
      .filter((s) => s.id !== sceneId)
      .map((s) => ({
        ...s,
        hotspots: (s.hotspots || []).map((h) => {
          if (h.actionType === 'jump-scene' && h.targetSceneId === sceneId) {
            return { ...h, actionType: 'card' as const, targetSceneId: undefined };
          }
          return h;
        }),
      }));
    onUpdateComposition({ ...composition, scenes: nextScenes });
    if (inspectorFocus.sceneId === sceneId && nextScenes[0]) {
      setInspectorFocus({ tab: 'scene', sceneId: nextScenes[0].id });
    }
  };

  const addSceneFromAsset = (assetId: string) => {
    const asset = items.find((i) => i.id === assetId) ?? items[0];
    if (!asset) return;
    const idx = composition.scenes.length + 1;
    const newScene: StoryScene = {
      id: `scene-${idx}-${sanitizeSlug(asset.name)}-${Date.now().toString(36)}`,
      mediaItemId: asset.id,
      kicker: `${String(idx).padStart(2, '0')} · New Chapter`,
      headline: asset.altText || asset.name,
      body: 'Tune camera motion, cinema grade, spatial hotspots, and WebGL2 shaders in the right inspector.',
      durationSec: 4,
      cameraPreset: 'dolly-zoom',
      scrimStyle: 'dark-wash',
      scrimOpacity: 48,
      transitionOut: 'cross-dissolve',
      transitionDurationSec: 1.0,
      colorGrade: getColorGradePreset('cobalt-cinema'),
      hotspots: [],
    };
    const newStartSec = quantizeTime(totalDuration + 0.1, composition.fps);
    onUpdateComposition({
      ...composition,
      scenes: [...composition.scenes, newScene],
    });
    setIsPlaying(false);
    setOpenHotspotCardId(null);
    setCurrentTimeSec(newStartSec);
    setInspectorFocus({ tab: 'scene', sceneId: newScene.id });
    requestAnimationFrame(() => {
      const strip = storyboardStripRef.current;
      if (strip) {
        strip.scrollTo({ left: strip.scrollWidth, behavior: 'smooth' });
      }
    });
  };

  const jumpToScene = (sceneId: string, nextTab: InspectorTab = 'scene') => {
    const range = sceneRanges.find((r) => r.sceneId === sceneId);
    if (range) {
      setIsPlaying(false);
      setCurrentTimeSec(range.startSec + 0.1);
    }
    setOpenHotspotCardId(null);
    setInspectorFocus({ tab: nextTab, sceneId });
  };

  const jumpToTransition = (sceneId: string) => {
    const range = sceneRanges.find((r) => r.sceneId === sceneId);
    const scene = composition.scenes.find((s) => s.id === sceneId);
    if (range && scene) {
      setIsPlaying(false);
      const transDur = Math.min(range.durationSec * 0.45, scene.transitionDurationSec || 1.0);
      setCurrentTimeSec(quantizeTime(range.endSec - transDur * 0.5, composition.fps));
    }
    setOpenHotspotCardId(null);
    setInspectorFocus({ tab: 'shader', sceneId });
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPlacingPin || !activeScene || !stageBoxRef.current) return;
    const rect = stageBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickY = ((e.clientY - rect.top) / rect.height) * 100;
    const aspect = rect.width / rect.height;
    const sceneCoord = viewportPointToHotspot({ x: clickX, y: clickY }, activeCamState, aspect);
    addHotspotToScene(activeScene.id, sceneCoord.x, sceneCoord.y);
    setIsPlacingPin(false);
  };

  const handleHotspotPinClick = (e: React.MouseEvent, hs: SceneHotspot) => {
    e.stopPropagation();
    if (!activeScene) return;
    setSelectedHotspotId(hs.id);
    if (hs.actionType === 'jump-scene' && hs.targetSceneId) {
      jumpToScene(hs.targetSceneId, 'scene');
      return;
    }
    setOpenHotspotCardId((prev) => (prev === hs.id ? null : hs.id));
  };

  const focusedScene =
    composition.scenes.find((s) => s.id === inspectorFocus.sceneId) ?? composition.scenes[0];
  const focusedGrade = resolveColorGrade(focusedScene?.colorGrade);
  const focusedHotspots = focusedScene?.hotspots ?? [];
  const selectedHotspot =
    focusedHotspots.find((h) => h.id === selectedHotspotId) ?? focusedHotspots[0] ?? null;

  const focusedContrast = focusedScene
    ? estimateScrimContrastRatio(focusedScene.scrimStyle, focusedScene.scrimOpacity)
    : 4.5;

  const activeScrimCss = activeScene
    ? buildScrimCss(activeScene.scrimStyle, activeScene.scrimOpacity)
    : 'none';

  const projectedHotspots = useMemo(() => {
    if (!activeScene?.hotspots?.length) return [];
    const pinOpacity = evaluated?.transitionActive
      ? Math.max(0, 1 - evaluated.transitionProgress * 1.4)
      : 1;
    if (pinOpacity <= 0.04) return [];
    return activeScene.hotspots
      .map((hs) => ({
        hs,
        pos: projectHotspotToViewport(hs, activeCamState, stageAspect),
        opacity: pinOpacity,
      }))
      .filter((entry) => entry.pos.visible);
  }, [activeScene, activeCamState, stageAspect, evaluated?.transitionActive, evaluated?.transitionProgress]);

  const openHotspotCard =
    activeScene?.hotspots?.find((h) => h.id === openHotspotCardId) ?? null;

  const renderPercent =
    videoRenderProgress && videoRenderProgress.total > 0
      ? Math.round((videoRenderProgress.rendered / videoRenderProgress.total) * 100)
      : 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#F8FAFC]">
      {/* Hidden .hfproj JSON file importer */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,.hfproj,.hfproj.json,application/json"
        aria-label="Import Hyperframe composition JSON"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          file.text().then((text) => {
            setIsPlaying(false);
            setOpenHotspotCardId(null);
            setCurrentTimeSec(0);
            onImportProjectJson(text);
            try {
              const parsed = JSON.parse(text);
              const firstId = parsed?.scenes?.[0]?.id;
              if (typeof firstId === 'string' && firstId.trim()) {
                setInspectorFocus({ tab: 'scene', sceneId: firstId });
              }
            } catch {
              // Validation toast handled inside onImportProjectJson
            }
          });
          e.target.value = '';
        }}
      />

      {/* Director Command Header */}
      <div className="bg-white border-b border-slate-200 px-4 lg:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Story Director
            </h1>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
              {composition.scenes.length} scenes · {totalDuration.toFixed(1)}s · {composition.fps} fps ·{' '}
              {rendererEngine} · window.__hf
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Import .hfproj</span>
          </button>
          <button
            type="button"
            onClick={onSaveProjectJson}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Save .hfproj</span>
          </button>
          <button
            type="button"
            onClick={onExportStoryHtml}
            disabled={isExporting || isRenderingVideo || items.length === 0}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .html</span>
          </button>
          {isRenderingVideo ? (
            <button
              type="button"
              onClick={onCancelVideoRender}
              data-testid="cancel-video-render"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Rendering {renderPercent}% · Cancel</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onRenderStoryVideo(viewport === 'mobile' ? '9:16' : '16:9')}
              disabled={isExporting || items.length === 0}
              data-testid="render-story-video"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 hover:bg-slate-200/80 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Film className="w-3.5 h-3.5" />
              <span>Render {viewport === 'mobile' ? '9:16' : '16:9'} WebM</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Cinema Stage + Timeline on Left, 4-Tab Scene/Look/Pins/Shader Inspector on Right */}
      <div className="flex-1 flex flex-col xl:flex-row min-w-0 min-h-0">
        {/* Left: Cinema Stage + Scrubber + Horizontal Storyboard Filmstrip */}
        <div className="flex-1 flex flex-col min-w-0 p-3.5 space-y-2.5 overflow-y-auto">
          {/* Stage Controls Bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause story playback' : 'Play story playback'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play Story'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepFrame(-1)}
                aria-label="Step back one frame"
                title="Previous frame (-1f)"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleStepFrame(1)}
                aria-label="Step forward one frame"
                title="Next frame (+1f)"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <span
                data-testid="director-timecode"
                className="font-mono text-xs tabular-nums text-slate-700 pl-1 whitespace-nowrap"
              >
                {formatTimecode(evaluated?.quantizedTimeSec ?? 0)} / {formatTimecode(totalDuration)}
              </span>
              <span className="text-slate-300 hidden 2xl:inline" aria-hidden="true">
                ·
              </span>
              <span className="font-mono text-xs tabular-nums text-slate-500 hidden 2xl:inline whitespace-nowrap">
                F{String(evaluated?.frameNumber ?? 1).padStart(3, '0')} / {evaluated?.totalFrames ?? 1}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              {/* Quick Pin Drop Toggle */}
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setIsPlacingPin((v) => !v);
                  if (activeScene) {
                    setInspectorFocus({ tab: 'pins', sceneId: activeScene.id });
                  }
                }}
                aria-pressed={isPlacingPin}
                data-testid="toggle-place-pin"
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  isPlacingPin
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{isPlacingPin ? 'Click Frame...' : 'Place Pin'}</span>
              </button>

              {/* Safe-Zone Guide Selector */}
              <div
                role="radiogroup"
                aria-label="Safe zone overlay guide"
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
              >
                {(
                  [
                    { id: 'none', label: 'No Guide' },
                    { id: 'web-16-9', label: '16:9 Safe' },
                    { id: 'social-9-16', label: '9:16 Safe' },
                  ] as { id: SafeZoneOverlay; label: string }[]
                ).map((gz) => (
                  <button
                    key={gz.id}
                    type="button"
                    role="radio"
                    aria-checked={safeZone === gz.id}
                    onClick={() => setSafeZone(gz.id)}
                    className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      safeZone === gz.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {gz.label}
                  </button>
                ))}
              </div>

              {/* Viewport Toggle */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  aria-label="Desktop story preview"
                  aria-pressed={viewport === 'desktop'}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewport === 'desktop'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  aria-label="Mobile story preview"
                  aria-pressed={viewport === 'mobile'}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewport === 'mobile'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">9:16</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live WebGL2 Shader Cinema Viewport */}
          <div className="flex justify-center shrink-0">
            <div
              style={{ width: viewport === 'mobile' ? '260px' : '100%', maxWidth: '100%' }}
              className={`rounded-xl overflow-hidden border bg-[#080C16] transition-all duration-200 ${
                isPlacingPin ? 'border-blue-500 ring-2 ring-blue-500/30' : 'border-slate-200'
              }`}
            >
              <div
                ref={stageBoxRef}
                onClick={handleStageClick}
                className={`relative w-full overflow-hidden ${
                  viewport === 'mobile' ? 'aspect-[9/14] max-h-[340px]' : 'aspect-[16/9] max-h-[340px]'
                } ${isPlacingPin ? 'cursor-crosshair' : ''}`}
              >
                <canvas
                  ref={canvasRef}
                  data-testid="director-webgl-canvas"
                  aria-label={`Multi-scene shader canvas preview of ${composition.title}`}
                  className="w-full h-full block"
                />

                {/* Contrast Scrim */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none transition-all duration-150"
                  style={{ background: activeScrimCss }}
                />

                {/* Pin Placement Guidance Banner */}
                {isPlacingPin && (
                  <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-blue-600 text-white text-[11px] font-medium px-3 py-1 rounded-md shadow-md whitespace-nowrap">
                    Click anywhere on the cinema frame to anchor a camera-tracked pin · Esc to cancel
                  </div>
                )}

                {/* Camera-Tracked Spatial Hotspot Pins */}
                {!isPlacingPin && projectedHotspots.length > 0 && (
                  <div className="absolute inset-0 z-20 pointer-events-none">
                    {projectedHotspots.map(({ hs, pos, opacity }) => {
                      const isSelected = selectedHotspotId === hs.id || openHotspotCardId === hs.id;
                      return (
                        <button
                          key={hs.id}
                          type="button"
                          data-testid="scene-hotspot-pin"
                          data-hotspot-id={hs.id}
                          onClick={(e) => handleHotspotPinClick(e, hs)}
                          style={{
                            left: `${pos.x}%`,
                            top: `${pos.y}%`,
                            opacity,
                          }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border backdrop-blur-md transition-colors whitespace-nowrap shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                            isSelected
                              ? 'bg-slate-950/95 text-white border-blue-400 ring-2 ring-blue-400/50'
                              : 'bg-slate-950/80 text-white border-blue-400/50 hover:bg-slate-900 hover:border-blue-300'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isSelected
                                ? 'bg-blue-400 ring-2 ring-blue-400/50'
                                : 'bg-blue-400 ring-2 ring-blue-400/35'
                            }`}
                          />
                          <span>{hs.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Active Hotspot Floating Spec Card */}
                {openHotspotCard && !isPlacingPin && (
                  <div
                    data-testid="active-hotspot-card"
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute z-30 bg-slate-950/92 border border-slate-700/80 rounded-xl text-white backdrop-blur-md shadow-xl ${
                      viewport === 'mobile'
                        ? 'bottom-2.5 left-2.5 right-2.5 p-2.5'
                        : 'bottom-3.5 right-3.5 w-64 max-w-[85%] p-3.5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <h3 className="text-xs font-semibold truncate">{openHotspotCard.label}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOpenHotspotCardId(null)}
                        aria-label="Close hotspot card"
                        className="p-0.5 text-slate-400 hover:text-white rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {openHotspotCard.detail && (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                        {openHotspotCard.detail}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <span className="font-mono text-[10px] tabular-nums text-slate-400">
                        {openHotspotCard.x.toFixed(0)}%, {openHotspotCard.y.toFixed(0)}%
                      </span>
                      <div className="flex items-center gap-2">
                        {openHotspotCard.actionType === 'link' &&
                          openHotspotCard.href &&
                          /^(https?:\/\/|\/|#)/i.test(openHotspotCard.href.trim()) && (
                            <a
                              href={openHotspotCard.href.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300 hover:text-sky-200 underline truncate max-w-[120px]"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              {openHotspotCard.href}
                            </a>
                          )}
                        <button
                          type="button"
                          onClick={() => {
                            if (activeScene) {
                              setSelectedHotspotId(openHotspotCard.id);
                              setInspectorFocus({ tab: 'pins', sceneId: activeScene.id });
                            }
                          }}
                          className="text-[11px] font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap"
                        >
                          Edit Pin
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Safe-Zone Guide Overlay (WCAG & Social Framing Audit) */}
                {safeZone !== 'none' && (
                  <div
                    data-testid="safe-zone-overlay"
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none flex items-center justify-center z-10"
                  >
                    {safeZone === 'web-16-9' ? (
                      <div className="w-[88%] h-[82%] border border-dashed border-sky-400/80 rounded-lg relative">
                        <span className="absolute top-2 left-2.5 font-mono text-[10px] text-sky-300 bg-slate-950/75 px-1.5 py-0.5 rounded">
                          16:9 Title Safe Area (88%)
                        </span>
                      </div>
                    ) : (
                      <div className="h-full aspect-[9/16] max-w-full border-x border-dashed border-amber-400/90 relative flex flex-col justify-between py-[12%] px-3 bg-amber-400/5">
                        <span className="font-mono text-[10px] text-amber-300 bg-slate-950/80 px-1.5 py-0.5 rounded self-center">
                          9:16 Social Safe Zone
                        </span>
                        <div className="border-t border-dashed border-amber-400/60 pt-1 text-center font-mono text-[10px] text-amber-300/90">
                          Caption & UI Clearance
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Empty Media Queue Notice */}
                {items.length === 0 && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/85 text-center p-6">
                    <p className="text-sm font-semibold text-white">No media assets in queue</p>
                    <p className="mt-1 text-xs text-slate-400 max-w-xs">
                      Add photos or videos from the left sidebar or restore sample assets in Batch Queue to preview and render your story.
                    </p>
                  </div>
                )}

                {/* Timed Foreground Story Chapter Overlay */}
                {activeScene && items.length > 0 && (
                  <div
                    className={`absolute inset-0 flex flex-col justify-end pointer-events-none z-10 ${
                      viewport === 'mobile' ? 'p-3' : 'p-3.5 sm:p-6 md:p-8'
                    }`}
                  >
                    <div
                      className={`text-white transition-all duration-150 ${
                        viewport === 'mobile'
                          ? openHotspotCard
                            ? 'opacity-15 max-w-full'
                            : 'max-w-full'
                          : openHotspotCard
                          ? 'max-w-[54%]'
                          : 'max-w-xl'
                      }`}
                    >
                      <p
                        className={`font-mono text-white/80 ${
                          viewport === 'mobile'
                            ? 'text-[9px] mb-0.5 truncate'
                            : 'text-[10px] sm:text-xs mb-1 sm:mb-1.5'
                        }`}
                      >
                        {activeScene.kicker}
                        {evaluated?.transitionActive
                          ? ` · Shader: ${
                              SHADER_TRANSITIONS.find((t) => t.id === evaluated.transitionType)
                                ?.shortLabel ?? evaluated.transitionType
                            } (${Math.round(evaluated.transitionProgress * 100)}%)`
                          : ''}
                      </p>
                      <h2
                        className={`font-display font-bold tracking-tight leading-tight text-balance ${
                          viewport === 'mobile'
                            ? 'text-sm'
                            : 'text-base sm:text-2xl md:text-3xl'
                        }`}
                      >
                        {activeScene.headline}
                      </h2>
                      {activeScene.body && (
                        <p
                          className={`text-white/85 ${
                            viewport === 'mobile'
                              ? 'mt-1 text-[10px] leading-snug line-clamp-2'
                              : 'mt-1.5 sm:mt-2 text-[11px] sm:text-sm leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-3'
                          }`}
                        >
                          {activeScene.body}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Bottom Timeline Hairline */}
                <div className="absolute bottom-0 inset-x-0 h-1 bg-white/15 z-20">
                  <div
                    className="h-full bg-blue-500"
                    style={{
                      width: `${Math.min(100, (currentTimeSec / Math.max(0.1, totalDuration)) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Timeline Scrubber */}
          <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <label htmlFor="director-timeline-scrubber" className="font-medium text-slate-700">
                Master Timeline
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                Scene {(evaluated?.sceneIndex ?? 0) + 1} of {composition.scenes.length}
                {evaluated?.transitionActive
                  ? ` · Blending ${Math.round(evaluated.transitionProgress * 100)}%`
                  : activeScene?.hotspots?.length
                  ? ` · ${activeScene.hotspots.length} spatial ${activeScene.hotspots.length === 1 ? 'pin' : 'pins'}`
                  : ''}
              </span>
            </div>
            <input
              id="director-timeline-scrubber"
              type="range"
              min={0}
              max={totalDuration}
              step={1 / composition.fps}
              value={Math.min(currentTimeSec, totalDuration)}
              onChange={(e) => {
                setIsPlaying(false);
                const nextTime = quantizeTime(Number(e.target.value), composition.fps);
                setCurrentTimeSec(nextTime);
                const nextEval = evaluateCompositionAt(composition, nextTime);
                if (nextEval?.scene && nextEval.scene.id !== inspectorFocus.sceneId) {
                  setInspectorFocus((prev) => ({
                    tab: prev.tab === 'shader' ? 'scene' : prev.tab,
                    sceneId: nextEval.scene.id,
                  }));
                }
              }}
              className="hf-slider w-full"
            />
          </div>

          {/* Horizontal Multi-Scene Filmstrip Storyboard with Interactive Shader Connectors */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-500" />
                <h2 className="text-xs font-semibold text-slate-900">
                  Storyboard Sequence & Shader Transitions
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="add-scene-asset" className="sr-only">
                  Add asset as new scene
                </label>
                <select
                  id="add-scene-asset"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addSceneFromAsset(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="" disabled>
                    + Add Scene from Media...
                  </option>
                  {items.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => items[0] && addSceneFromAsset(items[0].id)}
                  disabled={items.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Scene</span>
                </button>
              </div>
            </div>

            <div ref={storyboardStripRef} className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {composition.scenes.map((scene, idx) => {
                const asset = items.find((i) => i.id === scene.mediaItemId) ?? items[0];
                const isSceneSelected =
                  inspectorFocus.tab !== 'shader' && inspectorFocus.sceneId === scene.id;
                const isTransSelected =
                  inspectorFocus.tab === 'shader' && inspectorFocus.sceneId === scene.id;
                const isActivePlaying = evaluated?.sceneIndex === idx;
                const transMeta =
                  SHADER_TRANSITIONS.find((t) => t.id === scene.transitionOut) ??
                  SHADER_TRANSITIONS[0];
                const gradeLabel =
                  COLOR_GRADE_PRESETS.find((g) => g.id === scene.colorGrade?.preset)?.label ??
                  'Neutral';
                const pinCount = scene.hotspots?.length ?? 0;

                return (
                  <React.Fragment key={scene.id}>
                    {/* Scene Card */}
                    <div
                      className={`w-[200px] shrink-0 rounded-lg border transition-all flex flex-col overflow-hidden ${
                        isSceneSelected
                          ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/30'
                          : isActivePlaying
                          ? 'border-slate-400 bg-white'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => jumpToScene(scene.id)}
                        className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <div className="relative h-20 w-full bg-slate-900 overflow-hidden">
                          {asset?.posterUrl && (
                            <img
                              src={asset.result?.inlineDataUrl || asset.result?.posterUrl || asset.posterUrl}
                              alt={asset.altText}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 to-transparent px-2 py-1 flex items-center justify-between text-[11px] font-mono text-white tabular-nums">
                            <span>Scene {idx + 1}</span>
                            <span>{scene.durationSec.toFixed(1)}s</span>
                          </div>
                        </div>
                        <div className="p-2">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {scene.headline}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 font-mono truncate">
                            {gradeLabel}
                            {pinCount > 0 ? ` · ${pinCount} ${pinCount === 1 ? 'pin' : 'pins'}` : ''}
                          </p>
                        </div>
                      </button>

                      {/* Compact Scene Actions */}
                      <div className="mt-auto px-2 py-1.5 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveScene(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move scene ${idx + 1} earlier`}
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveScene(idx, 1)}
                            disabled={idx === composition.scenes.length - 1}
                            aria-label={`Move scene ${idx + 1} later`}
                            className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => duplicateScene(scene, idx)}
                            aria-label={`Duplicate scene ${idx + 1}`}
                            className="p-1 text-slate-500 hover:text-slate-900 rounded"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeScene(scene.id)}
                            disabled={composition.scenes.length <= 1}
                            aria-label={`Delete scene ${idx + 1}`}
                            className="p-1 text-slate-500 hover:text-red-600 disabled:opacity-30 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Interactive Shader Transition Connector between adjacent scenes */}
                    {idx < composition.scenes.length - 1 && (
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => jumpToTransition(scene.id)}
                          aria-label={`Edit transition between scene ${idx + 1} and scene ${idx + 2}: ${transMeta.label}`}
                          aria-pressed={isTransSelected}
                          className={`px-2.5 py-2 rounded-lg border text-center transition-all flex flex-col items-center justify-center gap-1 min-w-[76px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isTransSelected
                              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-400 hover:text-blue-700'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span className="text-[11px] font-medium whitespace-nowrap">
                            {transMeta.shortLabel}
                          </span>
                          <span
                            className={`text-[10px] font-mono tabular-nums ${
                              isTransSelected ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          >
                            {scene.transitionDurationSec.toFixed(1)}s
                          </span>
                        </button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Contextual Inspector: Scene | Look | Pins | Shader */}
        <aside
          aria-label="Story scene and shader inspector"
          className="w-full xl:w-[348px] shrink-0 bg-white border-t xl:border-t-0 xl:border-l border-slate-200 flex flex-col min-h-0"
        >
          <div className="px-4 py-3 border-b border-slate-200 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {inspectorFocus.tab === 'look'
                  ? 'WebGL2 Cinema Grade'
                  : inspectorFocus.tab === 'pins'
                  ? 'Spatial Hotspots'
                  : inspectorFocus.tab === 'shader'
                  ? 'Shader Transition'
                  : 'Scene Configuration'}
              </h2>
              {focusedScene && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  Scene {composition.scenes.findIndex((s) => s.id === focusedScene.id) + 1}
                </span>
              )}
            </div>

            {focusedScene && (
              <div
                role="tablist"
                aria-label="Inspector sections"
                className="grid grid-cols-4 p-0.5 bg-slate-100 rounded-lg gap-0.5"
              >
                {(
                  [
                    { id: 'scene', label: 'Scene' },
                    { id: 'look', label: 'Look' },
                    {
                      id: 'pins',
                      label: focusedHotspots.length > 0 ? `Pins (${focusedHotspots.length})` : 'Pins',
                    },
                    { id: 'shader', label: 'Shader' },
                  ] as { id: InspectorTab; label: string }[]
                ).map((tab) => {
                  const active = inspectorFocus.tab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        if (tab.id === 'shader') {
                          jumpToTransition(focusedScene.id);
                        } else {
                          setInspectorFocus({ tab: tab.id, sceneId: focusedScene.id });
                        }
                      }}
                      className={`px-1.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {focusedScene && (
            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              {inspectorFocus.tab === 'shader' && (
                <>
                  {composition.scenes.length > 1 &&
                    focusedScene.id === composition.scenes[composition.scenes.length - 1]?.id && (
                      <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70 text-[11px] text-amber-900 space-y-1.5">
                        <p className="leading-snug">
                          This is the final scene — its outgoing shader plays when another scene follows it.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            jumpToTransition(composition.scenes[composition.scenes.length - 2].id)
                          }
                          className="font-medium text-blue-700 hover:text-blue-800 underline"
                        >
                          Edit Scene {composition.scenes.length - 1} → Scene {composition.scenes.length} transition
                        </button>
                      </div>
                    )}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700">
                      GLSL Fragment Shader
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {SHADER_TRANSITIONS.map((sh) => {
                        const active = focusedScene.transitionOut === sh.id;
                        return (
                          <button
                            key={sh.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              updateScene(focusedScene.id, { transitionOut: sh.id });
                              jumpToTransition(focusedScene.id);
                            }}
                            className={`p-2.5 rounded-lg border text-left transition-colors ${
                              active
                                ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <div className="text-xs font-semibold">{sh.label}</div>
                            <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                              {sh.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="shader-duration-slider" className="font-medium text-slate-700">
                        Transition Duration
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {focusedScene.transitionDurationSec.toFixed(1)}s
                      </span>
                    </div>
                    <input
                      id="shader-duration-slider"
                      type="range"
                      min={0.3}
                      max={2.0}
                      step={0.1}
                      value={focusedScene.transitionDurationSec}
                      onChange={(e) =>
                        updateScene(focusedScene.id, {
                          transitionDurationSec: Number(e.target.value),
                        })
                      }
                      className="hf-slider w-full"
                    />
                  </div>
                </>
              )}

              {inspectorFocus.tab === 'look' && (
                <>
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Cinema Color Presets
                    </span>
                    <div className="space-y-1.5">
                      {COLOR_GRADE_PRESETS.map((preset) => {
                        const active = focusedGrade.preset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => applyGradePreset(focusedScene.id, preset.id)}
                            className={`w-full p-2.5 rounded-lg border text-left transition-colors flex items-center gap-3 ${
                              active
                                ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-7 h-7 rounded-md shrink-0 border border-black/10"
                              style={{
                                background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]})`,
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold">{preset.label}</div>
                              <p className="text-[11px] text-slate-500 leading-snug truncate">
                                {preset.description}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="grade-exposure" className="font-medium text-slate-700">
                          Exposure
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {focusedGrade.exposure >= 0 ? '+' : ''}
                          {focusedGrade.exposure.toFixed(2)} EV
                        </span>
                      </div>
                      <input
                        id="grade-exposure"
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.02}
                        value={focusedGrade.exposure}
                        onChange={(e) =>
                          updateSceneGrade(focusedScene.id, { exposure: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="grade-contrast" className="font-medium text-slate-700">
                          Contrast
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {Math.round(focusedGrade.contrast * 100)}%
                        </span>
                      </div>
                      <input
                        id="grade-contrast"
                        type="range"
                        min={0.7}
                        max={1.4}
                        step={0.02}
                        value={focusedGrade.contrast}
                        onChange={(e) =>
                          updateSceneGrade(focusedScene.id, { contrast: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="grade-saturation" className="font-medium text-slate-700">
                          Saturation
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {Math.round(focusedGrade.saturation * 100)}%
                        </span>
                      </div>
                      <input
                        id="grade-saturation"
                        type="range"
                        min={0}
                        max={1.6}
                        step={0.04}
                        value={focusedGrade.saturation}
                        onChange={(e) =>
                          updateSceneGrade(focusedScene.id, { saturation: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="grade-warmth" className="font-medium text-slate-700">
                          Temperature (Cobalt ↔ Amber)
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {focusedGrade.warmth > 0 ? '+' : ''}
                          {Math.round(focusedGrade.warmth * 100)}
                        </span>
                      </div>
                      <input
                        id="grade-warmth"
                        type="range"
                        min={-0.4}
                        max={0.4}
                        step={0.02}
                        value={focusedGrade.warmth}
                        onChange={(e) =>
                          updateSceneGrade(focusedScene.id, { warmth: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="grade-grain" className="font-medium text-slate-700">
                          35mm Film Grain
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {Math.round(focusedGrade.grain * 100)}%
                        </span>
                      </div>
                      <input
                        id="grade-grain"
                        type="range"
                        min={0}
                        max={0.35}
                        step={0.02}
                        value={focusedGrade.grain}
                        onChange={(e) =>
                          updateSceneGrade(focusedScene.id, { grain: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => applyGradeToAllScenes(focusedGrade)}
                      className="w-full py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Apply Look to All {composition.scenes.length} Scenes
                    </button>
                  </div>
                </>
              )}

              {inspectorFocus.tab === 'pins' && (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        if (focusedScene && activeScene?.id !== focusedScene.id) {
                          jumpToScene(focusedScene.id, 'pins');
                        }
                        setIsPlacingPin((v) => !v);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        isPlacingPin
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>{isPlacingPin ? 'Click Stage to Drop' : 'Place Pin on Stage'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addHotspotToScene(focusedScene.id, 50, 40)}
                      className="inline-flex items-center gap-1 py-2 px-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  {focusedHotspots.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center space-y-1.5">
                      <p className="text-xs font-medium text-slate-700">No spatial hotspots yet</p>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Click <strong>Place Pin on Stage</strong> and click any subject in the frame.
                        Pins stay locked to camera zoom and parallax automatically.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        {focusedHotspots.map((hs) => {
                          const active = selectedHotspot?.id === hs.id;
                          return (
                            <div
                              key={hs.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors ${
                                active
                                  ? 'border-blue-600 bg-blue-50/70'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedHotspotId(hs.id);
                                  setOpenHotspotCardId(hs.id);
                                }}
                                className="flex items-center gap-2 min-w-0 flex-1 text-left"
                              >
                                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-slate-900 truncate">
                                    {hs.label}
                                  </p>
                                  <p className="text-[10px] font-mono tabular-nums text-slate-500">
                                    {hs.x.toFixed(0)}%, {hs.y.toFixed(0)}% ·{' '}
                                    {hs.actionType === 'jump-scene'
                                      ? 'Jump Scene'
                                      : hs.actionType === 'link'
                                      ? 'URL Link'
                                      : 'Spec Card'}
                                  </p>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeHotspot(focusedScene.id, hs.id)}
                                aria-label={`Delete hotspot ${hs.label}`}
                                className="p-1 text-slate-400 hover:text-red-600 rounded shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {selectedHotspot && (
                        <div className="pt-3 border-t border-slate-100 space-y-3">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="pin-label-input"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Pin Label
                            </label>
                            <input
                              id="pin-label-input"
                              type="text"
                              value={selectedHotspot.label}
                              onChange={(e) =>
                                updateHotspot(focusedScene.id, selectedHotspot.id, {
                                  label: e.target.value,
                                })
                              }
                              className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="pin-detail-input"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Callout Copy
                            </label>
                            <textarea
                              id="pin-detail-input"
                              rows={2}
                              value={selectedHotspot.detail}
                              onChange={(e) =>
                                updateHotspot(focusedScene.id, selectedHotspot.id, {
                                  detail: e.target.value,
                                })
                              }
                              className="w-full text-xs leading-relaxed bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="pin-action-select"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Click Interaction
                            </label>
                            <select
                              id="pin-action-select"
                              value={selectedHotspot.actionType}
                              onChange={(e) =>
                                updateHotspot(focusedScene.id, selectedHotspot.id, {
                                  actionType: e.target.value as HotspotActionType,
                                  targetSceneId:
                                    e.target.value === 'jump-scene'
                                      ? selectedHotspot.targetSceneId ||
                                        composition.scenes.find((s) => s.id !== focusedScene.id)
                                          ?.id ||
                                        focusedScene.id
                                      : selectedHotspot.targetSceneId,
                                })
                              }
                              className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            >
                              <option value="card">Open Floating Spec Card</option>
                              <option value="jump-scene">Jump to Story Chapter</option>
                              <option value="link">Open Destination URL</option>
                            </select>
                          </div>

                          {selectedHotspot.actionType === 'jump-scene' && (
                            <div className="space-y-1.5">
                              <label
                                htmlFor="pin-target-scene"
                                className="block text-xs font-medium text-slate-700"
                              >
                                Target Chapter
                              </label>
                              <select
                                id="pin-target-scene"
                                value={selectedHotspot.targetSceneId || ''}
                                onChange={(e) =>
                                  updateHotspot(focusedScene.id, selectedHotspot.id, {
                                    targetSceneId: e.target.value,
                                  })
                                }
                                className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                              >
                                {composition.scenes.map((sc, i) => (
                                  <option key={sc.id} value={sc.id}>
                                    Scene {i + 1}: {sc.headline}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {selectedHotspot.actionType === 'link' && (
                            <div className="space-y-1.5">
                              <label
                                htmlFor="pin-href-input"
                                className="block text-xs font-medium text-slate-700"
                              >
                                Destination URL
                              </label>
                              <input
                                id="pin-href-input"
                                type="url"
                                placeholder="https://aveslution.com/specs"
                                value={selectedHotspot.href || ''}
                                onChange={(e) =>
                                  updateHotspot(focusedScene.id, selectedHotspot.id, {
                                    href: e.target.value,
                                  })
                                }
                                className="w-full font-mono text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              {selectedHotspot.href &&
                                !/^(https?:\/\/|\/|#)/i.test(selectedHotspot.href.trim()) && (
                                  <p className="text-[11px] text-amber-700">
                                    Use https://, http://, /, or # — unsafe protocols are blocked on export.
                                  </p>
                                )}
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <label htmlFor="pin-x-slider" className="font-medium text-slate-700">
                                  Anchor X
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {selectedHotspot.x.toFixed(0)}%
                                </span>
                              </div>
                              <input
                                id="pin-x-slider"
                                type="range"
                                min={6}
                                max={94}
                                step={1}
                                value={selectedHotspot.x}
                                onChange={(e) =>
                                  updateHotspot(focusedScene.id, selectedHotspot.id, {
                                    x: Number(e.target.value),
                                  })
                                }
                                className="hf-slider w-full"
                              />
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <label htmlFor="pin-y-slider" className="font-medium text-slate-700">
                                  Anchor Y
                                </label>
                                <span className="font-mono tabular-nums text-slate-900">
                                  {selectedHotspot.y.toFixed(0)}%
                                </span>
                              </div>
                              <input
                                id="pin-y-slider"
                                type="range"
                                min={8}
                                max={92}
                                step={1}
                                value={selectedHotspot.y}
                                onChange={(e) =>
                                  updateHotspot(focusedScene.id, selectedHotspot.id, {
                                    y: Number(e.target.value),
                                  })
                                }
                                className="hf-slider w-full"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {inspectorFocus.tab === 'scene' && (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="scene-media-select"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Source Media Asset
                    </label>
                    <select
                      id="scene-media-select"
                      value={focusedScene.mediaItemId}
                      onChange={(e) =>
                        updateScene(focusedScene.id, { mediaItemId: e.target.value })
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {items.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.name} ({asset.kind})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="scene-kicker-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Chapter Kicker
                    </label>
                    <input
                      id="scene-kicker-input"
                      type="text"
                      value={focusedScene.kicker}
                      onChange={(e) => updateScene(focusedScene.id, { kicker: e.target.value })}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="scene-headline-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Foreground Headline
                    </label>
                    <input
                      id="scene-headline-input"
                      type="text"
                      value={focusedScene.headline}
                      onChange={(e) => updateScene(focusedScene.id, { headline: e.target.value })}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="scene-body-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Supporting Copy
                    </label>
                    <textarea
                      id="scene-body-input"
                      rows={3}
                      value={focusedScene.body}
                      onChange={(e) => updateScene(focusedScene.id, { body: e.target.value })}
                      className="w-full text-xs leading-relaxed bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label htmlFor="scene-duration-slider" className="font-medium text-slate-700">
                          Duration
                        </label>
                        <span className="font-mono tabular-nums text-slate-900">
                          {focusedScene.durationSec.toFixed(1)}s
                        </span>
                      </div>
                      <input
                        id="scene-duration-slider"
                        type="range"
                        min={2}
                        max={12}
                        step={0.5}
                        value={focusedScene.durationSec}
                        onChange={(e) =>
                          updateScene(focusedScene.id, { durationSec: Number(e.target.value) })
                        }
                        className="hf-slider w-full"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="scene-camera-select"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Camera Move
                      </label>
                      <select
                        id="scene-camera-select"
                        value={focusedScene.cameraPreset}
                        onChange={(e) =>
                          updateScene(focusedScene.id, {
                            cameraPreset: e.target.value as Exclude<CameraPresetId, 'custom'>,
                          })
                        }
                        className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {CAMERA_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="scene-scrim-style"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Contrast Scrim
                        </label>
                        <select
                          id="scene-scrim-style"
                          value={focusedScene.scrimStyle}
                          onChange={(e) =>
                            updateScene(focusedScene.id, {
                              scrimStyle: e.target.value as ScrimStyle,
                            })
                          }
                          className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          <option value="dark-wash">Dark Wash</option>
                          <option value="bottom-gradient">Bottom Gradient</option>
                          <option value="vignette">Radial Vignette</option>
                          <option value="none">None</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <label htmlFor="scene-scrim-depth" className="font-medium text-slate-700">
                            Scrim Depth
                          </label>
                          <span className="font-mono tabular-nums text-slate-900">
                            {focusedScene.scrimOpacity}%
                          </span>
                        </div>
                        <input
                          id="scene-scrim-depth"
                          type="range"
                          min={0}
                          max={85}
                          step={2}
                          value={focusedScene.scrimOpacity}
                          onChange={(e) =>
                            updateScene(focusedScene.id, { scrimOpacity: Number(e.target.value) })
                          }
                          className="hf-slider w-full"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-500">Est. WCAG Contrast</span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          focusedContrast >= 4.5 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {focusedContrast.toFixed(1)}:1 {focusedContrast >= 4.5 ? '· AA Pass' : '· Low'}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {/* Global Composition Timing & FPS */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <span className="text-xs font-semibold text-slate-900">Composition Output</span>
                <div className="space-y-1.5">
                  <label
                    htmlFor="comp-title-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Story Title
                  </label>
                  <input
                    id="comp-title-input"
                    type="text"
                    value={composition.title}
                    onChange={(e) =>
                      onUpdateComposition({
                        ...composition,
                        title: e.target.value,
                      })
                    }
                    placeholder="My Hyperframe Story"
                    className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="comp-fps-select"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Quantized FPS
                    </label>
                    <select
                      id="comp-fps-select"
                      value={composition.fps}
                      onChange={(e) =>
                        onUpdateComposition({
                          ...composition,
                          fps: Number(e.target.value) as 24 | 30 | 60,
                        })
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value={24}>24 fps (Cinema)</option>
                      <option value={30}>30 fps (Standard)</option>
                      <option value={60}>60 fps (Ultra)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="comp-runway-slider" className="font-medium text-slate-700">
                        Runway
                      </label>
                      <span className="font-mono tabular-nums text-slate-900">
                        {composition.scrollRunwayVh}vh
                      </span>
                    </div>
                    <input
                      id="comp-runway-slider"
                      type="range"
                      min={200}
                      max={800}
                      step={20}
                      value={composition.scrollRunwayVh}
                      onChange={(e) =>
                        onUpdateComposition({
                          ...composition,
                          scrollRunwayVh: Number(e.target.value),
                        })
                      }
                      className="hf-slider w-full"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
