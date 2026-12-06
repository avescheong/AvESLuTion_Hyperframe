import type { SpriteVariant } from '../types/livingHyperframe';

/**
 * Pure pixel-level solid-backdrop cutout helper (unit-testable in Node).
 * Converts near-black or near-white studio backdrops to transparent alpha with soft edge feathering.
 */
export function applySolidBackdropCutoutRgba(
  rgba: Uint8ClampedArray,
  mode: 'pure-black' | 'pure-white' | 'auto' = 'auto',
  threshold = 28
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (out.length < 4) return out;

  // Determine effective key mode from corner pixels if auto
  let effectiveMode: 'pure-black' | 'pure-white' | 'keep-alpha' = 'pure-black';
  let hasExistingTransparency = false;
  for (let i = 3; i < out.length; i += 4) {
    if (out[i] < 240) {
      hasExistingTransparency = true;
      break;
    }
  }

  if (mode === 'auto') {
    if (hasExistingTransparency) {
      effectiveMode = 'keep-alpha';
    } else {
      const cornerLum = (out[0] + out[1] + out[2]) / 3;
      effectiveMode = cornerLum > 200 ? 'pure-white' : 'pure-black';
    }
  } else {
    effectiveMode = hasExistingTransparency ? 'keep-alpha' : mode;
  }

  if (effectiveMode === 'keep-alpha') return out;

  const softBand = Math.max(12, threshold);
  for (let i = 0; i < out.length; i += 4) {
    const r = out[i];
    const g = out[i + 1];
    const b = out[i + 2];
    const a = out[i + 3];
    if (a === 0) continue;

    if (effectiveMode === 'pure-black') {
      const dist = Math.max(r, g, b);
      if (dist <= threshold) {
        out[i + 3] = 0;
      } else if (dist < threshold + softBand) {
        const factor = (dist - threshold) / softBand;
        out[i + 3] = Math.round(a * factor);
      }
    } else {
      const dist = Math.max(255 - r, 255 - g, 255 - b);
      if (dist <= threshold) {
        out[i + 3] = 0;
      } else if (dist < threshold + softBand) {
        const factor = (dist - threshold) / softBand;
        out[i + 3] = Math.round(a * factor);
      }
    }
  }
  return out;
}

/**
 * Browser-side ingest for a returned Gemini sprite image (or pre-transparent PNG/WebP).
 * Scales to max 320px square and removes solid studio background if opaque.
 */
export async function ingestSpriteCutoutInBrowser(
  file: File | Blob,
  name: string,
  backdropMode: 'pure-black' | 'pure-white' | 'auto' = 'auto'
): Promise<SpriteVariant> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode sprite image.'));
      el.src = objectUrl;
    });
    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(32, Math.round((img.naturalWidth || 256) * scale));
    const h = Math.max(32, Math.round((img.naturalHeight || 256) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, w, h);

    const imgData = ctx.getImageData(0, 0, w, h);
    const keyed = applySolidBackdropCutoutRgba(imgData.data, backdropMode, 26);
    imgData.data.set(keyed);
    ctx.putImageData(imgData, 0, 0);

    const dataUrl = canvas.toDataURL('image/webp', 0.92);
    return {
      id: `sprite-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.replace(/\.[^.]+$/, '') || 'Sprite Variant',
      dataUrl: dataUrl.startsWith('data:image/webp')
        ? dataUrl
        : canvas.toDataURL('image/png'),
      width: w,
      height: h,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Generates a ready-to-test procedural pack of 4 transparent photorealistic-style volcanic obsidian
 * rock sprites in the browser so users can immediately audition shatter physics before uploading custom art.
 */
export function generateProceduralRockSprites(): SpriteVariant[] {
  if (typeof document === 'undefined') return [];
  const variants: SpriteVariant[] = [];
  const seeds = [11, 29, 47, 73];
  const labels = [
    'Obsidian Shard A',
    'Basalt Chunk B',
    'Volcanic Core C',
    'Meteor Fragment D',
  ];

  for (let v = 0; v < seeds.length; v++) {
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    let seed = seeds[v];
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const cx = size / 2;
    const cy = size / 2;
    const pts: Array<[number, number]> = [];
    const sides = 10 + (v % 3);
    for (let i = 0; i < sides; i++) {
      const ang = (i / sides) * Math.PI * 2;
      const r = size * (0.28 + rand() * 0.14);
      pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
    }

    ctx.save();
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();

    // Layered basalt rock shading
    const grad = ctx.createRadialGradient(cx - 22, cy - 24, 10, cx, cy, size * 0.45);
    grad.addColorStop(0, '#5a6275');
    grad.addColorStop(0.45, '#2b303d');
    grad.addColorStop(0.85, '#151821');
    grad.addColorStop(1, '#090b10');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.clip();

    // Faceted rock planes & cracks
    for (let f = 0; f < 14; f++) {
      const fx = cx + (rand() - 0.5) * size * 0.65;
      const fy = cy + (rand() - 0.5) * size * 0.65;
      const fr = 12 + rand() * 28;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(148,163,184,0.14)' : 'rgba(5,7,12,0.42)';
      ctx.beginPath();
      ctx.moveTo(fx, fy - fr * 0.6);
      ctx.lineTo(fx + fr * 0.8, fy + fr * 0.2);
      ctx.lineTo(fx - fr * 0.5, fy + fr * 0.7);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle specular mineral edge highlight
    ctx.strokeStyle = 'rgba(186,230,253,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.stroke();

    ctx.restore();

    const dataUrl = canvas.toDataURL('image/png');
    variants.push({
      id: `proc-rock-${v + 1}`,
      name: labels[v],
      dataUrl,
      width: size,
      height: size,
    });
  }
  return variants;
}
