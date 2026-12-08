import type { OrbitalVaultConfig } from '../types/orbitalVault';
import { sanitizeSlug } from './hyperframeMath';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface OrbitalVaultRuntimeOptions {
  inlineGithubAdapter?: boolean;
  previewExpansion?: boolean;
}

export function generateVaultManifestJson(
  config: OrbitalVaultConfig,
  extraProducts: unknown[] = []
): string {
  const safeExtras = Array.isArray(extraProducts) ? extraProducts.slice(0, 64) : [];
  return JSON.stringify(
    {
      schemaVersion: '4.1-closed-loop',
      generatedAt: new Date().toISOString(),
      source: 'aveslution-closed-loop-vm',
      vaultId: sanitizeSlug(config.instanceId) || 'act-3-product-vault',
      baseCount: config.meteors.length,
      meteors: config.meteors,
      dynamicProducts: safeExtras,
    },
    null,
    2
  );
}

export function generateGithubSyncAdapterJs(config: OrbitalVaultConfig): string {
  const owner = config.githubExpansion.owner || 'avescheong';
  const cutoff = config.githubExpansion.cutoffDate || '2026-12-01';
  const cacheTtlMin = Math.max(1, config.githubExpansion.cacheTtlMinutes || 15);
  const reserveJson = JSON.stringify(config.reserveArchetypes);
  const enabled = Boolean(config.githubExpansion.enabled);
  const defaultPreview = Boolean(config.githubExpansion.previewExpansion);

  return `/**
 * Pluggable Closed-Loop Data Sync Adapter (AvESLuTion Vault v4.1)
 * Priority: ?previewExpansion=1 -> Local/VM-Synced ./data/vault-manifest.json -> Timeout-Safe GitHub Fallback
 * Cutoff: ${cutoff} · Cache TTL: ${cacheTtlMin}m · Fetch Timeout: 3500ms · Reserve Archetypes: M-07..M-11
 */
export const EXPANSION_ENABLED = ${enabled ? 'true' : 'false'};
export const GITHUB_OWNER = ${JSON.stringify(owner)};
export const EXPANSION_CUTOFF_DATE = ${JSON.stringify(cutoff)};
export const MANIFEST_URL = './data/vault-manifest.json';
export const FETCH_TIMEOUT_MS = 3500;
export const CACHE_KEY = 'aveslution_vault_gh_cache_v1_' + GITHUB_OWNER;
export const MANIFEST_CACHE_KEY = 'aveslution_vault_manifest_cache_v1';
export const CACHE_TTL_MS = ${cacheTtlMin} * 60 * 1000;
export const RESERVE_ARCHETYPES = ${reserveJson};

function safeStr(value, maxLen, fallback) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function safeHexColor(value, fallback) {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

function sanitizeManifestMeteor(raw, serialNum, fallbackIndex) {
  if (!raw || typeof raw !== 'object') return null;
  const fallback = RESERVE_ARCHETYPES[fallbackIndex % Math.max(1, RESERVE_ARCHETYPES.length)] || {
    category: 'Closed-Loop Build',
    tagline: 'Synced dynamically from closed-loop vault manifest',
    summary: 'Published via AvESLuTion closed-loop manifest pipeline.',
    accentColor: '#38e8ff',
    layers: ['Base Layer', 'Interactive Plane', 'Telemetry Shell'],
    architectureNotes: 'Synced via timeout-safe data/vault-manifest.json.',
    liveStageNotes: 'Validated schema entry rendered without rebuild.'
  };
  const name = safeStr(raw.name, 72, '');
  if (!name) return null;
  const slug = safeStr(raw.id || raw.repoSlug || name, 64, 'build-' + serialNum)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const rawLayers = Array.isArray(raw.layers) ? raw.layers : fallback.layers;
  const layers = [
    safeStr(rawLayers[0], 48, fallback.layers[0]),
    safeStr(rawLayers[1], 48, fallback.layers[1]),
    safeStr(rawLayers[2], 48, fallback.layers[2])
  ];
  return {
    id: 'manifest-' + (slug || serialNum),
    serial: safeStr(raw.serial, 12, 'M-' + String(serialNum).padStart(2, '0')),
    name,
    category: safeStr(raw.category, 36, fallback.category),
    tagline: safeStr(raw.tagline, 140, fallback.tagline),
    summary: safeStr(raw.summary, 360, fallback.summary),
    accentColor: safeHexColor(raw.accentColor, fallback.accentColor),
    layers,
    architectureNotes: safeStr(raw.architectureNotes, 360, fallback.architectureNotes),
    liveStageNotes: safeStr(raw.liveStageNotes, 360, fallback.liveStageNotes),
    repoSlug: safeStr(raw.repoSlug, 80, slug),
    isExpansion: true
  };
}

async function fetchJsonWithTimeout(url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller ? controller.signal : undefined
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapReserveMeteors(repos, baseCount, existingSlugs) {
  const mapped = [];
  for (let i = 0; i < repos.length && mapped.length < RESERVE_ARCHETYPES.length; i++) {
    const repo = repos[i];
    if (!repo || !repo.name) continue;
    if (existingSlugs.has(String(repo.name).toLowerCase())) continue;
    const arch = RESERVE_ARCHETYPES[mapped.length];
    const serialNum = baseCount + mapped.length + 1;
    mapped.push({
      ...arch,
      id: 'gh-' + String(repo.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      serial: 'M-' + String(serialNum).padStart(2, '0'),
      name: repo.name.replace(/[-_]+/g, ' '),
      tagline: repo.description || arch.tagline,
      repoSlug: repo.name,
      isExpansion: true
    });
  }
  return mapped;
}

function extractManifestExtras(payload, baseCount, existingSlugs) {
  if (!payload || typeof payload !== 'object') return [];
  const rawList = Array.isArray(payload.dynamicProducts)
    ? payload.dynamicProducts
    : Array.isArray(payload.products)
      ? payload.products
      : Array.isArray(payload.meteors)
        ? payload.meteors
        : [];
  const extras = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const key = String(item.repoSlug || item.id || item.name || '').toLowerCase();
    if (!key || existingSlugs.has(key)) continue;
    const sanitized = sanitizeManifestMeteor(item, baseCount + extras.length + 1, extras.length);
    if (sanitized) {
      existingSlugs.add(key);
      extras.push(sanitized);
    }
  }
  return extras;
}

export async function resolveVaultExpansion(baseMeteors, options = {}) {
  const baseCount = Array.isArray(baseMeteors) ? baseMeteors.length : 0;
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const qaMode = Boolean(params && params.get('qaMode') === '1');
  const previewMode =
    Boolean(options.previewExpansion) ||
    ${defaultPreview ? 'true' : 'false'} ||
    Boolean(params && params.get('previewExpansion') === '1');

  const existingSlugs = new Set(
    (baseMeteors || []).flatMap((m) => [
      String(m.repoSlug || '').toLowerCase(),
      String(m.id || '').toLowerCase(),
      String(m.name || '').toLowerCase()
    ]).filter(Boolean)
  );

  if (previewMode) {
    return RESERVE_ARCHETYPES.slice(0, 2).map((arch, idx) => ({
      ...arch,
      serial: 'M-' + String(baseCount + idx + 1).padStart(2, '0'),
      isExpansion: true
    }));
  }

  // 1. Primary Closed-Loop Source: VM/Drive-Synced ./data/vault-manifest.json (unlimited dynamic products)
  const manifestExtras = [];
  if (!options.skipManifest) {
    const manifestUrl = typeof options.manifestUrl === 'string' ? options.manifestUrl : MANIFEST_URL;
    const manifestPayload = await fetchJsonWithTimeout(
      manifestUrl,
      { headers: { Accept: 'application/json' }, cache: 'no-cache' },
      FETCH_TIMEOUT_MS
    );
    if (manifestPayload) {
      const parsed = extractManifestExtras(manifestPayload, baseCount, existingSlugs);
      manifestExtras.push(...parsed);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            MANIFEST_CACHE_KEY,
            JSON.stringify({ ts: Date.now(), payload: manifestPayload })
          );
        }
      } catch (_) {}
    } else {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const cachedRaw = window.localStorage.getItem(MANIFEST_CACHE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached && cached.payload) {
              manifestExtras.push(...extractManifestExtras(cached.payload, baseCount, existingSlugs));
            }
          }
        }
      } catch (_) {}
    }
  }

  // Skip external GitHub network fetch during offline/headless VM ?qaMode=1 runs
  if (qaMode || !EXPANSION_ENABLED || !GITHUB_OWNER) {
    return manifestExtras;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (cached && cached.ts && Date.now() - cached.ts < CACHE_TTL_MS && Array.isArray(cached.repos)) {
          return [...manifestExtras, ...mapReserveMeteors(cached.repos, baseCount + manifestExtras.length, existingSlugs)];
        }
      }
    }
  } catch (_) {}

  const list = await fetchJsonWithTimeout(
    'https://api.github.com/users/' + encodeURIComponent(GITHUB_OWNER) + '/repos?sort=updated&per_page=12',
    { headers: { Accept: 'application/vnd.github+json' } },
    FETCH_TIMEOUT_MS
  );
  if (!Array.isArray(list)) return manifestExtras;

  const cutoffMs = Date.parse(EXPANSION_CUTOFF_DATE + 'T00:00:00Z') || 0;
  const fresh = list.filter((r) => {
    if (!r || r.fork || r.archived) return false;
    const createdMs = Date.parse(r.created_at || '') || 0;
    return createdMs >= cutoffMs;
  });
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), repos: fresh }));
    }
  } catch (_) {}
  return [...manifestExtras, ...mapReserveMeteors(fresh, baseCount + manifestExtras.length, existingSlugs)];
}
`;
}

