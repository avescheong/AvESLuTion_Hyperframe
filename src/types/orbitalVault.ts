export type VaultFormation = 'orbital' | 'helix';

export interface VaultProductMeteor {
  id: string;
  serial: string;
  name: string;
  category: string;
  tagline: string;
  summary: string;
  accentColor: string;
  layers: [string, string, string];
  architectureNotes: string;
  liveStageNotes: string;
  repoSlug?: string;
}

export interface VaultGithubExpansionConfig {
  enabled: boolean;
  owner: string;
  cutoffDate: string; // YYYY-MM-DD
  cacheTtlMinutes: number;
  previewExpansion?: boolean;
}

export interface OrbitalVaultConfig {
  instanceId: string;
  title: string;
  subtitle: string;
  defaultDesktopFormation: VaultFormation;
  mobileAspectThreshold: number; // default 0.82
  meteors: VaultProductMeteor[];
  reserveArchetypes: Omit<VaultProductMeteor, 'serial'>[];
  githubExpansion: VaultGithubExpansionConfig;
}

export function createDefaultOrbitalVaultConfig(): OrbitalVaultConfig {
  return {
    instanceId: 'act-3-product-vault',
    title: 'Orbital Product Vault',
    subtitle:
      'Inspect modular AvEsLuTion builds in a live 3D fracture chamber. Drag horizontally to orbit or switch to Helix Ribbon.',
    defaultDesktopFormation: 'orbital',
    mobileAspectThreshold: 0.82,
    meteors: [
      {
        id: 'hyperframe-engine',
        serial: 'M-01',
        name: 'HyperFrame Engine v4',
        category: 'Scroll Graphics',
        tagline: 'Dual-aspect WebGL + 2.5D occlusion scroll runtime',
        summary:
          'Compiles locked-camera keyframes, RGB motion masks, and sprite shatter physics into lean modular WebGL acts.',
        accentColor: '#38e8ff',
        layers: ['WebGL Shader Plate', '2.5D Occlusion Mask', '60 FPS Particle Vortex'],
        architectureNotes:
          'Scoped mountHyperframe(root, sharedCtx) with IntersectionObserver ±320px rAF gating, zero singleton IDs, and overflow-x: clip sticky safety.',
        liveStageNotes:
          'Supports live 16:9 / 9:16 instant reflow, unified visualP progress scrub, and shared SpaceAudioBus synthesis.',
        repoSlug: 'AvESLuTion_Hyperframe',
      },
      {
        id: 'san-jie-guardians',
        serial: 'M-02',
        name: 'San Jie Guardians',
        category: 'Interactive Lore',
        tagline: 'Zero-drift 17-character interactive chronicle',
        summary:
          'Canonical character sheets, 4-stage companion evolutions, and zero-drift illustrated plates unified in one responsive portal.',
        accentColor: '#fbbf24',
        layers: ['Sanctuary Backdrop', 'Guardian Cutout Plane', 'Relic Spec Overlay'],
        architectureNotes:
          'Deterministic asset registry with local-first portable WebP plates and locked camera framing across aspect ratios.',
        liveStageNotes:
          'Continuous scroll choreography paired with crisp portrait mobile fallback and accessible keyboard navigation.',
        repoSlug: 'San_Jie_Guardians',
      },
      {
        id: 'scrolls-of-pythonia',
        serial: 'M-03',
        name: 'Scrolls of Pythonia',
        category: 'Coding IDE',
        tagline: 'Interactive 16x8 grid coding adventure studio',
        summary:
          'HTML5 canvas coding studio pairing visual sprite missions with structured Python execution and live stage feedback.',
        accentColor: '#a78bfa',
        layers: ['Isometric Tile Stage', 'Hero Kai Sprite Layer', 'Spellbook HUD Shell'],
        architectureNotes:
          'Modular zero-build vanilla ES modules with deterministic grid state, save/load persistence, and canvas pixel crispness.',
        liveStageNotes:
          'Real-time step execution synchronized with sprite animation frames and immediate inline mission cards.',
        repoSlug: 'Scrolls_of_Pythonia',
      },
      {
        id: 'kindness-city',
        serial: 'M-04',
        name: 'Kindness City World',
        category: 'Scrollytelling',
        tagline: 'Multi-plane parallax landmark journey',
        summary:
          'Illustrated vertical scroll journey across city landmarks powered by dense-GOP video scrubbing and layered foreground depth.',
        accentColor: '#34d399',
        layers: ['Horizon Sky Plane', 'City Landmark Midground', 'Foreground Pedestrian Rail'],
        architectureNotes:
          'Pure static HTML/CSS/JS scrollytelling engine built for instant GitHub Pages and Netlify edge delivery.',
        liveStageNotes:
          'Smooth lerp-damped vertical scrub with zero layout shift and reduced-motion static fallback.',
        repoSlug: 'Kindness_City',
      },
      {
        id: 'ssr-publishing-engine',
        serial: 'M-05',
        name: 'SSR Institutional Engine',
        category: 'FinTech Publishing',
        tagline: 'Deterministic A4 vector equity compendium compiler',
        summary:
          'Transforms multi-factor Bursa Malaysia equity research and dividend stress tests into print-ready institutional briefs.',
        accentColor: '#60a5fa',
        layers: ['Data Ingestion Matrix', 'Stress-Test Compute Layer', 'A4 Vector Print Sheet'],
        architectureNotes:
          'Sub-second deterministic HTML/PDF component compiler with strict numeric audit trails and zero floating-point drift.',
        liveStageNotes:
          'Interactive multi-zone decision matrix with instant print preview and structured tabular numeric alignment.',
        repoSlug: 'SSR_Publishing_Engine',
      },
      {
        id: 'aigeek-documentary',
        serial: 'M-06',
        name: 'AIGeek Video Pipeline',
        category: 'Motion Code',
        tagline: 'Offline 1080p/9:16 documentary renderer in code',
        summary:
          'Produces evidence-board and stickman documentary videos with VO-locked camera cues, alpha cutouts, and -14 LUFS audio.',
        accentColor: '#fb7185',
        layers: ['Evidence Board Canvas', 'Alpha Cutout Actors', 'Bilingual Caption Track'],
        architectureNotes:
          'Modular insert engines (KF0-KF5 Hyperframe, animated charts, and stickman physics) compiled offline to CRF 24 MP4.',
        liveStageNotes:
          'Frame-accurate VO timeline alignment with zero-drift vector pins and automated sidechain audio ducking.',
        repoSlug: 'AIGeek_Documentary',
      },
    ],
    reserveArchetypes: [
      {
        id: 'reserve-nebula-synth',
        name: 'Nebula Audio Lab',
        category: 'Web Audio',
        tagline: 'Procedural harmonic field synthesizer for scroll stages',
        summary:
          'Zero-sample Web Audio API synthesizer mapping scroll velocity and pointer proximity into spatial harmonic beds.',
        accentColor: '#22d3ee',
        layers: ['Oscillator Matrix', 'Biquad Filter Bank', 'Spatial Bus Limiter'],
        architectureNotes:
          'Single shared AudioContext bus with lazy user-gesture arming and automatic off-screen gain muting.',
        liveStageNotes:
          'Responds live to scroll progress visualP and burst events with sub-10ms latency.',
      },
      {
        id: 'reserve-drift-auditor',
        name: 'Sobel Drift Sentinel',
        category: 'Vision QA',
        tagline: 'Automated pixel and Sobel edge-lock verifier',
        summary:
          'Computes MAE and normalized Sobel edge correlation across relit keyframes to certify zero camera drift.',
        accentColor: '#f59e0b',
        layers: ['Luma Normalizer', 'Sobel Edge Kernel', 'Threshold Gate'],
        architectureNotes:
          'Runs synchronously in browser or Node.js against raw RGBA buffers with deterministic LOCKED/WARNING thresholds.',
        liveStageNotes:
          'Highlights structural alignment scores in real time across 16:9 and 9:16 keyframe plates.',
      },
      {
        id: 'reserve-zip-forge',
        name: 'Zero-Dep ZIP Forge',
        category: 'Packaging',
        tagline: 'Pure-JS PKZIP archive builder with CRC-32',
        summary:
          'Generates valid STORE PKZIP bundles in browser memory with asset deduplication and Netlify routing configs.',
        accentColor: '#10b981',
        layers: ['CRC-32 Hasher', 'Shared Asset Pool', 'PKZIP EOCD Writer'],
        architectureNotes:
          'Zero external compression dependencies; deduplicates shared sprites into assets/shared/ by binary fingerprint.',
        liveStageNotes:
          'Packages complete multi-act sites in under 50ms client-side.',
      },
      {
        id: 'reserve-mask-sculptor',
        name: 'RGB Moat Sculptor',
        category: 'Mask Engine',
        tagline: '3-channel water, grass, and canopy motion mask tool',
        summary:
          'Auto-segments sky, reflective water, root-tapered foliage, and overhanging canopy with an eroded anti-bleed moat.',
        accentColor: '#818cf8',
        layers: ['Water Ripple (R)', 'Root-Anchored Grass (G)', 'Canopy Sway (B)'],
        architectureNotes:
          'Enforces zero R/G overlap moat and bottom root taper so UV displacement never tears along shorelines.',
        liveStageNotes:
          'Live brush + polygon occlusion editor synchronized directly to GLSL shader uniforms.',
      },
      {
        id: 'reserve-portal-bridge',
        name: 'Cobalt-Amber Bridge',
        category: 'Transitions',
        tagline: 'Seamless cross-act radial seam transition layer',
        summary:
          'Blends stacked sticky Hyperframe acts with calibrated radial color spills at z-index 16 without blocking scroll.',
        accentColor: '#f97316',
        layers: ['Upper Cobalt Glow', 'Radial Diffusion Core', 'Lower Amber Horizon'],
        architectureNotes:
          'Pointer-events-none gradient seam positioned cleanly between sticky runways with overflow-x: clip.',
        liveStageNotes:
          'Eliminates hard section cuts between dark space portals and luminous atmospheric acts.',
      },
    ],
    githubExpansion: {
      enabled: true,
      owner: 'avescheong',
      cutoffDate: '2026-12-01',
      cacheTtlMinutes: 15,
      previewExpansion: false,
    },
  };
}
