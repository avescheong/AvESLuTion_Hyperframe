import type { EmbedOptions, MediaItem } from '../types/hyperframe';
import {
  buildScrimCss,
  calculateLerpFactor,
  calculateResponsiveWidths,
  formatObjectPosition,
  sanitizeSlug,
} from './hyperframeMath';

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface CodeToken {
  type: 'plain' | 'tag' | 'attr' | 'string' | 'comment' | 'keyword';
  value: string;
}

export function tokenizeCodeLine(line: string): CodeToken[] {
  const trimmed = line.trim();
  if (trimmed.startsWith('<!--') || trimmed.startsWith('//') || trimmed.startsWith('{/*')) {
    return [{ type: 'comment', value: line }];
  }

  const tokens: CodeToken[] = [];
  const regex =
    /(<\/?[a-zA-Z0-9-]+|\b(?:import|export|function|return|from|const|let|if|window|document)\b|\s[a-zA-Z-]+(?==)|"[^"]*"|'[^']*')/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: line.slice(lastIndex, match.index) });
    }
    const text = match[0];
    if (text.startsWith('<')) {
      tokens.push({ type: 'tag', value: text });
    } else if (text.startsWith('"') || text.startsWith("'")) {
      tokens.push({ type: 'string', value: text });
    } else if (/^\s[a-zA-Z-]+$/.test(text)) {
      tokens.push({ type: 'attr', value: text });
    } else {
      tokens.push({ type: 'keyword', value: text });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIndex) });
  }

  return tokens.length > 0 ? tokens : [{ type: 'plain', value: line }];
}

function getFileExt(item: MediaItem): string {
  const fmt = item.settings.format;
  if (fmt === 'hyperframe-poster') return 'webp';
  return fmt === 'jpeg' ? 'jpg' : fmt;
}

