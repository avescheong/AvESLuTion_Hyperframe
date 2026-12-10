import type { DriftMetrics } from '../types/livingHyperframe';

export const DRIFT_MAE_TARGET = 10;
export const DRIFT_EDGE_CORR_TARGET = 0.88;
export const DRIFT_LIGHTING_SHIFT_MAE_MAX = 18;
export const DRIFT_LIGHTING_SHIFT_CORR_MIN = 0.92;

export function evaluateDriftStatus(
  mae: number,
  edgeCorrelation: number
): DriftMetrics['status'] {
  if (mae < DRIFT_MAE_TARGET && edgeCorrelation >= DRIFT_EDGE_CORR_TARGET) {
    return 'locked';
  }
  // Dramatic lighting shifts (e.g. Dawn -> Aurora/Starlight) preserve geometry with very high Sobel edge correlation
  if (edgeCorrelation >= DRIFT_LIGHTING_SHIFT_CORR_MIN && mae < DRIFT_LIGHTING_SHIFT_MAE_MAX) {
    return 'locked';
  }
  if (
    (mae <= 12.5 && edgeCorrelation >= 0.85) ||
    (edgeCorrelation >= 0.89 && mae < 22)
  ) {
    return 'borderline';
  }
  return 'warning';
}

/**
 * Pure pixel-level Camera-Lock Drift Auditor.
 * Computes:
 *   1. Static-Region MAE (0..255) on luminance-normalized structural regions
 *      (accounting for global daylight brightness shift so genuine lighting-only changes pass).
 *   2. Global Edge-Lock Correlation (Pearson correlation of Sobel gradient magnitudes).
 */
export function computeDriftMetricsFromRgba(
  baseRgba: Uint8ClampedArray | Uint8Array,
  targetRgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  maskRgba?: Uint8ClampedArray | Uint8Array | null
): DriftMetrics {
  const pixelCount = width * height;
  if (
    pixelCount === 0 ||
    baseRgba.length < pixelCount * 4 ||
    targetRgba.length < pixelCount * 4
  ) {
    return {
      mae: 255,
      edgeCorrelation: 0,
      status: 'warning',
      auditedAt: Date.now(),
      source: 'computed',
    };
  }

  const lumA = new Float32Array(pixelCount);
  const lumB = new Float32Array(pixelCount);

  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const la = 0.299 * baseRgba[o] + 0.587 * baseRgba[o + 1] + 0.114 * baseRgba[o + 2];
    const lb = 0.299 * targetRgba[o] + 0.587 * targetRgba[o + 1] + 0.114 * targetRgba[o + 2];
    lumA[i] = la;
    lumB[i] = lb;
    meanA += la;
    meanB += lb;
  }
  meanA /= pixelCount;
  meanB /= pixelCount;

  // Exposure-gain compensation so pure daylight warming/brightening does not falsely read as geometry drift
  const gain = meanB > 1 ? Math.max(0.7, Math.min(1.4, meanA / meanB)) : 1;

  // 1. Static-Region MAE (exclude high-motion R/G/B mask areas if mask is provided; focus on structural silhouettes)
  let maeSum = 0;
  let maeCount = 0;
  const hasMask = Boolean(maskRgba && maskRgba.length >= pixelCount * 4);
  for (let i = 0; i < pixelCount; i++) {
    if (hasMask && maskRgba) {
      const o = i * 4;
      const motion = Math.max(maskRgba[o], maskRgba[o + 1], maskRgba[o + 2]);
      if (motion > 110) continue;
    }
    const diff = Math.abs(lumA[i] - lumB[i] * gain);
    maeSum += diff;
    maeCount++;
  }
  const rawMae = maeCount > 0 ? maeSum / maeCount : 0;

  // 2. Global Sobel Edge-Lock Correlation
  const gradA = new Float32Array(pixelCount);
  const gradB = new Float32Array(pixelCount);
  let sumGA = 0;
  let sumGB = 0;
  let edgeCount = 0;

  for (let y = 1; y < height - 1; y++) {
    const rowUp = (y - 1) * width;
    const rowMid = y * width;
    const rowDn = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowMid + x;
      const gxA =
        -lumA[rowUp + x - 1] +
        lumA[rowUp + x + 1] -
        2 * lumA[rowMid + x - 1] +
        2 * lumA[rowMid + x + 1] -
        lumA[rowDn + x - 1] +
        lumA[rowDn + x + 1];
      const gyA =
        -lumA[rowUp + x - 1] -
        2 * lumA[rowUp + x] -
        lumA[rowUp + x + 1] +
        lumA[rowDn + x - 1] +
        2 * lumA[rowDn + x] +
        lumA[rowDn + x + 1];
      const mA = Math.hypot(gxA, gyA);

      const gxB =
        -lumB[rowUp + x - 1] +
        lumB[rowUp + x + 1] -
        2 * lumB[rowMid + x - 1] +
        2 * lumB[rowMid + x + 1] -
        lumB[rowDn + x - 1] +
        lumB[rowDn + x + 1];
      const gyB =
        -lumB[rowUp + x - 1] -
        2 * lumB[rowUp + x] -
        lumB[rowUp + x + 1] +
        lumB[rowDn + x - 1] +
        2 * lumB[rowDn + x] +
        lumB[rowDn + x + 1];
      const mB = Math.hypot(gxB, gyB);

      gradA[idx] = mA;
      gradB[idx] = mB;
      sumGA += mA;
      sumGB += mB;
      edgeCount++;
    }
  }

  const meanGA = edgeCount > 0 ? sumGA / edgeCount : 0;
  const meanGB = edgeCount > 0 ? sumGB / edgeCount : 0;

  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let y = 1; y < height - 1; y++) {
    const rowMid = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = rowMid + x;
      const da = gradA[idx] - meanGA;
      const db = gradB[idx] - meanGB;
      cov += da * db;
      varA += da * da;
      varB += db * db;
    }
  }

  let edgeCorrelation = 1;
  const denom = Math.sqrt(varA * varB);
  if (denom > 1e-6) {
    edgeCorrelation = Math.max(-1, Math.min(1, cov / denom));
  } else if (rawMae > 1) {
    edgeCorrelation = 0;
  }

  const mae = Number(rawMae.toFixed(2));
  const corr = Number(edgeCorrelation.toFixed(4));

  return {
    mae,
    edgeCorrelation: corr,
    status: evaluateDriftStatus(mae, corr),
    auditedAt: Date.now(),
    source: 'computed',
  };
}

function loadBrowserImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to load image: ${src.slice(0, 60)}`));
    img.src = src;
  });
}

export async function auditKeyframePairInBrowser(
  kf1Src: string,
  targetSrc: string,
  maskSrc?: string | null
): Promise<DriftMetrics> {
  const analysisW = 320;
  const analysisH = 180;

  const [imgA, imgB, maskImg] = await Promise.all([
    loadBrowserImage(kf1Src),
    loadBrowserImage(targetSrc),
    maskSrc ? loadBrowserImage(maskSrc).catch(() => null) : Promise.resolve(null),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = analysisW;
  canvas.height = analysisH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for drift audit.');
  }

  ctx.clearRect(0, 0, analysisW, analysisH);
  ctx.drawImage(imgA, 0, 0, analysisW, analysisH);
  const dataA = ctx.getImageData(0, 0, analysisW, analysisH).data;

  ctx.clearRect(0, 0, analysisW, analysisH);
  ctx.drawImage(imgB, 0, 0, analysisW, analysisH);
  const dataB = ctx.getImageData(0, 0, analysisW, analysisH).data;

  let maskData: Uint8ClampedArray | null = null;
  if (maskImg) {
    ctx.clearRect(0, 0, analysisW, analysisH);
    ctx.drawImage(maskImg, 0, 0, analysisW, analysisH);
    maskData = ctx.getImageData(0, 0, analysisW, analysisH).data;
  }

  return computeDriftMetricsFromRgba(dataA, dataB, analysisW, analysisH, maskData);
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Pure cover-fit crop rectangle calculator with configurable normalized focal point [0..1].
 * Ideal for adapting 16:9 desktop plates into 9:16 mobile plates without losing the subject.
 */
export function computeFocalCoverCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
  focalX = 0.5,
  focalY = 0.5
): CropRect {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const safeDstW = Math.max(1, targetWidth);
  const safeDstH = Math.max(1, targetHeight);
  const fx = Number.isFinite(focalX) ? Math.min(1, Math.max(0, focalX)) : 0.5;
  const fy = Number.isFinite(focalY) ? Math.min(1, Math.max(0, focalY)) : 0.5;

  const srcAspect = safeSrcW / safeSrcH;
  const dstAspect = safeDstW / safeDstH;

  if (srcAspect > dstAspect) {
    const sw = safeSrcH * dstAspect;
    const maxOffset = Math.max(0, safeSrcW - sw);
    return {
      sx: Math.round(maxOffset * fx * 100) / 100,
      sy: 0,
      sw: Math.round(sw * 100) / 100,
      sh: safeSrcH,
    };
  }
  const sh = safeSrcW / dstAspect;
  const maxOffset = Math.max(0, safeSrcH - sh);
  return {
    sx: 0,
    sy: Math.round(maxOffset * fy * 100) / 100,
    sw: safeSrcW,
    sh: Math.round(sh * 100) / 100,
  };
}

export async function normalizeImageToWebp(
  source: File | Blob | string,
  targetWidth = 1280,
  targetHeight = 720,
  quality = 0.86,
  focalX = 0.5,
  focalY = 0.5
): Promise<{ dataUrl: string; bytes: number; width: number; height: number }> {
  const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await loadBrowserImage(objectUrl);
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const { sx, sy, sw, sh } = computeFocalCoverCropRect(
      img.naturalWidth,
      img.naturalHeight,
      targetWidth,
      targetHeight,
      focalX,
      focalY
    );
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    const base64 = dataUrl.split(',')[1] || '';
    const bytes = Math.round((base64.length * 3) / 4);
    return { dataUrl, bytes, width: targetWidth, height: targetHeight };
  } finally {
    if (typeof source !== 'string') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function sliceContactSheetGrid(
  source: File | Blob | string,
  cols: number,
  rows: number,
  targetWidth = 1280,
  targetHeight = 720
): Promise<{ dataUrl: string; bytes: number; width: number; height: number }[]> {
  const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await loadBrowserImage(objectUrl);
    const cellW = img.naturalWidth / cols;
    const cellH = img.naturalHeight / rows;
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const slices: { dataUrl: string; bytes: number; width: number; height: number }[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.clearRect(0, 0, targetWidth, targetHeight);
        // Trim 1% inset per cell to avoid contact-sheet divider lines
        const padX = cellW * 0.01;
        const padY = cellH * 0.01;
        ctx.drawImage(
          img,
          c * cellW + padX,
          r * cellH + padY,
          cellW - padX * 2,
          cellH - padY * 2,
          0,
          0,
          targetWidth,
          targetHeight
        );
        let dataUrl = canvas.toDataURL('image/webp', 0.86);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        }
        const base64 = dataUrl.split(',')[1] || '';
        slices.push({
          dataUrl,
          bytes: Math.round((base64.length * 3) / 4),
          width: targetWidth,
          height: targetHeight,
        });
      }
    }
    return slices;
  } finally {
    if (typeof source !== 'string') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
