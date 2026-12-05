import type {
  CameraPresetId,
  ColorGradeSettings,
  MediaItem,
  ScrimStyle,
  ShaderTransitionId,
} from '../types/hyperframe';
import {
  buildScrimCss,
  calculateScrollBackdropState,
  getCameraPresetPatch,
  sanitizeSlug,
} from './hyperframeMath';
import { escapeHtmlAttr } from './embedGenerator';
import {
  buildCanvasColorFilter,
  getColorGradePreset,
  resolveColorGrade,
} from './shaderTransitions';

export type HotspotActionType = 'card' | 'jump-scene' | 'link';

export interface SceneHotspot {
  id: string;
  /** Anchor coordinate in base-frame percent (0..100) */
  x: number;
  /** Anchor coordinate in base-frame percent (0..100) */
  y: number;
  label: string;
  detail: string;
  actionType: HotspotActionType;
  targetSceneId?: string;
  href?: string;
}

export interface StoryScene {
  id: string;
  mediaItemId: string;
  kicker: string;
  headline: string;
  body: string;
  durationSec: number; // 2 - 12 seconds
  cameraPreset: Exclude<CameraPresetId, 'custom'>;
  scrimStyle: ScrimStyle;
  scrimOpacity: number; // 0 - 85
  /** Transition played from THIS scene into the NEXT scene */
  transitionOut: ShaderTransitionId;
  transitionDurationSec: number; // 0.3 - 2.0 seconds
  colorGrade: ColorGradeSettings;
  hotspots: SceneHotspot[];
}

export interface HyperframeComposition {
  schemaVersion: '1.0';
  id: string;
  title: string;
  fps: 24 | 30 | 60;
  scrollRunwayVh: number;
  scrollDamping: number;
  scenes: StoryScene[];
  variables: Record<string, string | number | boolean>;
}

export interface EvaluatedCompositionFrame {
  quantizedTimeSec: number;
  totalDurationSec: number;
  normalizedProgress: number; // 0..1
  frameNumber: number;
  totalFrames: number;
  sceneIndex: number;
  scene: StoryScene;
  sceneLocalProgress: number; // 0..1
  nextSceneIndex: number;
  nextScene: StoryScene;
  nextSceneLocalProgress: number; // 0..1
  transitionActive: boolean;
  transitionType: ShaderTransitionId;
  transitionProgress: number; // 0..1
}

export interface CameraProjectionState {
  scale: number;
  translateXPercent: number;
  translateYPercent: number;
  rotateDeg: number;
}

/**
 * Forward-projects a scene-space hotspot coordinate (0..100%) into live viewport
 * screen coordinates (0..100%) using the exact inverse of the WebGL2 mapCoverUv matrix.
 * Guarantees hotspot pins stay locked onto visual subjects during camera zoom, pan, and tilt.
 */
export function projectHotspotToViewport(
  point: { x: number; y: number },
  cam: CameraProjectionState,
  aspectRatio = 16 / 9
): { x: number; y: number; visible: boolean } {
  const aspect = Math.max(0.25, Number.isFinite(aspectRatio) ? aspectRatio : 16 / 9);
  const effectiveScale = Math.max(0.01, cam.scale * 1.015);
  const rad = (cam.rotateDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);

  let qx = (point.x / 100 - 0.5) * effectiveScale;
  let qy = (point.y / 100 - 0.5) * effectiveScale;

  qx *= aspect;
  const rx = c * qx - s * qy;
  const ry = s * qx + c * qy;
  qx = rx / aspect;
  qy = ry;

  const screenX = (qx + cam.translateXPercent / 100 + 0.5) * 100;
  const screenY = (qy + cam.translateYPercent / 100 + 0.5) * 100;
  const visible = screenX >= -4 && screenX <= 104 && screenY >= -4 && screenY <= 104;
  return {
    x: Math.round(screenX * 100) / 100,
    y: Math.round(screenY * 100) / 100,
    visible,
  };
}

/**
 * Inverse-projects a user click in viewport percent (0..100%) back into scene-space
 * coordinates (0..100%) so newly placed pins land under the exact cursor under any camera transform.
 */
export function viewportPointToHotspot(
  point: { x: number; y: number },
  cam: CameraProjectionState,
  aspectRatio = 16 / 9
): { x: number; y: number } {
  const aspect = Math.max(0.25, Number.isFinite(aspectRatio) ? aspectRatio : 16 / 9);
  const effectiveScale = Math.max(0.01, cam.scale * 1.015);
  const rad = (-cam.rotateDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);

  let px = point.x / 100 - 0.5 - cam.translateXPercent / 100;
  let py = point.y / 100 - 0.5 - cam.translateYPercent / 100;

  px *= aspect;
  const rx = c * px - s * py;
  const ry = s * px + c * py;
  px = rx / aspect;
  py = ry;

  px /= effectiveScale;
  py /= effectiveScale;

  const baseX = Math.max(5, Math.min(95, (px + 0.5) * 100));
  const baseY = Math.max(8, Math.min(92, (py + 0.5) * 100));
  return {
    x: Math.round(baseX * 10) / 10,
    y: Math.round(baseY * 10) / 10,
  };
}