function buildAssetUrl(baseUrl: string, slug: string, width: number, ext: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/${slug}-${width}w.${ext}`;
}

function buildSrcSet(item: MediaItem, baseUrl: string, ext: string): string {
  const slug = sanitizeSlug(item.name);
  const widths = calculateResponsiveWidths(item.settings.width, item.settings.breakpoints);
  return widths
    .map((w) => `${buildAssetUrl(baseUrl, slug, w, ext)} ${w}w`)
    .join(',\n      ');
}

function buildEasingExpr(easing: MediaItem['settings']['cameraEasing']): string {
  if (easing === 'ease-out') return '1 - Math.pow(1 - p, 2.2)';
  if (easing === 'ease-in-out') return 'p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2';
  if (easing === 'dramatic') return 'p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2';
  return 'p';
}

function buildCameraRigParams(item: MediaItem) {
  const s = item.settings;
  const maxTravelY = Number(((s.parallaxStrength / 100) * 24).toFixed(2));
  const dirSign = s.parallaxDirection === 'up' ? -1 : 1;
  const zoomStart = Number(s.cameraZoomStart.toFixed(2));
  const zoomDelta = Number((s.cameraZoomEnd - s.cameraZoomStart).toFixed(3));
  const panX = Number(s.cameraPanX.toFixed(1));
  const tilt = Number(s.cameraTiltDeg.toFixed(1));
  const safeFloor = Number(
    (
      Math.max(1 + (maxTravelY * 2) / 100, 1 + Math.abs(panX) / 100) *
      (1 + Math.abs(tilt) * 0.018)
    ).toFixed(3)
  );
  const easingExpr = buildEasingExpr(s.cameraEasing);
  return { maxTravelY, dirSign, zoomStart, zoomDelta, panX, tilt, safeFloor, easingExpr };
}

function generateScrollBackdropSnippet(item: MediaItem, options: EmbedOptions): string {
  const slug = sanitizeSlug(item.name);
  const ext = getFileExt(item);
  const width = item.result?.outputWidth ?? item.settings.width;
  const height = item.result?.outputHeight ?? item.settings.height;
  const alt = escapeHtmlAttr(item.altText || item.name);
  const baseUrl = options.cdnBaseUrl.trim() || 'https://cdn.aveslution.com/hyperframes';
  const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);
  const scrimBg = buildScrimCss(item.settings.scrimStyle, item.settings.scrimOpacity);
  const isInline = options.deliveryMode === 'inline';
  const inlineSrc = item.result?.inlineDataUrl || item.result?.posterUrl || item.posterUrl;
  const primaryUrl = isInline ? inlineSrc : buildAssetUrl(baseUrl, slug, width, ext);
  const posterUrl = isInline ? inlineSrc : buildAssetUrl(baseUrl, slug, width, 'webp');
  const isScrollScrub = item.settings.backdropMotion === 'scroll-scrub';
  const isFrameSequence = item.settings.scrollEngine === 'frame-sequence';
  const parallax = item.settings.parallaxStrength;
  const totalFrames = item.settings.sequenceFrameCount;
  const runwayVh = item.settings.scrollRunwayVh;
  const damping = item.settings.scrollDamping;
  const lerpFactor = calculateLerpFactor(damping);
  const frameBlend = item.settings.frameBlending;
  const frameExt = item.kind === 'video' ? 'webp' : ext;
  const rig = buildCameraRigParams(item);

  const transformCodeLines = `const ep = ${rig.easingExpr};
        const ty = ((0.5 - ep) * ${(rig.maxTravelY * 2 * rig.dirSign).toFixed(2)}).toFixed(2);
        const tx = ((ep - 0.5) * ${rig.panX}).toFixed(2);
        const rot = ((ep - 0.5) * ${rig.tilt}).toFixed(2);
        const sc = Math.max(${rig.safeFloor}, ${rig.zoomStart} + ep * ${rig.zoomDelta}).toFixed(3);
        media.style.transform = \`translate3d(\${tx}%, \${ty}%, 0) scale(\${sc}) rotate(\${rot}deg)\`;`;

  if (options.framework === 'react') {
    if (isFrameSequence) {
      return `import React, { useEffect, useRef } from 'react';

const TOTAL_FRAMES = ${totalFrames};
const LERP = ${lerpFactor};
const FRAME_URL = (i: number) =>
  \`${escapeHtmlAttr(baseUrl.replace(/\/+$/, ''))}/${slug}/frame-\${String(i + 1).padStart(4, '0')}.${frameExt}\`;

export function HyperframeSequenceBackdrop({ children }: { children: React.ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    if (!canvas || !section) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frames: HTMLImageElement[] = Array.from({ length: TOTAL_FRAMES }, (_, i) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = FRAME_URL(i);
      return img;
    });

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let targetP = 0;
    let smoothP = 0;
    let raf = 0;

    const drawCover = (img: HTMLImageElement, alpha: number, p: number) => {
      if (!img.complete || !img.naturalWidth) return;
      const w = canvas.width;
      const h = canvas.height;
      const ep = ${rig.easingExpr};
      const ty = (0.5 - ep) * ${(rig.maxTravelY * 2 * rig.dirSign).toFixed(2)};
      const tx = (ep - 0.5) * ${rig.panX};
      const rot = ((ep - 0.5) * ${rig.tilt} * Math.PI) / 180;
      const sc = Math.max(${rig.safeFloor}, ${rig.zoomStart} + ep * ${rig.zoomDelta});
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      ctx.translate((tx / 100) * w, (ty / 100) * h);
      const sr = img.naturalWidth / img.naturalHeight;
      const dr = w / h;
      const cw = sr > dr ? img.naturalHeight * dr : img.naturalWidth;
      const ch = sr > dr ? img.naturalHeight : img.naturalWidth / dr;
      const sx = (img.naturalWidth - cw) * ${(item.settings.focalX / 100).toFixed(2)};
      const sy = (img.naturalHeight - ch) * ${(item.settings.focalY / 100).toFixed(2)};
      ctx.drawImage(img, sx, sy, cw, ch, -w / 2, -h / 2, w, h);
      ctx.restore();
    };

    const render = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(canvas.clientWidth * dpr);
      const ch = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      smoothP = reduced || LERP >= 1 ? targetP : smoothP + (targetP - smoothP) * LERP;
      const exact = smoothP * (TOTAL_FRAMES - 1);
      const i0 = Math.min(TOTAL_FRAMES - 1, Math.floor(exact));
      const i1 = Math.min(TOTAL_FRAMES - 1, i0 + 1);
      const blend = ${frameBlend ? 'exact - i0' : '0'};
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCover(frames[i0], 1, smoothP);
      if (blend > 0.01 && i1 !== i0) drawCover(frames[i1], blend, smoothP);
      raf = requestAnimationFrame(render);
    };

    const onScroll = () => {
      const r = section.getBoundingClientRect();
      targetP = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - window.innerHeight)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <section ref={sectionRef} style={{ position: 'relative', minHeight: '${runwayVh}vh' }}>
      <div style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'hidden', zIndex: 0 }}>
        <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: '${scrimBg}' }} />
      </div>
      <div style={{ position: 'relative', zIndex: 1, marginTop: '-100vh', color: '#ffffff' }}>
        {children}
      </div>
    </section>
  );
}`;
    }

    return `import React, { useEffect, useRef } from 'react';

export function HyperframeScrollBackdrop({ children }: { children: React.ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null);
  const mediaRef = useRef<${item.kind === 'video' ? 'HTMLVideoElement' : 'HTMLImageElement'}>(null);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = sectionRef.current;
        const media = mediaRef.current;
        if (!el || !media) return;
        const rect = el.getBoundingClientRect();
        const maxScroll = Math.max(1, rect.height - window.innerHeight);
        const p = Math.max(0, Math.min(1, -rect.top / maxScroll));
        ${item.kind === 'video' && isScrollScrub ? 'if (media.duration) media.currentTime = p * media.duration;\n        ' : ''}${transformCodeLines}
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <section ref={sectionRef} style={{ position: 'relative', minHeight: '${runwayVh}vh' }}>
      <div style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'hidden', zIndex: 0 }}>
        ${
          item.kind === 'video'
            ? `<video
          ref={mediaRef}
          poster="${escapeHtmlAttr(posterUrl)}"
          ${!isScrollScrub ? 'autoPlay loop ' : ''}muted
          playsInline
          preload="auto"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '${objectPos}', willChange: 'transform' }}
        >
          <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'webm'))}" type="video/webm" />
          <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'mp4'))}" type="video/mp4" />
        </video>`
            : `<img
          ref={mediaRef}
          src="${escapeHtmlAttr(primaryUrl)}"
          alt="${alt}"
          width={${width}}
          height={${height}}
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '${objectPos}', willChange: 'transform' }}
        />`
        }
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: '${scrimBg}' }} />
      </div>
      <div style={{ position: 'relative', zIndex: 1, marginTop: '-100vh', color: '#ffffff' }}>
        {children}
      </div>
    </section>
  );
}`;
  }

  if (options.framework === 'webcomponent') {
    return `<!-- Include once per site -->
<script type="module" src="${escapeHtmlAttr(baseUrl.replace(/\/+$/, ''))}/hyperframe-backdrop.min.js"></script>

<!-- AvESLuTion Hyperframe cinematic scrolling background section -->
<hyper-frame-backdrop
  src="${escapeHtmlAttr(primaryUrl)}"
  poster="${escapeHtmlAttr(posterUrl)}"
  media-type="${item.kind}"
  engine="${item.settings.scrollEngine}"
  frames="${totalFrames}"
  damping="${damping}"
  runway-vh="${runwayVh}"${frameBlend ? '\n  frame-blend' : ''}
  motion="${item.settings.backdropMotion}"
  camera-preset="${item.settings.cameraPreset}"
  focal-point="${objectPos}"
  parallax="${parallax}"
  parallax-direction="${item.settings.parallaxDirection}"
  zoom-start="${rig.zoomStart}"
  zoom-end="${item.settings.cameraZoomEnd.toFixed(2)}"
  pan-x="${rig.panX}"
  tilt-deg="${rig.tilt}"
  easing="${item.settings.cameraEasing}"
  scrim="${item.settings.scrimStyle}"
  scrim-opacity="${item.settings.scrimOpacity}"
  alt="${alt}"
>
  <div class="hero-copy">
    <h1>Scroll-Driven Background Movie</h1>
    <p>Content glides smoothly over your compressed Hyperframe backdrop.</p>
  </div>
</hyper-frame-backdrop>`;
  }

  if (options.framework === 'iframe') {
    const embedUrl = `${baseUrl.replace(/\/+$/, '')}/backdrop/${slug}.html?engine=${item.settings.scrollEngine}&frames=${totalFrames}&damping=${damping}&runway=${runwayVh}&blend=${frameBlend ? 1 : 0}&motion=${item.settings.backdropMotion}&parallax=${parallax}&dir=${item.settings.parallaxDirection}&zoom=${rig.zoomStart},${item.settings.cameraZoomEnd.toFixed(2)}&panX=${rig.panX}&tilt=${rig.tilt}&ease=${item.settings.cameraEasing}&scrim=${item.settings.scrimOpacity}`;
    return `<!-- Full-bleed sticky AvESLuTion Hyperframe background layer -->
<div style="position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;">
  <iframe
    src="${escapeHtmlAttr(embedUrl)}"
    title="${alt}"
    loading="eager"
    allow="autoplay"
    style="width:100%;height:100%;border:0;"
  ></iframe>
</div>`;
  }

  if (isFrameSequence) {
    // HTML5 Canvas High-Density Frame Sequence (Apple/Porsche-style buttery smooth cinema scrub)
    return `<!-- AvESLuTion Hyperframe Canvas Sequence (${totalFrames} Frames · ${damping}% Smoothness · Parallax ${parallax}%) -->
<section class="hf-backdrop-section" style="position:relative;min-height:${runwayVh}vh;">
  <div style="position:sticky;top:0;height:100vh;overflow:hidden;z-index:0;background:#080c16;">
    <canvas
      id="hf-seq-${slug}"
      aria-label="${alt}"
      style="display:block;width:100%;height:100%;"
    ></canvas>
    <div aria-hidden="true" style="position:absolute;inset:0;background:${scrimBg};pointer-events:none;"></div>
  </div>

  <!-- Foreground website content scrolls cleanly over the 60fps Hyperframe sequence -->
  <div style="position:relative;z-index:1;margin-top:-100vh;color:#fff;padding:12vh 8vw;">
    <h2>${options.caption.trim() ? escapeHtmlAttr(options.caption.trim()) : 'Your Foreground Story'}</h2>
    <p>Add hero copy, product milestones, or editorial chapters here while ${totalFrames} compressed frames glide seamlessly behind.</p>
  </div>
</section>
<script>
(() => {
  const canvas = document.getElementById('hf-seq-${slug}');
  const section = canvas && canvas.closest('.hf-backdrop-section');
  if (!canvas || !section) return;
  const ctx = canvas.getContext('2d');
  const TOTAL = ${totalFrames};
  const LERP = ${lerpFactor};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const frames = Array.from({ length: TOTAL }, (_, i) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = '${escapeHtmlAttr(baseUrl.replace(/\/+$/, ''))}/${slug}/frame-' + String(i + 1).padStart(4, '0') + '.${frameExt}';
    return img;
  });
  let targetP = 0, smoothP = 0;
  const drawFrame = (img, alpha, p) => {
    if (!img || !img.complete || !img.naturalWidth) return;
    const w = canvas.width, h = canvas.height;
    const ep = ${rig.easingExpr};
    const ty = (0.5 - ep) * ${(rig.maxTravelY * 2 * rig.dirSign).toFixed(2)};
    const tx = (ep - 0.5) * ${rig.panX};
    const rot = ((ep - 0.5) * ${rig.tilt} * Math.PI) / 180;
    const sc = Math.max(${rig.safeFloor}, ${rig.zoomStart} + ep * ${rig.zoomDelta});
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    ctx.translate((tx / 100) * w, (ty / 100) * h);
    const sr = img.naturalWidth / img.naturalHeight, dr = w / h;
    const cw = sr > dr ? img.naturalHeight * dr : img.naturalWidth;
    const ch = sr > dr ? img.naturalHeight : img.naturalWidth / dr;
    const sx = (img.naturalWidth - cw) * ${(item.settings.focalX / 100).toFixed(2)};
    const sy = (img.naturalHeight - ch) * ${(item.settings.focalY / 100).toFixed(2)};
    ctx.drawImage(img, sx, sy, cw, ch, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  const render = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(canvas.clientWidth * dpr), ch = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    smoothP = reduced || LERP >= 1 ? targetP : smoothP + (targetP - smoothP) * LERP;
    const exact = smoothP * (TOTAL - 1);
    const i0 = Math.min(TOTAL - 1, Math.floor(exact));
    const i1 = Math.min(TOTAL - 1, i0 + 1);
    const blend = ${frameBlend ? 'exact - i0' : '0'};
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawFrame(frames[i0], 1, smoothP);
    if (blend > 0.01 && i1 !== i0) drawFrame(frames[i1], blend, smoothP);
    requestAnimationFrame(render);
  };
  const onScroll = () => {
    const r = section.getBoundingClientRect();
    targetP = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  requestAnimationFrame(render);
})();
</script>`;
  }

  // HTML5 Native Video / CSS Scroll-Linked Sticky Background
  return `<!-- AvESLuTion Hyperframe Scroll-Linked Background (${isScrollScrub ? 'Scroll-Scrubbed' : 'Ambient Loop'} · Parallax ${parallax}%) -->
<section class="hf-backdrop-section" style="position:relative;min-height:${runwayVh}vh;">
  <div style="position:sticky;top:0;height:100vh;overflow:hidden;z-index:0;">
    ${
      item.kind === 'video'
        ? `<video
      id="hf-bg-${slug}"
      poster="${escapeHtmlAttr(posterUrl)}"
      ${!isScrollScrub ? 'autoplay loop ' : ''}muted playsinline preload="auto"
      style="display:block;width:100%;height:100%;object-fit:cover;object-position:${objectPos};will-change:transform;"
    >
      <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'webm'))}" type="video/webm" />
      <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'mp4'))}" type="video/mp4" />
    </video>`
        : `<img
      id="hf-bg-${slug}"
      src="${escapeHtmlAttr(primaryUrl)}"
      alt="${alt}"
      width="${width}"
      height="${height}"
      decoding="async"
      style="display:block;width:100%;height:100%;object-fit:cover;object-position:${objectPos};will-change:transform;"
    />`
    }
    <div aria-hidden="true" style="position:absolute;inset:0;background:${scrimBg};pointer-events:none;"></div>
  </div>

  <!-- Foreground website content scrolls cleanly over the live Hyperframe -->
  <div style="position:relative;z-index:1;margin-top:-100vh;color:#fff;padding:12vh 8vw;">
    <h2>${options.caption.trim() ? escapeHtmlAttr(options.caption.trim()) : 'Your Foreground Story'}</h2>
    <p>Add hero copy, product milestones, or editorial chapters here while the Hyperframe plays behind.</p>
  </div>
</section>
<script>
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const media = document.getElementById('hf-bg-${slug}');
  const section = media && media.closest('.hf-backdrop-section');
  if (!media || !section) return;
  const update = () => {
    const r = section.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
    ${item.kind === 'video' && isScrollScrub ? 'if (media.duration) media.currentTime = p * media.duration;\n    ' : ''}const ep = ${rig.easingExpr};
    const ty = ((0.5 - ep) * ${(rig.maxTravelY * 2 * rig.dirSign).toFixed(2)}).toFixed(2);
    const tx = ((ep - 0.5) * ${rig.panX}).toFixed(2);
    const rot = ((ep - 0.5) * ${rig.tilt}).toFixed(2);
    const sc = Math.max(${rig.safeFloor}, ${rig.zoomStart} + ep * ${rig.zoomDelta}).toFixed(3);
    media.style.transform = \`translate3d(\${tx}%,\${ty}%,0) scale(\${sc}) rotate(\${rot}deg)\`;
  };
  addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  update();
})();
</script>`;
}

