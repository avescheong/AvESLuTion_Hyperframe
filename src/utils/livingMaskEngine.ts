export const MASK_WIDTH = 320;
export const MASK_HEIGHT = 180;

export interface AutoMaskOptions {
  waterMoatPx: number;
  featherPx: number;
  grassRootTaper: number; // default 0.24 (bottom 24% fades smoothly to 0 at y = 1.0)
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Separable box blur on a single float channel buffer (0..1).
 */
export function boxBlurChannel(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return new Float32Array(src);

  const tmp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let k = x0; k <= x1; k++) {
        sum += src[row + k];
        count++;
      }
      tmp[row + x] = sum / Math.max(1, count);
    }
  }

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let k = y0; k <= y1; k++) {
        sum += tmp[k * width + x];
        count++;
      }
      dst[y * width + x] = sum / Math.max(1, count);
    }
  }

  return dst;
}

/**
 * Morphological erosion on a single channel (0..1) so water ripples stay safely
 * separated by a physical moat from grass tips and shorelines.
 */
export function erodeChannel(
  src: Float32Array,
  width: number,
  height: number,
  radiusPx: number
): Float32Array {
  const r = Math.max(0, Math.round(radiusPx));
  if (r === 0) return new Float32Array(src);

  const out = new Float32Array(width * height);
  const rSq = r * r;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let minVal = 1;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let ky = y0; ky <= y1; ky++) {
        const dy = ky - y;
        const row = ky * width;
        for (let kx = x0; kx <= x1; kx++) {
          const dx = kx - x;
          if (dx * dx + dy * dy > rSq) continue;
          const v = src[row + kx];
          if (v < minVal) minVal = v;
          if (minVal <= 0) break;
        }
        if (minVal <= 0) break;
      }
      out[y * width + x] = minVal;
    }
  }
  return out;
}

/**
 * Root-Anchor Bottom Taper: 0px shift at bottom edge y=1.0, rising smoothly
 * via pow((1 - y) / taperBand, 1.35) to organic wind sway at the foliage tips.
 */
export function computeRootAnchorFactor(normY: number, taperBand = 0.24): number {
  const band = Math.max(0.05, Math.min(0.5, taperBand));
  const distFromBottom = Math.max(0, 1 - normY);
  if (distFromBottom >= band) return 1;
  return Math.pow(distFromBottom / band, 1.35);
}

/**
 * Auto-segments a 3-channel RGB motion mask from KF1 RGBA pixels:
 *  - R: Eroded + feathered reflective water/liquid region
 *  - G: Root-anchored bottom foreground grass/foliage band
 *  - B: Edge-locked overhanging top-left & top-right canopy
 */