export function generateOrbitalVaultCss(config: OrbitalVaultConfig): string {
  const id = sanitizeSlug(config.instanceId) || 'act-3-product-vault';
  const scope = `.ov-vault-act[data-hf-id="${id}"]`;

  return `/* ${config.title} — Act III Orbital / Helix Product Vault (AvESLuTion v4.0) */
${scope} {
  position: relative;
  width: 100%;
  min-height: 100svh;
  padding: clamp(5rem, 9vh, 6.5rem) clamp(1rem, 3.5vw, 3rem) 4rem;
  background: radial-gradient(circle at 50% 24%, rgba(30, 58, 138, 0.24) 0%, rgba(8, 13, 24, 0.98) 62%, #050811 100%);
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1.5rem;
  overflow-x: clip;
}

${scope} .topbar {
  position: relative;
  z-index: 20;
  max-width: 1280px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  pointer-events: none;
}

${scope} .topbar > * {
  pointer-events: auto;
}

${scope} .ov-heading {
  font-size: clamp(1.75rem, 3.6vw, 3rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.05;
  color: #f8fafc;
}

${scope} .ov-subtitle {
  margin-top: 0.45rem;
  max-width: 56ch;
  font-size: clamp(0.88rem, 1.1vw, 1rem);
  line-height: 1.5;
  color: rgba(203, 213, 225, 0.85);
}

${scope} .ov-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

${scope} .ov-segmented {
  display: inline-flex;
  padding: 3px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.28);
}

${scope} .ov-seg-btn,
${scope} .ov-step-btn {
  border: none;
  background: transparent;
  color: rgba(226, 232, 240, 0.8);
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 0.42rem 0.9rem;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

${scope} .ov-seg-btn[aria-pressed="true"] {
  background: #38e8ff;
  color: #06101d;
}

${scope} .ov-step-btn {
  border: 1px solid rgba(148, 163, 184, 0.3);
  background: rgba(15, 23, 42, 0.72);
}

${scope} .ov-step-btn:hover,
${scope} .ov-seg-btn:hover {
  color: #ffffff;
}

${scope} .ov-viewport {
  position: relative;
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  height: clamp(390px, 56svh, 520px);
  perspective: 1200px;
  touch-action: pan-y;
  user-select: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

${scope} .ov-core-glow {
  position: absolute;
  width: min(320px, 60vw);
  height: min(320px, 60vw);
  border-radius: 999px;
  background: radial-gradient(circle, rgba(56, 232, 255, 0.22) 0%, rgba(96, 165, 250, 0.08) 45%, transparent 72%);
  pointer-events: none;
}

${scope} .ov-cards {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
}

${scope} .ov-card {
  position: absolute;
  left: 50%;
  top: 50%;
  width: clamp(232px, 24vw, 286px);
  min-height: 256px;
  margin-left: calc(clamp(232px, 24vw, 286px) * -0.5);
  margin-top: -128px;
  padding: 1.2rem;
  border-radius: 18px;
  background: linear-gradient(155deg, rgba(15, 23, 42, 0.94), rgba(9, 14, 28, 0.88));
  border: 1px solid rgba(148, 163, 184, 0.24);
  box-shadow: 0 22px 48px rgba(2, 6, 23, 0.65);
  text-align: left;
  color: #f8fafc;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.75rem;
  will-change: auto;
  transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

${scope} .ov-card:hover,
${scope} .ov-card.is-front {
  border-color: var(--ov-accent, #38e8ff);
  box-shadow: 0 24px 56px rgba(2, 6, 23, 0.82), 0 0 28px color-mix(in srgb, var(--ov-accent, #38e8ff) 24%, transparent);
}

${scope} .ov-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  color: rgba(148, 163, 184, 0.92);
}

${scope} .ov-card-serial {
  font-weight: 700;
  color: var(--ov-accent, #38e8ff);
}

${scope} .ov-card-title {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #ffffff;
  margin-top: 0.25rem;
}

${scope} .ov-card-tagline {
  font-size: 0.875rem;
  line-height: 1.45;
  color: rgba(203, 213, 225, 0.86);
  margin-top: 0.35rem;
}

${scope} .ov-card-cta {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ov-accent, #38e8ff);
}

${scope} .ov-footer-hint {
  max-width: 1280px;
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.8125rem;
  color: rgba(148, 163, 184, 0.86);
}

/* 3D Fracture Chamber Modal — strictly above global shell nav (z-index: 90) */
${scope} .ov-fracture-modal {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(3, 7, 18, 0.82);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(0.75rem, 2.5vw, 2rem);
}

${scope} .ov-fracture-modal[hidden] {
  display: none;
}

${scope} .ov-modal-panel {
  width: min(980px, 100%);
  max-height: 92svh;
  overflow-y: auto;
  border-radius: 22px;
  background: linear-gradient(160deg, #0c1427 0%, #070b16 100%);
  border: 1px solid rgba(148, 163, 184, 0.28);
  box-shadow: 0 32px 90px rgba(0, 0, 0, 0.72);
  padding: clamp(1rem, 2.5vw, 1.75rem);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
}

@media (min-width: 820px) {
  ${scope} .ov-modal-panel {
    grid-template-columns: 1.05fr 0.95fr;
  }
}

${scope} .ov-chamber-col {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

${scope} .ov-chamber-stage {
  position: relative;
  height: clamp(240px, 34svh, 320px);
  border-radius: 16px;
  background: radial-gradient(circle at 50% 45%, rgba(56, 232, 255, 0.14), rgba(5, 8, 18, 0.96));
  border: 1px solid rgba(148, 163, 184, 0.22);
  perspective: 900px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  touch-action: none;
}

${scope} .ov-chamber-stage:active {
  cursor: grabbing;
}

${scope} .ov-chamber-cube {
  position: relative;
  width: min(260px, 72%);
  height: 156px;
  transform-style: preserve-3d;
}

${scope} .ov-z-layer {
  position: absolute;
  inset: 0;
  border-radius: 14px;
  padding: 0.9rem 1rem;
  border: 1px solid rgba(56, 232, 255, 0.42);
  background: rgba(15, 23, 42, 0.78);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  backface-visibility: visible;
  pointer-events: none;
}

${scope} .ov-z-layer[data-ov-layer="0"] {
  border-color: rgba(96, 165, 250, 0.45);
  background: rgba(15, 23, 42, 0.85);
}

${scope} .ov-z-layer[data-ov-layer="1"] {
  border-color: rgba(56, 232, 255, 0.58);
  background: rgba(14, 116, 144, 0.28);
}

${scope} .ov-z-layer[data-ov-layer="2"] {
  border-color: rgba(251, 191, 36, 0.55);
  background: rgba(245, 158, 11, 0.16);
}

${scope} .ov-slider-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.8125rem;
  color: rgba(226, 232, 240, 0.9);
}

${scope} .ov-slider-row input[type="range"] {
  flex: 1;
  accent-color: #38e8ff;
}

${scope} .ov-spec-col {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1rem;
}

${scope} .ov-modal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

${scope} .ov-modal-title {
  font-size: clamp(1.25rem, 2.2vw, 1.65rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #ffffff;
}

${scope} .ov-modal-close {
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: rgba(15, 23, 42, 0.8);
  color: #f8fafc;
  width: 34px;
  height: 34px;
  border-radius: 999px;
  font-size: 1.05rem;
  cursor: pointer;
  flex-shrink: 0;
}

${scope} .ov-tablist {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.9);
  border: 1px solid rgba(148, 163, 184, 0.24);
  align-self: flex-start;
}

${scope} .ov-tab-btn {
  border: none;
  background: transparent;
  color: rgba(203, 213, 225, 0.78);
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 0.42rem 0.78rem;
  border-radius: 7px;
  cursor: pointer;
}

${scope} .ov-tab-btn[aria-selected="true"] {
  background: #38e8ff;
  color: #06101d;
}

${scope} .ov-tab-body {
  font-size: 0.92rem;
  line-height: 1.6;
  color: rgba(226, 232, 240, 0.92);
  min-height: 112px;
}

@media (prefers-reduced-motion: reduce) {
  ${scope} .ov-seg-btn,
  ${scope} .ov-step-btn,
  ${scope} .ov-card {
    transition: none;
  }
}
`;
}