export function generateSingleEmbedCode(item: MediaItem, options: EmbedOptions): string {
  if (options.embedPlacement === 'scroll-backdrop') {
    return generateScrollBackdropSnippet(item, options);
  }

  const slug = sanitizeSlug(item.name);
  const ext = getFileExt(item);
  const width = item.result?.outputWidth ?? item.settings.width;
  const height = item.result?.outputHeight ?? item.settings.height;
  const alt = escapeHtmlAttr(item.altText || item.name);
  const caption = escapeHtmlAttr(options.caption.trim());
  const baseUrl = options.cdnBaseUrl.trim() || 'https://cdn.aveslution.com/hyperframes';
  const radius = options.borderRadius;
  const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);
  const borderRule = options.includeFrameBorder ? 'border:1px solid rgba(15,23,42,0.12);' : '';
  const widthRule =
    options.layoutMode === 'fluid' ? 'width:100%;max-width:100%;' : `width:${width}px;max-width:100%;`;
  const aspectRule = options.aspectRatioLock ? `aspect-ratio:${width}/${height};` : '';
  const lqipData = item.result?.lqipDataUrl || '';
  const lqipStyle =
    options.includeLqip && lqipData
      ? `background-image:url('${lqipData}');background-size:cover;background-position:${objectPos};`
      : 'background:#0f172a;';

  const isInline = options.deliveryMode === 'inline';
  const inlineSrc = item.result?.inlineDataUrl || item.result?.posterUrl || item.posterUrl;
  const primaryUrl = isInline ? inlineSrc : buildAssetUrl(baseUrl, slug, width, ext);
  const fallbackUrl = isInline ? inlineSrc : buildAssetUrl(baseUrl, slug, width, 'jpg');
  const posterUrl = isInline ? inlineSrc : buildAssetUrl(baseUrl, slug, width, 'webp');
  const sizesAttr =
    options.layoutMode === 'fluid'
      ? '(max-width: 640px) 100vw, (max-width: 1024px) 90vw, 1200px'
      : `${width}px`;

  if (options.framework === 'html5') {
    if (item.kind === 'video') {
      const attrs = [
        item.settings.videoAutoplay ? 'autoplay' : '',
        item.settings.videoLoop ? 'loop' : '',
        item.settings.videoMuted ? 'muted' : '',
        'playsinline',
        'controls',
        `preload="${item.settings.loadingStrategy === 'eager' ? 'auto' : 'metadata'}"`,
      ]
        .filter(Boolean)
        .join(' ');

      return `<figure class="hyperframe-embed" style="${widthRule}margin:0;">
  <div style="position:relative;overflow:hidden;border-radius:${radius}px;${aspectRule}${borderRule}${lqipStyle}">
    <video
      width="${width}"
      height="${height}"
      poster="${escapeHtmlAttr(posterUrl)}"
      ${attrs}
      style="display:block;width:100%;height:100%;object-fit:${item.settings.fit};object-position:${objectPos};"
    >
      <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'webm'))}" type="video/webm" />
      <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'mp4'))}" type="video/mp4" />
      ${alt}
    </video>
  </div>${caption ? `\n  <figcaption style="margin-top:8px;font-size:13px;color:#475569;">${caption}</figcaption>` : ''}
</figure>`;
    }

    if (isInline) {
      return `<!-- Self-contained zero-host AvESLuTion Hyperframe (paste directly into HTML, Webflow, Ghost, or Notion) -->
<figure class="hyperframe-embed" style="${widthRule}margin:0;">
  <div style="overflow:hidden;border-radius:${radius}px;${aspectRule}${borderRule}${lqipStyle}">
    <img
      src="${escapeHtmlAttr(inlineSrc)}"
      alt="${alt}"
      width="${width}"
      height="${height}"
      loading="${item.settings.loadingStrategy}"
      decoding="async"
      style="display:block;width:100%;height:100%;object-fit:${item.settings.fit};object-position:${objectPos};"
    />
  </div>${caption ? `\n  <figcaption style="margin-top:8px;font-size:13px;color:#475569;">${caption}</figcaption>` : ''}
</figure>`;
    }

    const srcSetMain = buildSrcSet(item, baseUrl, ext);
    const srcSetFallback = buildSrcSet(item, baseUrl, 'jpg');
    const mimeMain =
      ext === 'avif' ? 'image/avif' : ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg';

    return `<figure class="hyperframe-embed" style="${widthRule}margin:0;">
  <picture style="display:block;overflow:hidden;border-radius:${radius}px;${aspectRule}${borderRule}${lqipStyle}">
    <source
      type="${mimeMain}"
      srcset="
      ${srcSetMain}"
      sizes="${sizesAttr}"
    />${
      item.settings.fallbackChain && ext !== 'jpg'
        ? `\n    <source\n      type="image/jpeg"\n      srcset="\n      ${srcSetFallback}"\n      sizes="${sizesAttr}"\n    />`
        : ''
    }
    <img
      src="${escapeHtmlAttr(item.settings.fallbackChain ? fallbackUrl : primaryUrl)}"
      alt="${alt}"
      width="${width}"
      height="${height}"
      loading="${item.settings.loadingStrategy}"
      decoding="async"
      style="display:block;width:100%;height:100%;object-fit:${item.settings.fit};object-position:${objectPos};"
    />
  </picture>${caption ? `\n  <figcaption style="margin-top:8px;font-size:13px;color:#475569;">${caption}</figcaption>` : ''}
</figure>`;
  }

  if (options.framework === 'iframe') {
    if (isInline) {
      const innerDoc = `<!doctype html><html><body style="margin:0;overflow:hidden;background:#0b0f19"><img src="${escapeHtmlAttr(
        inlineSrc
      )}" alt="${alt}" style="display:block;width:100vw;height:100vh;object-fit:${
        item.settings.fit
      };object-position:${objectPos}"/></body></html>`;
      return `<div style="${widthRule}position:relative;${aspectRule || `aspect-ratio:${width}/${height};`}border-radius:${radius}px;overflow:hidden;${borderRule}">
  <iframe
    title="${alt}"
    width="${width}"
    height="${height}"
    loading="${item.settings.loadingStrategy}"
    srcdoc="${escapeHtmlAttr(innerDoc)}"
    style="position:absolute;inset:0;width:100%;height:100%;border:0;"
  ></iframe>
</div>`;
    }

    const embedUrl = `${baseUrl.replace(/\/+$/, '')}/embed/${slug}.html?w=${width}&q=${item.settings.quality}&fit=${item.settings.fit}&pos=${item.settings.focalX},${item.settings.focalY}`;
    return `<div style="${widthRule}position:relative;${aspectRule || `aspect-ratio:${width}/${height};`}border-radius:${radius}px;overflow:hidden;${borderRule}">
  <iframe
    src="${escapeHtmlAttr(embedUrl)}"
    title="${alt}"
    width="${width}"
    height="${height}"
    loading="${item.settings.loadingStrategy}"
    allow="autoplay; fullscreen; picture-in-picture"
    referrerpolicy="strict-origin-when-cross-origin"
    style="position:absolute;inset:0;width:100%;height:100%;border:0;"
  ></iframe>
</div>`;
  }

  if (options.framework === 'react') {
    const widths = calculateResponsiveWidths(width, item.settings.breakpoints);
    const srcSetJs = widths.map((w) => `${buildAssetUrl(baseUrl, slug, w, ext)} ${w}w`).join(', ');
    if (item.kind === 'video') {
      return `import React from 'react';

export function HyperframeMedia() {
  return (
    <figure style={{ ${options.layoutMode === 'fluid' ? "width: '100%'" : `width: ${width}, maxWidth: '100%'`}, margin: 0 }}>
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: ${radius},
          ${options.aspectRatioLock ? `aspectRatio: '${width} / ${height}',` : ''}
          ${options.includeFrameBorder ? "border: '1px solid rgba(15, 23, 42, 0.12)'," : ''}
        }}
      >
        <video
          width={${width}}
          height={${height}}
          poster="${escapeHtmlAttr(posterUrl)}"
          autoPlay={${item.settings.videoAutoplay}}
          loop={${item.settings.videoLoop}}
          muted={${item.settings.videoMuted}}
          playsInline
          controls
          preload="${item.settings.loadingStrategy === 'eager' ? 'auto' : 'metadata'}"
          style={{ display: 'block', width: '100%', height: '100%', objectFit: '${item.settings.fit}', objectPosition: '${objectPos}' }}
        >
          <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'webm'))}" type="video/webm" />
          <source src="${escapeHtmlAttr(buildAssetUrl(baseUrl, slug, width, 'mp4'))}" type="video/mp4" />
        </video>
      </div>${caption ? `\n      <figcaption style={{ marginTop: 8, fontSize: 13, color: '#475569' }}>${caption}</figcaption>` : ''}
    </figure>
  );
}`;
    }

    return `import React from 'react';

export function HyperframeMedia() {
  return (
    <figure style={{ ${options.layoutMode === 'fluid' ? "width: '100%'" : `width: ${width}, maxWidth: '100%'`}, margin: 0 }}>
      <picture
        style={{
          display: 'block',
          overflow: 'hidden',
          borderRadius: ${radius},
          ${options.aspectRatioLock ? `aspectRatio: '${width} / ${height}',` : ''}
          ${options.includeFrameBorder ? "border: '1px solid rgba(15, 23, 42, 0.12)'," : ''}
        }}
      >${
        isInline
          ? ''
          : `\n        <source\n          type="image/${ext === 'jpg' ? 'jpeg' : ext}"\n          srcSet="${escapeHtmlAttr(srcSetJs)}"\n          sizes="${sizesAttr}"\n        />`
      }
        <img
          src="${escapeHtmlAttr(isInline ? inlineSrc : item.settings.fallbackChain ? fallbackUrl : primaryUrl)}"
          alt="${alt}"
          width={${width}}
          height={${height}}
          loading="${item.settings.loadingStrategy}"
          decoding="async"
          style={{ display: 'block', width: '100%', height: '100%', objectFit: '${item.settings.fit}', objectPosition: '${objectPos}' }}
        />
      </picture>${caption ? `\n      <figcaption style={{ marginTop: 8, fontSize: 13, color: '#475569' }}>${caption}</figcaption>` : ''}
    </figure>
  );
}`;
  }

  const widthsCsv = calculateResponsiveWidths(width, item.settings.breakpoints).join(',');
  return `<!-- Include once per site -->
<script type="module" src="${escapeHtmlAttr(baseUrl.replace(/\/+$/, ''))}/hyperframe-element.min.js"></script>

<!-- Drop anywhere in HTML, Vue, Svelte, Astro, or CMS -->
<hyper-frame
  src="${escapeHtmlAttr(primaryUrl)}"
  media-type="${item.kind}"
  alt="${alt}"
  width="${width}"
  height="${height}"
  fit="${item.settings.fit}"
  focal-point="${objectPos}"
  widths="${widthsCsv}"
  loading="${item.settings.loadingStrategy}"
  radius="${radius}"${options.aspectRatioLock ? '\n  lock-aspect' : ''}${options.includeLqip ? '\n  blur-up' : ''}${
    item.kind === 'video' && item.settings.videoAutoplay ? '\n  autoplay muted loop' : ''
  }
></hyper-frame>`;
}

