/**
 * Pluggable Closed-Loop Data Sync Adapter (AvESLuTion Vault v4.1)
 * Priority: ?previewExpansion=1 -> Local/VM-Synced ./data/vault-manifest.json -> Timeout-Safe GitHub Fallback
 * Cutoff: 2026-12-01 · Cache TTL: 15m · Fetch Timeout: 3500ms · Reserve Archetypes: M-07..M-11
 */
export const EXPANSION_ENABLED = true;
export const GITHUB_OWNER = "avescheong";
export const EXPANSION_CUTOFF_DATE = "2026-12-01";
export const MANIFEST_URL = './data/vault-manifest.json';
export const FETCH_TIMEOUT_MS = 3500;
export const CACHE_KEY = 'aveslution_vault_gh_cache_v1_' + GITHUB_OWNER;
export const MANIFEST_CACHE_KEY = 'aveslution_vault_manifest_cache_v1';
export const CACHE_TTL_MS = 15 * 60 * 1000;
export const RESERVE_ARCHETYPES = [{"id":"reserve-nebula-synth","name":"Nebula Audio Lab","category":"Web Audio","tagline":"Procedural harmonic field synthesizer for scroll stages","summary":"Zero-sample Web Audio API synthesizer mapping scroll velocity and pointer proximity into spatial harmonic beds.","accentColor":"#22d3ee","layers":["Oscillator Matrix","Biquad Filter Bank","Spatial Bus Limiter"],"architectureNotes":"Single shared AudioContext bus with lazy user-gesture arming and automatic off-screen gain muting.","liveStageNotes":"Responds live to scroll progress visualP and burst events with sub-10ms latency."},{"id":"reserve-drift-auditor","name":"Sobel Drift Sentinel","category":"Vision QA","tagline":"Automated pixel and Sobel edge-lock verifier","summary":"Computes MAE and normalized Sobel edge correlation across relit keyframes to certify zero camera drift.","accentColor":"#f59e0b","layers":["Luma Normalizer","Sobel Edge Kernel","Threshold Gate"],"architectureNotes":"Runs synchronously in browser or Node.js against raw RGBA buffers with deterministic LOCKED/WARNING thresholds.","liveStageNotes":"Highlights structural alignment scores in real time across 16:9 and 9:16 keyframe plates."},{"id":"reserve-zip-forge","name":"Zero-Dep ZIP Forge","category":"Packaging","tagline":"Pure-JS PKZIP archive builder with CRC-32","summary":"Generates valid STORE PKZIP bundles in browser memory with asset deduplication and Netlify routing configs.","accentColor":"#10b981","layers":["CRC-32 Hasher","Shared Asset Pool","PKZIP EOCD Writer"],"architectureNotes":"Zero external compression dependencies; deduplicates shared sprites into assets/shared/ by binary fingerprint.","liveStageNotes":"Packages complete multi-act sites in under 50ms client-side."},{"id":"reserve-mask-sculptor","name":"RGB Moat Sculptor","category":"Mask Engine","tagline":"3-channel water, grass, and canopy motion mask tool","summary":"Auto-segments sky, reflective water, root-tapered foliage, and overhanging canopy with an eroded anti-bleed moat.","accentColor":"#818cf8","layers":["Water Ripple (R)","Root-Anchored Grass (G)","Canopy Sway (B)"],"architectureNotes":"Enforces zero R/G overlap moat and bottom root taper so UV displacement never tears along shorelines.","liveStageNotes":"Live brush + polygon occlusion editor synchronized directly to GLSL shader uniforms."},{"id":"reserve-portal-bridge","name":"Cobalt-Amber Bridge","category":"Transitions","tagline":"Seamless cross-act radial seam transition layer","summary":"Blends stacked sticky Hyperframe acts with calibrated radial color spills at z-index 16 without blocking scroll.","accentColor":"#f97316","layers":["Upper Cobalt Glow","Radial Diffusion Core","Lower Amber Horizon"],"architectureNotes":"Pointer-events-none gradient seam positioned cleanly between sticky runways with overflow-x: clip.","liveStageNotes":"Eliminates hard section cuts between dark space portals and luminous atmospheric acts."}];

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
    false ||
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