export function generateOrbitalVaultSectionHtml(config: OrbitalVaultConfig): string {
  const id = sanitizeSlug(config.instanceId) || 'act-3-product-vault';
  return `  <section class="ov-vault-act hf-act" data-act="orbital-vault" data-hf-id="${escapeHtml(id)}" aria-label="${escapeHtml(config.title)}">
    <header class="topbar">
      <div>
        <h2 class="ov-heading">${escapeHtml(config.title)}</h2>
        <p class="ov-subtitle">${escapeHtml(config.subtitle)}</p>
      </div>
      <div class="ov-controls">
        <div class="ov-segmented" role="group" aria-label="Vault formation">
          <button type="button" class="ov-seg-btn" data-ov-formation="orbital" aria-pressed="true">Orbital Dial</button>
          <button type="button" class="ov-seg-btn" data-ov-formation="helix" aria-pressed="false">Helix Ribbon</button>
        </div>
        <button type="button" class="ov-step-btn" data-ov-role="prev-btn" aria-label="Previous product">&larr;</button>
        <button type="button" class="ov-step-btn" data-ov-role="next-btn" aria-label="Next product">&rarr;</button>
      </div>
    </header>

    <div class="ov-viewport" data-ov-role="viewport">
      <div class="ov-core-glow" aria-hidden="true"></div>
      <div class="ov-cards" data-ov-role="cards"></div>
    </div>

    <footer class="ov-footer-hint">
      <span data-ov-role="formation-status">Formation: Orbital Dial</span>
      <span data-ov-role="count-status">${config.meteors.length} flagship builds · Click any card for 3D Fracture Chamber</span>
    </footer>

    <div class="ov-fracture-modal" data-ov-role="modal" hidden role="dialog" aria-modal="true" aria-labelledby="ov-modal-title-${escapeHtml(id)}">
      <div class="ov-modal-panel" data-ov-role="modal-panel">
        <div class="ov-chamber-col">
          <div class="ov-chamber-stage" data-ov-role="chamber-stage" title="Drag 360° to inspect layers">
            <div class="ov-chamber-cube" data-ov-role="chamber-cube">
              <div class="ov-z-layer" data-ov-layer="0">
                <span style="font-size:11px;opacity:0.75;">Layer 01 · Base</span>
                <strong data-ov-role="layer-label-0">Base</strong>
              </div>
              <div class="ov-z-layer" data-ov-layer="1">
                <span style="font-size:11px;opacity:0.75;">Layer 02 · Core</span>
                <strong data-ov-role="layer-label-1">Core</strong>
              </div>
              <div class="ov-z-layer" data-ov-layer="2">
                <span style="font-size:11px;opacity:0.75;">Layer 03 · Overlay</span>
                <strong data-ov-role="layer-label-2">Overlay</strong>
              </div>
            </div>
          </div>
          <label class="ov-slider-row">
            <span>3-Layer Z-Split</span>
            <input type="range" min="0" max="100" value="45" data-ov-role="zsplit-slider" aria-label="3-Layer Z-Split depth" />
            <span data-ov-role="zsplit-value" style="font-variant-numeric:tabular-nums;">45px</span>
          </label>
        </div>

        <div class="ov-spec-col">
          <div class="ov-modal-head">
            <div>
              <div data-ov-role="modal-meta" style="font-size:13px;font-variant-numeric:tabular-nums;color:#38e8ff;">M-01 · Category</div>
              <h3 id="ov-modal-title-${escapeHtml(id)}" class="ov-modal-title" data-ov-role="modal-title">Product</h3>
            </div>
            <button type="button" class="ov-modal-close" data-ov-role="modal-close" aria-label="Close fracture chamber">&times;</button>
          </div>

          <div class="ov-tablist" role="tablist" aria-label="Product specification tabs">
            <button type="button" class="ov-tab-btn" role="tab" aria-selected="true" data-ov-tab="overview">Overview</button>
            <button type="button" class="ov-tab-btn" role="tab" aria-selected="false" data-ov-tab="architecture">Architecture</button>
            <button type="button" class="ov-tab-btn" role="tab" aria-selected="false" data-ov-tab="live-stage">Live Stage</button>
          </div>

          <div class="ov-tab-body" data-ov-role="tab-panel"></div>

          <div style="font-size:12px;color:rgba(148,163,184,0.85);">
            Drag specimen to spin 360° · Press Esc to close
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

export function generateOrbitalVaultRuntimeJs(
  config: OrbitalVaultConfig,
  options?: OrbitalVaultRuntimeOptions
): string {
  const id = sanitizeSlug(config.instanceId) || 'act-3-product-vault';
  const threshold = Number(config.mobileAspectThreshold || 0.82);
  const defaultDesktop = config.defaultDesktopFormation === 'helix' ? 'helix' : 'orbital';
  const meteorsJson = JSON.stringify(config.meteors);
  const inlineGithub = Boolean(options?.inlineGithubAdapter);
  const previewExpFlag = Boolean(options?.previewExpansion || config.githubExpansion.previewExpansion);

  const importLine = inlineGithub
    ? generateGithubSyncAdapterJs(config)
    : `import { resolveVaultExpansion } from './github-sync-adapter.js';`;

  return `/**
 * ${config.title} — Act III Orbital / Helix Product Vault Runtime (AvESLuTion v4.0)
 * Contract: export function mountAct(rootEl, sharedCtx = {})
 */
${importLine}

const BASE_METEORS = ${meteorsJson};
const DEFAULT_DESKTOP_FORMATION = ${JSON.stringify(defaultDesktop)};
const MOBILE_ASPECT_THRESHOLD = ${threshold};
const INSTANCE_ID = ${JSON.stringify(id)};
const PREVIEW_EXPANSION = ${previewExpFlag ? 'true' : 'false'};

export function mountAct(rootEl, sharedCtx = {}) {
  const section =
    rootEl && rootEl.matches && rootEl.matches('[data-act="orbital-vault"]')
      ? rootEl
      : (rootEl ? rootEl.querySelector('[data-act="orbital-vault"]') : null) || rootEl;
  if (!section) return null;

  const viewport = section.querySelector('[data-ov-role="viewport"]');
  const cardsWrap = section.querySelector('[data-ov-role="cards"]');
  const formationBtns = Array.from(section.querySelectorAll('[data-ov-formation]'));
  const prevBtn = section.querySelector('[data-ov-role="prev-btn"]');
  const nextBtn = section.querySelector('[data-ov-role="next-btn"]');
  const formationStatus = section.querySelector('[data-ov-role="formation-status"]');
  const countStatus = section.querySelector('[data-ov-role="count-status"]');

  const modal = section.querySelector('[data-ov-role="modal"]');
  const modalClose = section.querySelector('[data-ov-role="modal-close"]');
  const modalMeta = section.querySelector('[data-ov-role="modal-meta"]');
  const modalTitle = section.querySelector('[data-ov-role="modal-title"]');
  const tabBtns = Array.from(section.querySelectorAll('[data-ov-tab]'));
  const tabPanel = section.querySelector('[data-ov-role="tab-panel"]');
  const chamberStage = section.querySelector('[data-ov-role="chamber-stage"]');
  const chamberCube = section.querySelector('[data-ov-role="chamber-cube"]');
  const zSlider = section.querySelector('[data-ov-role="zsplit-slider"]');
  const zValue = section.querySelector('[data-ov-role="zsplit-value"]');
  const layerEls = [
    section.querySelector('[data-ov-layer="0"]'),
    section.querySelector('[data-ov-layer="1"]'),
    section.querySelector('[data-ov-layer="2"]')
  ];
  const layerLabels = [
    section.querySelector('[data-ov-role="layer-label-0"]'),
    section.querySelector('[data-ov-role="layer-label-1"]'),
    section.querySelector('[data-ov-role="layer-label-2"]')
  ];

  const reducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const pickDefaultFormation = () => {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    return aspect < MOBILE_ASPECT_THRESHOLD ? 'helix' : DEFAULT_DESKTOP_FORMATION;
  };

  const state = {
    meteors: BASE_METEORS.map((m) => ({ ...m })),
    formation: pickDefaultFormation(),
    manualFormation: false,
    glideIndex: 0,
    targetGlideIndex: 0,
    isVisible: false,
    rafId: null,
    destroyed: false,
    modalOpen: false,
    activeMeteor: null,
    activeTab: 'overview',
    zSplit: 45,
    rotY: -18,
    rotX: 8,
    io: null,
    cardEls: []
  };

  function playClick() {
    if (sharedCtx && sharedCtx.audioBus && typeof sharedCtx.audioBus.playUiClick === 'function') {
      sharedCtx.audioBus.playUiClick();
    }
  }

  function esc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function buildCards() {
    if (!cardsWrap) return;
    cardsWrap.innerHTML = '';
    state.cardEls = state.meteors.map((m, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ov-card';
      btn.style.setProperty('--ov-accent', m.accentColor || '#38e8ff');
      btn.setAttribute('data-ov-index', String(idx));
      btn.innerHTML =
        '<div>' +
        '<div class="ov-card-meta"><span class="ov-card-serial">' + esc(m.serial) + '</span><span>' + esc(m.category) + '</span></div>' +
        '<h3 class="ov-card-title">' + esc(m.name) + '</h3>' +
        '<p class="ov-card-tagline">' + esc(m.tagline) + '</p>' +
        '</div>' +
        '<span class="ov-card-cta">Inspect 3D Fracture &rarr;</span>';
      btn.addEventListener('click', () => {
        playClick();
        openMeteor(m);
      });
      cardsWrap.appendChild(btn);
      return btn;
    });
    if (countStatus) {
      countStatus.textContent =
        state.meteors.length + ' flagship builds · Click any card for 3D Fracture Chamber';
    }
    layoutCards();
  }

  function setFormation(next, isManual = true) {
    state.formation = next === 'helix' ? 'helix' : 'orbital';
    if (isManual) state.manualFormation = true;
    formationBtns.forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-ov-formation') === state.formation));
    });
    if (formationStatus) {
      formationStatus.textContent =
        'Formation: ' + (state.formation === 'helix' ? 'Helix Ribbon' : 'Orbital Dial');
    }
    layoutCards();
  }

  function layoutCards() {
    const n = state.cardEls.length;
    if (!n) return;
    const isMobile = window.innerWidth < 700;
    const radiusX = isMobile ? Math.min(180, window.innerWidth * 0.42) : Math.min(390, window.innerWidth * 0.32);

    for (let i = 0; i < n; i++) {
      const card = state.cardEls[i];
      if (state.formation === 'helix') {
        let rel = i - state.glideIndex;
        while (rel > n / 2) rel -= n;
        while (rel < -n / 2) rel += n;
        const x = rel * (isMobile ? 210 : 265);
        const y = Math.sin(rel * 0.85) * (isMobile ? 34 : 52);
        const z = -Math.abs(rel) * 85;
        const rot = rel * -8;
        const opacity = Math.max(0.18, 1 - Math.abs(rel) * 0.34);
        card.style.transform = 'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, ' + z.toFixed(1) + 'px) rotateY(' + rot.toFixed(1) + 'deg)';
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(Math.round(50 - Math.abs(rel) * 10));
        card.classList.toggle('is-front', Math.abs(rel) < 0.45);
      } else {
        const theta = ((i - state.glideIndex) / n) * Math.PI * 2;
        const x = Math.sin(theta) * radiusX;
        const z = (Math.cos(theta) - 1) * 170;
        const y = Math.sin(theta * 2) * 16;
        const depthNorm = (Math.cos(theta) + 1) * 0.5;
        const scale = 0.72 + depthNorm * 0.28;
        const opacity = 0.28 + depthNorm * 0.72;
        card.style.transform =
          'translate3d(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px, ' + z.toFixed(1) + 'px) scale(' + scale.toFixed(3) + ')';
        card.style.opacity = opacity.toFixed(3);
        card.style.zIndex = String(Math.round(10 + depthNorm * 50));
        card.classList.toggle('is-front', depthNorm > 0.86);
      }
    }
  }

  function updateFractureChamber() {
    if (!chamberCube) return;
    chamberCube.style.transform =
      'rotateX(' + state.rotX.toFixed(1) + 'deg) rotateY(' + state.rotY.toFixed(1) + 'deg)';
    const spread = state.zSplit;
    layerEls.forEach((el, idx) => {
      if (!el) return;
      const offset = (idx - 1) * spread;
      el.style.transform = 'translateZ(' + offset.toFixed(1) + 'px)';
    });
    if (zValue) zValue.textContent = spread + 'px';
  }

  function renderSpecTab() {
    if (!tabPanel || !state.activeMeteor) return;
    const m = state.activeMeteor;
    if (state.activeTab === 'architecture') {
      tabPanel.textContent = m.architectureNotes;
    } else if (state.activeTab === 'live-stage') {
      tabPanel.textContent = m.liveStageNotes;
    } else {
      tabPanel.textContent = m.summary;
    }
  }

  function openMeteor(meteor) {
    if (!modal || !meteor) return;
    state.activeMeteor = meteor;
    state.modalOpen = true;
    state.rotY = -18;
    state.rotX = 8;
    if (modalMeta) modalMeta.textContent = meteor.serial + ' · ' + meteor.category;
    if (modalTitle) modalTitle.textContent = meteor.name;
    (meteor.layers || []).forEach((label, idx) => {
      if (layerLabels[idx]) layerLabels[idx].textContent = label;
    });
    state.activeTab = 'overview';
    tabBtns.forEach((b) => {
      b.setAttribute('aria-selected', String(b.getAttribute('data-ov-tab') === 'overview'));
    });
    renderSpecTab();
    updateFractureChamber();
    modal.hidden = false;
  }

  function closeModal() {
    if (!modal || !state.modalOpen) return;
    state.modalOpen = false;
    modal.hidden = true;
  }

  // Controls
  formationBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      setFormation(btn.getAttribute('data-ov-formation'), true);
    });
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      playClick();
      state.targetGlideIndex -= 1;
      ensureGlideLoop();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      playClick();
      state.targetGlideIndex += 1;
      ensureGlideLoop();
    });
  }

  // Mobile Directional Touch-Lock: preventDefault ONLY when horizontal swipe (|dx| > |dy|)
  let touchStartX = 0;
  let touchStartY = 0;
  let touchLastX = 0;
  let touchLockAxis = null;

  const onTouchStart = (e) => {
    if (!e.touches || !e.touches.length) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchLastX = touchStartX;
    touchLockAxis = null;
  };

  const onTouchMove = (e) => {
    if (!e.touches || !e.touches.length) return;
    const x = e.touches[0].clientX;
    const y = e.touches[0].clientY;
    const totalDx = Math.abs(x - touchStartX);
    const totalDy = Math.abs(y - touchStartY);
    if (!touchLockAxis && (totalDx > 6 || totalDy > 6)) {
      touchLockAxis = totalDx > totalDy ? 'x' : 'y';
    }
    if (touchLockAxis === 'x') {
      e.preventDefault();
      const delta = x - touchLastX;
      state.targetGlideIndex -= delta * 0.0085;
      touchLastX = x;
      ensureGlideLoop();
    }
  };

  // Pointer drag on desktop viewport (non-touch)
  let dragStartX = 0;
  let isPointerDragging = false;
  const onViewportPointerDown = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.target && e.target.closest && e.target.closest('.ov-card')) return;
    isPointerDragging = true;
    dragStartX = e.clientX;
  };
  const onWindowPointerMove = (e) => {
    if (isPointerDragging) {
      const dx = e.clientX - dragStartX;
      dragStartX = e.clientX;
      state.targetGlideIndex -= dx * 0.0065;
      ensureGlideLoop();
    }
  };
  const onWindowPointerUp = () => {
    isPointerDragging = false;
  };

  // Wheel-Safe Vertical Scrolling: NEVER trap vertical deltaY unless Shift is held
  const onWheel = (e) => {
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      state.targetGlideIndex += delta * 0.003;
      ensureGlideLoop();
    }
  };

  if (viewport) {
    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('pointerdown', onViewportPointerDown);
    viewport.addEventListener('wheel', onWheel, { passive: false });
  }
  window.addEventListener('pointermove', onWindowPointerMove, { passive: true });
  window.addEventListener('pointerup', onWindowPointerUp);

  // Modal & 3D Fracture Chamber Interactions
  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
  }
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      playClick();
      state.activeTab = btn.getAttribute('data-ov-tab') || 'overview';
      tabBtns.forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      renderSpecTab();
    });
  });
  if (zSlider) {
    zSlider.addEventListener('input', () => {
      state.zSplit = Number(zSlider.value) || 0;
      updateFractureChamber();
    });
  }

  let chamberDragging = false;
  let chamberLastX = 0;
  let chamberLastY = 0;
  const onChamberMove = (e) => {
    if (!chamberDragging) return;
    const dx = e.clientX - chamberLastX;
    const dy = e.clientY - chamberLastY;
    chamberLastX = e.clientX;
    chamberLastY = e.clientY;
    state.rotY += dx * 0.65;
    state.rotX = Math.max(-45, Math.min(45, state.rotX - dy * 0.45));
    updateFractureChamber();
  };
  const onChamberUp = () => {
    chamberDragging = false;
  };
  if (chamberStage) {
    chamberStage.addEventListener('pointerdown', (e) => {
      chamberDragging = true;
      chamberLastX = e.clientX;
      chamberLastY = e.clientY;
    });
    window.addEventListener('pointermove', onChamberMove, { passive: true });
    window.addEventListener('pointerup', onChamberUp);
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && state.modalOpen) {
      closeModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // MWG v1.0 Off-Screen rAF Gating (±320px band)
  function checkViewportBand() {
    const rect = section.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 900;
    return rect.bottom >= -320 && rect.top <= vh + 320;
  }

  function tick() {
    if (state.destroyed || !state.isVisible) {
      state.rafId = null;
      return;
    }
    const diff = state.targetGlideIndex - state.glideIndex;
    if (Math.abs(diff) > 0.0008) {
      state.glideIndex += diff * (reducedMotion ? 1 : 0.14);
      layoutCards();
      state.rafId = requestAnimationFrame(tick);
    } else {
      state.glideIndex = state.targetGlideIndex;
      layoutCards();
      state.rafId = null;
    }
  }

  function ensureGlideLoop() {
    if (!state.destroyed && state.isVisible && !state.rafId) {
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function updateVisibility(nextVisible) {
    const visible = Boolean(nextVisible);
    if (visible === state.isVisible) return;
    state.isVisible = visible;
    if (visible) {
      ensureGlideLoop();
    } else if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  const onViewportChange = () => updateVisibility(checkViewportBand());
  const onResize = () => {
    if (!state.manualFormation) {
      setFormation(pickDefaultFormation(), false);
    } else {
      layoutCards();
    }
    onViewportChange();
  };

  if (typeof IntersectionObserver !== 'undefined') {
    state.io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          updateVisibility(entry.isIntersecting || checkViewportBand());
        }
      },
      { rootMargin: '320px 0px 320px 0px', threshold: 0 }
    );
    state.io.observe(section);
  }
  window.addEventListener('scroll', onViewportChange, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  buildCards();
  setFormation(state.formation, false);
  updateVisibility(checkViewportBand());

  // Silent future GitHub auto-expansion
  resolveVaultExpansion(BASE_METEORS, { previewExpansion: PREVIEW_EXPANSION }).then((extra) => {
    if (state.destroyed || !extra || !extra.length) return;
    state.meteors = [...BASE_METEORS, ...extra];
    buildCards();
  });

  const api = {
    id: INSTANCE_ID,
    openMeteor,
    closeModal,
    setFormation: (f) => setFormation(f, true),
    getState: () => ({
      formation: state.formation,
      glideIndex: state.glideIndex,
      meteorCount: state.meteors.length,
      modalOpen: state.modalOpen,
      isVisible: state.isVisible
    }),
    destroy: () => {
      state.destroyed = true;
      if (state.rafId) cancelAnimationFrame(state.rafId);
      if (state.io) state.io.disconnect();
      window.removeEventListener('scroll', onViewportChange);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointermove', onChamberMove);
      window.removeEventListener('pointerup', onChamberUp);
      window.removeEventListener('keydown', onKeyDown);
    }
  };

  window.HyperframeInstances = window.HyperframeInstances || {};
  window.HyperframeInstances[INSTANCE_ID] = api;
  return api;
}

export const mountOrbitalVault = mountAct;
export default mountAct;
`;
}

export function generateOrbitalVaultStandaloneHtml(config: OrbitalVaultConfig): string {
  const id = sanitizeSlug(config.instanceId) || 'act-3-product-vault';
  const css = generateOrbitalVaultCss(config);
  const html = generateOrbitalVaultSectionHtml(config);
  const js = generateOrbitalVaultRuntimeJs(config, { inlineGithubAdapter: true });

  const safeJs = js.replace(/<\/script/gi, '<\\/script');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(config.title)} — AvESLuTion v4.0</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; min-height: 100%; overflow-x: clip; background: #050811; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
${css}
  </style>
</head>
<body>
${html}
  <script type="module">
${safeJs}
    const root = document.querySelector('[data-hf-id="${escapeHtml(id)}"]');
    if (root) mountAct(root, {});
  </script>
</body>
</html>
`;
}