export function generateEmbedCode(items: MediaItem[], activeItem: MediaItem | undefined, options: EmbedOptions): string {
  if (options.includeAllBatch && items.length > 1) {
    const blocks = items.map((item) => generateSingleEmbedCode(item, { ...options, includeAllBatch: false }));
    if (options.framework === 'react') {
      return `import React from 'react';

export function HyperframeGallery() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
      {/* ${items.length} responsive Hyperframe items */}
${items
  .map((item) => {
    const slug = sanitizeSlug(item.name);
    const width = item.result?.outputWidth ?? item.settings.width;
    const height = item.result?.outputHeight ?? item.settings.height;
    const ext = getFileExt(item);
    const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);
    const baseUrl = options.cdnBaseUrl.trim() || 'https://cdn.aveslution.com/hyperframes';
    const src =
      options.deliveryMode === 'inline'
        ? item.result?.inlineDataUrl || item.posterUrl
        : buildAssetUrl(baseUrl, slug, width, ext);
    return `      <div key="${escapeHtmlAttr(item.id)}" style={{ aspectRatio: '${width} / ${height}', borderRadius: ${options.borderRadius}, overflow: 'hidden' }}>
        <img src="${escapeHtmlAttr(src)}" alt="${escapeHtmlAttr(item.altText || item.name)}" loading="${item.settings.loadingStrategy}" style={{ width: '100%', height: '100%', objectFit: '${item.settings.fit}', objectPosition: '${objectPos}' }} />
      </div>`;
  })
  .join('\n')}
    </div>
  );
}`;
    }

    return `<div class="hyperframe-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">
${blocks.map((b) => `  ${b.replace(/\n/g, '\n  ')}`).join('\n\n')}
</div>`;
  }

  if (!activeItem) {
    return '<!-- Upload or select a media asset to generate responsive Hyperframe embed code. -->';
  }
  return generateSingleEmbedCode(activeItem, options);
}

