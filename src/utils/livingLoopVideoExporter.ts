import type { LivingProject, NativeAspectKey } from '../types/livingHyperframe';
import { ensureDualAspectSets } from './livingCatalog';
import { sanitizeSlug } from './hyperframeMath';
import { LivingHyperframeRenderer } from './livingRenderer';

export interface LoopVideoRecordOptions {
  aspect: NativeAspectKey;
  durationSec?: number;
  fps?: number;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
}

export interface LoopVideoRecordResult {
  blob: Blob;
  mimeType: string;
  filename: string;
  width: number;
  height: number;
  durationSec: number;
  frameCount: number;
}

/**
 * Smooth cosine-eased 0% -> 100% -> 0% loop curve over normalized time t in [0, 1].
 * Starts and ends at 0 with zero velocity so video loops seamlessly.
 */
export function evaluateLoopSweepProgress(normalizedTime01: number): number {
  const t = Number.isFinite(normalizedTime01)
    ? Math.max(0, Math.min(1, normalizedTime01))
    : 0;
  return 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
}

/**
 * Standard share-ready clip resolution for 16:9 desktop or 9:16 vertical social clips.
 */
export function getLoopVideoDimensions(aspect: NativeAspectKey): {
  width: number;
  height: number;
} {
  return aspect === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

/**
 * Picks the highest-compatibility browser MediaRecorder video MIME type.
 */
export function pickLoopVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported query
    }
  }
  return '';
}

/**
 * Generates a clean download filename for a recorded loop preview clip.
 */
export function buildLoopVideoFilename(
  projectSlugOrTitle: string,
  aspect: NativeAspectKey,
  mimeType: string,
  durationSec = 6
): string {
  const slug = sanitizeSlug(projectSlugOrTitle) || 'hyperframe';
  const aspectTag = aspect === '9:16' ? '9x16' : '16x9';
  const ext = mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
  const secs = Math.max(1, Math.round(durationSec));
  return `${slug}-${aspectTag}-${secs}s-loop.${ext}`;
}

/**
 * Records a smooth 6-second 0% -> 100% -> 0% living WebGL + 2D VFX preview clip
 * from any LivingProject at native 16:9 or 9:16 resolution.
 */
export async function recordLivingLoopVideo(
  project: LivingProject,
  options: LoopVideoRecordOptions
): Promise<LoopVideoRecordResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Video recording requires a browser environment.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser MediaRecorder is unavailable in this browser.');
  }
  const mimeType = pickLoopVideoMimeType();
  if (!mimeType) {
    throw new Error('No supported video recording codec is available in this browser.');
  }

  const aspect = options.aspect;
  const durationSec = Math.max(2, Math.min(12, options.durationSec ?? 6));
  const fps = Math.max(15, Math.min(30, options.fps ?? 24));
  const totalFrames = Math.max(24, Math.round(durationSec * fps));
  const { width, height } = getLoopVideoDimensions(aspect);

  const aspectSets = ensureDualAspectSets(project);
  const chosenSet = aspectSets[aspect];
  const hasNative = chosenSet.stages.some((s) => Boolean(s.imageSrc));
  const activeStages = hasNative ? chosenSet.stages : aspectSets['16:9'].stages;
  const keyframeSources = activeStages.map((s) => s.imageSrc || '');
  if (!keyframeSources.some(Boolean)) {
    throw new Error('Upload at least one keyframe before recording a preview video.');
  }

  const glCanvas = document.createElement('canvas');
  glCanvas.width = width;
  glCanvas.height = height;

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = width;
  fxCanvas.height = height;

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d');
  if (!compCtx) {
    throw new Error('Unable to initialize 2D video compositing canvas.');
  }
  if (typeof compCanvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is unsupported in this browser.');
  }

  const renderer = new LivingHyperframeRenderer(glCanvas, fxCanvas, {
    keyframeSources,
    maskSource: project.mask.maskDataUrl,
    maskSettings: project.mask,
    fxSettings: project.fx,
    progress: 0,
    aspectSet: chosenSet,
    chargeLevel: 0,
    preserveDrawingBuffer: true,
    manualStepping: true,
    fixedSize: { width, height },
  });

  const stream = compCanvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: aspect === '9:16' ? 4_200_000 : 5_500_000,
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
  stopPromise.catch(() => {});

  const dtSec = 1 / fps;
  const frameIntervalMs = Math.max(16, Math.round(1000 / fps));

  try {
    options.onProgress?.(2);
    await renderer.waitUntilAssetsReady(4500);
    if (options.signal?.aborted) {
      throw new Error('Video recording cancelled.');
    }

    recorder.start(250);

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (options.signal?.aborted) {
        throw new Error('Video recording cancelled.');
      }

      const normT = totalFrames > 1 ? frameIdx / (totalFrames - 1) : 0;
      const sweepProgress = evaluateLoopSweepProgress(normT);
      const elapsedSec = frameIdx * dtSec;

      renderer.renderFrameAt(elapsedSec, dtSec, sweepProgress);

      compCtx.fillStyle = '#080d14';
      compCtx.fillRect(0, 0, width, height);
      compCtx.drawImage(glCanvas, 0, 0, width, height);
      compCtx.drawImage(fxCanvas, 0, 0, width, height);

      const pct = Math.min(99, Math.max(3, Math.round(((frameIdx + 1) / totalFrames) * 98)));
      options.onProgress?.(pct);

      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, frameIntervalMs);
      });
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    options.onProgress?.(100);

    return {
      blob,
      mimeType,
      filename: buildLoopVideoFilename(
        project.slug || project.title,
        aspect,
        mimeType,
        durationSec
      ),
      width,
      height,
      durationSec,
      frameCount: totalFrames,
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
    renderer.destroy();
  }
}
