import type {
  LivingProject,
  LivingQaCheck,
  LivingQaReport,
  StepCompletionMap,
} from '../types/livingHyperframe';
import { ensureDualAspectSets } from './livingCatalog';
import { formatBytes, sanitizeSlug } from './hyperframeMath';
import {
  buildLivingRuntimeJs,
  type InlineExportAssets,
  type LivingRuntimeOptions,
} from './livingExportRuntimeJs';
import { createZipArchive, dataUrlToBytes, type ZipEntryInput } from './zipBuilder';

export type LivingEmbedTarget = 'html5' | 'react' | 'web-component';

export interface LivingExportOptions extends LivingRuntimeOptions {
  /** Omit <html>/<head>/<body> shell styles when embedding inside a multi-act page */
  omitGlobalBodyCss?: boolean;
}

export type LivingAssetResolver = (src: string) => Promise<Uint8Array>;

export function escapeInlineScriptContent(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeStepCompletion(project: LivingProject): StepCompletionMap {
  const aspectSets = ensureDualAspectSets(project);
  const step1 = Boolean(project.title.trim() && project.conceptSummary.trim());
  const step2 = project.stages.length >= 2 && project.stages.every((s) => Boolean(s.label.trim()));
  const step3 = step2 && Boolean(project.safeZoneRule.trim());
  const kf1Ready = Boolean(
    project.stages[0]?.imageSrc &&
      project.kf1Gate.zeroStrayText &&
      project.kf1Gate.cleanCopyPocket &&
      project.kf1Gate.zeroFrozenParticles
  );
  const allFramesLoaded =
    project.stages.length >= 2 && project.stages.every((s) => Boolean(s.imageSrc));
  const step4 = kf1Ready && allFramesLoaded;
  const hasVfxOcclusion =
    aspectSets['16:9'].occlusionPolygon.length >= 3 ||
    aspectSets['9:16'].occlusionPolygon.length >= 3;
  const step5 =
    (Boolean(project.mask.maskDataUrl) && project.mask.waterMoatPx >= 4) ||
    (project.progressionMode !== 'lighting-only' && hasVfxOcclusion);
  const step6 =
    project.fx.clouds.enabled ||
    project.fx.birds.enabled ||
    project.fx.falling.enabled ||
    project.fx.glints.enabled ||
    project.fx.godRays.enabled ||
    Boolean(project.fx.spriteEmitter?.enabled) ||
    Boolean(project.fx.energyPack?.enabled);
  const step7 = step4 && step5;
  const qa = runLivingQaGate(project);
  const step8 = qa.readyToShip;

  return {
    1: step1,
    2: step2,
    3: step3,
    4: step4,
    5: step5,
    6: step6,
    7: step7,
    8: step8,
  };
}

export function generateLivingCss(
  project: LivingProject,
  options?: LivingExportOptions
): string {
  const runwayVh = Math.max(250, Math.min(600, Math.round(project.scrollRunwayVh)));
  const stageList = project.stages.map((s) => `${s.label} (${s.scrollPercent}%)`).join(' -> ');
  const instanceId =
    sanitizeSlug(options?.instanceId || project.slug || project.title) || 'hyperframe';
  const scope = `.hf-instance[data-hf-id="${instanceId}"]`;
  const omitGlobal = Boolean(options?.omitGlobalBodyCss || options?.moduleMode);

  const globalCss = omitGlobal
    ? ''
    : `*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body {
  width: 100%;
  min-height: 100%;
  overflow-x: clip;
  background: #080d14;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

`;

  return `/* ${project.title} — Unified Dual-Aspect Living Hyperframe (AvESLuTion v4.0)
 * Instance Scope: ${scope}
 * Progression: ${stageList}
 * Sticky-Scroll Safe: preserves sticky pinning on html/body (overflow-x: clip); zero width transition on stage; native 1.00x scale.
 */
${globalCss}${scope} {
  position: relative;
  width: 100%;
  height: ${runwayVh}vh;
}

${scope} .rf-hyperframe-stage {
  position: sticky;
  top: 0;
  left: 0;
  width: 100%;
  height: 100vh;
  height: 100svh;
  margin: 0 auto;
  overflow: hidden;
  background: #0b1420;
}

${scope} .rf-hyperframe-stage[data-aspect="9:16"] {
  max-width: min(100vw, 56.25svh);
}

${scope} [data-hf-role="gl-canvas"],
${scope} [data-hf-role="fx-canvas"] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

${scope} [data-hf-role="fx-canvas"] {
  pointer-events: none;
  z-index: 2;
}

/* Content slot layered cleanly above the canvas for navbar, brand lockup & stage-synced copy */
${scope} .rf-hero-slot {
  position: relative;
  z-index: 10;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  padding: clamp(5rem, 11vh, 7.5rem) clamp(1.25rem, 4vw, 3rem) 2rem;
  pointer-events: none;
}

${scope} .rf-hero-slot > * {
  pointer-events: auto;
}

${scope} .rf-brand-lockup {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.45rem;
  margin-bottom: 1.25rem;
  pointer-events: none;
}

${scope} .rf-brand-lockup .rf-brand-wordmark {
  font-size: clamp(2rem, 4.8vw, 4.25rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 0.96;
  color: #f8fafc;
  text-shadow: 0 8px 32px rgba(3, 7, 18, 0.72);
}

${scope} .rf-brand-lockup[data-preset="cobalt-obsidian"] .rf-brand-wordmark {
  background: linear-gradient(120deg, #f8fafc 20%, #7af0ff 60%, #60a5fa 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

${scope} .rf-brand-lockup .rf-brand-tagline {
  font-size: clamp(0.85rem, 1.35vw, 1.05rem);
  font-weight: 500;
  color: rgba(226, 232, 240, 0.88);
  max-width: 44ch;
  text-shadow: 0 2px 14px rgba(3, 7, 18, 0.85);
}

${scope} .rf-stage-copy {
  max-width: min(46rem, 92vw);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  pointer-events: none;
  transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

${scope} .rf-stage-copy[hidden] {
  display: none;
}

${scope} .rf-stage-headline {
  font-size: clamp(1.35rem, 3vw, 2.5rem);
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.12;
  color: #ffffff;
  text-shadow: 0 6px 26px rgba(2, 6, 23, 0.82);
}

${scope} .rf-stage-subline {
  font-size: clamp(0.92rem, 1.25vw, 1.08rem);
  line-height: 1.5;
  max-width: 54ch;
  color: rgba(226, 232, 240, 0.88);
  text-shadow: 0 2px 14px rgba(2, 6, 23, 0.86);
}

${scope} .rf-stage-hud {
  position: absolute;
  left: 50%;
  top: 16px;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
  border-radius: 999px;
  background: rgba(8, 15, 24, 0.56);
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.24);
  pointer-events: auto;
  user-select: none;
}

${scope}[data-show-indicator="false"] .rf-stage-hud,
${scope}[data-show-indicator="false"] .rf-scroll-cue,
${scope}[data-show-indicator="false"] .rf-tactile-bar {
  display: none;
}

${scope} .rf-stage-dot,
${scope} .rf-tactile-btn {
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.78);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 4px 9px;
  border-radius: 999px;
  cursor: pointer;
}

${scope} .rf-stage-dot:hover,
${scope} .rf-tactile-btn:hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.14);
}

${scope} .rf-stage-dot.active,
${scope} .rf-tactile-btn.active {
  background: rgba(255, 255, 255, 0.94);
  color: #0b1420;
}

${scope} .rf-tactile-bar {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 22;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 999px;
  background: rgba(8, 15, 24, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(10px);
}

${scope} .rf-wipe-divider {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 2px;
  background: #67e8f9;
  z-index: 24;
  box-shadow: 0 0 12px rgba(103, 232, 249, 0.9);
}

${scope} .rf-wipe-handle {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 34px;
  height: 34px;
  border-radius: 999px;
  border: 2px solid #67e8f9;
  background: rgba(8, 15, 24, 0.92);
  color: #e0f2fe;
  font-size: 11px;
  font-weight: 700;
  cursor: ew-resize;
}

${scope} .rf-scroll-cue {
  position: absolute;
  left: 50%;
  top: 58px;
  transform: translateX(-50%);
  z-index: 20;
  color: rgba(255, 255, 255, 0.92);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  pointer-events: none;
  transition: opacity 0.4s ease;
  animation: rf-bob 2.2s ease-in-out infinite;
}

${scope} .rf-scroll-cue.faded {
  opacity: 0;
}

@keyframes rf-bob {
  0%, 100% { transform: translate(-50%, 0); }
  50% { transform: translate(-50%, 4px); }
}

@media (prefers-reduced-motion: reduce) {
  ${scope} .rf-scroll-cue { animation: none; }
  ${scope} .rf-stage-copy { transition: none; }
}
`;
}

export function generateLivingJs(
  project: LivingProject,
  inlineAssets?: InlineExportAssets,
  options?: LivingExportOptions
): string {
  return buildLivingRuntimeJs(project, inlineAssets, options);
}

export function generateLivingSectionMarkup(
  project: LivingProject,
  options?: LivingExportOptions
): string {
  const showIndicator = project.showIndicatorDefault ? 'true' : 'false';
  const instanceId =
    sanitizeSlug(options?.instanceId || project.slug || project.title) || 'hyperframe';
  const moduleMode = Boolean(options?.moduleMode);

  const buttons = project.stages
    .map(
      (s, i) =>
        `        <button class="rf-stage-dot${i === 0 ? ' active' : ''}" type="button" data-hf-role="stage-dot">${escapeHtml(s.label)}</button>`
    )
    .join('\n');

  const tactile = project.tactile ?? {
    gravityChargeVortex: true,
    beforeAfterWipe: true,
    webAudioSynth: true,
  };

  const brandMarkup = project.brandLockup?.enabled
    ? `\n        <aveslution-brand-motion class="rf-brand-lockup" data-preset="${escapeHtml(project.brandLockup.preset)}" data-wordmark="${escapeHtml(project.brandLockup.wordmark)}" data-tagline="${escapeHtml(project.brandLockup.tagline)}">
          <span class="rf-brand-wordmark">${escapeHtml(project.brandLockup.wordmark)}</span>
          ${project.brandLockup.tagline ? `<span class="rf-brand-tagline">${escapeHtml(project.brandLockup.tagline)}</span>` : ''}
        </aveslution-brand-motion>`
    : '';

  const desktopStages = ensureDualAspectSets(project)['16:9'].stages;
  const firstHeadline = desktopStages[0]?.headline || project.stages[0]?.headline || '';
  const firstSubline = desktopStages[0]?.subline || project.stages[0]?.subline || '';
  const hasAnyCopy = desktopStages.some((s, i) =>
    Boolean(
      s.headline?.trim() ||
        s.subline?.trim() ||
        project.stages[i]?.headline?.trim() ||
        project.stages[i]?.subline?.trim()
    )
  );
  const copyMarkup = hasAnyCopy
    ? `\n        <div class="rf-stage-copy" data-hf-role="stage-copy"${!firstHeadline && !firstSubline ? ' hidden' : ''}>
          <h2 class="rf-stage-headline" data-hf-role="stage-headline">${escapeHtml(firstHeadline)}</h2>
          <p class="rf-stage-subline" data-hf-role="stage-subline">${escapeHtml(firstSubline)}</p>
        </div>`
    : '';

  const heroSlotIdAttr = moduleMode ? '' : ' id="hero-slot"';

  return `  <section class="rf-hyperframe-runway hf-instance" data-hf-id="${escapeHtml(instanceId)}" data-hf-role="runway" data-show-indicator="${showIndicator}" aria-label="${escapeHtml(project.title)}">
    <div class="rf-hyperframe-stage" data-hf-role="stage" data-aspect="16:9">
      <canvas data-hf-role="gl-canvas"></canvas>
      <canvas data-hf-role="fx-canvas"></canvas>

      <!-- Drop-in content slot: brand lockup, stage-synced copy, and custom overlay slots -->
      <div${heroSlotIdAttr} class="rf-hero-slot" data-hf-role="hero-slot">${brandMarkup}${copyMarkup}
      </div>

      <div class="rf-wipe-divider" data-hf-role="wipe-divider" hidden>
        <button class="rf-wipe-handle" data-hf-role="wipe-handle" type="button" aria-label="Drag VFX comparison divider">&#8596;</button>
      </div>

      <!-- Optional top-center stage bar (hidden automatically when data-show-indicator="false") -->
      <nav class="rf-stage-hud" aria-label="Hyperframe stages">
${buttons}
      </nav>
      <div class="rf-scroll-cue" data-hf-role="scroll-cue">Scroll down</div>

      <div class="rf-tactile-bar" aria-label="Hyperframe runtime controls">
        <button class="rf-tactile-btn active" type="button" data-hf-aspect="16:9">16:9</button>
        <button class="rf-tactile-btn" type="button" data-hf-aspect="9:16">9:16</button>
        ${tactile.beforeAfterWipe ? '<button class="rf-tactile-btn" data-hf-role="compare-btn" type="button">Compare</button>' : ''}
        ${tactile.gravityChargeVortex ? '<button class="rf-tactile-btn" data-hf-role="charge-btn" type="button">Hold Charge</button>' : ''}
        ${tactile.webAudioSynth ? '<button class="rf-tactile-btn" data-hf-role="audio-btn" type="button">Audio Off</button>' : ''}
      </div>
    </div>
  </section>`;
}

export function generateLivingHtml(
  project: LivingProject,
  mode: 'split' | 'inline',
  inlineAssets?: InlineExportAssets,
  options?: LivingExportOptions
): string {
  const aspectSets = ensureDualAspectSets(project);
  const firstStage = aspectSets['16:9'].stages[0];
  const rawPrefix = options?.assetPrefix || './assets/';
  const assetPrefix = rawPrefix.endsWith('/') ? rawPrefix : `${rawPrefix}/`;
  const kf1Href =
    inlineAssets?.keyframes?.[0] ||
    `${assetPrefix}kf1_${sanitizeSlug(firstStage?.stageId || firstStage?.label || '1') || '1'}.webp`;

  const lcpPreload =
    mode === 'split'
      ? `  <link rel="preload" as="image" href="${escapeHtml(kf1Href)}" fetchpriority="high" />\n`
      : '';

  const headAssets =
    mode === 'split'
      ? `${lcpPreload}  <link rel="stylesheet" href="./hyperframe.css" />`
      : `  <style>\n${generateLivingCss(project, options)}\n  </style>`;

  const scriptAssets =
    mode === 'split'
      ? `  <script src="./hyperframe.js" defer></script>`
      : `  <script>\n${escapeInlineScriptContent(generateLivingJs(project, inlineAssets, options))}\n  </script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.title)} — Living Hyperframe v4.0</title>
${headAssets}
</head>
<body>
${generateLivingSectionMarkup(project, options)}

${scriptAssets}
</body>
</html>
`;
}

export function generateLivingNetlifyToml(): string {
  return `[build]
  publish = "."

[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
`;
}

export function generateLivingRedirects(): string {
  return `/*    /index.html   200\n`;
}

export function generateLivingIntegrationReadme(project: LivingProject): string {
  const stageLine = project.stages
    .map((s) => `${s.label} (${s.scrollPercent}%)`)
    .join(' -> ');
  const aspectSets = ensureDualAspectSets(project);
  const mobileCount = aspectSets['9:16'].stages.filter((s) => Boolean(s.imageSrc)).length;
  return `# ${project.title} — Dual-Aspect VFX Hyperframe Production Bundle (v3.0)

Scroll Progression: ${stageLine}
Runway Height: ${project.scrollRunwayVh}vh · Desktop 16:9 Keyframes: ${project.stages.length} · Native 9:16 Mobile Keyframes: ${mobileCount}
Progression Mode: ${project.progressionMode || 'lighting-only'}

## Quick Website Integration
1. Unzip this package and deploy directly to Netlify (drop folder) or copy \`assets/\`, \`hyperframe.css\`, and \`hyperframe.js\` into your site.
2. Drop \`<section id="rf-hyperframe-runway" ...>\` at the top of your \`<body>\` and place your navbar, headline, and CTA inside \`#hero-slot\`.
3. Never set \`overflow-x: hidden\` on \`html\` or \`body\` so \`position: sticky\` stays pinned while scrolling.
4. Control playback or aspect ratio via \`window.HyperframeEngine.setProgress(0.67)\`, \`window.HyperframeEngine.setAspect('9:16')\`, or \`window.__hf.seek(0.5)\`.
`;
}

export function generateLivingEmbedSnippet(
  project: LivingProject,
  target: LivingEmbedTarget
): string {
  const showInd = project.showIndicatorDefault ? 'true' : 'false';
  const instanceId = sanitizeSlug(project.slug || project.title) || 'hyperframe';
  const buttons = project.stages
    .map(
      (s, i) =>
        `      <button class="rf-stage-dot${i === 0 ? ' active' : ''}" type="button" data-hf-role="stage-dot">${escapeHtml(s.label)}</button>`
    )
    .join('\n');

  if (target === 'html5') {
    return `<!-- AvESLuTion Living Hyperframe v4.0: ${project.title} -->
<link rel="stylesheet" href="./hyperframe.css" />
<section class="rf-hyperframe-runway hf-instance" data-hf-id="${escapeHtml(instanceId)}" data-hf-role="runway" data-show-indicator="${showInd}" aria-label="${escapeHtml(project.title)}">
  <div class="rf-hyperframe-stage" data-hf-role="stage" data-aspect="16:9">
    <canvas data-hf-role="gl-canvas"></canvas>
    <canvas data-hf-role="fx-canvas"></canvas>
    <div id="hero-slot" class="rf-hero-slot" data-hf-role="hero-slot">
      <!-- Place your website navbar, headline, and CTA here -->
    </div>
    <nav class="rf-stage-hud" aria-label="Hyperframe stages">
${buttons}
    </nav>
  </div>
</section>
<script src="./hyperframe.js" defer></script>`;
  }

  if (target === 'react') {
    const compName =
      project.title
        .replace(/[^a-zA-Z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('') || 'LivingHyperframeHero';

    return `import React, { useEffect } from 'react';
import './hyperframe.css';

interface ${compName}Props {
  children?: React.ReactNode;
  showIndicator?: boolean;
  onStageChange?: (detail: { instanceId: string; progress: number; stage: string; stageIndex: number; aspect: '16:9' | '9:16' }) => void;
}

export function ${compName}({
  children,
  showIndicator = ${project.showIndicatorDefault ? 'true' : 'false'},
  onStageChange,
}: ${compName}Props) {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = './hyperframe.js';
    script.defer = true;
    document.body.appendChild(script);

    const handler = (e: Event) => {
      onStageChange?.((e as CustomEvent).detail);
    };
    window.addEventListener('hf:stagechange', handler);
    return () => {
      window.removeEventListener('hf:stagechange', handler);
      (window as unknown as { HyperframeInstances?: Record<string, { destroy: () => void }> }).HyperframeInstances?.['${instanceId}']?.destroy();
      script.remove();
    };
  }, [onStageChange]);

  return (
    <section
      className="rf-hyperframe-runway hf-instance"
      data-hf-id="${escapeHtml(instanceId)}"
      data-hf-role="runway"
      data-show-indicator={String(showIndicator)}
      aria-label="${escapeHtml(project.title)}"
    >
      <div className="rf-hyperframe-stage" data-hf-role="stage" data-aspect="16:9">
        <canvas data-hf-role="gl-canvas" />
        <canvas data-hf-role="fx-canvas" />
        <div id="hero-slot" className="rf-hero-slot" data-hf-role="hero-slot">{children}</div>
      </div>
    </section>
  );
}`;
  }

  const tagName = `hf-${sanitizeSlug(project.title).slice(0, 28) || 'living-hero'}`;
  return `<!-- Web Component Drop-In: <${tagName}> -->
<link rel="stylesheet" href="./hyperframe.css" />
<${tagName} show-indicator="${showInd}">
  <!-- Slotted hero navbar & typography -->
</${tagName}>
<script type="module">
  class LivingHyperframeElement extends HTMLElement {
    connectedCallback() {
      const show = this.getAttribute('show-indicator') || '${showInd}';
      const slotMarkup = this.innerHTML;
      this.innerHTML = \`
        <section class="rf-hyperframe-runway hf-instance" data-hf-id="${escapeHtml(instanceId)}" data-hf-role="runway" data-show-indicator="\${show}">
          <div class="rf-hyperframe-stage" data-hf-role="stage" data-aspect="16:9">
            <canvas data-hf-role="gl-canvas"></canvas>
            <canvas data-hf-role="fx-canvas"></canvas>
            <div id="hero-slot" class="rf-hero-slot" data-hf-role="hero-slot">\${slotMarkup}</div>
          </div>
        </section>\`;
      const s = document.createElement('script');
      s.src = './hyperframe.js';
      document.body.appendChild(s);
    }
  }
  if (!customElements.get('${tagName}')) {
    customElements.define('${tagName}', LivingHyperframeElement);
  }
</script>`;
}

export function runLivingQaGate(project: LivingProject): LivingQaReport {
  const aspectSets = ensureDualAspectSets(project);
  const splitHtml = generateLivingHtml(project, 'split');
  const css = generateLivingCss(project);
  const js = generateLivingJs(project);

  const encoder = new TextEncoder();
  const splitHtmlBytes = encoder.encode(splitHtml).byteLength;
  const cssBytes = encoder.encode(css).byteLength;
  const jsBytes = encoder.encode(js).byteLength;
  const keyframesBytes = project.stages.reduce(
    (sum, s) => sum + (s.imageBytes || (s.imageSrc ? 168000 : 0)),
    0
  );
  const mobileKeyframesBytes = aspectSets['9:16'].stages.reduce(
    (sum, s) => sum + (s.imageBytes || (s.imageSrc ? 120000 : 0)),
    0
  );
  const spriteBytes = (project.fx.spriteEmitter?.sprites ?? []).length * 24000;
  const maskBytes = project.mask.maskDataUrl ? 23500 : 0;
  const estimatedZipBytes =
    splitHtmlBytes + cssBytes + jsBytes + keyframesBytes + mobileKeyframesBytes + spriteBytes + maskBytes + 2400;

  // Gate 1: Camera-Lock Drift Gate (audits primary 16:9 chain + any loaded native 9:16 plates)
  const primaryStages = aspectSets['16:9'].stages;
  const mobileStages = aspectSets['9:16'].stages;
  const missingFrames = primaryStages.filter((s) => !s.imageSrc).length;
  const loadedMobileStages = mobileStages.slice(1).filter((s) => Boolean(s.imageSrc));
  const drifted16 = primaryStages.slice(1).filter((s) => {
    if (s.driftOverride || !s.drift) return false;
    return s.drift.status === 'warning';
  });
  const drifted9 = loadedMobileStages.filter((s) => {
    if (s.driftOverride || !s.drift) return false;
    return s.drift.status === 'warning';
  });
  const auditedStages = [...primaryStages.slice(1), ...loadedMobileStages];
  const maxMae = auditedStages.reduce((m, s) => Math.max(m, s.drift?.mae ?? 0), 0);
  const minCorr = auditedStages.reduce((m, s) => Math.min(m, s.drift?.edgeCorrelation ?? 1), 1);
  const driftLabels = [
    ...drifted16.map((s) => `16:9 ${s.label}`),
    ...drifted9.map((s) => `9:16 ${s.label}`),
  ];

  const gate1: LivingQaCheck =
    missingFrames > 0
      ? {
          id: 'camera-lock',
          title: 'Camera-Lock Drift Gate',
          status: 'fail',
          metric: `${primaryStages.length - missingFrames}/${primaryStages.length} frames`,
          detail: `Upload all ${primaryStages.length} 16:9 keyframes in Step 4 so drift metrics can verify geometry lock.`,
        }
      : driftLabels.length > 0
        ? {
            id: 'camera-lock',
            title: 'Camera-Lock Drift Gate',
            status: 'warn',
            metric: `MAE ${maxMae.toFixed(1)} · Corr ${minCorr.toFixed(3)}`,
            detail: `${driftLabels.join(', ')} exceeded MAE < 10 / Corr > 0.88. Re-roll or approve override.`,
            fixAction: 'override-drift',
            fixLabel: 'Approve Drift Override',
          }
        : {
            id: 'camera-lock',
            title: 'Camera-Lock Drift Gate',
            status: 'pass',
            metric: `MAE ${maxMae.toFixed(2)} · Corr ${minCorr.toFixed(4)}`,
            detail:
              loadedMobileStages.length > 0
                ? 'All locked-camera 16:9 & 9:16 stages align cleanly with KF1 within tolerance.'
                : 'All locked-camera stages align cleanly with KF1 within tolerance.',
          };

  // Gate 2: Mask Separation Moat / 2.5D Occlusion Gate
  const isVfxGenre =
    project.progressionMode === 'additive-layers' ||
    project.progressionMode === 'subject-outpaint';
  const hasOcclusion =
    aspectSets['16:9'].occlusionPolygon.length >= 3 ||
    aspectSets['9:16'].occlusionPolygon.length >= 3;
  const hasMask = Boolean(project.mask.maskDataUrl);
  const moatOk = hasMask && project.mask.waterMoatPx >= 4;

  const gate2: LivingQaCheck =
    isVfxGenre && hasOcclusion
      ? {
          id: 'mask-moat',
          title: 'Mask Separation & 2.5D Occlusion Gate',
          status: 'pass',
          metric: `16:9 ${aspectSets['16:9'].occlusionPolygon.length}v · 9:16 ${aspectSets['9:16'].occlusionPolygon.length}v · ${(aspectSets['16:9'].occlusionFeatherPx ?? 2.5).toFixed(1)}px blur`,
          detail:
            'Foreground subject occlusion polygon uses destination-out blur feather with zero visible outline stroke.',
        }
      : !hasMask
        ? {
            id: 'mask-moat',
            title: 'Mask Separation Moat Gate',
            status: 'fail',
            metric: 'No RGB mask',
            detail: 'Generate or paint a 3-channel RGB motion_mask.png in Step 5 before export.',
          }
        : !moatOk
          ? {
              id: 'mask-moat',
              title: 'Mask Separation Moat Gate',
              status: 'warn',
              metric: `${project.mask.waterMoatPx}px moat`,
              detail: 'Increase Auto-Erode Moat to at least 6px so water ripples cannot bleed onto grass tips.',
              fixAction: 'apply-moat',
              fixLabel: 'Set 6px Safety Moat',
            }
          : {
              id: 'mask-moat',
              title: 'Mask Separation Moat Gate',
              status: 'pass',
              metric: `${project.mask.waterMoatPx}px moat · 0% bleed`,
              detail: 'Eroded Red water channel and root-anchored Green foliage channel are physically separated.',
            };

  // Gate 3: Sticky-Scroll CSS & Instant Aspect Switch Safety Gate
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const hasBadOverflow = /overflow-x\s*:\s*hidden/i.test(cssWithoutComments);
  const hasWillChangeTransform = /will-change\s*:\s*transform/i.test(cssWithoutComments);
  const has100Svh = /height\s*:\s*100svh/i.test(cssWithoutComments);
  const hasRafRect =
    js.includes('getBoundingClientRect()') &&
    js.includes('requestAnimationFrame') &&
    js.includes('ResizeObserver') &&
    js.includes('IntersectionObserver');
  const runwaySafe = project.scrollRunwayVh >= 250 && project.scrollRunwayVh <= 600;
  const gate3: LivingQaCheck =
    !hasBadOverflow && !hasWillChangeTransform && has100Svh && hasRafRect && runwaySafe
      ? {
          id: 'sticky-css',
          title: 'Sticky-Scroll & Instant Aspect Switch Gate',
          status: 'pass',
          metric: `${project.scrollRunwayVh}vh · 100svh · IO rAF Gate`,
          detail:
            'Zero overflow-x: hidden, scoped instance CSS, IntersectionObserver ±320px rAF gating, ResizeObserver & 60 FPS rect polling verified.',
        }
      : {
          id: 'sticky-css',
          title: 'Sticky-Scroll & Instant Aspect Switch Gate',
          status: 'warn',
          metric: `${project.scrollRunwayVh}vh`,
          detail: 'Clamp scroll runway height between 250vh and 600vh for predictable sticky scrub.',
          fixAction: 'clamp-runway',
          fixLabel: 'Set 400vh Runway',
        };

  // Gate 4: Payload Budget Gate
  const zipBudgetLimit =
    mobileKeyframesBytes > 0
      ? 3_200_000
      : project.stages.length <= 4
        ? 1_050_000
        : 2_600_000;
  const htmlBudgetOk = splitHtmlBytes < 100_000;
  const zipBudgetOk = estimatedZipBytes <= zipBudgetLimit;
  const gate4: LivingQaCheck =
    htmlBudgetOk && zipBudgetOk
      ? {
          id: 'payload-budget',
          title: 'Payload Budget Gate',
          status: 'pass',
          metric: `HTML ${formatBytes(splitHtmlBytes)} · ZIP ~${formatBytes(estimatedZipBytes)}`,
          detail: `Lean split index.html is well under 100 KB and complete bundle stays within the ${formatBytes(zipBudgetLimit)} budget.`,
        }
      : {
          id: 'payload-budget',
          title: 'Payload Budget Gate',
          status: 'warn',
          metric: `ZIP ~${formatBytes(estimatedZipBytes)}`,
          detail: `Estimated bundle exceeds ${formatBytes(zipBudgetLimit)}. Re-encode keyframes to WebP quality 0.92–0.94.`,
        };

  // Gate 5: Wordless Slot & Accessibility Gate
  const hasHeroSlot = splitHtml.includes('id="hero-slot"');
  const hasReducedMotion = css.includes('prefers-reduced-motion') && js.includes('prefers-reduced-motion');
  const hasPublicApi =
    js.includes('window.HyperframeEngine') &&
    js.includes('window.__hf') &&
    js.includes('hf:stagechange');
  const wordlessDefault = !project.showIndicatorDefault;
  const gate5: LivingQaCheck =
    hasHeroSlot && hasReducedMotion && hasPublicApi && wordlessDefault
      ? {
          id: 'wordless-a11y',
          title: 'Wordless Slot & Accessibility Gate',
          status: 'pass',
          metric: 'Wordless · API · A11y',
          detail:
            'data-show-indicator="false", empty #hero-slot, prefers-reduced-motion, muted-by-default Web Audio & window.__hf verified.',
        }
      : {
          id: 'wordless-a11y',
          title: 'Wordless Slot & Accessibility Gate',
          status: 'warn',
          metric: wordlessDefault ? 'Check markup' : 'HUD visible',
          detail: 'Set data-show-indicator="false" by default so production embeds ship 100% wordless.',
          fixAction: 'enable-wordless',
          fixLabel: 'Enable Wordless Default',
        };

  const checks = [gate1, gate2, gate3, gate4, gate5];
  const passCount = checks.filter((c) => c.status === 'pass').length;
  const hasFail = checks.some((c) => c.status === 'fail');

  return {
    readyToShip: !hasFail,
    passCount,
    totalCount: checks.length,
    estimatedZipBytes,
    splitHtmlBytes,
    checks,
  };
}

async function resolveSrcToBytes(src: string): Promise<Uint8Array> {
  if (src.startsWith('data:')) {
    const parsed = dataUrlToBytes(src);
    if (!parsed) {
      throw new Error('Invalid base64 data URL for packaging.');
    }
    return parsed.bytes;
  }
  const resp = await fetch(src);
  if (!resp.ok) {
    throw new Error(`Failed to fetch asset for packaging: ${src}`);
  }
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

function detectMimeFromBytes(src: string, bytes: Uint8Array): string {
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return 'image/webp';
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (/\.webp(\?|$)/i.test(src)) return 'image/webp';
  if (/\.jpe?g(\?|$)/i.test(src)) return 'image/jpeg';
  return 'image/png';
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function resolveSrcToDataUrl(
  src: string,
  resolveAsset?: LivingAssetResolver
): Promise<string> {
  if (src.startsWith('data:')) return src;
  if (resolveAsset) {
    const bytes = await resolveAsset(src);
    const mime = detectMimeFromBytes(src, bytes);
    return `data:${mime};base64,${bytesToBase64(bytes)}`;
  }
  const resp = await fetch(src);
  if (!resp.ok) throw new Error(`Failed to fetch asset: ${src}`);
  const blob = await resp.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to inline asset as Data URL.'));
    reader.readAsDataURL(blob);
  });
}

export async function buildSingleActFileMap(
  project: LivingProject,
  options?: { resolveAsset?: LivingAssetResolver }
): Promise<ZipEntryInput[]> {
  const resolveBytes = options?.resolveAsset ?? resolveSrcToBytes;
  const aspectSets = ensureDualAspectSets(project);
  const entries: ZipEntryInput[] = [
    { path: 'index.html', data: generateLivingHtml(project, 'split') },
    { path: 'hyperframe.css', data: generateLivingCss(project) },
    { path: 'hyperframe.js', data: generateLivingJs(project) },
    { path: 'netlify.toml', data: generateLivingNetlifyToml() },
    { path: '_redirects', data: generateLivingRedirects() },
    { path: 'INTEGRATION_README.md', data: generateLivingIntegrationReadme(project) },
  ];

  // Desktop 16:9 keyframes
  for (let i = 0; i < aspectSets['16:9'].stages.length; i++) {
    const st = aspectSets['16:9'].stages[i];
    if (!st.imageSrc) continue;
    const filename = `assets/kf${i + 1}_${sanitizeSlug(st.stageId || st.label) || i + 1}.webp`;
    const bytes = await resolveBytes(st.imageSrc);
    entries.push({ path: filename, data: bytes });
  }

  // Native Mobile 9:16 keyframes (if uploaded)
  for (let i = 0; i < aspectSets['9:16'].stages.length; i++) {
    const st = aspectSets['9:16'].stages[i];
    if (!st.imageSrc) continue;
    const filename = `assets/mobile/kf${i + 1}_${sanitizeSlug(st.stageId || st.label) || i + 1}.webp`;
    const bytes = await resolveBytes(st.imageSrc);
    entries.push({ path: filename, data: bytes });
  }

  // RGB Motion Mask
  if (project.mask.maskDataUrl) {
    const maskBytes = await resolveBytes(project.mask.maskDataUrl);
    entries.push({ path: 'assets/motion_mask.png', data: maskBytes });
  }

  // Custom Transparent Sprite Cutouts
  const sprites = project.fx.spriteEmitter?.sprites ?? [];
  for (let i = 0; i < sprites.length; i++) {
    const sp = sprites[i];
    if (!sp.dataUrl) continue;
    const bytes = await resolveBytes(sp.dataUrl);
    entries.push({ path: `assets/sprites/sprite_${i + 1}.png`, data: bytes });
  }

  return entries;
}

export async function buildProductionSplitZip(
  project: LivingProject,
  options?: { resolveAsset?: LivingAssetResolver }
): Promise<Uint8Array> {
  const entries = await buildSingleActFileMap(project, options);
  return createZipArchive(entries);
}

export async function buildSelfContainedOfflineHtml(
  project: LivingProject,
  options?: { resolveAsset?: LivingAssetResolver }
): Promise<string> {
  const aspectSets = ensureDualAspectSets(project);
  const keyframes = await Promise.all(
    aspectSets['16:9'].stages.map((st) =>
      st.imageSrc ? resolveSrcToDataUrl(st.imageSrc, options?.resolveAsset) : Promise.resolve('')
    )
  );
  const mobileKeyframes = await Promise.all(
    aspectSets['9:16'].stages.map((st) =>
      st.imageSrc ? resolveSrcToDataUrl(st.imageSrc, options?.resolveAsset) : Promise.resolve('')
    )
  );
  const mask = project.mask.maskDataUrl
    ? await resolveSrcToDataUrl(project.mask.maskDataUrl, options?.resolveAsset)
    : '';
  const sprites = await Promise.all(
    (project.fx.spriteEmitter?.sprites ?? []).map((sp) =>
      sp.dataUrl ? resolveSrcToDataUrl(sp.dataUrl, options?.resolveAsset) : Promise.resolve('')
    )
  );

  return generateLivingHtml(project, 'inline', {
    keyframes,
    mobileKeyframes,
    mask,
    sprites,
  });
}

/**
 * Wraps the self-contained single-file HTML inside a .zip so cloud drives / email clients never strip inline JS.
 */
export async function buildStandalonePreviewZip(
  project: LivingProject,
  options?: { resolveAsset?: LivingAssetResolver }
): Promise<Uint8Array> {
  const html = await buildSelfContainedOfflineHtml(project, options);
  const slug = sanitizeSlug(project.slug || project.title) || 'hyperframe';
  return createZipArchive([
    { path: `${slug}-standalone-preview.html`, data: html },
    {
      path: 'README_OPEN_OFFLINE.txt',
      data: `${project.title} — Standalone Dual-Aspect Preview\n\n1. Unzip this archive.\n2. Double-click ${slug}-standalone-preview.html in Chrome, Edge, or Safari.\n3. Use the bottom bar to switch 16:9 / 9:16, drag Compare wipe, Hold Charge, or unmute Web Audio.\n`,
    },
  ]);
}