export function generateSandboxPreviewHtml(
  items: MediaItem[],
  activeItem: MediaItem | undefined,
  options: EmbedOptions
): string {
  if (options.embedPlacement === 'scroll-backdrop' && activeItem && !options.includeAllBatch) {
    const src = activeItem.result?.inlineDataUrl || activeItem.result?.posterUrl || activeItem.posterUrl;
    const objectPos = formatObjectPosition(activeItem.settings.focalX, activeItem.settings.focalY);
    const scrimBg = buildScrimCss(activeItem.settings.scrimStyle, activeItem.settings.scrimOpacity);
    const title = escapeHtmlAttr(options.caption.trim() || activeItem.altText || activeItem.name);
    const isScrollScrub = activeItem.settings.backdropMotion === 'scroll-scrub';
    const totalFrames = activeItem.settings.sequenceFrameCount;
    const runwayVh = activeItem.settings.scrollRunwayVh;
    const lerpFactor = calculateLerpFactor(activeItem.settings.scrollDamping);
    const rig = buildCameraRigParams(activeItem);

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AvESLuTion Hyperframe Preview</title>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; background: #080c16; color: #fff; }
    .backdrop-wrap { position: relative; min-height: ${runwayVh}vh; }
    .sticky-stage { position: sticky; top: 0; height: 100vh; overflow: hidden; z-index: 0; }
    .bg-media { width: 100%; height: 100%; object-fit: cover; object-position: ${objectPos}; transform: scale(${rig.safeFloor}); will-change: transform; }
    .scrim { position: absolute; inset: 0; background: ${scrimBg}; pointer-events: none; }
    .frame-hud { position: absolute; bottom: 14px; right: 16px; font-family: monospace; font-size: 11px; color: rgba(255,255,255,0.78); background: rgba(8,12,22,0.58); padding: 4px 8px; border-radius: 6px; }
    .chapters { position: relative; z-index: 1; margin-top: -100vh; }
    .chapter { min-height: ${Math.max(60, Math.round(runwayVh / 3))}vh; padding: 36px 28px; display: flex; flex-direction: column; justify-content: center; max-width: 560px; }
    .kicker { font-size: 11px; letter-spacing: 0.04em; color: rgba(255,255,255,0.72); margin: 0 0 8px; font-family: monospace; }
    h1, h2 { margin: 0 0 10px; line-height: 1.15; letter-spacing: -0.02em; }
    h1 { font-size: 26px; }
    h2 { font-size: 20px; }
    p { margin: 0; font-size: 14px; line-height: 1.6; color: rgba(255,255,255,0.86); }
  </style>
</head>
<body>
  <section class="backdrop-wrap" id="wrap">
    <div class="sticky-stage">
      <img id="media" class="bg-media" src="${escapeHtmlAttr(src)}" alt="${escapeHtmlAttr(activeItem.altText)}" />
      <div class="scrim"></div>
      <div class="frame-hud" id="hud">Frame 001 / ${totalFrames}</div>
    </div>
    <div class="chapters">
      <div class="chapter">
        <p class="kicker">Scroll down inside this preview · ${totalFrames} Frames · ${activeItem.settings.scrollDamping}% Inertia · Parallax ${activeItem.settings.parallaxStrength}%</p>
        <h1>${title}</h1>
        <p>Your compressed AvESLuTion Hyperframe plays with silky ${isScrollScrub ? 'inertia-damped frame scrubbing' : 'ambient motion'} behind foreground copy.</p>
      </div>
      <div class="chapter">
        <p class="kicker">02 · Zero Layout Shift</p>
        <h2>Cinematic Storytelling at Web Speed</h2>
        <p>Scroll further to test foreground legibility across every depth frame on desktop and mobile viewports.</p>
      </div>
      <div class="chapter">
        <p class="kicker">03 · Ready for Production</p>
        <h2>Drop Into Any Site</h2>
        <p>Respects prefers-reduced-motion automatically and falls back cleanly on battery-saver mobile browsers.</p>
      </div>
    </div>
  </section>
  <script>
    const wrap = document.getElementById('wrap');
    const media = document.getElementById('media');
    const hud = document.getElementById('hud');
    const TOTAL = ${totalFrames};
    const LERP = ${lerpFactor};
    let targetP = 0, smoothP = 0;
    const onScroll = () => {
      const max = Math.max(1, wrap.offsetHeight - window.innerHeight);
      targetP = Math.max(0, Math.min(1, window.scrollY / max));
    };
    const tick = () => {
      smoothP = LERP >= 1 ? targetP : smoothP + (targetP - smoothP) * LERP;
      const p = smoothP;
      const ep = ${rig.easingExpr};
      const ty = ((0.5 - ep) * ${(rig.maxTravelY * 2 * rig.dirSign).toFixed(2)}).toFixed(2);
      const tx = ((ep - 0.5) * ${rig.panX}).toFixed(2);
      const rot = ((ep - 0.5) * ${rig.tilt}).toFixed(2);
      const sc = Math.max(${rig.safeFloor}, ${rig.zoomStart} + ep * ${rig.zoomDelta}).toFixed(3);
      media.style.transform = 'translate3d(' + tx + '%,' + ty + '%,0) scale(' + sc + ') rotate(' + rot + 'deg)';
      const f = Math.min(TOTAL, Math.floor(p * (TOTAL - 1)) + 1);
      if (hud) hud.textContent = 'Frame ' + String(f).padStart(String(TOTAL).length, '0') + ' / ' + TOTAL;
      requestAnimationFrame(tick);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    requestAnimationFrame(tick);
  </script>
</body>
</html>`;
  }

  const targetItems = options.includeAllBatch && items.length > 0 ? items : activeItem ? [activeItem] : [];
  const radius = options.borderRadius;
  const borderCss = options.includeFrameBorder ? 'border: 1px solid rgba(15, 23, 42, 0.14);' : '';

  const mediaCards = targetItems
    .map((item) => {
      const width = item.result?.outputWidth ?? item.settings.width;
      const height = item.result?.outputHeight ?? item.settings.height;
      const src = item.result?.inlineDataUrl || item.result?.blobUrl || item.sourceUrl;
      const poster = item.result?.inlineDataUrl || item.result?.posterUrl || item.posterUrl;
      const lqip = options.includeLqip && item.result?.lqipDataUrl ? item.result.lqipDataUrl : '';
      const alt = escapeHtmlAttr(item.altText || item.name);
      const caption = escapeHtmlAttr(options.caption.trim());
      const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);
      const aspectCss = options.aspectRatioLock ? `aspect-ratio: ${width} / ${height};` : '';
      const widthCss =
        options.layoutMode === 'fluid' || targetItems.length > 1
          ? 'width: 100%;'
          : `width: ${Math.min(width, 960)}px; max-width: 100%;`;

      const bgCss = lqip
        ? `background-image: url('${lqip}'); background-size: cover; background-position: ${objectPos};`
        : 'background: #0f172a;';

      if (item.kind === 'video' && !item.isSyntheticVideo && item.sourceUrl) {
        return `<figure style="${widthCss} margin: 0;">
          <div style="position: relative; overflow: hidden; border-radius: ${radius}px; ${aspectCss} ${borderCss} ${bgCss}">
            <video src="${escapeHtmlAttr(item.sourceUrl)}" poster="${escapeHtmlAttr(poster)}" ${
          item.settings.videoAutoplay ? 'autoplay' : ''
        } ${item.settings.videoLoop ? 'loop' : ''} ${
          item.settings.videoMuted ? 'muted' : ''
        } playsinline controls style="display:block;width:100%;height:100%;object-fit:${item.settings.fit};object-position:${objectPos};"></video>
          </div>
          ${caption ? `<figcaption style="margin-top:8px;font-size:13px;color:#475569;">${caption}</figcaption>` : ''}
        </figure>`;
      }

      return `<figure style="${widthCss} margin: 0;">
        <div style="position: relative; overflow: hidden; border-radius: ${radius}px; ${aspectCss} ${borderCss} ${bgCss}">
          <img src="${escapeHtmlAttr(item.kind === 'video' ? poster : src)}" alt="${alt}" style="display:block;width:100%;height:100%;object-fit:${item.settings.fit};object-position:${objectPos};" />
          ${
            item.kind === 'video'
              ? `<div style="position:absolute;bottom:10px;left:10px;background:rgba(15,23,42,0.78);color:#fff;font-size:11px;padding:4px 8px;border-radius:6px;font-family:monospace;">Hyperframe Video · ${item.settings.videoFps} fps</div>`
              : ''
          }
        </div>
        ${caption ? `<figcaption style="margin-top:8px;font-size:13px;color:#475569;">${caption}</figcaption>` : ''}
      </figure>`;
    })
    .join('\n');

  const gridCss =
    targetItems.length > 1
      ? 'display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px;'
      : 'display: block;';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AvESLuTion Hyperframe Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: system-ui, -apple-system, sans-serif;
      color: #0f172a;
      background: #ffffff;
    }
    .article-shell {
      max-width: 960px;
      margin: 0 auto;
    }
    .article-kicker {
      font-size: 12px;
      color: #64748b;
      margin: 0 0 6px;
    }
    .article-title {
      font-size: 20px;
      font-weight: 700;
      margin: 0 0 14px;
      letter-spacing: -0.02em;
    }
    .article-copy {
      font-size: 14px;
      line-height: 1.6;
      color: #475569;
      margin: 14px 0 0;
    }
  </style>
</head>
<body>
  <article class="article-shell">
    <p class="article-kicker">Embedded Preview · ${escapeHtmlAttr(options.framework.toUpperCase())} · ${
    options.deliveryMode === 'inline' ? 'Self-Contained Inline' : 'CDN Responsive'
  }</p>
    <h1 class="article-title">Responsive Layout Integration</h1>
    <div style="${gridCss}">
      ${mediaCards || '<p style="color:#64748b;font-size:14px;">No media selected.</p>'}
    </div>
    <p class="article-copy">Surrounding page content remains locked in place without cumulative layout shift while the Hyperframe loads progressively across desktop and mobile viewports.</p>
  </article>
</body>
</html>`;
}
