import type { KeyframeStage, LivingProject } from '../types/livingHyperframe';
import { ensureDualAspectSets } from './livingCatalog';
import { cloneProjectSnapshot } from './studioWorkspaceUtils';

export type WebOptimizerPreset = 'original' | 'balanced' | 'ultra-light';

export interface WebOptimizerPresetSpec {
  id: WebOptimizerPreset;
  label: string;
  shortLabel: string;
  webpQuality: number;
  maxWidth16x9: number;
  maxWidth9x16: number;
  description: string;
}

export const WEB_OPTIMIZER_PRESETS: Record<WebOptimizerPreset, WebOptimizerPresetSpec> = {
  original: {
    id: 'original',
    label: 'Original Quality',
    shortLabel: 'Original',
    webpQuality: 1,
    maxWidth16x9: 4096,
    maxWidth9x16: 4096,
    description: 'Keep uploaded keyframes untouched at full fidelity.',
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced Web (WebP 84%)',
    shortLabel: 'Balanced',
    webpQuality: 0.84,
    maxWidth16x9: 1440,
    maxWidth9x16: 900,
    description: 'Crisp web quality while cutting typical bundle weight by 25–45%.',
  },
  'ultra-light': {
    id: 'ultra-light',
    label: 'Ultra-Light (WebP 68%)',
    shortLabel: 'Ultra-Light',
    webpQuality: 0.68,
    maxWidth16x9: 1152,
    maxWidth9x16: 720,
    description: 'Maximum speed for mobile landing pages and strict payload budgets.',
  },
};

export interface OptimizationSavingsSummary {
  originalBytes: number;
  optimizedBytes: number;
  savedBytes: number;
  savedPercent: number;
}

export interface OptimizedProjectResult {
  preset: WebOptimizerPreset;
  project: LivingProject;
  summary: OptimizationSavingsSummary;
  platesProcessed: number;
}

export interface ReencodedPlateResult {
  dataUrl: string;
  bytes: number;
  width: number;
  height: number;
}

export type PlateReencoderFn = (
  src: string,
  options: { maxWidth: number; quality: number; fallbackOriginalBytes: number }
) => Promise<{
  originalBytes: number;
  reencoded: ReencodedPlateResult;
}>;

/**
 * Calculates non-negative byte and percentage savings between original and optimized payloads.
 */
export function computeOptimizationSavings(
  originalBytes: number,
  optimizedBytes: number
): OptimizationSavingsSummary {
  const safeOrig = Math.max(0, Math.round(originalBytes));
  const safeOpt = Math.max(0, Math.round(optimizedBytes));
  const savedBytes = Math.max(0, safeOrig - safeOpt);
  const savedPercent = safeOrig > 0 ? Math.round((savedBytes / safeOrig) * 100) : 0;
  return {
    originalBytes: safeOrig,
    optimizedBytes: safeOpt,
    savedBytes,
    savedPercent,
  };
}

/**
 * Downscales dimensions cleanly to fit maxWidth without ever upscaling.
 */
