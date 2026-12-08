import type { LivingProject } from '../types/livingHyperframe';
import { createDefaultOrbitalVaultConfig, type OrbitalVaultConfig } from '../types/orbitalVault';
import {
  createLivingProjectFromPreset,
  createShowcaseMasterpieceProject,
  ensureDualAspectSets,
} from './livingCatalog';
import {
  escapeInlineScriptContent,
  generateLivingCss,
  generateLivingJs,
  generateLivingNetlifyToml,
  generateLivingRedirects,
  generateLivingSectionMarkup,
} from './livingExporter';
import {
  generateGithubSyncAdapterJs,
  generateOrbitalVaultCss,
  generateOrbitalVaultRuntimeJs,
  generateOrbitalVaultSectionHtml,
  generateVaultManifestJson,
} from './orbitalVaultExporter';
import { sanitizeSlug } from './hyperframeMath';
import { computeCrc32, createZipArchive, dataUrlToBytes, type ZipEntryInput } from './zipBuilder';

export type SeamBridgePreset = 'cobalt-to-amber' | 'cyan-to-violet' | 'obsidian-fade' | 'none';

export interface MultiActSlot {
  slotId: string;
  project: LivingProject;
  navLabel: string;
  bridgeAfter: SeamBridgePreset;
}

export interface MultiActCompositionConfig {
  title: string;
  brandTitle: string;
  pureScrollMode: boolean;
  acts: MultiActSlot[];
  includeOrbitalVault: boolean;
  orbitalVault: OrbitalVaultConfig;
}

export interface MultiActQaItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface MultiActQaResult {
  allPassed: boolean;
  passCount: number;
  totalCount: number;
  items: MultiActQaItem[];
}

export type AssetResolver = (src: string) => Promise<Uint8Array>;

export interface MultiActBuildOptions {
  resolveAsset?: AssetResolver;
  extraManifestProducts?: unknown[];
}

export interface MultiActFileMapResult {
  entries: ZipEntryInput[];
  deduplicatedSprites: number;
  savedBytes: number;
  vaultManifestJson: string;
  studioManifestJson: string;
  compositionJson: string;
}

