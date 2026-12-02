import type { MediaItem } from '../types/hyperframe';
import {
  evaluateCompositionAt,
  getCompositionTotalDuration,
  projectHotspotToViewport,
  type HyperframeComposition,
} from './compositionEngine';
import { calculateScrollBackdropState, getCameraPresetPatch } from './hyperframeMath';
import { drawCanvas2DTransition, WebGLTransitionRenderer } from './shaderTransitions';

export interface StoryVideoExportOptions {
  aspect: '16:9' | '9:16';
  fps?: number;
  signal?: AbortSignal;
  onProgress?: (renderedFrames: number, totalFrames: number) => void;
}

export interface StoryVideoExportResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  frameCount: number;
  durationSec: number;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawScrimOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scrimStyle: 'dark-wash' | 'bottom-gradient' | 'vignette' | 'none',
  scrimOpacity: number
) {
  if (scrimStyle === 'none' || scrimOpacity <= 0) return;
  const alpha = Math.max(0, Math.min(0.85, scrimOpacity / 100));
  ctx.save();
  if (scrimStyle === 'bottom-gradient') {
    const grad = ctx.createLinearGradient(0, height * 0.2, 0, height);
    grad.addColorStop(0, 'rgba(8, 12, 22, 0)');
    grad.addColorStop(0.55, `rgba(8, 12, 22, ${(alpha * 0.65).toFixed(3)})`);
    grad.addColorStop(1, `rgba(8, 12, 22, ${Math.min(0.92, alpha * 1.25).toFixed(3)})`);
    ctx.fillStyle = grad;
  } else if (scrimStyle === 'vignette') {
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.15,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    grad.addColorStop(0, `rgba(8, 12, 22, ${(alpha * 0.25).toFixed(3)})`);
    grad.addColorStop(1, `rgba(8, 12, 22, ${Math.min(0.92, alpha * 1.2).toFixed(3)})`);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = `rgba(8, 12, 22, ${alpha.toFixed(3)})`;
  }
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

/**
 * Offline browser-native video renderer for Story Director.
 * Steps deterministically through the composition via evaluateCompositionAt(),
 * rendering WebGL2 shader transitions + color grading + foreground typography + hotspot pins
 * into a playable WebM reel (16:9 desktop or 9:16 vertical social).
 */
export async function exportStoryCompositionVideo(
  composition: HyperframeComposition,
  items: MediaItem[],
  options: StoryVideoExportOptions
): Promise<StoryVideoExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser MediaRecorder is unavailable in this environment.');
  }

  const mimeType = pickSupportedMimeType();
  if (!mimeType) {
    throw new Error('No supported WebM video codec available in this browser.');
  }

  const width = options.aspect === '9:16' ? 720 : 1280;
  const height = options.aspect === '9:16' ? 1280 : 720;
  const exportFps = Math.max(15, Math.min(30, options.fps ?? Math.min(30, composition.fps)));
  const durationSec = getCompositionTotalDuration(composition);
  const totalFrames = Math.max(1, Math.round(durationSec * exportFps));

  // Preload all referenced scene images cleanly
  const imageMap = new Map<string, HTMLImageElement>();
  await Promise.all(
    items.map(async (item) => {
      const src = item.result?.inlineDataUrl || item.result?.posterUrl || item.posterUrl;
      const img = await loadImageSafe(src);
      if (img && img.naturalWidth > 0) {
        imageMap.set(item.id, img);
      }
    })
  );

  if (imageMap.size === 0) {
    throw new Error('Add at least one photo or video asset before rendering video.');
  }

  // Offscreen WebGL2 shader canvas + 2D compositing canvas for scrim, typography, and pins
  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;
  const glRenderer = new WebGLTransitionRenderer(glCanvas);

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) {
    glRenderer.dispose(true);
    throw new Error('Unable to initialize 2D compositing context.');
  }

  const stream = compCanvas.captureStream(exportFps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: options.aspect === '9:16' ? 4_500_000 : 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Video encoder encountered an error.'));
  });
  // Prevent unhandled rejection if caller aborts before stopPromise is awaited
  stopPromise.catch(() => {});

  const frameDelayMs = Math.max(16, Math.round(1000 / exportFps));
  const aspectRatio = width / height;

  recorder.start(250);

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (options.signal?.aborted) {
        throw new Error('Render cancelled.');
      }

      const t = (f / exportFps);
      const evaluated = evaluateCompositionAt(composition, t);
      if (!evaluated) continue;

      const mediaA = items.find((i) => i.id === evaluated.scene.mediaItemId) ?? items[0];
      const mediaB = items.find((i) => i.id === evaluated.nextScene.mediaItemId) ?? mediaA;
      const imgA = mediaA ? imageMap.get(mediaA.id) : null;
      const imgB = (mediaB ? imageMap.get(mediaB.id) : null) ?? imgA;

      if (imgA && imgB) {
        const camStateA = calculateScrollBackdropState(
          evaluated.sceneLocalProgress,
          getCameraPresetPatch(evaluated.scene.cameraPreset),
          'scroll-scrub',
          evaluated.scene.durationSec
        );
        const camStateB = calculateScrollBackdropState(
          evaluated.nextSceneLocalProgress,
          getCameraPresetPatch(evaluated.nextScene.cameraPreset),
          'scroll-scrub',
          evaluated.nextScene.durationSec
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
          gradeA: evaluated.scene.colorGrade,
          sourceB: imgB,
          sizeB: [imgB.naturalWidth, imgB.naturalHeight] as [number, number],
          camB,
          gradeB: evaluated.nextScene.colorGrade,
          transition: evaluated.transitionType,
          progress: evaluated.transitionActive ? evaluated.transitionProgress : 0,
          timeSec: evaluated.quantizedTimeSec,
          width,
          height,
        };

        if (glRenderer.isReady()) {
          glRenderer.render(renderParams);
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(glCanvas, 0, 0, width, height);
        } else {
          drawCanvas2DTransition(ctx, width, height, renderParams);
        }

        // Scrim overlay
        drawScrimOnCanvas(
          ctx,
          width,
          height,
          evaluated.scene.scrimStyle,
          evaluated.scene.scrimOpacity
        );

        // Camera-tracked spatial hotspot callouts (fading cleanly out during transition)
        const pinAlpha = evaluated.transitionActive ? Math.max(0, 1 - evaluated.transitionProgress * 1.4) : 1;
        if (pinAlpha > 0.05 && evaluated.scene.hotspots.length > 0) {
          ctx.save();
          ctx.globalAlpha = pinAlpha;
          for (const hs of evaluated.scene.hotspots) {
            const pos = projectHotspotToViewport(hs, camStateA, aspectRatio);
            if (!pos.visible) continue;
            const px = (pos.x / 100) * width;
            const py = (pos.y / 100) * height;
            ctx.font = '600 16px system-ui, -apple-system, sans-serif';
            const labelW = ctx.measureText(hs.label).width;
            const boxW = labelW + 34;
            const boxH = 34;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
            ctx.strokeStyle = 'rgba(147, 197, 253, 0.65)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(px - boxW / 2, py - boxH / 2, boxW, boxH, 8);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#3B82F6';
            ctx.beginPath();
            ctx.arc(px - boxW / 2 + 14, py, 4.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#FFFFFF';
            ctx.textBaseline = 'middle';
            ctx.fillText(hs.label, px - boxW / 2 + 25, py + 0.5);
          }
          ctx.restore();
        }

        // Foreground typography
        const padX = Math.round(width * 0.065);
        const padBottom = Math.round(height * 0.09);
        const maxTextW = Math.round(width * (options.aspect === '9:16' ? 0.86 : 0.62));
        const bodyFontSize = options.aspect === '9:16' ? 20 : 21;
        const headFontSize = options.aspect === '9:16' ? 42 : 48;
        const kickerFontSize = 16;

        ctx.save();
        ctx.textBaseline = 'alphabetic';
        ctx.font = `400 ${bodyFontSize}px system-ui, -apple-system, sans-serif`;
        const bodyLines = wrapCanvasText(ctx, evaluated.scene.body, maxTextW, 3);
        ctx.font = `700 ${headFontSize}px system-ui, -apple-system, sans-serif`;
        const headLines = wrapCanvasText(ctx, evaluated.scene.headline, maxTextW, 3);

        let cursorY = height - padBottom;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
        ctx.font = `400 ${bodyFontSize}px system-ui, -apple-system, sans-serif`;
        for (let i = bodyLines.length - 1; i >= 0; i--) {
          ctx.fillText(bodyLines[i], padX, cursorY);
          cursorY -= Math.round(bodyFontSize * 1.45);
        }

        cursorY -= 10;
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${headFontSize}px system-ui, -apple-system, sans-serif`;
        for (let i = headLines.length - 1; i >= 0; i--) {
          ctx.fillText(headLines[i], padX, cursorY);
          cursorY -= Math.round(headFontSize * 1.15);
        }

        cursorY -= 6;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.font = `500 ${kickerFontSize}px ui-monospace, SFMono-Regular, monospace`;
        ctx.fillText(evaluated.scene.kicker, padX, cursorY);

        // Progress hairline at bottom
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(0, height - 4, width, 4);
        ctx.fillStyle = '#3B82F6';
        ctx.fillRect(0, height - 4, Math.round(width * evaluated.normalizedProgress), 4);
        ctx.restore();
      }

      options.onProgress?.(f + 1, totalFrames);
      await new Promise((r) => window.setTimeout(r, frameDelayMs));
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    return {
      blob,
      mimeType,
      width,
      height,
      frameCount: totalFrames,
      durationSec,
    };
  } finally {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    stream.getTracks().forEach((tr) => tr.stop());
    glRenderer.dispose(true);
  }
}