export function computeResizedDimensions(
  width: number,
  height: number,
  maxWidth: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (safeW <= maxWidth) {
    return { width: safeW, height: safeH };
  }
  const scale = maxWidth / safeW;
  return {
    width: Math.max(1, Math.round(maxWidth)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function estimateDataUrlBytes(src: string): number {
  const commaIdx = src.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64Len = src.length - commaIdx - 1;
  return Math.max(0, Math.round((b64Len * 3) / 4));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to decode image for optimization: ${src}`));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas WebP encoding returned empty output.'));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read optimized image bytes.'));
    reader.readAsDataURL(blob);
  });
}

async function measureOriginalSourceBytes(src: string, fallbackBytes: number): Promise<number> {
  if (src.startsWith('data:')) {
    return estimateDataUrlBytes(src) || fallbackBytes;
  }
  try {
    const resp = await fetch(src);
    if (resp.ok) {
      const buf = await resp.arrayBuffer();
      if (buf.byteLength > 0) return buf.byteLength;
    }
  } catch {
    // ignore fetch error and fall back to metadata size
  }
  return fallbackBytes;
}

/**
 * Default browser canvas WebP re-encoder for a single plate image.
 */
export const browserReencodePlateToWebp: PlateReencoderFn = async (
  src,
  { maxWidth, quality, fallbackOriginalBytes }
) => {
  const [originalBytes, img] = await Promise.all([
    measureOriginalSourceBytes(src, fallbackOriginalBytes),
    loadImage(src),
  ]);

  const natW = img.naturalWidth || 1280;
  const natH = img.naturalHeight || 720;
  const { width, height } = computeResizedDimensions(natW, natH, maxWidth);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for WebP optimization.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  if (blob.type !== 'image/webp') {
    // Fallback to JPEG if browser lacks WebP canvas encoder
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }
  const dataUrl = await blobToDataUrl(blob);

  return {
    originalBytes: originalBytes || blob.size,
    reencoded: {
      dataUrl,
      bytes: blob.size,
      width,
      height,
    },
  };
};

/**
 * Produces a non-destructive optimized copy of a LivingProject with plates re-encoded
 * according to the selected WebOptimizerPreset. Never replaces a plate if the re-encoded
 * version is larger than the original.
 */
export async function optimizeProjectPlatesForExport(
  project: LivingProject,
  preset: WebOptimizerPreset,
  reencoder: PlateReencoderFn = browserReencodePlateToWebp
): Promise<OptimizedProjectResult> {
  const cloned = cloneProjectSnapshot(project);
  const aspectSets = ensureDualAspectSets(cloned);

  const countExistingBytes = (stages: KeyframeStage[]) =>
    stages.reduce((acc, st) => acc + (st.imageSrc ? st.imageBytes || 0 : 0), 0);

  if (preset === 'original') {
    const total =
      countExistingBytes(aspectSets['16:9'].stages) +
      countExistingBytes(aspectSets['9:16'].stages);
    return {
      preset,
      project: cloned,
      summary: computeOptimizationSavings(total, total),
      platesProcessed: 0,
    };
  }

  const spec = WEB_OPTIMIZER_PRESETS[preset];
  const cache = new Map<
    string,
    {
      originalBytes: number;
      keptSrc: string;
      keptBytes: number;
      keptWidth?: number;
      keptHeight?: number;
    }
  >();

  let totalOriginal = 0;
  let totalOptimized = 0;
  let platesProcessed = 0;

  const processStages = async (
    stages: KeyframeStage[],
    maxWidth: number
  ): Promise<KeyframeStage[]> => {
    const next: KeyframeStage[] = [];
    for (const st of stages) {
      if (!st.imageSrc) {
        next.push(st);
        continue;
      }
      const cacheKey = `${maxWidth}|${spec.webpQuality}|${st.imageSrc}`;
      let entry = cache.get(cacheKey);
      if (!entry) {
        const res = await reencoder(st.imageSrc, {
          maxWidth,
          quality: spec.webpQuality,
          fallbackOriginalBytes: st.imageBytes || 140_000,
        });
        const useReencoded =
          res.reencoded.bytes > 0 && res.reencoded.bytes < res.originalBytes;
        entry = {
          originalBytes: res.originalBytes,
          keptSrc: useReencoded ? res.reencoded.dataUrl : st.imageSrc,
          keptBytes: useReencoded ? res.reencoded.bytes : res.originalBytes,
          keptWidth: useReencoded ? res.reencoded.width : st.imageWidth,
          keptHeight: useReencoded ? res.reencoded.height : st.imageHeight,
        };
        cache.set(cacheKey, entry);
      }

      totalOriginal += entry.originalBytes;
      totalOptimized += entry.keptBytes;
      platesProcessed += 1;

      next.push({
        ...st,
        imageSrc: entry.keptSrc,
        imageBytes: entry.keptBytes,
        imageWidth: entry.keptWidth ?? st.imageWidth,
        imageHeight: entry.keptHeight ?? st.imageHeight,
      });
    }
    return next;
  };

  const next16 = await processStages(aspectSets['16:9'].stages, spec.maxWidth16x9);
  const next9 = await processStages(aspectSets['9:16'].stages, spec.maxWidth9x16);

  cloned.stages = next16;
  cloned.aspectSets = {
    '16:9': { ...aspectSets['16:9'], stages: next16 },
    '9:16': { ...aspectSets['9:16'], stages: next9 },
  };

  return {
    preset,
    project: cloned,
    summary: computeOptimizationSavings(totalOriginal, totalOptimized),
    platesProcessed,
  };
}