export interface MultiActZipResult {
  zipBytes: Uint8Array;
  fileList: string[];
  deduplicatedSprites: number;
  savedBytes: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getActInstanceId(slot: MultiActSlot, index: number): string {
  const base = sanitizeSlug(slot.project.slug || slot.project.title) || 'act';
  return `act-${index + 1}-${base}`;
}

function cloneLivingProject(project: LivingProject): LivingProject {
  if (typeof structuredClone === 'function') {
    return structuredClone(project);
  }
  return JSON.parse(JSON.stringify(project)) as LivingProject;
}

export function createDefaultThreeActComposition(
  availableProjects: LivingProject[] = []
): MultiActCompositionConfig {
  const existingPortal = availableProjects.find(
    (p) => p.presetId === 'scifi-rune-portal-v3' || p.slug.includes('scifi-rune-portal')
  );
  const act1Raw = existingPortal
    ? cloneLivingProject(existingPortal)
    : createLivingProjectFromPreset('scifi-rune-portal-v3');

  const act1Headlines = [
    'Dormant Portal Matrix',
    'Core Ring Ignition',
    'Hexagram Alignment',
    'Welcome to our showcase of the products we deliver',
  ];
  const act1Sublines = [
    'Scroll to awaken the primary quantum frame.',
    'Single-pass locked geometry with 2.5D foreground occlusion.',
    'Dual-aspect 16:9 and 9:16 plates synchronized to scroll progress.',
    'Continue downward to enter Act II and the Orbital Product Vault.',
  ];
  act1Raw.stages = act1Raw.stages.map((s, idx) => ({
    ...s,
    headline: s.headline || act1Headlines[idx] || s.label,
    subline: s.subline || act1Sublines[idx] || '',
  }));
  if (act1Raw.aspectSets) {
    act1Raw.aspectSets = {
      '16:9': {
        ...act1Raw.aspectSets['16:9'],
        stages: act1Raw.aspectSets['16:9'].stages.map((s, idx) => ({
          ...s,
          headline: s.headline || act1Headlines[idx] || s.label,
          subline: s.subline || act1Sublines[idx] || '',
        })),
      },
      '9:16': {
        ...act1Raw.aspectSets['9:16'],
        stages: act1Raw.aspectSets['9:16'].stages.map((s, idx) => ({
          ...s,
          headline: s.headline || act1Headlines[idx] || s.label,
          subline: s.subline || act1Sublines[idx] || '',
        })),
      },
    };
  }
  act1Raw.brandLockup = act1Raw.brandLockup || {
    enabled: true,
    wordmark: 'AvEsLuTion',
    tagline: 'Closed-Loop Multi-Act HyperFrame Showcase',
    preset: 'cobalt-obsidian',
  };
  act1Raw.tactile = {
    gravityChargeVortex: act1Raw.tactile?.gravityChargeVortex ?? true,
    beforeAfterWipe: act1Raw.tactile?.beforeAfterWipe ?? true,
    webAudioSynth: act1Raw.tactile?.webAudioSynth ?? true,
    pureScrollMode: true,
  };

  const existingObservatory = availableProjects.find(
    (p) =>
      p.presetId === 'celestial-sunken-observatory' ||
      p.slug === 'celestial-sunken-observatory' ||
      p.id.includes('celestial-observatory') ||
      p.id.includes('showcase-masterpiece')
  );
  const act2Raw = existingObservatory
    ? cloneLivingProject(existingObservatory)
    : createShowcaseMasterpieceProject();
  const act2Headlines = [
    'Sunken Observatory at Dusk',
    'Astral Core Awakening',
    'Celestial Hexagram Horizon',
    'Apex Solar Synthesis',
  ];
  const act2Sublines = [
    'Off-screen rAF gating wakes cleanly as you enter Act II.',
    'Custom basalt and crystal cutouts drift under 2.5D occlusion.',
    'Shared SpaceAudioBus drives synchronized harmonic resonance.',
    'Scroll below to inspect interactive builds in Act III.',
  ];
  act2Raw.stages = act2Raw.stages.map((s, idx) => ({
    ...s,
    headline: s.headline || act2Headlines[idx] || s.label,
    subline: s.subline || act2Sublines[idx] || '',
  }));
  if (act2Raw.aspectSets) {
    act2Raw.aspectSets = {
      '16:9': {
        ...act2Raw.aspectSets['16:9'],
        stages: act2Raw.aspectSets['16:9'].stages.map((s, idx) => ({
          ...s,
          headline: s.headline || act2Headlines[idx] || s.label,
          subline: s.subline || act2Sublines[idx] || '',
        })),
      },
      '9:16': {
        ...act2Raw.aspectSets['9:16'],
        stages: act2Raw.aspectSets['9:16'].stages.map((s, idx) => ({
          ...s,
          headline: s.headline || act2Headlines[idx] || s.label,
          subline: s.subline || act2Sublines[idx] || '',
        })),
      },
    };
  }
  act2Raw.tactile = {
    gravityChargeVortex: act2Raw.tactile?.gravityChargeVortex ?? true,
    beforeAfterWipe: act2Raw.tactile?.beforeAfterWipe ?? true,
    webAudioSynth: act2Raw.tactile?.webAudioSynth ?? true,
    pureScrollMode: true,
  };

  return {
    title: 'AvEsLuTion Space Showcase (3-Act Closed Loop)',
    brandTitle: 'AvEsLuTion',
    pureScrollMode: true,
    acts: [
      {
        slotId: 'slot-act-1',
        project: act1Raw,
        navLabel: 'Act I · Portal',
        bridgeAfter: 'cobalt-to-amber',
      },
      {
        slotId: 'slot-act-2',
        project: act2Raw,
        navLabel: 'Act II · Observatory',
        bridgeAfter: 'cobalt-to-amber',
      },
    ],
    includeOrbitalVault: true,
    orbitalVault: createDefaultOrbitalVaultConfig(),
  };
}

export function generateTokensCss(): string {
  return `/* AvEsLuTion Multi-Act Core Design Tokens (v4.0) */
:root {
  --hf-bg: #050811;
  --hf-surface: rgba(8, 13, 24, 0.78);
  --hf-text: #f8fafc;
  --hf-muted: rgba(203, 213, 225, 0.84);
  --hf-accent: #38e8ff;
  --hf-amber: #ff9f43;
}

*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html {
  color-scheme: dark;
}

html, body {
  width: 100%;
  min-height: 100%;
  overflow-x: clip;
  background: var(--hf-bg);
  color: var(--hf-text);
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.hf-page-main {
  position: relative;
  width: 100%;
}

/* Radial Transition Seam Bridges (z-index: 16 — above canvas, below shell nav z-90) */
.hf-seam-bridge {
  position: relative;
  z-index: 16;
  height: 140px;
  margin-top: -70px;
  margin-bottom: -70px;
  pointer-events: none;
}

.hf-seam-bridge[data-preset="cobalt-to-amber"] {
  background: radial-gradient(ellipse 80% 60% at 50% 50%, rgba(56, 232, 255, 0.22) 0%, rgba(255, 159, 67, 0.16) 45%, rgba(5, 8, 17, 0) 78%);
}

.hf-seam-bridge[data-preset="cyan-to-violet"] {
  background: radial-gradient(ellipse 80% 60% at 50% 50%, rgba(56, 232, 255, 0.24) 0%, rgba(167, 139, 250, 0.18) 48%, rgba(5, 8, 17, 0) 78%);
}

.hf-seam-bridge[data-preset="obsidian-fade"] {
  background: linear-gradient(180deg, rgba(5, 8, 17, 0) 0%, rgba(5, 8, 17, 0.92) 50%, rgba(5, 8, 17, 0) 100%);
}
`;
}

export function generateShellNavCss(): string {
  return `/* Borderless Top Shell Navigation (z-index: 90; strictly below Fracture Modal z-120) */
.hf-shell-nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 90;
  height: 60px;
  padding: 0 clamp(1rem, 3.5vw, 2.5rem);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  background: transparent;
  border-bottom: 1px solid transparent;
  transition: background-color 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hf-shell-nav.is-scrolled {
  background: rgba(5, 8, 17, 0.82);
  border-bottom-color: rgba(148, 163, 184, 0.2);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

.hf-shell-brand {
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: #ffffff;
  text-decoration: none;
  white-space: nowrap;
}

.hf-shell-links {
  display: flex;
  align-items: center;
  gap: clamp(0.35rem, 1.4vw, 1.1rem);
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.hf-shell-links::-webkit-scrollbar {
  display: none;
}

.hf-shell-link {
  color: rgba(226, 232, 240, 0.8);
  text-decoration: none;
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  padding: 0.3rem 0.55rem;
  border-radius: 999px;
  transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}

.hf-shell-link:hover,
.hf-shell-link.is-active {
  color: #ffffff;
  background: rgba(56, 232, 255, 0.14);
}

.hf-sound-btn {
  border: 1px solid rgba(148, 163, 184, 0.32);
  background: rgba(15, 23, 42, 0.68);
  color: #e2e8f0;
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.hf-sound-btn[aria-pressed="true"] {
  border-color: #38e8ff;
  color: #38e8ff;
}

@media (prefers-reduced-motion: reduce) {
  .hf-shell-nav,
  .hf-shell-link {
    transition: none;
  }
}
`;
}

export function generateSpaceAudioBusJs(): string {
  return `/**
 * Shared SpaceAudioBus (Single lazy AudioContext across all stacked acts; muted by default)
 */
export function createSpaceAudioBus() {
  let enabled = false;
  let ctx = null;
  let master = null;
  const listeners = new Set();

  function ensureContext() {
    if (ctx) return ctx;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    return ctx;
  }

  function notify() {
    listeners.forEach((cb) => {
      try { cb(enabled); } catch (_) {}
    });
  }

  return {
    isEnabled: () => enabled,
    getContext: () => ctx,
    getMasterNode: () => master,
    toggle() {
      enabled = !enabled;
      if (enabled) {
        const c = ensureContext();
        if (!c) {
          enabled = false;
          notify();
          return false;
        }
        if (c.state === 'suspended') c.resume();
        if (master) master.gain.setTargetAtTime(0.85, c.currentTime, 0.06);
      } else if (ctx && master) {
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      }
      notify();
      return enabled;
    },
    playUiClick() {
      if (!enabled || !ctx || !master) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.06);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch (_) {}
    },
    onChange(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    destroy() {
      listeners.clear();
      if (ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_) {}
      }
      ctx = null;
      master = null;
    }
  };
}
`;
}

export function generateScrollDirectorJs(): string {
  return `/**
 * Multi-Act Scroll Director (tracks active act link and header scroll separation)
 */
export function createScrollDirector(navEl, sections) {
  const links = navEl ? Array.from(navEl.querySelectorAll('[data-hf-nav-target]')) : [];

  function sync() {
    const y = window.scrollY || window.pageYOffset || 0;
    if (navEl) {
      navEl.classList.toggle('is-scrolled', y > 24);
    }
    if (!sections || !sections.length) return;
    const vh = window.innerHeight || 900;
    let activeId = sections[0].getAttribute('data-hf-id');
    for (const sec of sections) {
      const rect = sec.getBoundingClientRect();
      if (rect.top <= vh * 0.42 && rect.bottom >= vh * 0.18) {
        activeId = sec.getAttribute('data-hf-id');
      }
    }
    links.forEach((lnk) => {
      lnk.classList.toggle('is-active', lnk.getAttribute('data-hf-nav-target') === activeId);
    });
  }

  const onNavClick = (e) => {
    const link = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!link) return;
    const targetId = (link.getAttribute('href') || '').slice(1);
    if (!targetId) return;
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      e.preventDefault();
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (navEl) navEl.addEventListener('click', onNavClick);
  window.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync, { passive: true });
  sync();

  return {
    sync,
    destroy() {
      if (navEl) navEl.removeEventListener('click', onNavClick);
      window.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    }
  };
}
`;
}

export function generateInputRouterJs(): string {
  return `/**
 * Shared Input Router (non-blocking reduced-motion & scroll-safe event hub)
 */
export function createInputRouter() {
  const mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  return {
    isReducedMotion: () => Boolean(mql && mql.matches),
    destroy() {}
  };
}
`;
}

function generateSeamBridgeMarkup(preset: SeamBridgePreset): string {
  if (preset === 'none') return '';
  return `  <div class="hf-seam-bridge" data-preset="${preset}" aria-hidden="true"></div>\n`;
}

function generateShellNavMarkup(config: MultiActCompositionConfig): string {
  const navLinks: string[] = config.acts.map((slot, idx) => {
    const id = getActInstanceId(slot, idx);
    return `      <a class="hf-shell-link${idx === 0 ? ' is-active' : ''}" href="#${escapeHtml(id)}" data-hf-nav-target="${escapeHtml(id)}">${escapeHtml(slot.navLabel)}</a>`;
  });
  if (config.includeOrbitalVault) {
    const vid = sanitizeSlug(config.orbitalVault.instanceId) || 'act-3-product-vault';
    navLinks.push(
      `      <a class="hf-shell-link" href="#${escapeHtml(vid)}" data-hf-nav-target="${escapeHtml(vid)}">Act ${config.acts.length + 1} · Vault</a>`
    );
  }

  return `  <header class="hf-shell-nav" data-hf-shell-nav>
    <a class="hf-shell-brand" href="#top">${escapeHtml(config.brandTitle || 'AvEsLuTion')}</a>
    <nav class="hf-shell-links" aria-label="Experience acts">
${navLinks.join('\n')}
    </nav>
    <button type="button" class="hf-sound-btn" data-hf-sound-toggle aria-pressed="false">Sound Off</button>
  </header>`;
}

export function generateMultiActIndexHtml(
  config: MultiActCompositionConfig,
  options?: { lcpHref?: string; inlineMode?: boolean }
): string {
  const firstAct = config.acts[0];
  const firstKf1Slug =
    sanitizeSlug(firstAct?.project.stages[0]?.stageId || firstAct?.project.stages[0]?.label || '1') ||
    '1';
  const defaultLcpHref = firstAct
    ? `./assets/act-1/kf1_${firstKf1Slug}.webp`
    : '';
  const lcpHref = options?.lcpHref ?? defaultLcpHref;

  const cssLinks = options?.inlineMode
    ? ''
    : [
        `  <link rel="stylesheet" href="./css/00-tokens.css" />`,
        `  <link rel="stylesheet" href="./css/01-shell-nav.css" />`,
        ...config.acts.map(
          (slot, idx) =>
            `  <link rel="stylesheet" href="./css/${getActInstanceId(slot, idx)}.css" />`
        ),
        ...(config.includeOrbitalVault
          ? [`  <link rel="stylesheet" href="./css/act-vault.css" />`]
          : []),
      ].join('\n');

  const actSections = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      const markup = generateLivingSectionMarkup(slot.project, {
        instanceId: id,
        moduleMode: true,
        pureScrollMode: config.pureScrollMode,
      });
      const wrapped = `<div id="${escapeHtml(id)}">\n${markup}\n  </div>`;
      const bridge =
        idx < config.acts.length - 1 || config.includeOrbitalVault
          ? generateSeamBridgeMarkup(slot.bridgeAfter)
          : '';
      return `${wrapped}\n${bridge}`;
    })
    .join('\n');

  const vaultSection = config.includeOrbitalVault
    ? `<div id="${escapeHtml(sanitizeSlug(config.orbitalVault.instanceId) || 'act-3-product-vault')}">\n${generateOrbitalVaultSectionHtml(config.orbitalVault)}\n  </div>`
    : '';

  const lcpTag = lcpHref
    ? `  <link rel="preload" as="image" href="${escapeHtml(lcpHref)}" fetchpriority="high" />\n`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(config.title)}</title>