/**
 * Deterministic timestamp quantization matching HfProtocol:
 * guarantees identical frame evaluation between live scrub and offline video export.
 */
export function quantizeTime(timeSec: number, fps: number): number {
  const safeFps = Math.max(1, Math.min(120, Math.round(Number.isFinite(fps) ? fps : 30)));
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  return Math.round(safeTime * safeFps) / safeFps;
}

export function getCompositionTotalDuration(composition: HyperframeComposition): number {
  if (!composition.scenes.length) return 1;
  const total = composition.scenes.reduce(
    (sum, s) => sum + Math.max(1, Number.isFinite(s.durationSec) ? s.durationSec : 4),
    0
  );
  return Math.round(total * 1000) / 1000;
}

export function getSceneRanges(
  composition: HyperframeComposition
): { sceneId: string; startSec: number; endSec: number; durationSec: number }[] {
  let cursor = 0;
  return composition.scenes.map((scene) => {
    const dur = Math.max(1, Number.isFinite(scene.durationSec) ? scene.durationSec : 4);
    const range = {
      sceneId: scene.id,
      startSec: Math.round(cursor * 1000) / 1000,
      endSec: Math.round((cursor + dur) * 1000) / 1000,
      durationSec: dur,
    };
    cursor += dur;
    return range;
  });
}

export function evaluateCompositionAt(
  composition: HyperframeComposition,
  rawTimeSec: number
): EvaluatedCompositionFrame | null {
  if (!composition.scenes.length) return null;

  const totalDurationSec = getCompositionTotalDuration(composition);
  const clampedRaw = Math.max(
    0,
    Math.min(totalDurationSec, Number.isFinite(rawTimeSec) ? rawTimeSec : 0)
  );
  const quantizedTimeSec = Math.min(totalDurationSec, quantizeTime(clampedRaw, composition.fps));
  const normalizedProgress = totalDurationSec > 0 ? quantizedTimeSec / totalDurationSec : 0;
  const totalFrames = Math.max(1, Math.round(totalDurationSec * composition.fps));
  const frameNumber = Math.min(totalFrames, Math.floor(quantizedTimeSec * composition.fps) + 1);

  const ranges = getSceneRanges(composition);
  let sceneIndex = ranges.length - 1;
  for (let i = 0; i < ranges.length; i++) {
    if (quantizedTimeSec < ranges[i].endSec || i === ranges.length - 1) {
      sceneIndex = i;
      break;
    }
  }

  const scene = composition.scenes[sceneIndex];
  const range = ranges[sceneIndex];
  const localElapsed = Math.max(0, quantizedTimeSec - range.startSec);
  const sceneLocalProgress = Math.max(
    0,
    Math.min(1, localElapsed / Math.max(0.1, range.durationSec))
  );

  const hasNext = sceneIndex < composition.scenes.length - 1;
  const nextSceneIndex = hasNext ? sceneIndex + 1 : sceneIndex;
  const nextScene = composition.scenes[nextSceneIndex];

  const transDur = hasNext
    ? Math.max(0.2, Math.min(range.durationSec * 0.45, scene.transitionDurationSec || 1.0))
    : 0;
  const transStart = range.endSec - transDur;
  const transitionActive = hasNext && quantizedTimeSec >= transStart && transDur > 0;
  const transitionProgress = transitionActive
    ? Math.max(0, Math.min(1, (quantizedTimeSec - transStart) / transDur))
    : 0;

  const nextSceneLocalProgress = transitionActive ? transitionProgress * 0.15 : 0;

  return {
    quantizedTimeSec,
    totalDurationSec,
    normalizedProgress,
    frameNumber,
    totalFrames,
    sceneIndex,
    scene,
    sceneLocalProgress,
    nextSceneIndex,
    nextScene,
    nextSceneLocalProgress,
    transitionActive,
    transitionType: scene.transitionOut,
    transitionProgress,
  };
}