export function autoSegmentMaskRgba(
  kf1Rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options: AutoMaskOptions
): Uint8ClampedArray {
  const n = width * height;
  const rawR = new Float32Array(n);
  const rawG = new Float32Array(n);
  const rawB = new Float32Array(n);

  for (let y = 0; y < height; y++) {
    const ny = y / Math.max(1, height - 1);
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const nx = x / Math.max(1, width - 1);
      const idx = row + x;
      const o = idx * 4;
      const r = kf1Rgba[o];
      const g = kf1Rgba[o + 1];
      const b = kf1Rgba[o + 2];

      // R: Central reflective lake / liquid zone (y in 0.56..0.90, x in 0.14..0.86)
      if (ny >= 0.56 && ny <= 0.90 && nx >= 0.14 && nx <= 0.86) {
        const isBlueReflective = b >= g * 0.88 && b >= r * 0.92 && (b > 95 || (r + g + b) / 3 > 115);
        const isBrightMirror = (r + g + b) / 3 > 155 && Math.abs(r - b) < 60 && g - r < 35;
        if (isBlueReflective || isBrightMirror) {
          rawR[idx] = 1;
        }
      }

      // G: Bottom foreground foliage & grass tips (y >= 0.70, green dominant or dark botanical foreground)
      if (ny >= 0.70) {
        const isFoliage = g >= r * 0.95 && g >= b * 1.05 && g > 30;
        const isBottomEdge = ny >= 0.86 && rawR[idx] < 0.5;
        if (isFoliage || isBottomEdge) {
          rawG[idx] = computeRootAnchorFactor(ny, options.grassRootTaper);
        }
      }

      // B: Upper-left and upper-right overhanging canopy branches (y <= 0.54, edge corridors)
      if (ny <= 0.54 && (nx <= 0.31 || nx >= 0.69)) {
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const isCanopyFoliage = (g >= b * 0.92 && luma < 175) || luma < 95;
        if (isCanopyFoliage) {
          const edgeFade =
            nx <= 0.31
              ? Math.max(0, Math.min(1, (0.31 - nx) / 0.14))
              : Math.max(0, Math.min(1, (nx - 0.69) / 0.14));
          const vertFade = Math.max(0, Math.min(1, (0.54 - ny) / 0.14));
          rawB[idx] = edgeFade * vertFade;
        }
      }
    }
  }

  // Scale moat from 1280px display units into mask resolution
  const maskMoatRadius = Math.max(1, Math.round((options.waterMoatPx / 1280) * width * 1.4));
  const erodedR = erodeChannel(rawR, width, height, maskMoatRadius);
  const featherRadius = Math.max(1, Math.round(options.featherPx * 0.6));
  const smoothR = boxBlurChannel(erodedR, width, height, featherRadius);
  const smoothG = boxBlurChannel(rawG, width, height, Math.max(1, featherRadius));
  const smoothB = boxBlurChannel(rawB, width, height, Math.max(2, featherRadius + 1));

  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < height; y++) {
    const ny = y / Math.max(1, height - 1);
    const rootTaper = computeRootAnchorFactor(ny, options.grassRootTaper);
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const o = idx * 4;
      const gVal = smoothG[idx] * rootTaper;
      // Physical guard: zero out R wherever G foreground grass has presence
      const rVal = gVal > 0.08 ? 0 : smoothR[idx];
      const bVal = smoothB[idx];
      out[o] = clampByte(rVal * 255);
      out[o + 1] = clampByte(gVal * 255);
      out[o + 2] = clampByte(bVal * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Re-applies erosion moat and root-anchor taper to an existing RGBA mask buffer.
 */
export function refineExistingMaskRgba(
  maskRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: AutoMaskOptions
): Uint8ClampedArray {
  const n = width * height;
  const chR = new Float32Array(n);
  const chG = new Float32Array(n);
  const chB = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    chR[i] = maskRgba[o] / 255;
    chG[i] = maskRgba[o + 1] / 255;
    chB[i] = maskRgba[o + 2] / 255;
  }

  const moatRadius = Math.max(0, Math.round((options.waterMoatPx / 1280) * width * 1.1));
  const erodedR = erodeChannel(chR, width, height, moatRadius);
  const featherRadius = Math.max(0, Math.round(options.featherPx * 0.5));
  const finalR = featherRadius > 0 ? boxBlurChannel(erodedR, width, height, featherRadius) : erodedR;

  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < height; y++) {
    const ny = y / Math.max(1, height - 1);
    const rootTaper = computeRootAnchorFactor(ny, options.grassRootTaper);
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const o = idx * 4;
      const gVal = chG[idx] * (ny >= 0.72 ? rootTaper : 1);
      const rVal = gVal > 0.1 ? 0 : finalR[idx];
      out[o] = clampByte(rVal * 255);
      out[o + 1] = clampByte(gVal * 255);
      out[o + 2] = clampByte(chB[idx] * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Checks whether Red water pixels overlap Green foreground grass pixels.
 */
export function measureMaskMoatOverlap(
  maskRgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): { overlapPixels: number; waterPixels: number; grassPixels: number; canopyPixels: number } {
  let overlapPixels = 0;
  let waterPixels = 0;
  let grassPixels = 0;
  let canopyPixels = 0;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = maskRgba[o];
    const g = maskRgba[o + 1];
    const b = maskRgba[o + 2];
    if (r > 32) waterPixels++;
    if (g > 32) grassPixels++;
    if (b > 32) canopyPixels++;
    if (r > 48 && g > 48) overlapPixels++;
  }
  return { overlapPixels, waterPixels, grassPixels, canopyPixels };
}

export async function autoSegmentMaskFromImage(
  kf1Src: string,
  options: AutoMaskOptions
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load KF1 for auto-segmentation.'));
    el.src = kf1Src;
  });

  const canvas = document.createElement('canvas');
  canvas.width = MASK_WIDTH;
  canvas.height = MASK_HEIGHT;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  ctx.drawImage(img, 0, 0, MASK_WIDTH, MASK_HEIGHT);
  const srcData = ctx.getImageData(0, 0, MASK_WIDTH, MASK_HEIGHT).data;
  const segmented = autoSegmentMaskRgba(srcData, MASK_WIDTH, MASK_HEIGHT, options);
  const outImg = new ImageData(new Uint8ClampedArray(segmented), MASK_WIDTH, MASK_HEIGHT);
  ctx.putImageData(outImg, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Clamps normalized [0..1, 0..1] foreground occlusion polygon vertices safely.
 */
export function normalizeOcclusionPolygon(
  points: Array<[number, number]>
): Array<[number, number]> {
  if (!Array.isArray(points)) return [];
  const out: Array<[number, number]> = [];
  for (const pt of points) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const x = Number(pt[0]);
    const y = Number(pt[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push([Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))]);
  }
  return out;
}

/**
 * Standard ray-casting point-in-polygon check in normalized [0..1] space.
 */
export function pointInPolygon(
  px: number,
  py: number,
  polygon: Array<[number, number]>
): boolean {
  if (!polygon || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Piecewise-linear interpolation of per-stage emitter collision radius across progress [0..1].
 */
export function interpolateStageRadius(
  radiiByStage: number[],
  progress: number
): number {
  if (!Array.isArray(radiiByStage) || radiiByStage.length === 0) return 0.2;
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  if (radiiByStage.length === 1) return Math.max(0.02, radiiByStage[0]);
  const scaled = clamped * (radiiByStage.length - 1);
  const idx0 = Math.min(radiiByStage.length - 1, Math.floor(scaled));
  const idx1 = Math.min(radiiByStage.length - 1, idx0 + 1);
  const localT = scaled - idx0;
  const r0 = radiiByStage[idx0] ?? 0.2;
  const r1 = radiiByStage[idx1] ?? r0;
  return Math.max(0.02, r0 + (r1 - r0) * localT);
}

let cachedOcclusionCanvas: HTMLCanvasElement | null = null;
let cachedOcclusionKey = '';

function buildOcclusionCacheKey(
  width: number,
  height: number,
  polygon: Array<[number, number]>,
  blurVal: number,
  brushOverlay?: HTMLCanvasElement | HTMLImageElement | null
): string {
  const polyStr = polygon.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`).join(';');
  const brushKey = brushOverlay
    ? brushOverlay instanceof HTMLImageElement
      ? brushOverlay.src.slice(0, 64)
      : `canvas:${brushOverlay.width}x${brushOverlay.height}`
    : '';
  return `${width}x${height}|${blurVal.toFixed(1)}|${polyStr}|${brushKey}`;
}

/**
 * Punches out the foreground subject occlusion silhouette from an offscreen VFX canvas
 * using `destination-out` + `blur(featherPx)` with ZERO visible outline stroke.
 * Caches the pre-feathered silhouette offscreen so blur() never runs per-frame at 60 FPS.
 */
export function applyOcclusionMaskToCanvas(
  fxCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  polygon: Array<[number, number]>,
  featherPx = 2.5,
  brushOverlay?: HTMLCanvasElement | HTMLImageElement | null
): void {
  const hasPoly = Array.isArray(polygon) && polygon.length >= 3;
  const hasBrush = Boolean(brushOverlay);
  if (!hasPoly && !hasBrush) return;

  const blurVal = Math.max(0, Math.min(12, Number.isFinite(featherPx) ? featherPx : 2.5));

  // Fast cached path in browser environments (avoids per-frame Canvas2D Gaussian blur stall)
  if (typeof document !== 'undefined' && width > 0 && height > 0) {
    const isMutableCanvasBrush =
      typeof HTMLCanvasElement !== 'undefined' && brushOverlay instanceof HTMLCanvasElement;
    const key = buildOcclusionCacheKey(width, height, hasPoly ? polygon : [], blurVal, brushOverlay);
    if (!cachedOcclusionCanvas) {
      cachedOcclusionCanvas = document.createElement('canvas');
    }
    if (
      isMutableCanvasBrush ||
      cachedOcclusionKey !== key ||
      cachedOcclusionCanvas.width !== width ||
      cachedOcclusionCanvas.height !== height
    ) {
      cachedOcclusionCanvas.width = width;
      cachedOcclusionCanvas.height = height;
      const mCtx = cachedOcclusionCanvas.getContext('2d');
      if (mCtx) {
        mCtx.clearRect(0, 0, width, height);
        if (blurVal > 0 && 'filter' in mCtx) {
          mCtx.filter = `blur(${blurVal.toFixed(1)}px)`;
        }
        mCtx.fillStyle = '#000000';
        if (hasPoly) {
          mCtx.beginPath();
          polygon.forEach(([nx, ny], idx) => {
            const x = nx * width;
            const y = ny * height;
            if (idx === 0) mCtx.moveTo(x, y);
            else mCtx.lineTo(x, y);
          });
          mCtx.closePath();
          mCtx.fill(); // Fill ONLY — NEVER stroke() so zero colored outline appears around the subject
        }
        if (brushOverlay) {
          mCtx.drawImage(brushOverlay, 0, 0, width, height);
        }
        if ('filter' in mCtx) {
          mCtx.filter = 'none';
        }
        cachedOcclusionKey = isMutableCanvasBrush ? '' : key;
      }
    }

    fxCtx.save();
    fxCtx.globalCompositeOperation = 'destination-out';
    fxCtx.drawImage(cachedOcclusionCanvas, 0, 0);
    fxCtx.restore();
    return;
  }

  // Direct fallback (headless/non-DOM contexts)
  fxCtx.save();
  fxCtx.globalCompositeOperation = 'destination-out';
  if (blurVal > 0 && 'filter' in fxCtx) {
    fxCtx.filter = `blur(${blurVal.toFixed(1)}px)`;
  }
  fxCtx.fillStyle = '#000000';

  if (hasPoly) {
    fxCtx.beginPath();
    polygon.forEach(([nx, ny], idx) => {
      const x = nx * width;
      const y = ny * height;
      if (idx === 0) fxCtx.moveTo(x, y);
      else fxCtx.lineTo(x, y);
    });
    fxCtx.closePath();
    fxCtx.fill();
  }

  if (brushOverlay) {
    fxCtx.drawImage(brushOverlay, 0, 0, width, height);
  }

  if ('filter' in fxCtx) {
    fxCtx.filter = 'none';
  }
  fxCtx.restore();
}