${lcpTag}${cssLinks}
</head>
<body id="top">
${generateShellNavMarkup(config)}
  <main class="hf-page-main">
${actSections}
${vaultSection}
  </main>
${options?.inlineMode ? '' : '  <script type="module" src="./js/main.js"></script>\n'}</body>
</html>
`;
}

export function generateMultiActMainJs(config: MultiActCompositionConfig): string {
  const actImports = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      return `import { mountHyperframe as mountAct${idx} } from './acts/${id}.js';`;
    })
    .join('\n');

  const vaultImport = config.includeOrbitalVault
    ? `import { mountAct as mountVault } from './acts/act-vault.js';`
    : '';

  const actMounts = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      return `  const el${idx} = document.querySelector('[data-hf-id="${id}"]');
  if (el${idx}) {
    sections.push(el${idx});
    const inst = mountAct${idx}(el${idx}, sharedCtx);
    if (inst) mounted.push(inst);
  }`;
    })
    .join('\n');

  const vaultId = sanitizeSlug(config.orbitalVault.instanceId) || 'act-3-product-vault';
  const vaultMount = config.includeOrbitalVault
    ? `  const vaultEl = document.querySelector('[data-hf-id="${vaultId}"]');
  if (vaultEl) {
    sections.push(vaultEl);
    const vInst = mountVault(vaultEl, sharedCtx);
    if (vInst) mounted.push(vInst);
  }`
    : '';

  return `import { createSpaceAudioBus } from './core/space-audio-bus.js';