export function createDefaultComposition(items: MediaItem[]): HyperframeComposition {
  const ordered: MediaItem[] = [];
  const coastal = items.find((i) => i.id === 'sample-coastal-reel');
  const pavilion = items.find((i) => i.id === 'sample-pavilion');
  const headphones = items.find((i) => i.id === 'sample-headphones');
  const botanical = items.find((i) => i.id === 'sample-botanical');

  if (coastal) ordered.push(coastal);
  if (pavilion) ordered.push(pavilion);
  if (headphones) ordered.push(headphones);
  if (ordered.length < 3 && botanical) ordered.push(botanical);
  if (ordered.length === 0) {
    ordered.push(...items.slice(0, 3));
  }

  const sceneIds = ordered.map((item, idx) => `scene-${idx + 1}-${sanitizeSlug(item.name)}`);

  const presets: {
    kicker: string;
    headline: string;
    body: string;
    cameraPreset: Exclude<CameraPresetId, 'custom'>;
    transitionOut: ShaderTransitionId;
    gradePreset: ColorGradeSettings['preset'];
    hotspots: (nextSceneId?: string) => SceneHotspot[];
  }[] = [
    {
      kicker: '01 · Opening Sequence',
      headline: 'Cinematic motion driven by every scroll pixel.',
      body: 'Hardware-accelerated WebGL2 transitions glide seamlessly across scenes with zero keyframe stutter.',
      cameraPreset: 'dolly-zoom',
      transitionOut: 'directional-wipe',
      gradePreset: 'cobalt-cinema',
      hotspots: (nextId) => [
        {
          id: 'hs-coastal-cliffs',
          x: 34,
          y: 34,
          label: 'Basalt Sea Cliffs',
          detail: 'Camera-tracked spatial anchor locked to shoreline depth across zoom & parallax.',
          actionType: 'card',
        },
        ...(nextId
          ? [
              {
                id: 'hs-jump-pavilion',
                x: 68,
                y: 30,
                label: 'Explore Architecture →',
                detail: 'Jump directly to Chapter 02 Spatial Depth.',
                actionType: 'jump-scene' as const,
                targetSceneId: nextId,
              },
            ]
          : []),
      ],
    },
    {
      kicker: '02 · Spatial Depth',
      headline: 'Multi-axis camera rigs engineered for editorial flow.',
      body: 'Pair deep parallax travel, horizon tracking, and measured contrast scrims so headlines stay WCAG AA sharp.',
      cameraPreset: 'deep-parallax',
      transitionOut: 'radial-reveal',
      gradePreset: 'warm-kodak',
      hotspots: () => [
        {
          id: 'hs-pavilion-glass',
          x: 56,
          y: 42,
          label: 'Warm Kodak Grade',
          detail: 'Real-time WebGL2 split-toning enhances golden twilight reflections with 35mm grain.',
          actionType: 'card',
        },
      ],
    },
    {
      kicker: '03 · Offline-First Delivery',
      headline: 'Deterministic window.__hf playback in one bundle.',
      body: 'Export a single self-contained HTML5 story or render a 60fps WebM cinema reel offline right in your browser.',
      cameraPreset: 'pull-reveal',
      transitionOut: 'film-burn',
      gradePreset: 'emerald-editorial',
      hotspots: () => [
        {
          id: 'hs-titanium-acoustic',
          x: 52,
          y: 38,
          label: 'Brushed Titanium Spec',
          detail: 'Zero-CDN interactive callouts track product geometry across desktop & 9:16 mobile.',
          actionType: 'card',
        },
      ],
    },
  ];

  const scenes: StoryScene[] = ordered.map((item, idx) => {
    const tpl = presets[idx % presets.length];
    return {
      id: sceneIds[idx],
      mediaItemId: item.id,
      kicker: tpl.kicker,
      headline: tpl.headline,
      body: tpl.body,
      durationSec: 4,
      cameraPreset: tpl.cameraPreset,
      scrimStyle: 'dark-wash',
      scrimOpacity: 48,
      transitionOut: tpl.transitionOut,
      transitionDurationSec: 1.0,
      colorGrade: getColorGradePreset(tpl.gradePreset),
      hotspots: tpl.hotspots(sceneIds[idx + 1]),
    };
  });

  return {
    schemaVersion: '1.0',
    id: 'aveslution-launch-story',
    title: 'AvESLuTion Launch Story',
    fps: 30,
    scrollRunwayVh: Math.max(240, scenes.length * 140),
    scrollDamping: 72,
    scenes,
    variables: {
      brandName: 'AvESLuTion',
      accentHex: '#2563EB',
      safeZoneMode: 'web-16-9',
    },
  };
}

export function serializeComposition(composition: HyperframeComposition): string {
  return JSON.stringify(composition, null, 2) + '\n';
}

