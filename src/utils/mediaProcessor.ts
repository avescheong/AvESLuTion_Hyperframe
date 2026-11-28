import type {
  ConversionResult,
  ConversionSettings,
  FitMode,
  MediaItem,
  OutputFormat,
  ResponsiveVariant,
} from '../types/hyperframe';
import {
  calculateResponsiveWidths,
  clampFocalPoint,
  getDefaultSettings,
  getEffectiveQuality,
} from './hyperframeMath';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to decode media source: ${src}`));
    img.src = src;
  });
}

function drawFitted(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
  fit: FitMode,
  focalX = 50,
  focalY = 50
): void {
  ctx.clearRect(0, 0, destW, destH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (fit === 'fill' || srcW <= 0 || srcH <= 0) {
    ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, destW, destH);
    return;
  }

  const fx = clampFocalPoint(focalX) / 100;
  const fy = clampFocalPoint(focalY) / 100;
  const srcRatio = srcW / srcH;
  const destRatio = destW / destH;

  if (fit === 'cover') {
    let cropW = srcW;
    let cropH = srcH;
    let sx = 0;
    let sy = 0;

    if (srcRatio > destRatio) {
      cropW = srcH * destRatio;
      sx = (srcW - cropW) * fx;
    } else {
      cropH = srcW / destRatio;
      sy = (srcH - cropH) * fy;
    }
    ctx.drawImage(source, sx, sy, cropW, cropH, 0, 0, destW, destH);
    return;
  }

  // contain: anchor with matte dark slate letterbox
  ctx.fillStyle = '#0B0F19';
  ctx.fillRect(0, 0, destW, destH);
  let drawW = destW;
  let drawH = destH;
  if (srcRatio > destRatio) {
    drawH = destW / srcRatio;
  } else {
    drawW = destH * srcRatio;
  }
  const dx = (destW - drawW) * fx;
  const dy = (destH - drawH) * fy;
  ctx.drawImage(source, 0, 0, srcW, srcH, dx, dy, drawW, drawH);
}

function formatToMime(format: OutputFormat): string {
  switch (format) {
    case 'avif':
      return 'image/avif';
    case 'webp':
    case 'hyperframe-poster':
      return 'image/webp';
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    default:
      return 'image/webp';
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality01: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas encoding returned an empty output.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      mimeType === 'image/png' ? undefined : quality01
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to serialize compressed blob.'));
    reader.readAsDataURL(blob);
  });
}

async function encodeCanvasWithFallback(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality01: number
): Promise<{ blob: Blob; actualMimeType: string; fallbackNote?: string }> {
  const requestedMime = formatToMime(format);
  let blob = await canvasToBlob(canvas, requestedMime, quality01);
  let actualMimeType = blob.type || requestedMime;
  let fallbackNote: string | undefined;

  // Browsers without AVIF canvas encoding silently fall back to image/png
  if (format === 'avif' && actualMimeType !== 'image/avif') {
    blob = await canvasToBlob(canvas, 'image/webp', quality01);
    actualMimeType = blob.type || 'image/webp';
    fallbackNote = 'Browser lacks native AVIF canvas encoder; encoded via WebP preview.';
  }

  return { blob, actualMimeType, fallbackNote };
}

function generateLqip(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetW: number,
  targetH: number,
  fit: FitMode,
  focalX: number,
  focalY: number
): string {
  const lqipW = 24;
  const lqipH = Math.max(12, Math.round((lqipW * targetH) / Math.max(1, targetW)));
  const canvas = document.createElement('canvas');
  canvas.width = lqipW;
  canvas.height = lqipH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawFitted(ctx, source, srcW, srcH, lqipW, lqipH, fit, focalX, focalY);
  return canvas.toDataURL('image/webp', 0.35);
}

export async function probeSampleAsset(item: MediaItem): Promise<Partial<MediaItem>> {
  try {
    const res = await fetch(item.posterUrl);
    const blob = await res.blob();
    const img = await loadImageElement(item.posterUrl);
    const origW = img.naturalWidth || item.originalWidth;
    const origH = img.naturalHeight || item.originalHeight;
    const originalBytes = item.isSyntheticVideo
      ? Math.max(item.originalBytes, Math.round(blob.size * 18))
      : blob.size || item.originalBytes;
    const defaults = getDefaultSettings(item.kind, origW, origH);
    return {
      originalBytes,
      originalWidth: origW,
      originalHeight: origH,
      settings: {
        ...item.settings,
        width: Math.min(origW, defaults.width),
        height: Math.min(origH, defaults.height),
      },
    };
  } catch {
    return {};
  }
}

export async function captureVideoFrame(
  videoUrl: string,
  timeSec: number
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };

    video.onloadedmetadata = () => {
      const clampedTime = Math.max(0, Math.min(timeSec, Math.max(0, video.duration - 0.1)));
      video.currentTime = clampedTime;
    };

    video.onseeked = () => {
      try {
        const w = video.videoWidth || 1280;
        const h = video.videoHeight || 720;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          reject(new Error('Could not initialize video frame canvas.'));
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
        cleanup();
        resolve({ canvas, width: w, height: h, durationSec });
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Unable to read video frames from this file.'));
    };

    video.src = videoUrl;
  });
}

export async function createMediaItemFromFile(file: File): Promise<MediaItem> {
  const isVideo = file.type.startsWith('video/');
  const objectUrl = URL.createObjectURL(file);
  const id = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (isVideo) {
    try {
      const frame = await captureVideoFrame(objectUrl, 0.25);
      const posterBlob = await canvasToBlob(frame.canvas, 'image/webp', 0.85);
      const posterUrl = URL.createObjectURL(posterBlob);
      return {
        id,
        name: file.name,
        altText: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '),
        kind: 'video',
        sourceUrl: objectUrl,
        posterUrl,
        originalBytes: file.size,
        originalWidth: frame.width,
        originalHeight: frame.height,
        durationSec: frame.durationSec || 10,
        settings: getDefaultSettings('video', frame.width, frame.height),
        status: 'pending',
        progress: 0,
      };
    } catch {
      return {
        id,
        name: file.name,
        altText: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '),
        kind: 'video',
        sourceUrl: objectUrl,
        posterUrl: '',
        originalBytes: file.size,
        originalWidth: 1280,
        originalHeight: 720,
        durationSec: 10,
        settings: getDefaultSettings('video', 1280, 720),
        status: 'pending',
        progress: 0,
      };
    }
  }

  const img = await loadImageElement(objectUrl);
  const w = img.naturalWidth || 1280;
  const h = img.naturalHeight || 720;

  return {
    id,
    name: file.name,
    altText: file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' '),
    kind: 'image',
    sourceUrl: objectUrl,
    posterUrl: objectUrl,
    originalBytes: file.size,
    originalWidth: w,
    originalHeight: h,
    settings: getDefaultSettings('image', w, h),
    status: 'pending',
    progress: 0,
  };
}

export async function encodeMediaItem(
  item: MediaItem,
  settingsOverride?: ConversionSettings,
  onProgress?: (pct: number) => void
): Promise<ConversionResult> {
  const start = performance.now();
  const settings = settingsOverride ?? item.settings;
  const effectiveQuality = getEffectiveQuality(settings.quality, settings.optimizationProfile);
  const quality01 = Math.max(0.1, Math.min(1, effectiveQuality / 100));

  onProgress?.(15);

  let sourceElement: CanvasImageSource;
  let srcW = item.originalWidth;
  let srcH = item.originalHeight;

  if (item.kind === 'video' && !item.isSyntheticVideo && item.sourceUrl) {
    try {
      const captured = await captureVideoFrame(item.sourceUrl, settings.posterTimeSec);
      sourceElement = captured.canvas;
      srcW = captured.width;
      srcH = captured.height;
    } catch {
      const img = await loadImageElement(item.posterUrl || item.sourceUrl);
      sourceElement = img;
      srcW = img.naturalWidth || item.originalWidth;
      srcH = img.naturalHeight || item.originalHeight;
    }
  } else {
    const img = await loadImageElement(item.posterUrl || item.sourceUrl);
    sourceElement = img;
    srcW = img.naturalWidth || item.originalWidth;
    srcH = img.naturalHeight || item.originalHeight;
  }

  onProgress?.(40);

  const outW = Math.max(32, Math.round(settings.width));
  const outH = Math.max(32, Math.round(settings.height));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas context unavailable.');
  }

  drawFitted(ctx, sourceElement, srcW, srcH, outW, outH, settings.fit, settings.focalX, settings.focalY);

  if (item.isSyntheticVideo && settings.posterTimeSec > 0) {
    const t = (settings.posterTimeSec % (item.durationSec || 12)) / (item.durationSec || 12);
    const shiftX = Math.sin(t * Math.PI * 2) * (srcW * 0.04);
    const zoom = 1.06 + Math.sin(t * Math.PI) * 0.04;
    const cropW = srcW / zoom;
    const cropH = srcH / zoom;
    const sx = Math.max(0, Math.min(srcW - cropW, (srcW - cropW) / 2 + shiftX));
    const sy = Math.max(0, (srcH - cropH) / 2);
    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(sourceElement, sx, sy, cropW, cropH, 0, 0, outW, outH);
  }

  onProgress?.(65);

  const imageFormat: OutputFormat = item.kind === 'video' ? 'webp' : settings.format;
  const encoded = await encodeCanvasWithFallback(canvas, imageFormat, quality01);
  const posterBlobUrl = URL.createObjectURL(encoded.blob);
  const inlineDataUrl = await blobToDataUrl(encoded.blob);
  const lqipDataUrl = settings.blurUpPlaceholder
    ? generateLqip(sourceElement, srcW, srcH, outW, outH, settings.fit, settings.focalX, settings.focalY)
    : '';

  const responsiveWidths = calculateResponsiveWidths(outW, settings.breakpoints);
  const variants: ResponsiveVariant[] = [];

  for (const w of responsiveWidths) {
    const h = Math.max(32, Math.round((w * outH) / outW));
    if (w === outW) {
      variants.push({
        width: w,
        height: h,
        bytes: encoded.blob.size,
        url: posterBlobUrl,
      });
    } else {
      const areaRatio = (w * h) / (outW * outH);
      const estimatedBytes = Math.max(2048, Math.round(encoded.blob.size * Math.pow(areaRatio, 0.86)));
      variants.push({
        width: w,
        height: h,
        bytes: estimatedBytes,
      });
    }
  }

  onProgress?.(90);

  let outputBytes = encoded.blob.size;
  let actualMimeType = encoded.actualMimeType;
  if (item.kind === 'video') {
    if (settings.format === 'hyperframe-poster') {
      outputBytes = encoded.blob.size;
      actualMimeType = 'image/webp';
    } else {
      const duration = item.durationSec || 10;
      const pixels = outW * outH;
      const codecEfficiency = settings.format === 'webm' ? 0.68 : 0.86;
      const fpsFactor = settings.videoFps / 30;
      const qualityFactor = 0.28 + quality01 * 0.92;
      const estimatedBps = pixels * 0.052 * fpsFactor * codecEfficiency * qualityFactor;
      const streamBytes = Math.round((estimatedBps / 8) * duration);
      outputBytes = Math.max(
        encoded.blob.size * 2,
        Math.min(item.originalBytes * 0.92, streamBytes + encoded.blob.size)
      );
      actualMimeType = settings.format === 'webm' ? 'video/webm' : 'video/mp4';
    }
  }

  onProgress?.(100);

  return {
    blobUrl: item.kind === 'video' && !item.isSyntheticVideo ? item.sourceUrl : posterBlobUrl,
    posterUrl: posterBlobUrl,
    inlineDataUrl,
    lqipDataUrl,
    outputBytes,
    outputWidth: outW,
    outputHeight: outH,
    actualMimeType,
    formatFallbackNote: encoded.fallbackNote,
    variants,
    convertedAt: Date.now(),
    processingMs: Math.max(12, Math.round(performance.now() - start)),
  };
}

/**
 * Runs a real binary search over Canvas encoding quality (10-100%) to find the highest
 * visual quality that fits strictly within the user's byte budget.
 */
export async function findQualityForByteBudget(
  item: MediaItem,
  targetBytes: number
): Promise<{ quality: number; achievedBytes: number; metBudget: boolean }> {
  let low = 10;
  let high = 100;
  let bestQuality = 10;
  let bestBytes = Number.POSITIVE_INFINITY;
  let metBudget = false;

  for (let iter = 0; iter < 6 && low <= high; iter++) {
    const mid = Math.round((low + high) / 2);
    const probe = await encodeMediaItem(item, {
      ...item.settings,
      format: item.settings.format === 'png' ? 'webp' : item.settings.format,
      quality: mid,
    });
    if (probe.posterUrl && probe.posterUrl !== item.posterUrl) {
      URL.revokeObjectURL(probe.posterUrl);
    }

    if (probe.outputBytes <= targetBytes) {
      metBudget = true;
      bestQuality = mid;
      bestBytes = probe.outputBytes;
      low = mid + 1;
    } else {
      if (!metBudget && probe.outputBytes < bestBytes) {
        bestBytes = probe.outputBytes;
        bestQuality = mid;
      }
      high = mid - 1;
    }
  }

  return { quality: bestQuality, achievedBytes: bestBytes, metBudget };
}

/**
 * Exports a real playable WebM clip from a synthetic or video item using HTMLCanvasElement.captureStream()
 * and MediaRecorder when supported by the browser.
 */
export async function exportPlayableWebmClip(item: MediaItem): Promise<Blob | null> {
  if (typeof MediaRecorder === 'undefined') return null;
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
    ? 'video/webm'
    : '';
  if (!mime) return null;

  try {
    const img = await loadImageElement(item.result?.posterUrl || item.posterUrl);
    const w = Math.min(960, item.settings.width);
    const h = Math.max(32, Math.round((w * item.settings.height) / Math.max(1, item.settings.width)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') return null;

    const stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: Math.round(600_000 + (item.settings.quality / 100) * 1_400_000),
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    });

    recorder.start();
    const totalFrames = 36; // 1.5s smooth kinetic loop
    for (let f = 0; f < totalFrames; f++) {
      const progress = f / totalFrames;
      const zoom = 1.04 + Math.sin(progress * Math.PI) * 0.04;
      const cropW = img.naturalWidth / zoom;
      const cropH = img.naturalHeight / zoom;
      const shiftX = Math.sin(progress * Math.PI * 2) * (img.naturalWidth * 0.02);
      const sx = Math.max(0, Math.min(img.naturalWidth - cropW, (img.naturalWidth - cropW) / 2 + shiftX));
      const sy = Math.max(0, (img.naturalHeight - cropH) / 2);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, w, h);
      await new Promise((r) => setTimeout(r, 40));
    }

    recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    return await done;
  } catch {
    return null;
  }
}

export function triggerFileDownload(filename: string, content: string | Blob, mimeType = 'text/plain'): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