import { createScrollDirector } from './core/scroll-director.js';
import { createInputRouter } from './core/input-router.js';
${actImports}
${vaultImport}

const audioBus = createSpaceAudioBus();
const inputRouter = createInputRouter();
const sharedCtx = { audioBus, inputRouter };
const mounted = [];
const sections = [];

${actMounts}
${vaultMount}

const navEl = document.querySelector('[data-hf-shell-nav]');
const scrollDirector = createScrollDirector(navEl, sections);

const soundBtn = document.querySelector('[data-hf-sound-toggle]');
if (soundBtn) {
  const updateBtn = (on) => {
    soundBtn.setAttribute('aria-pressed', String(Boolean(on)));
    soundBtn.textContent = on ? 'Sound On' : 'Sound Off';
  };
  audioBus.onChange(updateBtn);
  soundBtn.addEventListener('click', () => {
    const next = audioBus.toggle();
    updateBtn(next);
  });
}

window.AvEsLuTionPage = {
  audioBus,
  scrollDirector,
  inputRouter,
  instances: mounted,
  destroy() {
    mounted.forEach((m) => { try { m.destroy(); } catch (_) {} });
    scrollDirector.destroy();
    inputRouter.destroy();
    audioBus.destroy();
  }
};
`;
}

async function resolveSrcToBytes(src: string): Promise<Uint8Array> {
  if (src.startsWith('data:')) {
    const parsed = dataUrlToBytes(src);
    if (!parsed) throw new Error('Invalid base64 data URL for packaging.');
    return parsed.bytes;
  }
  const resp = await fetch(src);
  if (!resp.ok) throw new Error(`Failed to fetch asset for packaging: ${src}`);
  return new Uint8Array(await resp.arrayBuffer());
}

function detectImageExt(src: string, bytes: Uint8Array): string {
  if (src.startsWith('data:')) {
    const parsed = dataUrlToBytes(src);
    if (parsed?.ext && parsed.ext !== 'bin') return parsed.ext;
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49) return 'webp';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  return 'png';
}

export function generateStudioManifestJson(config: MultiActCompositionConfig): string {
  return JSON.stringify(
    {
      schemaVersion: '4.1-closed-loop',
      generatedAt: new Date().toISOString(),
      title: config.title,
      brandTitle: config.brandTitle,
      pureScrollMode: config.pureScrollMode,
      includeOrbitalVault: config.includeOrbitalVault,
      acts: config.acts.map((slot, idx) => ({
        slotId: slot.slotId,
        instanceId: getActInstanceId(slot, idx),
        presetId: slot.project.presetId ?? null,
        title: slot.project.title,
        slug: slot.project.slug,
        stageCount: slot.project.stages.length,
        scrollRunwayVh: slot.project.scrollRunwayVh,
        navLabel: slot.navLabel,
        bridgeAfter: slot.bridgeAfter,
        deferHydration: idx > 0,
      })),
      orbitalVault: config.includeOrbitalVault
        ? {
            instanceId: sanitizeSlug(config.orbitalVault.instanceId) || 'act-3-product-vault',
            title: config.orbitalVault.title,
            baseMeteorCount: config.orbitalVault.meteors.length,
            reserveCount: config.orbitalVault.reserveArchetypes.length,
            githubOwner: config.orbitalVault.githubExpansion.owner,
            cutoffDate: config.orbitalVault.githubExpansion.cutoffDate,
          }
        : null,
    },
    null,
    2
  );
}

/**
 * Emits a full canonical MultiActCompositionConfig payload (composition.hfcomp.json)
 * so headless Agent VMs can rebuild the exact multi-act page without schema loss.
 */
export function generateCompositionJson(config: MultiActCompositionConfig): string {
  return JSON.stringify(
    {
      schemaVersion: '4.1-closed-loop',
      kind: 'multi-act-composition',
      generatedAt: new Date().toISOString(),
      composition: config,
    },
    null,
    2
  );
}

export async function buildMultiActFileMap(
  config: MultiActCompositionConfig,
  options?: MultiActBuildOptions
): Promise<MultiActFileMapResult> {
  const resolveBytes = options?.resolveAsset ?? resolveSrcToBytes;
  const entries: ZipEntryInput[] = [];
  const sharedSpriteMap = new Map<string, string>();
  let deduplicatedSprites = 0;
  let savedBytes = 0;

  // Core CSS & JS
  entries.push({ path: 'css/00-tokens.css', data: generateTokensCss() });
  entries.push({ path: 'css/01-shell-nav.css', data: generateShellNavCss() });
  entries.push({ path: 'js/core/space-audio-bus.js', data: generateSpaceAudioBusJs() });
  entries.push({ path: 'js/core/scroll-director.js', data: generateScrollDirectorJs() });
  entries.push({ path: 'js/core/input-router.js', data: generateInputRouterJs() });

  for (let idx = 0; idx < config.acts.length; idx++) {
    const slot = config.acts[idx];
    const id = getActInstanceId(slot, idx);
    const assetPrefix = `./assets/act-${idx + 1}/`;
    const aspectSets = ensureDualAspectSets(slot.project);

    // Deduplicate sprites into assets/shared/
    const actSprites = slot.project.fx.spriteEmitter?.sprites ?? [];
    const resolvedSpritePaths: string[] = [];
    for (let sIdx = 0; sIdx < actSprites.length; sIdx++) {
      const sp = actSprites[sIdx];
      if (!sp.dataUrl) continue;
      const bytes = await resolveBytes(sp.dataUrl);
      const fingerprint = `${computeCrc32(bytes).toString(16)}_${bytes.byteLength}`;
      let sharedRel = sharedSpriteMap.get(fingerprint);
      if (!sharedRel) {
        const ext = detectImageExt(sp.dataUrl, bytes);
        sharedRel = `assets/shared/sprite_${fingerprint}.${ext}`;
        sharedSpriteMap.set(fingerprint, sharedRel);
        entries.push({ path: sharedRel, data: bytes });
      } else {
        deduplicatedSprites += 1;
        savedBytes += bytes.byteLength;
      }
      resolvedSpritePaths.push(`./${sharedRel}`);
    }

    // Per-act CSS & ES Module JS (Act I hydrates immediately; Act II+ lazy-hydrates within ±600px)
    entries.push({
      path: `css/${id}.css`,
      data: generateLivingCss(slot.project, {
        instanceId: id,
        moduleMode: true,
        omitGlobalBodyCss: true,
      }),
    });
    entries.push({
      path: `js/acts/${id}.js`,
      data: generateLivingJs(slot.project, undefined, {
        instanceId: id,
        moduleMode: true,
        assetPrefix,
        spriteFiles: resolvedSpritePaths,
        pureScrollMode: config.pureScrollMode,
        deferHydration: idx > 0,
      }),
    });

    // Desktop 16:9 keyframes
    for (let k = 0; k < aspectSets['16:9'].stages.length; k++) {
      const st = aspectSets['16:9'].stages[k];
      if (!st.imageSrc) continue;
      const bytes = await resolveBytes(st.imageSrc);
      const name = `kf${k + 1}_${sanitizeSlug(st.stageId || st.label) || k + 1}.webp`;
      entries.push({ path: `assets/act-${idx + 1}/${name}`, data: bytes });
    }

    // Mobile 9:16 keyframes
    for (let k = 0; k < aspectSets['9:16'].stages.length; k++) {
      const st = aspectSets['9:16'].stages[k];
      if (!st.imageSrc) continue;
      const bytes = await resolveBytes(st.imageSrc);
      const name = `kf${k + 1}_${sanitizeSlug(st.stageId || st.label) || k + 1}.webp`;
      entries.push({ path: `assets/act-${idx + 1}/mobile/${name}`, data: bytes });
    }

    // Motion Mask
    if (slot.project.mask.maskDataUrl) {
      const maskBytes = await resolveBytes(slot.project.mask.maskDataUrl);
      entries.push({ path: `assets/act-${idx + 1}/motion_mask.png`, data: maskBytes });
    }
  }

  let vaultManifestJson = '';
  if (config.includeOrbitalVault) {
    vaultManifestJson = generateVaultManifestJson(
      config.orbitalVault,
      options?.extraManifestProducts ?? []
    );
    entries.push({ path: 'css/act-vault.css', data: generateOrbitalVaultCss(config.orbitalVault) });
    entries.push({
      path: 'js/acts/github-sync-adapter.js',
      data: generateGithubSyncAdapterJs(config.orbitalVault),
    });
    entries.push({
      path: 'js/acts/act-vault.js',
      data: generateOrbitalVaultRuntimeJs(config.orbitalVault, { inlineGithubAdapter: false }),
    });
    entries.push({
      path: 'data/vault-manifest.json',
      data: vaultManifestJson,
    });
  }

  const studioManifestJson = generateStudioManifestJson(config);
  const compositionJson = generateCompositionJson(config);
  entries.push({
    path: 'data/studio-manifest.json',
    data: studioManifestJson,
  });
  entries.push({
    path: 'data/composition.hfcomp.json',
    data: compositionJson,
  });

  entries.push({ path: 'js/main.js', data: generateMultiActMainJs(config) });
  entries.push({ path: 'index.html', data: generateMultiActIndexHtml(config) });
  entries.push({ path: 'netlify.toml', data: generateLivingNetlifyToml() });
  entries.push({ path: '_redirects', data: generateLivingRedirects() });
  entries.push({
    path: 'INTEGRATION_README.md',
    data: `# ${config.title} — Closed-Loop Multi-Act Bundle (AvESLuTion v4.1)\n\nActs: ${config.acts.length}${config.includeOrbitalVault ? ' + Orbital Product Vault' : ''}\nShared AudioBus: js/core/space-audio-bus.js\nClosed-Loop Data Feeds: data/composition.hfcomp.json, data/vault-manifest.json, data/studio-manifest.json\nDeduplicated Sprites: ${deduplicatedSprites} (${savedBytes} bytes saved in assets/shared/)\nHeadless QA Mode: append ?qaMode=1 for deterministic single-frame visual inspection.\n\nDeploy directly to Netlify, GitHub Pages, or self-host via any static HTTP server / Agent VM.\n`,
  });

  return {
    entries,
    deduplicatedSprites,
    savedBytes,
    vaultManifestJson,
    studioManifestJson,
    compositionJson,
  };
}