export function sanitizeHotspotHref(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^(https?:\/\/|\/|#)/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function parseHotspots(raw: unknown): SceneHotspot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
    .map((h, idx) => {
      const actionType: HotspotActionType =
        h.actionType === 'jump-scene' || h.actionType === 'link' ? h.actionType : 'card';
      const safeHref = sanitizeHotspotHref(h.href);
      return {
        id: typeof h.id === 'string' && h.id.trim() ? h.id : `hotspot-${idx + 1}`,
        x: Math.max(4, Math.min(96, Number.isFinite(Number(h.x)) ? Number(h.x) : 50)),
        y: Math.max(6, Math.min(94, Number.isFinite(Number(h.y)) ? Number(h.y) : 45)),
        label: typeof h.label === 'string' && h.label.trim() ? h.label : `Point ${idx + 1}`,
        detail: typeof h.detail === 'string' ? h.detail : '',
        actionType,
        ...(typeof h.targetSceneId === 'string' ? { targetSceneId: h.targetSceneId } : {}),
        ...(safeHref ? { href: safeHref } : {}),
      };
    });
}

export function parseComposition(
  rawJson: string
): { ok: true; composition: HyperframeComposition } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Composition file must be a JSON object.' };
    }
    if (!Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
      return { ok: false, error: 'Composition must include at least one scene.' };
    }
    const fps = parsed.fps === 24 || parsed.fps === 60 ? parsed.fps : 30;
    const validTransitions = new Set<ShaderTransitionId>([
      'cross-dissolve',
      'directional-wipe',
      'radial-reveal',
      'zoom-blur',
      'luma-fade',
      'film-burn',
    ]);
    const validPresets = new Set<Exclude<CameraPresetId, 'custom'>>([
      'dolly-zoom',
      'deep-parallax',
      'pull-reveal',
      'horizon-pan',
      'static-lock',
    ]);

    const scenes: StoryScene[] = parsed.scenes.map((s: Record<string, unknown>, idx: number) => ({
      id: typeof s.id === 'string' && s.id.trim() ? s.id : `scene-${idx + 1}`,
      mediaItemId: typeof s.mediaItemId === 'string' ? s.mediaItemId : '',
      kicker: typeof s.kicker === 'string' ? s.kicker : `${String(idx + 1).padStart(2, '0')} · Scene`,
      headline: typeof s.headline === 'string' ? s.headline : 'Untitled Scene',
      body: typeof s.body === 'string' ? s.body : '',
      durationSec: Math.max(1, Math.min(20, Number(s.durationSec) || 4)),
      cameraPreset: validPresets.has(s.cameraPreset as Exclude<CameraPresetId, 'custom'>)
        ? (s.cameraPreset as Exclude<CameraPresetId, 'custom'>)
        : 'dolly-zoom',
      scrimStyle:
        s.scrimStyle === 'bottom-gradient' || s.scrimStyle === 'vignette' || s.scrimStyle === 'none'
          ? s.scrimStyle
          : 'dark-wash',
      scrimOpacity: Math.max(0, Math.min(85, Number(s.scrimOpacity ?? 48))),
      transitionOut: validTransitions.has(s.transitionOut as ShaderTransitionId)
        ? (s.transitionOut as ShaderTransitionId)
        : 'cross-dissolve',
      transitionDurationSec: Math.max(0.2, Math.min(3.0, Number(s.transitionDurationSec) || 1.0)),
      colorGrade: resolveColorGrade(s.colorGrade as Partial<ColorGradeSettings> | undefined),
      hotspots: parseHotspots(s.hotspots),
    }));

    return {
      ok: true,
      composition: {
        schemaVersion: '1.0',
        id: typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id : 'imported-story',
        title:
          typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : 'Imported Story',
        fps,
        scrollRunwayVh: Math.max(150, Math.min(900, Number(parsed.scrollRunwayVh) || 420)),
        scrollDamping: Math.max(0, Math.min(100, Number(parsed.scrollDamping ?? 72))),
        scenes,
        variables:
          parsed.variables && typeof parsed.variables === 'object' ? parsed.variables : {},
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

export function buildNetlifyConfigFiles(): { netlifyToml: string; redirects: string } {
  const netlifyToml = `# AvESLuTion Hyperframe — Zero-Bloat Offline-First Deploy Config
[build]
  publish = "."

[[headers]]
  for = "/frames/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"

[[headers]]
  for = "/media/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"

[[headers]]
  for = "/index.html"
  [headers.values]
    Cache-Control = "public, max-age=0, must-revalidate"
`;

  const redirects = `/* /index.html 200\n`;
  return { netlifyToml, redirects };
}

/**
 * Generates a 100% offline, zero-CDN standalone Multi-Scene Scroll Cinema HTML5 bundle
 * with deterministic `window.__hf = { duration, fps, seek(t), getVariables() }`,
 * per-scene color grading, 6 shader transitions, and camera-tracked interactive hotspots.
 */
export function generateMultiSceneStoryHtml(
  composition: HyperframeComposition,
  items: MediaItem[]
): string {
  const totalDuration = getCompositionTotalDuration(composition);
  const ranges = getSceneRanges(composition);
  const safeJson = (val: unknown) => JSON.stringify(val).replace(/</g, '\\u003c');

  const resolvedScenes = composition.scenes.map((scene, idx) => {
    const media = items.find((i) => i.id === scene.mediaItemId) ?? items[0];
    const candidateSrc = media?.result?.inlineDataUrl || media?.posterUrl || media?.result?.posterUrl || '';
    const src = candidateSrc.startsWith('blob:') ? '' : candidateSrc;
    const cam = getCameraPresetPatch(scene.cameraPreset);
    const startState = calculateScrollBackdropState(0, cam, 'scroll-scrub', scene.durationSec);
    const endState = calculateScrollBackdropState(1, cam, 'scroll-scrub', scene.durationSec);
    const grade = resolveColorGrade(scene.colorGrade);
    return {
      id: scene.id,
      startSec: ranges[idx]?.startSec ?? 0,
      kicker: scene.kicker,
      headline: scene.headline,
      body: scene.body,
      durationSec: scene.durationSec,
      transitionOut: scene.transitionOut,
      transitionDurationSec: scene.transitionDurationSec,
      scrimCss: buildScrimCss(scene.scrimStyle, scene.scrimOpacity),
      colorFilter: buildCanvasColorFilter(grade),
      warmth: grade.warmth,
      focalX: media?.settings.focalX ?? 50,
      focalY: media?.settings.focalY ?? 50,
      cameraEasing: cam.cameraEasing,
      src,
      hotspots: (scene.hotspots || []).map((h) => ({
        id: h.id,
        x: h.x,
        y: h.y,
        label: h.label,
        detail: h.detail,
        actionType: h.actionType,
        targetSceneId: h.targetSceneId || '',
        href: sanitizeHotspotHref(h.href) || '',
      })),
      camStart: {
        scale: startState.scale,
        tx: startState.translateXPercent,
        ty: startState.translateYPercent,
        rot: startState.rotateDeg,
      },
      camEnd: {
        scale: endState.scale,
        tx: endState.translateXPercent,
        ty: endState.translateYPercent,
        rot: endState.rotateDeg,
      },
    };
  });

  const srChaptersHtml = resolvedScenes
    .map(
      (s) => `      <article>
        <p>${escapeHtmlAttr(s.kicker)}</p>
        <h2>${escapeHtmlAttr(s.headline)}</h2>
        <p>${escapeHtmlAttr(s.body)}</p>
      </article>`
    )
    .join('\n');
  const firstScene = resolvedScenes[0];

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtmlAttr(composition.title)} — AvESLuTion Hyperframe</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #080c16; color: #fff; font-family: system-ui, -apple-system, sans-serif; }
    .story-wrap { position: relative; min-height: ${composition.scrollRunwayVh}vh; }
    .sticky-stage { position: sticky; top: 0; height: 100vh; overflow: hidden; z-index: 0; background: #080c16; }
    #hf-story-canvas { display: block; width: 100%; height: 100%; }
    .scrim { position: absolute; inset: 0; pointer-events: none; transition: background 180ms ease; }
    .hotspots-layer { position: absolute; inset: 0; z-index: 12; pointer-events: none; }
    .hf-pin { position: absolute; transform: translate(-50%, -50%); pointer-events: auto; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px; border: 1px solid rgba(147, 197, 253, 0.55); background: rgba(15, 23, 42, 0.82); color: #fff; font-size: 12px; font-weight: 600; backdrop-filter: blur(8px); transition: transform 140ms ease, background 140ms ease; }
    .hf-pin:hover { background: #2563eb; border-color: #93c5fd; transform: translate(-50%, -50%) scale(1.04); }
    .hf-pin-dot { width: 8px; height: 8px; border-radius: 999px; background: #3b82f6; box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.35); flex-shrink: 0; }
    .hf-card { position: fixed; bottom: 64px; right: 16px; z-index: 30; max-width: min(300px, calc(100vw - 32px)); background: rgba(15, 23, 42, 0.92); border: 1px solid rgba(148, 163, 184, 0.25); border-radius: 12px; padding: 14px 16px; color: #f8fafc; backdrop-filter: blur(10px); display: none; }
    .hf-card.open { display: block; }
    .hf-card h3 { margin: 0 0 6px; font-size: 14px; font-weight: 700; padding-right: 18px; }
    .hf-card p { margin: 0; font-size: 12px; line-height: 1.5; color: #cbd5e1; }
    .hf-card-link { display: none; margin-top: 10px; font-size: 12px; font-weight: 600; color: #60a5fa; text-decoration: none; }
    .hf-card-link:hover { color: #93c5fd; text-decoration: underline; }
    .hf-card-close { position: absolute; top: 8px; right: 10px; background: none; border: 0; color: #94a3b8; cursor: pointer; font-size: 15px; }
    .progress-bar { position: absolute; bottom: 0; left: 0; right: 0; height: 2px; background: rgba(255,255,255,0.16); z-index: 15; }
    .progress-fill { height: 100%; width: 0%; background: rgba(255,255,255,0.9); }
    .chapter-stage { position: absolute; inset: 0; z-index: 10; pointer-events: none; display: flex; flex-direction: column; justify-content: flex-end; padding: 0 8vw 84px; }
    .chapter-inner { max-width: 680px; transition: opacity 140ms ease; }
    .kicker { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; color: rgba(255,255,255,0.82); margin: 0 0 10px; }
    #hf-headline { font-size: clamp(26px, 4.4vw, 48px); line-height: 1.1; letter-spacing: -0.025em; margin: 0 0 14px; }
    #hf-body { font-size: clamp(14px, 1.3vw, 17px); line-height: 1.6; color: rgba(255,255,255,0.88); margin: 0; }
    .sr-chapters { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    .hud { position: fixed; bottom: 16px; right: 16px; z-index: 20; display: flex; gap: 8px; align-items: center; }
    .hud-time { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; background: rgba(8,12,22,0.75); border: 1px solid rgba(255,255,255,0.14); padding: 6px 10px; border-radius: 8px; }
    .hud-btn { cursor: pointer; font-size: 11px; font-weight: 600; color: #fff; background: #2563eb; border: 0; padding: 6px 10px; border-radius: 8px; }
    @media (max-width: 640px) {
      .chapter-stage { padding: 0 20px 132px; }
    }
  </style>
</head>
<body data-composition-id="${escapeHtmlAttr(composition.id)}" data-fps="${composition.fps}" data-duration="${totalDuration}">
  <section class="story-wrap" id="wrap">
    <div class="sticky-stage">
      <canvas id="hf-story-canvas" aria-label="${escapeHtmlAttr(composition.title)}"></canvas>
      <div class="scrim" id="scrim"></div>
      <div class="chapter-stage" id="hf-chapter">
        <div class="chapter-inner" id="hf-chapter-inner">
          <p class="kicker" id="hf-kicker">${escapeHtmlAttr(firstScene?.kicker ?? '')}</p>
          <h1 id="hf-headline">${escapeHtmlAttr(firstScene?.headline ?? '')}</h1>
          <p id="hf-body">${escapeHtmlAttr(firstScene?.body ?? '')}</p>
        </div>
      </div>
      <div class="hotspots-layer" id="hotspotsLayer" aria-label="Interactive scene hotspots"></div>
      <div class="progress-bar"><div class="progress-fill" id="pfill"></div></div>
    </div>
    <div class="sr-chapters" aria-hidden="true">
${srChaptersHtml}
    </div>
  </section>
  <div class="hf-card" id="hotspotCard" role="dialog" aria-live="polite">
    <button type="button" class="hf-card-close" id="hotspotClose" aria-label="Close hotspot">×</button>
    <h3 id="hotspotTitle"></h3>
    <p id="hotspotBody"></p>
    <a class="hf-card-link" id="hotspotLink" target="_blank" rel="noopener noreferrer">Open Link ↗</a>
  </div>
  <div class="hud">
    <div class="hud-time" id="hudTime">0.00s / ${totalDuration.toFixed(2)}s</div>
    <button type="button" class="hud-btn" id="autoBtn">Auto-Scroll</button>
  </div>
  <script>
  (() => {
    const SCENES = ${safeJson(resolvedScenes)};
    const VARIABLES = ${safeJson(composition.variables)};
    const FPS = ${composition.fps};
    const TOTAL_DURATION = ${totalDuration};
    const canvas = document.getElementById('hf-story-canvas');
    const ctx = canvas.getContext('2d');
    const wrap = document.getElementById('wrap');
    const scrim = document.getElementById('scrim');
    const chapterInner = document.getElementById('hf-chapter-inner');
    const kickerEl = document.getElementById('hf-kicker');
    const headlineEl = document.getElementById('hf-headline');
    const bodyEl = document.getElementById('hf-body');
    const hotspotsLayer = document.getElementById('hotspotsLayer');
    const hotspotCard = document.getElementById('hotspotCard');
    const hotspotTitle = document.getElementById('hotspotTitle');
    const hotspotBody = document.getElementById('hotspotBody');
    const hotspotLink = document.getElementById('hotspotLink');
    const hotspotClose = document.getElementById('hotspotClose');
    const pfill = document.getElementById('pfill');
    const hudTime = document.getElementById('hudTime');
    const autoBtn = document.getElementById('autoBtn');

    const images = SCENES.map((s) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = s.src;
      return img;
    });

    const lerp = (a, b, t) => a + (b - a) * t;
    const applyEase = (t, mode) => mode === 'ease-out' ? 1 - Math.pow(1 - t, 2.2) : mode === 'ease-in-out' ? (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) : mode === 'dramatic' ? (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) : t;
    const projectPin = (pt, cam, aspect) => {
      const sc = Math.max(0.01, cam.scale * 1.015);
      const rad = (cam.rot * Math.PI) / 180;
      const c = Math.cos(rad), s = Math.sin(rad);
      let qx = (pt.x / 100 - 0.5) * sc * aspect;
      let qy = (pt.y / 100 - 0.5) * sc;
      const rx = c * qx - s * qy;
      const ry = s * qx + c * qy;
      return {
        x: (rx / aspect + cam.tx / 100 + 0.5) * 100,
        y: (ry + cam.ty / 100 + 0.5) * 100,
      };
    };

    const drawCover = (img, scene, lp, alpha, extraScale) => {
      if (!img || !img.complete || !img.naturalWidth) return;
      const w = canvas.width, h = canvas.height;
      const ep = applyEase(lp, scene.cameraEasing);
      const sc = lerp(scene.camStart.scale, scene.camEnd.scale, ep) * (extraScale || 1) * 1.015;
      const tx = lerp(scene.camStart.tx, scene.camEnd.tx, ep);
      const ty = lerp(scene.camStart.ty, scene.camEnd.ty, ep);
      const rot = (lerp(scene.camStart.rot, scene.camEnd.rot, ep) * Math.PI) / 180;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (scene.colorFilter && 'filter' in ctx) ctx.filter = scene.colorFilter;
      ctx.translate(w / 2 + (tx / 100) * w, h / 2 + (ty / 100) * h);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      const sr = img.naturalWidth / img.naturalHeight, dr = w / h;
      const cw = sr > dr ? img.naturalHeight * dr : img.naturalWidth;
      const ch = sr > dr ? img.naturalHeight : img.naturalWidth / dr;
      const sx = (img.naturalWidth - cw) * (scene.focalX / 100);
      const sy = (img.naturalHeight - ch) * (scene.focalY / 100);
      ctx.drawImage(img, sx, sy, cw, ch, -w / 2, -h / 2, w, h);
      ctx.restore();
      if (Math.abs(scene.warmth || 0) > 0.04) {
        ctx.save();
        ctx.globalAlpha = alpha * Math.abs(scene.warmth) * 0.24;
        ctx.fillStyle = scene.warmth > 0 ? '#f59e0b' : '#2563eb';
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    };

    let lastPinSceneIdx = -1;
    let lastChapterSceneIdx = -1;
    let activePinEls = [];
    const syncChapterText = (idx, scene, fadeAlpha) => {
      if (lastChapterSceneIdx !== idx) {
        if (kickerEl) kickerEl.textContent = scene.kicker || '';
        if (headlineEl) headlineEl.textContent = scene.headline || '';
        if (bodyEl) bodyEl.textContent = scene.body || '';
        lastChapterSceneIdx = idx;
      }
      if (chapterInner) {
        chapterInner.style.opacity = String(Math.max(0.15, Math.min(1, fadeAlpha)));
      }
    };

    const syncHotspots = (idx, scene, lp, fadeAlpha) => {
      if (!hotspotsLayer) return;
      if (lastPinSceneIdx !== idx) {
        if (hotspotCard) hotspotCard.classList.remove('open');
        hotspotsLayer.innerHTML = '';
        activePinEls = (scene.hotspots || []).map((hs) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hf-pin';
          btn.innerHTML = '<span class="hf-pin-dot"></span><span></span>';
          btn.lastChild.textContent = hs.label;
          btn.addEventListener('click', () => {
            if (hs.actionType === 'jump-scene' && hs.targetSceneId) {
              const target = SCENES.find((sc) => sc.id === hs.targetSceneId);
              if (target) {
                const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
                const targetTime = Math.min(TOTAL_DURATION, target.startSec + 0.1);
                manualSeekActive = false;
                window.scrollTo({ top: (targetTime / TOTAL_DURATION) * maxY, behavior: 'smooth' });
                return;
              }
            }
            hotspotTitle.textContent = hs.label;
            hotspotBody.textContent = hs.detail || '';
            if (hotspotLink) {
              const href = hs.actionType === 'link' && hs.href ? hs.href : '';
              const lower = href.toLowerCase();
              const isSafe = lower.startsWith('https://') || lower.startsWith('http://') || href.startsWith('/') || href.startsWith('#');
              if (isSafe) {
                hotspotLink.setAttribute('href', href);
                hotspotLink.style.display = 'inline-block';
              } else {
                hotspotLink.removeAttribute('href');
                hotspotLink.style.display = 'none';
              }
            }
            hotspotCard.classList.add('open');
          });
          hotspotsLayer.appendChild(btn);
          return { hs, el: btn };
        });
        lastPinSceneIdx = idx;
      }
      const aspect = (canvas.clientWidth || window.innerWidth) / Math.max(1, canvas.clientHeight || window.innerHeight);
      const ep = applyEase(lp, scene.cameraEasing);
      const cam = {
        scale: lerp(scene.camStart.scale, scene.camEnd.scale, ep),
        tx: lerp(scene.camStart.tx, scene.camEnd.tx, ep),
        ty: lerp(scene.camStart.ty, scene.camEnd.ty, ep),
        rot: lerp(scene.camStart.rot, scene.camEnd.rot, ep),
      };
      activePinEls.forEach(({ hs, el }) => {
        const pos = projectPin(hs, cam, aspect);
        el.style.left = pos.x.toFixed(2) + '%';
        el.style.top = pos.y.toFixed(2) + '%';
        el.style.opacity = String(Math.max(0, Math.min(1, fadeAlpha)));
      });
    };

    if (hotspotClose) {
      hotspotClose.addEventListener('click', () => hotspotCard.classList.remove('open'));
    }

    const renderAtTime = (rawSec) => {
      const qTime = Math.min(TOTAL_DURATION, Math.max(0, Math.round(rawSec * FPS) / FPS));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round((canvas.clientWidth || window.innerWidth) * dpr);
      const ch = Math.round((canvas.clientHeight || window.innerHeight) * dpr);
      if (cw > 0 && ch > 0 && (canvas.width !== cw || canvas.height !== ch)) {
        canvas.width = cw;
        canvas.height = ch;
      }

      let cursor = 0, idx = SCENES.length - 1, start = 0;
      for (let i = 0; i < SCENES.length; i++) {
        if (qTime < cursor + SCENES[i].durationSec || i === SCENES.length - 1) {
          idx = i;
          start = cursor;
          break;
        }
        cursor += SCENES[i].durationSec;
      }

      const sceneA = SCENES[idx];
      const lpA = Math.max(0, Math.min(1, (qTime - start) / Math.max(0.1, sceneA.durationSec)));
      const hasNext = idx < SCENES.length - 1;
      const sceneB = hasNext ? SCENES[idx + 1] : sceneA;
      const tDur = hasNext ? Math.min(sceneA.durationSec * 0.45, sceneA.transitionDurationSec) : 0;
      const tStart = start + sceneA.durationSec - tDur;
      const tProg = hasNext && qTime >= tStart && tDur > 0 ? Math.max(0, Math.min(1, (qTime - tStart) / tDur)) : 0;
      const smooth = tProg * tProg * (3 - 2 * tProg);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCover(images[idx], sceneA, lpA, 1, 1);

      if (tProg > 0.001) {
        const type = sceneA.transitionOut;
        if (type === 'directional-wipe') {
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, canvas.width * smooth, canvas.height); ctx.clip();
          drawCover(images[idx + 1], sceneB, smooth * 0.15, 1, 1); ctx.restore();
        } else if (type === 'radial-reveal') {
          ctx.save(); ctx.beginPath();
          ctx.arc(canvas.width / 2, canvas.height / 2, Math.hypot(canvas.width / 2, canvas.height / 2) * 1.08 * smooth, 0, Math.PI * 2);
          ctx.clip(); drawCover(images[idx + 1], sceneB, smooth * 0.15, 1, 1); ctx.restore();
        } else if (type === 'zoom-blur') {
          const push = Math.sin(tProg * Math.PI) * 0.14;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          drawCover(images[idx], sceneA, lpA, 1 - smooth, 1 + push);
          drawCover(images[idx + 1], sceneB, smooth * 0.15, smooth, 1 + (1 - smooth) * 0.15);
        } else if (type === 'luma-fade') {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          drawCover(images[idx + 1], sceneB, smooth * 0.15, Math.min(1, smooth * 1.15) * 0.55, 1);
          ctx.restore();
          drawCover(images[idx + 1], sceneB, smooth * 0.15, smooth, 1);
        } else if (type === 'film-burn') {
          drawCover(images[idx + 1], sceneB, smooth * 0.15, smooth, 1);
          const glow = Math.pow(Math.sin(tProg * Math.PI), 1.5);
          ctx.fillStyle = 'rgba(251, 146, 60, ' + (glow * 0.55).toFixed(3) + ')';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        } else {
          drawCover(images[idx + 1], sceneB, smooth * 0.15, smooth, 1);
        }
      }

      syncChapterText(idx, sceneA, 1 - tProg);
      syncHotspots(idx, sceneA, lpA, 1 - tProg);
      if (scrim) scrim.style.background = sceneA.scrimCss;
      if (pfill) pfill.style.width = ((qTime / TOTAL_DURATION) * 100).toFixed(1) + '%';
      if (hudTime) hudTime.textContent = qTime.toFixed(2) + 's / ' + TOTAL_DURATION.toFixed(2) + 's';
      return { timeSec: qTime, sceneIndex: idx, transitionProgress: tProg };
    };

    let manualSeekActive = false;
    let autoScrolling = false;

    window.__hf = {
      duration: TOTAL_DURATION,
      fps: FPS,
      seek: (timeSec) => {
        manualSeekActive = true;
        autoScrolling = false;
        if (autoBtn) autoBtn.textContent = 'Auto-Scroll';
        return renderAtTime(timeSec);
      },
      getVariables: () => ({ ...VARIABLES }),
    };

    const syncScroll = () => {
      if (manualSeekActive) return;
      const r = wrap.getBoundingClientRect();
      const max = Math.max(1, r.height - window.innerHeight);
      const p = Math.max(0, Math.min(1, -r.top / max));
      renderAtTime(p * TOTAL_DURATION);
    };

    const stepAuto = () => {
      if (autoScrolling) {
        const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        if (window.scrollY >= maxY - 2) window.scrollTo(0, 0);
        else window.scrollBy(0, 2.2);
        manualSeekActive = false;
        syncScroll();
        requestAnimationFrame(stepAuto);
      }
    };

    autoBtn.addEventListener('click', () => {
      autoScrolling = !autoScrolling;
      autoBtn.textContent = autoScrolling ? 'Pause' : 'Auto-Scroll';
      if (autoScrolling) requestAnimationFrame(stepAuto);
    });
    window.addEventListener('scroll', () => { manualSeekActive = false; syncScroll(); }, { passive: true });
    window.addEventListener('resize', syncScroll, { passive: true });
    images.forEach((img) => img.addEventListener('load', syncScroll));
    syncScroll();
  })();
  </script>
</body>
</html>`;
}