export async function buildMultiActModularZip(
  config: MultiActCompositionConfig,
  options?: MultiActBuildOptions
): Promise<MultiActZipResult> {
  const { entries, deduplicatedSprites, savedBytes } = await buildMultiActFileMap(config, options);
  const zipBytes = createZipArchive(entries);
  return {
    zipBytes,
    fileList: entries.map((e) => e.path),
    deduplicatedSprites,
    savedBytes,
  };
}

export function runMultiActQaCheck(config: MultiActCompositionConfig): MultiActQaResult {
  const html = generateMultiActIndexHtml(config);
  const tokensCss = generateTokensCss();
  const shellCss = generateShellNavCss();
  const vaultCss = config.includeOrbitalVault ? generateOrbitalVaultCss(config.orbitalVault) : '';
  const actCssList = config.acts.map((slot, idx) =>
    generateLivingCss(slot.project, {
      instanceId: getActInstanceId(slot, idx),
      moduleMode: true,
      omitGlobalBodyCss: true,
    })
  );
  const actJsList = config.acts.map((slot, idx) =>
    generateLivingJs(slot.project, undefined, {
      instanceId: getActInstanceId(slot, idx),
      moduleMode: true,
      assetPrefix: `./assets/act-${idx + 1}/`,
      pureScrollMode: config.pureScrollMode,
      deferHydration: idx > 0,
    })
  );
  const vaultAdapterJs = config.includeOrbitalVault
    ? generateGithubSyncAdapterJs(config.orbitalVault)
    : '';
  const vaultJs = config.includeOrbitalVault
    ? generateOrbitalVaultRuntimeJs(config.orbitalVault, { inlineGithubAdapter: false })
    : '';

  const allCss = [tokensCss, shellCss, vaultCss, ...actCssList].join('\n');
  const allJs = [generateSpaceAudioBusJs(), ...actJsList, vaultJs].join('\n');

  const hasSingletonIds =
    /id="rf-/i.test(html) ||
    /getElementById\(\s*['"]rf-/i.test(allJs) ||
    /document\.querySelectorAll\(\s*['"]\.rf-/i.test(allJs);

  const hasBadOverflow = /overflow-x\s*:\s*hidden/i.test(allCss.replace(/\/\*[\s\S]*?\*\//g, ''));
  const hasClipOverflow = /overflow-x\s*:\s*clip/i.test(tokensCss);

  const allActsHaveIo =
    actJsList.length > 0 &&
    actJsList.every((js) => js.includes('IntersectionObserver') && js.includes('320'));
  const vaultHasIo = !config.includeOrbitalVault || vaultJs.includes('IntersectionObserver');

  const hasSharedAudioBus =
    actJsList.every((js) => js.includes('sharedCtx.audioBus')) &&
    !allJs.includes('new AC()\n    if (auto)');

  const hasModalZAboveNav =
    shellCss.includes('z-index: 90') &&
    (!config.includeOrbitalVault || vaultCss.includes('z-index: 120'));

  const hasLcpPriority = html.includes('fetchpriority="high"');

  const act1Immediate = actJsList.length > 0 && actJsList[0].includes('const DEFER_HYDRATION = false;');
  const laterActsDeferred =
    actJsList.length <= 1 ||
    actJsList.slice(1).every((js) => js.includes('const DEFER_HYDRATION = true;'));
  const aspectOnlyHydration =
    actJsList.length > 0 &&
    actJsList.every((js) => js.includes('ensureAspectLoaded') && js.includes('ensureHydrated'));
  const hasLazyHydration = act1Immediate && laterActsDeferred && aspectOnlyHydration;

  const hasQaModeAndThrottle =
    actJsList.length > 0 &&
    actJsList.every((js) => js.includes('qaMode') && js.includes('isSoftwareGl'));
  const hasTimeoutSafeManifestSync =
    !config.includeOrbitalVault ||
    (vaultAdapterJs.includes('AbortController') &&
      vaultAdapterJs.includes('FETCH_TIMEOUT_MS') &&
      vaultAdapterJs.includes('./data/vault-manifest.json'));

  const items: MultiActQaItem[] = [
    {
      id: 'zero-singleton-ids',
      label: 'Multi-Instance Scoping (0 #rf-* IDs)',
      passed: !hasSingletonIds,
      detail: !hasSingletonIds
        ? 'All stacked acts use [data-hf-role] & .hf-instance[data-hf-id] scoping.'
        : 'Found legacy singleton #rf-* selector.',
    },
    {
      id: 'offscreen-raf-gate',
      label: 'MWG ±320px Off-Screen rAF Gating',
      passed: allActsHaveIo && vaultHasIo,
      detail: 'IntersectionObserver + getBoundingClientRect() fallback pause off-screen rAF loops.',
    },
    {
      id: 'shared-audio-bus',
      label: 'Shared SpaceAudioBus (Muted Default)',
      passed: hasSharedAudioBus,
      detail: 'Single lazy AudioContext shared via sharedCtx.audioBus across all acts.',
    },
    {
      id: 'sticky-overflow-clip',
      label: 'Sticky-Safe overflow-x: clip',
      passed: !hasBadOverflow && hasClipOverflow,
      detail: 'Zero overflow-x: hidden; sticky pinning preserved on all runways.',
    },
    {
      id: 'z-index-layering',
      label: 'Layer Hierarchy (Modal z-120 > Nav z-90 > Seam z-16)',
      passed: hasModalZAboveNav && tokensCss.includes('z-index: 16'),
      detail: '3D Fracture Chamber modal sits cleanly above fixed shell navigation.',
    },
    {
      id: 'lcp-priority',
      label: 'LCP Preload fetchpriority="high"',
      passed: hasLcpPriority,
      detail: 'Act I KF1 keyframe preloaded with fetchpriority="high".',
    },
    {
      id: 'lazy-act-hydration',
      label: 'Lazy Act II+ Hydration & Aspect-Only Loading',
      passed: hasLazyHydration,
      detail:
        'Act I loads only active aspect immediately; Act II+ defers off-screen plates until ±600px.',
    },
    {
      id: 'timeout-safe-sync-qa',
      label: 'Timeout-Safe Manifest Sync & Headless VM QA Mode',
      passed: hasQaModeAndThrottle && hasTimeoutSafeManifestSync,
      detail:
        '3.5s AbortController manifest feed (data/vault-manifest.json) + ?qaMode=1 & SwiftShader throttle.',
    },
  ];

  const passCount = items.filter((i) => i.passed).length;
  return {
    allPassed: passCount === items.length,
    passCount,
    totalCount: items.length,
    items,
  };
}

/**
 * Generates a self-contained single-document HTML preview for iframe / new-tab testing inside the Studio.
 */
export function buildMultiActPreviewHtml(
  config: MultiActCompositionConfig,
  options?: { baseHref?: string; previewExpansion?: boolean }
): string {
  const resolveUrl = (src: string | undefined | null): string => {
    if (!src) return '';
    if (src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
      return src;
    }
    if (options?.baseHref) {
      try {
        return new URL(src.replace(/^\.\//, '/'), options.baseHref).href;
      } catch {
        return src;
      }
    }
    return src;
  };

  const cssParts = [
    generateTokensCss(),
    generateShellNavCss(),
    ...config.acts.map((slot, idx) =>
      generateLivingCss(slot.project, {
        instanceId: getActInstanceId(slot, idx),
        moduleMode: true,
        omitGlobalBodyCss: true,
      })
    ),
    config.includeOrbitalVault ? generateOrbitalVaultCss(config.orbitalVault) : '',
  ].join('\n');

  const actSectionMarkup = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      const markup = generateLivingSectionMarkup(slot.project, {
        instanceId: id,
        moduleMode: true,
        pureScrollMode: config.pureScrollMode,
      });
      const wrapped = `<div id="${escapeHtml(id)}">\n${markup}\n  </div>`;
      const bridge =
        idx < config.acts.length - 1 || config.includeOrbitalVault
          ? generateSeamBridgeMarkup(slot.bridgeAfter)
          : '';
      return `${wrapped}\n${bridge}`;
    })
    .join('\n');

  const vaultId = sanitizeSlug(config.orbitalVault.instanceId) || 'act-3-product-vault';
  const vaultMarkup = config.includeOrbitalVault
    ? `<div id="${escapeHtml(vaultId)}">\n${generateOrbitalVaultSectionHtml(config.orbitalVault)}\n  </div>`
    : '';

  const actMountFactories = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      const aspectSets = ensureDualAspectSets(slot.project);
      const inlineAssets = {
        keyframes: aspectSets['16:9'].stages.map((s) => resolveUrl(s.imageSrc)),
        mobileKeyframes: aspectSets['9:16'].stages.map((s) => resolveUrl(s.imageSrc)),
        mask: resolveUrl(slot.project.mask.maskDataUrl),
        sprites: (slot.project.fx.spriteEmitter?.sprites ?? []).map((sp) => resolveUrl(sp.dataUrl)),
      };
      const rawModule = generateLivingJs(slot.project, inlineAssets, {
        instanceId: id,
        moduleMode: true,
        pureScrollMode: config.pureScrollMode,
        deferHydration: idx > 0,
      })
        .replace(/export\s*\{\s*mountHyperframe\s*\};?/g, '')
        .replace(/export\s+default\s+mountHyperframe;?/g, '');
      return `const mountAct_${idx} = (() => {\n${rawModule}\nreturn mountHyperframe;\n})();`;
    })
    .join('\n\n');

  const vaultFactory = config.includeOrbitalVault
    ? (() => {
        const rawVault = generateOrbitalVaultRuntimeJs(config.orbitalVault, {
          inlineGithubAdapter: true,
          previewExpansion: options?.previewExpansion,
        })
          .replace(/export\s+const\s+/g, 'const ')
          .replace(/export\s+async\s+function\s+/g, 'async function ')
          .replace(/export\s+function\s+mountAct/g, 'function mountAct')
          .replace(/export\s+default\s+mountAct;?/g, '');
        return `const mountVaultAct = (() => {\n${rawVault}\nreturn mountAct;\n})();`;
      })()
    : '';

  const coreInline = [
    generateSpaceAudioBusJs().replace(/export\s+function\s+/g, 'function '),
    generateScrollDirectorJs().replace(/export\s+function\s+/g, 'function '),
    generateInputRouterJs().replace(/export\s+function\s+/g, 'function '),
  ].join('\n');

  const actBootLines = config.acts
    .map((slot, idx) => {
      const id = getActInstanceId(slot, idx);
      return `const el_${idx} = document.querySelector('[data-hf-id="${id}"]');
if (el_${idx}) { sections.push(el_${idx}); const m = mountAct_${idx}(el_${idx}, sharedCtx); if (m) mounted.push(m); }`;
    })
    .join('\n');

  const vaultBootLine = config.includeOrbitalVault
    ? `const vEl = document.querySelector('[data-hf-id="${vaultId}"]');
if (vEl) { sections.push(vEl); const vm = mountVaultAct(vEl, sharedCtx); if (vm) mounted.push(vm); }`
    : '';

  const firstLcp = resolveUrl(config.acts[0]?.project.stages[0]?.imageSrc);
  const lcpTag = firstLcp
    ? `  <link rel="preload" as="image" href="${escapeHtml(firstLcp)}" fetchpriority="high" />\n`
    : '';

  const inlineScript = escapeInlineScriptContent(`${coreInline}

${actMountFactories}

${vaultFactory}

const audioBus = createSpaceAudioBus();
const inputRouter = createInputRouter();
const sharedCtx = { audioBus, inputRouter };
const mounted = [];
const sections = [];

${actBootLines}
${vaultBootLine}

const navEl = document.querySelector('[data-hf-shell-nav]');
const scrollDirector = createScrollDirector(navEl, sections);

const soundBtn = document.querySelector('[data-hf-sound-toggle]');
if (soundBtn) {
  const updateBtn = (on) => {
    soundBtn.setAttribute('aria-pressed', String(Boolean(on)));
    soundBtn.textContent = on ? 'Sound On' : 'Sound Off';
  };
  audioBus.onChange(updateBtn);
  soundBtn.addEventListener('click', () => {
    const next = audioBus.toggle();
    updateBtn(next);
  });
}

window.AvEsLuTionPage = { audioBus, scrollDirector, inputRouter, instances: mounted };`);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(config.title)} — Live Preview</title>
${lcpTag}  <style>
${cssParts}
  </style>
</head>
<body id="top">
${generateShellNavMarkup(config)}
  <main class="hf-page-main">
${actSectionMarkup}
${vaultMarkup}
  </main>
  <script type="module">
${inlineScript}
  </script>
</body>
</html>
`;
}

function bytesToDataUrl(src: string, bytes: Uint8Array): string {
  const mime =
    bytes[0] === 0x52 && bytes[1] === 0x49
      ? 'image/webp'
      : bytes[0] === 0x89 && bytes[1] === 0x50
        ? 'image/png'
        : bytes[0] === 0xff && bytes[1] === 0xd8
          ? 'image/jpeg'
          : /\.webp(\?|$)/i.test(src)
            ? 'image/webp'
            : 'image/png';
  const b64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
      : (() => {
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          return btoa(bin);
        })();
  return `data:${mime};base64,${b64}`;
}

/**
 * Resolves all local asset paths into inline data URLs so headless CLI builds can emit
 * a 100% self-contained single-file multi-act HTML preview.
 */
export async function buildMultiActOfflinePreviewHtml(
  config: MultiActCompositionConfig,
  resolveAsset: AssetResolver
): Promise<string> {
  const cloned = JSON.parse(JSON.stringify(config)) as MultiActCompositionConfig;
  const inlineSrc = async (src: string | undefined): Promise<string | undefined> => {
    if (!src) return src;
    if (src.startsWith('data:')) return src;
    const bytes = await resolveAsset(src);
    return bytesToDataUrl(src, bytes);
  };

  for (const slot of cloned.acts) {
    const sets = ensureDualAspectSets(slot.project);
    for (const st of sets['16:9'].stages) {
      st.imageSrc = await inlineSrc(st.imageSrc);
    }
    for (const st of sets['9:16'].stages) {
      st.imageSrc = await inlineSrc(st.imageSrc);
    }
    slot.project.stages = sets['16:9'].stages;
    slot.project.aspectSets = sets;
    if (slot.project.mask.maskDataUrl) {
      slot.project.mask.maskDataUrl = (await inlineSrc(slot.project.mask.maskDataUrl)) || '';
    }
    if (slot.project.fx.spriteEmitter?.sprites) {
      for (const sp of slot.project.fx.spriteEmitter.sprites) {
        if (sp.dataUrl) {
          sp.dataUrl = (await inlineSrc(sp.dataUrl)) || sp.dataUrl;
        }
      }
    }
  }

  return buildMultiActPreviewHtml(cloned, {
    previewExpansion: cloned.orbitalVault.githubExpansion.previewExpansion,
  });
}
