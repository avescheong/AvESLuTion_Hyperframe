import type {
  AmbientFxSettings,
  AspectKeyframeSet,
  AspectRatioMode,
  EnergyVfxPackConfig,
  FallingElementKind,
  KeyframeStage,
  KeyframeTier,
  LivingProject,
  NativeAspectKey,
  PlacementMode,
  ProgressionMode,
  SpriteEmitterConfig,
  TactileRuntimeSettings,
} from '../types/livingHyperframe';
import { sanitizeSlug } from './hyperframeMath';
import { generateProceduralRockSprites } from './spriteCutout';

export const REFERENCE_ASSETS = {
  kf1: '/assets/aistudio/kf1_dawn_7dbb6904.webp',
  kf2: '/assets/aistudio/kf2_noon_b198c28b.webp',
  kf3: '/assets/aistudio/kf3_ray_d796b64e.webp',
  kf4: '/assets/aistudio/kf4_gold_286c5499.webp',
  mask: '/assets/aistudio/motion_mask_90e54b42.png',
} as const;

export const NORDIC_REFERENCE_ASSETS = {
  kf1: '/assets/aistudio/nordic_kf1_dawn.webp',
  kf2: '/assets/aistudio/nordic_kf2_sunlit.webp',
  kf3: '/assets/aistudio/nordic_kf3_alpenglow.webp',
  kf4: '/assets/aistudio/nordic_kf4_aurora.webp',
  mask: '/assets/aistudio/nordic_motion_mask.png',
} as const;

export const SCIFI_PORTAL_REFERENCE_ASSETS = {
  desktop: {
    kf1: '/assets/aistudio/scifi_portal_16x9_kf1_dormant.webp',
    kf2: '/assets/aistudio/scifi_portal_16x9_kf2_core.webp',
    kf3: '/assets/aistudio/scifi_portal_16x9_kf3_hexagram.webp',
    kf4: '/assets/aistudio/scifi_portal_16x9_kf4_full.webp',
  },
  mobile: {
    kf1: '/assets/aistudio/scifi_portal_9x16_kf1_dormant.webp',
    kf2: '/assets/aistudio/scifi_portal_9x16_kf2_core.webp',
    kf3: '/assets/aistudio/scifi_portal_9x16_kf3_hexagram.webp',
    kf4: '/assets/aistudio/scifi_portal_9x16_kf4_full.webp',
  },
} as const;

export const ASTRAL_SHOWCASE_ASSETS = {
  desktop: {
    kf1: '/assets/aistudio/astral_16x9_kf1_dormant.webp',
    kf2: '/assets/aistudio/astral_16x9_kf2_core.webp',
    kf3: '/assets/aistudio/astral_16x9_kf3_hexagram.webp',
    kf4: '/assets/aistudio/astral_16x9_kf4_apex.webp',
  },
  mobile: {
    kf1: '/assets/aistudio/astral_9x16_kf1_dormant.webp',
    kf2: '/assets/aistudio/astral_9x16_kf2_core.webp',
    kf3: '/assets/aistudio/astral_9x16_kf3_hexagram.webp',
    kf4: '/assets/aistudio/astral_9x16_kf4_apex.webp',
  },
  mask: '/assets/aistudio/astral_observatory_motion_mask.png',
  sprites: {
    crystal: '/assets/aistudio/astral_sprite_crystal.png',
    basalt: '/assets/aistudio/astral_sprite_basalt.png',
  },
} as const;

export const REFERENCE_STAGE_PROMPTS: Record<string, string> = {
  dawn: 'Wide-angle 16:9 painterly Studio Ghibli and Makoto Shinkai inspired tropical rainforest landscape with a calm reflective lake right in the center. Upper 55 percent is a crystal-clear vibrant cerulean blue tropical sky with towering luminous white cumulus clouds framing a clean, open bright sky space in the upper-center. Dense, lush emerald tropical rainforest trees, giant ferns, and overhanging canopy branches frame the left and right edges symmetrically, sloping down to a serene mirror-like central lake reflecting the blue sky, white clouds, and green forest canopy. The bottom 25 percent foreground is filled with lush long tropical green grasses and wild fern fronds gently framing the bottom edge. Warm crisp morning tropical daylight, rich painterly brushwork, clean atmospheric depth, zero text, zero watermarks, zero people, zero boats, zero birds in the sky, zero floating loose leaves in mid-air.',
  noon: 'Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: add soft, warm diagonal morning sunbeams slanting gently from the upper right across the clear blue sky and side rainforest canopy, brighten the sunlit golden-green highlights on the palm fronds and foreground grass tips, and add crisp shimmering sunlight glints on the calm central lake surface. Keep it strictly text-free with zero birds and zero floating loose leaves.',
  ray: 'Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: enrich the scene into a radiant sunlit tropical afternoon with luminous volumetric light shafts filtering through both the left and right rainforest canopies, warm creamy-gold rim light along the towering white cumulus clouds, a delicate sunlit mist hovering lightly along the far lake treeline, and vibrant turquoise-gold mirror reflections on the central lake. Keep it strictly text-free with zero birds and zero floating loose leaves.',
  gold: 'Keep the exact camera angle, framing, rainforest tree silhouettes, overhanging branches, shoreline, cumulus cloud structure, and foreground grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: shift the daylight into a breathtaking warm tropical golden hour where the clear cerulean blue upper sky blends gently into warm golden-apricot sunlight illuminating the towering cumulus cloud rims, warm amber-emerald rim lighting bathes the side rainforest trees and foreground long grass tips, and the calm central lake reflects warm gold and serene blue sky. Keep it strictly text-free with zero birds and zero floating loose leaves.',
};

export const NORDIC_STAGE_PROMPTS: Record<string, string> = {
  dawn: 'Wide-angle 16:9 painterly alpine Nordic fjord sanctuary with a serene reflective glacier lake in the center. Upper 50 percent opens to a clean cerulean Nordic sky framed by soft white cumulus towers with an uncluttered central sky pocket for website typography. Snow-dusted granite peaks, tall spruce trees, and overhanging pine boughs frame the left and right edges symmetrically, sloping down to still fjord water reflecting the peaks and sky. The bottom 25 percent foreground features lush alpine grasses, wildflowers, mossy boulders, and wild ferns. Crisp morning Nordic daylight, rich painterly brushwork, zero text, zero watermarks, zero people, zero boats, zero birds in the sky, zero floating loose leaves or snowflakes in mid-air.',
  sunlit: 'Keep the exact camera angle, framing, snow-capped mountain silhouettes, spruce trees, overhanging pine branches, shoreline rocks, and foreground alpine grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: introduce bright crisp sunlit Nordic daylight with soft diagonal morning sunbeams slanting across the open upper-center sky pocket, crisp sunlit highlights along the snowy ridges and fern tips, and bright mirror reflections across the calm fjord water. Strictly text-free with zero birds and zero floating particles.',
  alpenglow: 'Keep the exact camera angle, framing, snow-capped mountain silhouettes, spruce trees, overhanging pine branches, shoreline rocks, and foreground alpine grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: transform the scene into warm golden-amber Nordic alpenglow with creamy apricot sunlight washing across the clouds and snow peaks, warm golden rim light grazing the foreground meadow grasses, and serene amber-blue reflections across the central fjord. Strictly text-free with zero birds and zero floating particles.',
  aurora: 'Keep the exact camera angle, framing, snow-capped mountain silhouettes, spruce trees, overhanging pine branches, shoreline rocks, and foreground alpine grasses 100 percent locked and unchanged from the reference image. Change ONLY the lighting and atmosphere: shift the open upper-center sky into a luminous Nordic blue-hour twilight ribboned with ethereal cyan-turquoise Northern Lights aurora borealis and delicate pinpoint stars, casting a cool emerald-cyan glow across the snow peaks and mirrored across the calm central fjord lake. Strictly text-free with zero birds and zero floating particles.',
};

export interface CuratedPreset {
  id: string;
  isCanonical?: boolean;
  canonicalIndex?: number;
  progressionMode?: ProgressionMode;
  title: string;
  subtitle: string;
  niche: string;
  placement: PlacementMode;
  aspectRatio: AspectRatioMode;
  keyframeTier: KeyframeTier;
  scrollRunwayVh: number;
  thumbnailSrc: string;
  referenceMaskSrc?: string;
  fallingKind: FallingElementKind;
  safeZoneRule: string;
  compositionLockNotes: string;
  conceptSummary: string;
  stages: Omit<KeyframeStage, 'driftOverride'>[];
  mobileStages?: Omit<KeyframeStage, 'driftOverride'>[];
  hasReferenceMedia?: boolean;
}

export function createDefaultSpriteEmitter(enabled = false): SpriteEmitterConfig {
  return {
    enabled,
    sprites: [],
    count: 10,
    driftSpeed: 0.9,
    gravityPull: 1.0,
    rimWarming: true,
    shatterOnPerimeter: true,
    fragmentCount: 7,
    dustPlumes: true,
    impactRipples: true,
    rimColorHex: '#38e8ff',
  };
}

export function createDefaultEnergyVfxPack(enabled = false): EnergyVfxPackConfig {
  return {
    enabled,
    primaryColor: '#38e8ff',
    secondaryColor: '#ff9436',
    dielectricBolts: { enabled: true, intensity: 0.78 },
    crawlingArcs: { enabled: true, intensity: 0.74 },
    thermalSparks: { enabled: true, intensity: 0.82, forking: true },
    anamorphicFlare: { enabled: true, intensity: 0.68 },
    diamondStarFlares: { enabled: true, intensity: 0.72 },
    volumetricNebula: { enabled: true, intensity: 0.6 },
    orbitalTracers: { enabled: true, intensity: 0.7 },
  };
}

export function createDefaultTactileSettings(isVfxGenre = false): TactileRuntimeSettings {
  return {
    gravityChargeVortex: isVfxGenre,
    beforeAfterWipe: isVfxGenre,
    webAudioSynth: isVfxGenre,
  };
}

export function createDefaultRadiiByStage(stageCount: number, aspect: NativeAspectKey): number[] {
  const n = Math.max(2, stageCount);
  const start = aspect === '9:16' ? 0.11 : 0.09;
  const end = aspect === '9:16' ? 0.34 : 0.28;
  return Array.from({ length: n }, (_, i) =>
    Number((start + (i / (n - 1)) * (end - start)).toFixed(3))
  );
}

export function createDefaultAspectSet(
  aspect: NativeAspectKey,
  stages: KeyframeStage[]
): AspectKeyframeSet {
  const cloned = stages.map((st) => ({ ...st }));
  return {
    aspect,
    stages: cloned,
    emitter: {
      x: aspect === '16:9' ? 0.42 : 0.5,
      y: aspect === '16:9' ? 0.48 : 0.44,
      radiiByStage: createDefaultRadiiByStage(cloned.length, aspect),
    },
    occlusionPolygon: [],
    occlusionFeatherPx: 2.5,
    occlusionBrushDataUrl: null,
    strikeNodes:
      aspect === '16:9'
        ? [
            { x: 0.16, y: 0.32 },
            { x: 0.18, y: 0.72 },
            { x: 0.68, y: 0.26 },
          ]
        : [
            { x: 0.16, y: 0.24 },
            { x: 0.84, y: 0.28 },
            { x: 0.22, y: 0.68 },
          ],
    objectPositionX: aspect === '16:9' ? 1.0 : 0.5,
  };
}

export function ensureDualAspectSets(project: LivingProject): {
  '16:9': AspectKeyframeSet;
  '9:16': AspectKeyframeSet;
} {
  const base16 = project.aspectSets?.['16:9']
    ? {
        ...project.aspectSets['16:9'],
        stages: project.aspectSets['16:9'].stages.map((s) => ({ ...s })),
        emitter: {
          ...project.aspectSets['16:9'].emitter,
          radiiByStage: [...project.aspectSets['16:9'].emitter.radiiByStage],
        },
        occlusionPolygon: project.aspectSets['16:9'].occlusionPolygon.map(
          ([x, y]) => [x, y] as [number, number]
        ),
        strikeNodes: project.aspectSets['16:9'].strikeNodes.map((n) => ({ ...n })),
      }
    : createDefaultAspectSet('16:9', project.stages);

  const base9 = project.aspectSets?.['9:16']
    ? {
        ...project.aspectSets['9:16'],
        stages: project.aspectSets['9:16'].stages.map((s) => ({ ...s })),
        emitter: {
          ...project.aspectSets['9:16'].emitter,
          radiiByStage: [...project.aspectSets['9:16'].emitter.radiiByStage],
        },
        occlusionPolygon: project.aspectSets['9:16'].occlusionPolygon.map(
          ([x, y]) => [x, y] as [number, number]
        ),
        strikeNodes: project.aspectSets['9:16'].strikeNodes.map((n) => ({ ...n })),
      }
    : createDefaultAspectSet(
        '9:16',
        project.stages.map((st) => ({
          ...st,
          imageSrc: undefined,
          imageBytes: undefined,
          imageWidth: undefined,
          imageHeight: undefined,
          drift: undefined,
        }))
      );

  // Keep radii length synced to stage count
  if (base16.emitter.radiiByStage.length !== base16.stages.length) {
    base16.emitter.radiiByStage = createDefaultRadiiByStage(base16.stages.length, '16:9');
  }
  if (base9.emitter.radiiByStage.length !== base9.stages.length) {
    base9.emitter.radiiByStage = createDefaultRadiiByStage(base9.stages.length, '9:16');
  }

  return { '16:9': base16, '9:16': base9 };
}

export function createDefaultFx(
  fallingKind: FallingElementKind = 'leaves',
  enableVfxPack = false
): AmbientFxSettings {
  return {
    windBase: 0.65,
    windGustStrength: 1.0,
    clouds: { enabled: !enableVfxPack, density: 64, speed: 1.0, stagePeak: 0.35 },
    birds: { enabled: !enableVfxPack, density: 56, speed: 1.0, stagePeak: 0.45 },
    falling: {
      enabled: !enableVfxPack,
      density: 62,
      speed: 1.0,
      stagePeak: 0.65,
      kind: fallingKind,
    },
    glints: { enabled: !enableVfxPack, density: 68, speed: 1.0, stagePeak: 0.55 },
    godRays: { enabled: !enableVfxPack, density: 72, speed: 1.0, stagePeak: 0.72 },
    cursorParallax: { enabled: true, strength: 1.0 },
    spriteEmitter: createDefaultSpriteEmitter(enableVfxPack),
    energyPack: createDefaultEnergyVfxPack(enableVfxPack),
  };
}

export const CURATED_CATALOG: CuratedPreset[] = [
  {
    id: 'tropical-rainforest-lake',
    isCanonical: true,
    canonicalIndex: 1,
    title: 'Tropical Rainforest Lake Sanctuary',
    subtitle: 'Dawn → Noon → Ray → Gold · Verified Reference #1',
    niche: 'Eco-retreat, wellness, editorial travel & studio flagship hero',
    placement: 'top-hero',
    aspectRatio: '16:9',
    keyframeTier: 4,
    scrollRunwayVh: 400,
    thumbnailSrc: REFERENCE_ASSETS.kf1,
    referenceMaskSrc: REFERENCE_ASSETS.mask,
    fallingKind: 'leaves',
    hasReferenceMedia: true,
    safeZoneRule:
      'Upper-center 55% crystal-clear sky pocket framed symmetrically by left/right cumulus towers for high-contrast website headline & CTA placement.',
    compositionLockNotes:
      'Locked tripod horizon at 62.5% Y, symmetrical rainforest canopy pillars on left/right edges, mirror lake center, lush grass & fern foreground band in bottom 25%.',
    conceptSummary:
      'Painterly Ghibli/Shinkai tropical rainforest lake transitioning across four locked-camera daylight chapters with WebGL pixel-mask water shimmer, root-locked grass bend, canopy breeze, and 60 FPS aerial wildlife & god-rays.',
    stages: [
      {
        stageId: 'dawn',
        label: 'Dawn',
        scrollPercent: 0,
        lightingMood: 'Warm crisp morning tropical daylight, serene cerulean sky',
        skyPalette: '#1687D9 → #8CD6FF · Luminous white cumulus',
        focalAnchor: 'Mirror lake horizon & open upper-center sky pocket',
        fxIntensityCurve: 0.35,
        customPrompt: REFERENCE_STAGE_PROMPTS.dawn,
        imageSrc: REFERENCE_ASSETS.kf1,
        imageBytes: 171200,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'noon',
        label: 'Noon',
        scrollPercent: 33,
        lightingMood: 'High crisp daylight with diagonal morning sunbeams & bright lake sparkle',
        skyPalette: '#1D94E8 → #BEE8FF · Sunlit white clouds',
        focalAnchor: 'Shimmering open-water center & sunlit palm fronds',
        fxIntensityCurve: 0.62,
        customPrompt: REFERENCE_STAGE_PROMPTS.noon,
        imageSrc: REFERENCE_ASSETS.kf2,
        imageBytes: 168400,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 5.31,
          edgeCorrelation: 0.9088,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'ray',
        label: 'Ray',
        scrollPercent: 67,
        lightingMood: 'Radiant sunlit afternoon with dual-canopy volumetric god-rays & mist',
        skyPalette: '#2B9AD8 → #FFE8B5 · Creamy-gold cloud rims',
        focalAnchor: 'Turquoise-gold lake reflections & far treeline mist',
        fxIntensityCurve: 0.92,
        customPrompt: REFERENCE_STAGE_PROMPTS.ray,
        imageSrc: REFERENCE_ASSETS.kf3,
        imageBytes: 164900,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 6.11,
          edgeCorrelation: 0.905,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'gold',
        label: 'Gold',
        scrollPercent: 100,
        lightingMood: 'Warm tropical golden hour, amber-emerald rim light & apricot clouds',
        skyPalette: '#2D7FB8 → #FFC77D · Golden-apricot cloud rim',
        focalAnchor: 'Amber-rimmed foreground grasses & golden mirror lake',
        fxIntensityCurve: 1.0,
        customPrompt: REFERENCE_STAGE_PROMPTS.gold,
        imageSrc: REFERENCE_ASSETS.kf4,
        imageBytes: 163500,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 8.42,
          edgeCorrelation: 0.9152,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
  },
  {
    id: 'nordic-fjord-sanctuary',
    isCanonical: true,
    canonicalIndex: 2,
    title: 'Nordic Fjord Sanctuary',
    subtitle: 'Dawn → Sunlit → Alpenglow → Aurora · Verified Reference #2',
    niche: 'Nordic luxury lodges, outdoor expeditions, clean-tech & editorial hero',
    placement: 'top-hero',
    aspectRatio: '16:9',
    keyframeTier: 4,
    scrollRunwayVh: 400,
    thumbnailSrc: NORDIC_REFERENCE_ASSETS.kf1,
    referenceMaskSrc: NORDIC_REFERENCE_ASSETS.mask,
    fallingKind: 'snow',
    hasReferenceMedia: true,
    safeZoneRule:
      'Upper-center 50% open Nordic sky pocket framed by luminous cumulus towers and snow-capped ridges for crisp hero typography.',
    compositionLockNotes:
      '100% locked alpine tripod horizon at 60% Y, symmetrical pine canopy overhangs on top-left and top-right corners, mirror glacier fjord center, and wildflower meadow foreground along bottom 25%.',
    conceptSummary:
      'Painterly Nordic alpine fjord transitioning from crisp morning dawn through diagonal sunbeams and golden alpenglow into a glowing cyan Northern Lights aurora reflection with WebGL water shimmer, root-locked meadow sway, and gentle drifting snow.',
    stages: [
      {
        stageId: 'dawn',
        label: 'Dawn',
        scrollPercent: 0,
        lightingMood: 'Crisp morning alpine light, clear cerulean sky, calm fjord mirror',
        skyPalette: '#3D9BE0 → #CBEAFF · Crisp morning cumulus',
        focalAnchor: 'Mirror glacier fjord & open upper-center sky pocket',
        fxIntensityCurve: 0.35,
        customPrompt: NORDIC_STAGE_PROMPTS.dawn,
        imageSrc: NORDIC_REFERENCE_ASSETS.kf1,
        imageBytes: 196180,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'sunlit',
        label: 'Sunlit',
        scrollPercent: 33,
        lightingMood: 'Bright sunlit alpine daylight with crisp diagonal sunbeams across sky',
        skyPalette: '#4BA8EA → #E2F5FF · Diagonal morning shafts',
        focalAnchor: 'Sunlit snowy peaks & sparkling central fjord',
        fxIntensityCurve: 0.58,
        customPrompt: NORDIC_STAGE_PROMPTS.sunlit,
        imageSrc: NORDIC_REFERENCE_ASSETS.kf2,
        imageBytes: 197158,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 4.39,
          edgeCorrelation: 0.9949,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'alpenglow',
        label: 'Alpenglow',
        scrollPercent: 67,
        lightingMood: 'Warm golden-amber alpenglow bathing peaks, clouds, and fjord reflections',
        skyPalette: '#5E98BE → #FFE2A8 · Warm apricot clouds',
        focalAnchor: 'Golden alpine ridgeline & amber fjord reflection',
        fxIntensityCurve: 0.82,
        customPrompt: NORDIC_STAGE_PROMPTS.alpenglow,
        imageSrc: NORDIC_REFERENCE_ASSETS.kf3,
        imageBytes: 187450,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 8.63,
          edgeCorrelation: 0.986,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'aurora',
        label: 'Aurora',
        scrollPercent: 100,
        lightingMood: 'Luminous cyan-turquoise aurora borealis ribbon & delicate starlight reflected in still fjord',
        skyPalette: '#1F6EB5 → #59E6E8 · Aurora ribbon & stars',
        focalAnchor: 'Cyan aurora mirror reflection & alpine wildflower rim',
        fxIntensityCurve: 0.96,
        customPrompt: NORDIC_STAGE_PROMPTS.aurora,
        imageSrc: NORDIC_REFERENCE_ASSETS.kf4,
        imageBytes: 181096,
        imageWidth: 1280,
        imageHeight: 720,
        drift: {
          mae: 13.08,
          edgeCorrelation: 0.947,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
  },
  {
    id: 'sakura-lake-starlight',
    title: 'Sakura Lake to Starlight',
    subtitle: 'Blush Dawn → Sunlit Pink → Indigo Dusk → Milky Way',
    niche: 'Boutique hospitality, creative agency & Japanese craft brand',
    placement: 'top-hero',
    aspectRatio: '16:9',
    keyframeTier: 4,
    scrollRunwayVh: 400,
    thumbnailSrc: REFERENCE_ASSETS.kf4,
    fallingKind: 'petals',
    safeZoneRule:
      'Open upper-center pastel sky window framed by left/right overhanging weeping cherry boughs.',
    compositionLockNotes:
      'Locked low shoreline perspective with stone lantern silhouette on right bank, calm mirror bay in center, mossy reeds along bottom edge.',
    conceptSummary:
      'Tranquil sakura-framed lakeside sanctuary shifting from crisp spring dawn through rose sunset into a glowing starlit mirror sky with drifting cherry petals.',
    stages: [
      {
        stageId: 'blush-dawn',
        label: 'Blush Dawn',
        scrollPercent: 0,
        lightingMood: 'Soft morning mist with crisp pale rose sky and silver reflections',
        skyPalette: '#8AB8E6 → #FFDCE6',
        focalAnchor: 'Calm bay reflection & open sky pocket',
        fxIntensityCurve: 0.4,
      },
      {
        stageId: 'sunlit-pink',
        label: 'Sunlit Bloom',
        scrollPercent: 33,
        lightingMood: 'Bright spring sun illuminating pink sakura canopies & turquoise water',
        skyPalette: '#4BA4EB → #FFF0F5',
        focalAnchor: 'Luminous overhanging blossoms & sparkling water',
        fxIntensityCurve: 0.65,
      },
      {
        stageId: 'indigo-dusk',
        label: 'Indigo Dusk',
        scrollPercent: 67,
        lightingMood: 'Twilight violet-amber horizon glow with warm stone lantern reflection',
        skyPalette: '#2C3E7A → #F4A27E',
        focalAnchor: 'Warm lantern reflection across dusk lake',
        fxIntensityCurve: 0.85,
      },
      {
        stageId: 'starlight',
        label: 'Starlight',
        scrollPercent: 100,
        lightingMood: 'Deep midnight indigo sky dotted with crisp stars mirrored in still water',
        skyPalette: '#0B1633 → #2D4A7C',
        focalAnchor: 'Starlit water mirror & glowing blossom edges',
        fxIntensityCurve: 0.95,
      },
    ],
  },
  {
    id: 'mountain-peak-four-seasons',
    title: 'Mountain Peak Four Seasons',
    subtitle: '8-Beat Full-Year Alpine Scroll Journey',
    niche: 'Outdoor gear, alpine resorts & climate storytelling',
    placement: 'full-page-story',
    aspectRatio: '16:9',
    keyframeTier: 8,
    scrollRunwayVh: 520,
    thumbnailSrc: REFERENCE_ASSETS.kf2,
    fallingKind: 'snow',
    safeZoneRule:
      'Clear upper-center alpine sky pocket above twin granite ridgelines with uncluttered readability.',
    compositionLockNotes:
      'Exact tripod lock across all 8 seasonal beats: identical granite summit ridge, alpine tarn lake, and foreground meadow boulders.',
    conceptSummary:
      'An eight-stage scroll chronology sweeping one locked alpine peak through spring thaw, high summer, golden larch autumn, and winter twilight snowfall.',
    stages: [
      { stageId: 'thaw', label: 'Spring Thaw', scrollPercent: 0, lightingMood: 'Crisp melting snow patches & bright cool sky', skyPalette: '#4EA5E8 → #DFF3FF', focalAnchor: 'Alpine ridge & glacial tarn', fxIntensityCurve: 0.35 },
      { stageId: 'meadow', label: 'Wildflower Bloom', scrollPercent: 14, lightingMood: 'Lush emerald alpine grass & radiant morning clarity', skyPalette: '#298CE0 → #BCE5FF', focalAnchor: 'Sunlit foreground meadow', fxIntensityCurve: 0.5 },
      { stageId: 'high-summer', label: 'High Summer', scrollPercent: 29, lightingMood: 'Deep cobalt sky, towering white clouds & mirror blue tarn', skyPalette: '#166FD1 → #A6DAFF', focalAnchor: 'Sparkling glacier lake', fxIntensityCurve: 0.6 },
      { stageId: 'alpenglow', label: 'Late Summer Glow', scrollPercent: 43, lightingMood: 'Warm coral alpenglow kissing the granite summit', skyPalette: '#3D6CB5 → #F7B78A', focalAnchor: 'Warm sunlit peak face', fxIntensityCurve: 0.78 },
      { stageId: 'amber-larch', label: 'Autumn Larch', scrollPercent: 57, lightingMood: 'Golden-amber conifers & crisp misty valley air', skyPalette: '#4E82B8 → #F2D29B', focalAnchor: 'Golden shoreline treeline', fxIntensityCurve: 0.85 },
      { stageId: 'first-frost', label: 'First Frost', scrollPercent: 71, lightingMood: 'Silver frosted grass blades under slate-gold sky', skyPalette: '#556B82 → #D8C7B2', focalAnchor: 'Frosted tarn shoreline', fxIntensityCurve: 0.72 },
      { stageId: 'winter-noon', label: 'Winter Crisp', scrollPercent: 86, lightingMood: 'Fresh snowpack over locked boulders & icy cyan sky', skyPalette: '#4B82B8 → #E8F4FF', focalAnchor: 'Snow-covered ridge', fxIntensityCurve: 0.9 },
      { stageId: 'blue-hour-snow', label: 'Twilight Snow', scrollPercent: 100, lightingMood: 'Deep alpine blue hour with warm horizon band', skyPalette: '#152A4A → #6C8EB5', focalAnchor: 'Luminous snowfield mirror', fxIntensityCurve: 1.0 },
    ],
  },
  {
    id: 'luxury-product-reveal',
    title: 'Luxury Product Studio Reveal',
    subtitle: '6-Beat Architectural Light Sweep',
    niche: 'Hardware launches, audio flagships & industrial design',
    placement: 'product-reveal',
    aspectRatio: '16:9',
    keyframeTier: 6,
    scrollRunwayVh: 450,
    thumbnailSrc: REFERENCE_ASSETS.kf3,
    fallingKind: 'embers',
    safeZoneRule:
      'Upper 40% clean obsidian/slate studio cyclorama reserved for bold product headline and pre-order CTA.',
    compositionLockNotes:
      'Locked orthographic studio pedestal on brushed slate table; only rim lighting, caustics, and specular reflections travel across the housing.',
    conceptSummary:
      'Precision industrial-design product hero framed on a reflective stone plinth as controlled key lights, brushed-metal glints, and warm tungsten accents sweep across six locked beats.',
    stages: [
      { stageId: 'silhouette', label: 'Silhouette', scrollPercent: 0, lightingMood: 'Minimal rim outline emerging from deep matte slate', skyPalette: '#0B101B → #1B2436', focalAnchor: 'Top chamfer rim highlight', fxIntensityCurve: 0.25 },
      { stageId: 'cool-key', label: 'Cool Key', scrollPercent: 20, lightingMood: 'Crisp overhead softbox revealing brushed titanium grain', skyPalette: '#162033 → #2D3E59', focalAnchor: 'Brushed metallic bevels', fxIntensityCurve: 0.45 },
      { stageId: 'caustic-sweep', label: 'Caustic Sweep', scrollPercent: 40, lightingMood: 'Refracted glass prism light grazing the pedestal', skyPalette: '#1E2D45 → #48688C', focalAnchor: 'Optical lens reflection', fxIntensityCurve: 0.72 },
      { stageId: 'studio-hero', label: 'Studio Hero', scrollPercent: 60, lightingMood: 'Balanced editorial three-point studio illumination', skyPalette: '#233146 → #587291', focalAnchor: 'Center hardware badge', fxIntensityCurve: 0.8 },
      { stageId: 'warm-rim', label: 'Tungsten Rim', scrollPercent: 80, lightingMood: 'Warm copper-amber edge lighting contrasting cool slate', skyPalette: '#1D2230 → #7A5438', focalAnchor: 'Warm copper contour', fxIntensityCurve: 0.9 },
      { stageId: 'flagship-finale', label: 'Finale Glow', scrollPercent: 100, lightingMood: 'Dramatic architectural spotlight with subtle drifting motes', skyPalette: '#0E1522 → #453A2E', focalAnchor: 'Full silhouette & plinth reflection', fxIntensityCurve: 1.0 },
    ],
  },
  {
    id: 'cyberpunk-rainy-neon-alley',
    title: 'Cyberpunk Rainy Neon Alley',
    subtitle: '5-Beat Dusk to Neon Storm Reflection',
    niche: 'Gaming studios, developer tools & futuristic audio brands',
    placement: 'top-hero',
    aspectRatio: '16:9',
    keyframeTier: 6,
    scrollRunwayVh: 420,
    thumbnailSrc: REFERENCE_ASSETS.kf3,
    fallingKind: 'embers',
    safeZoneRule:
      'Open upper-center smoky twilight corridor between symmetrical architectural overhangs for crisp white display typography.',
    compositionLockNotes:
      'Locked one-point street perspective with rain-slicked foreground puddles (Red shimmer channel), hanging cables/banners (Blue canopy channel), and foreground wet foliage/railings (Green channel).',
    conceptSummary:
      'Moody rain-soaked neo-Tokyo alleyway transitioning from blue-hour overcast into electric cyan-amber neon reflections rippling across mirror puddles.',
    stages: [
      { stageId: 'overcast', label: 'Blue Hour', scrollPercent: 0, lightingMood: 'Cool overcast twilight before street lamps ignite', skyPalette: '#1A2940 → #4A6582', focalAnchor: 'Wet asphalt center reflections', fxIntensityCurve: 0.35 },
      { stageId: 'first-neon', label: 'First Glow', scrollPercent: 20, lightingMood: 'Warm amber lanterns and storefront signs flicker on', skyPalette: '#182438 → #4D455C', focalAnchor: 'Amber puddle highlights', fxIntensityCurve: 0.55 },
      { stageId: 'cyan-pulse', label: 'Cyan Surge', scrollPercent: 40, lightingMood: 'Electric teal signage washes across damp concrete facades', skyPalette: '#101D33 → #1C5B73', focalAnchor: 'Teal reflection corridor', fxIntensityCurve: 0.72 },
      { stageId: 'neon-peak', label: 'Neon Peak', scrollPercent: 60, lightingMood: 'Full magenta-cyan contrast with glowing steam vents', skyPalette: '#12152E → #48285C', focalAnchor: 'Mirror street puddle', fxIntensityCurve: 0.92 },
      { stageId: 'golden-fog', label: 'Amber Mist', scrollPercent: 80, lightingMood: 'Volumetric sodium-vapor beams cutting through alley mist', skyPalette: '#15192B → #6B4A32', focalAnchor: 'Diagonal alley light shafts', fxIntensityCurve: 0.96 },
      { stageId: 'midnight-calm', label: 'After Rain', scrollPercent: 100, lightingMood: 'Crystal-clear post-storm midnight shimmer', skyPalette: '#0A1021 → #233C59', focalAnchor: 'Deep mirror reflections', fxIntensityCurve: 0.85 },
    ],
  },
  {
    id: 'scifi-rune-portal-v3',
    isCanonical: true,
    canonicalIndex: 3,
    progressionMode: 'additive-layers',
    title: 'Sci-Fi Sacred Rune Portal',
    subtitle: 'Dormant → Core Ring → Hexagram → Full Portal · Verified Reference #3 (v3 Dual-Aspect)',
    niche: 'Sci-fi IP launch, AI studio hero, gaming flagship & character VFX',
    placement: 'top-hero',
    aspectRatio: 'responsive',
    keyframeTier: 4,
    scrollRunwayVh: 400,
    thumbnailSrc: SCIFI_PORTAL_REFERENCE_ASSETS.desktop.kf4,
    fallingKind: 'embers',
    hasReferenceMedia: true,
    safeZoneRule:
      'Clean dark cosmic negative space in the upper-left / upper-center for high-contrast editorial typography while the foreground character/subject anchors the right edge (16:9) or bottom-center (9:16).',
    compositionLockNotes:
      '100% locked tripod framing on the foreground subject silhouette and dark atmospheric cavern/void. Each sequential stage KF(n-1) -> KF(n) adds one strictly text-free pure sacred geometry ring layer behind the foreground subject.',
    conceptSummary:
      'Verified v3.0 dual-aspect (16:9 + 9:16) progressive 4-stage pure-geometry sci-fi rune portal igniting behind a locked foreground subject, paired with 2.5D foreground occlusion, shattering volcanic space rock sprites, 7-layer plasma VFX, before/after wipe, and hold-to-charge gravity vortex.',
    stages: [
      {
        stageId: 'dormant',
        label: 'Dormant',
        scrollPercent: 0,
        lightingMood: 'Dormant obsidian cosmic void behind locked foreground subject with subtle cold rim light and zero active rings',
        skyPalette: '#050811 → #0D1B2E · Dormant dark chamber',
        focalAnchor: 'Locked foreground subject silhouette & dormant central void',
        fxIntensityCurve: 0.12,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.desktop.kf1,
        imageBytes: 13798,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'core-ring',
        label: 'Core Ring',
        scrollPercent: 33,
        lightingMood: 'Layer 1 ignites: luminous cyan pure-geometry concentric inner core ring glowing behind the locked subject',
        skyPalette: '#071426 → #2CE6FF · Cyan inner core ignition',
        focalAnchor: 'Layer 1 concentric geometric core ring behind foreground subject',
        fxIntensityCurve: 0.45,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.desktop.kf2,
        imageBytes: 31780,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 3.12,
          edgeCorrelation: 0.962,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'hexagram',
        label: 'Hexagram',
        scrollPercent: 67,
        lightingMood: 'Layer 2 expands around Layer 1: interlocking pure-geometry sacred hexagram and star-lattice lines with warm amber rim bounce on the subject',
        skyPalette: '#081830 → #38E8FF + #FF9A3C · Sacred hexagram lattice',
        focalAnchor: 'Layer 2 sacred geometry hexagram framing Layer 1 core',
        fxIntensityCurve: 0.78,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.desktop.kf3,
        imageBytes: 50850,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 5.84,
          edgeCorrelation: 0.941,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'full-portal',
        label: 'Full Portal',
        scrollPercent: 100,
        lightingMood: 'Layer 3 completes the portal: full outer geometric containment ring, radial harmonic spokes, and intense cyan-amber rim illumination',
        skyPalette: '#0A1C3A → #5BF0FF + #FFB14A · Full portal discharge',
        focalAnchor: 'Full 3-layer geometric portal radiating behind occluded subject',
        fxIntensityCurve: 1.0,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.desktop.kf4,
        imageBytes: 84840,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 8.92,
          edgeCorrelation: 0.924,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
    mobileStages: [
      {
        stageId: 'dormant',
        label: 'Dormant',
        scrollPercent: 0,
        lightingMood: 'Dormant obsidian cosmic void behind locked bottom-center foreground subject (9:16 mobile)',
        skyPalette: '#050811 → #0D1B2E · Dormant dark chamber',
        focalAnchor: 'Locked bottom-center subject & dormant upper-center void',
        fxIntensityCurve: 0.12,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.mobile.kf1,
        imageBytes: 12488,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'core-ring',
        label: 'Core Ring',
        scrollPercent: 33,
        lightingMood: 'Layer 1 ignites: luminous cyan concentric core ring centered behind bottom-center subject (9:16)',
        skyPalette: '#071426 → #2CE6FF · Cyan inner core ignition',
        focalAnchor: 'Layer 1 concentric geometric core ring',
        fxIntensityCurve: 0.45,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.mobile.kf2,
        imageBytes: 29088,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 3.45,
          edgeCorrelation: 0.958,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'hexagram',
        label: 'Hexagram',
        scrollPercent: 67,
        lightingMood: 'Layer 2 expands: interlocking pure-geometry sacred hexagram behind locked subject (9:16)',
        skyPalette: '#081830 → #38E8FF + #FF9A3C · Sacred hexagram lattice',
        focalAnchor: 'Layer 2 sacred geometry hexagram',
        fxIntensityCurve: 0.78,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.mobile.kf3,
        imageBytes: 46580,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 6.18,
          edgeCorrelation: 0.936,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'full-portal',
        label: 'Full Portal',
        scrollPercent: 100,
        lightingMood: 'Layer 3 completes the full outer containment ring and radial spokes behind locked subject (9:16)',
        skyPalette: '#0A1C3A → #5BF0FF + #FFB14A · Full portal discharge',
        focalAnchor: 'Full 3-layer geometric portal',
        fxIntensityCurve: 1.0,
        imageSrc: SCIFI_PORTAL_REFERENCE_ASSETS.mobile.kf4,
        imageBytes: 80670,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 9.15,
          edgeCorrelation: 0.918,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
  },
  {
    id: 'celestial-sunken-observatory',
    isCanonical: true,
    canonicalIndex: 4,
    progressionMode: 'additive-layers',
    title: 'Celestial Sunken Observatory',
    subtitle: 'Dormant → Core Ring → Hexagram → Eclipse Apex · Verified Reference #4 (All-Features Study Case)',
    niche: 'Flagship interactive IP showcase, luxury game launch & spatial web studio',
    placement: 'top-hero',
    aspectRatio: 'responsive',
    keyframeTier: 4,
    scrollRunwayVh: 420,
    thumbnailSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf4,
    referenceMaskSrc: ASTRAL_SHOWCASE_ASSETS.mask,
    fallingKind: 'petals',
    hasReferenceMedia: true,
    safeZoneRule:
      'Symmetrical twilight sky pocket above the central Angkor spire (16:9) and starry archway (9:16) with high-contrast copy legibility while the armored guardian anchors the foreground.',
    compositionLockNotes:
      '100% locked tripod framing across both native 16:9 and 9:16 chains. Strictly text-free concentric sacred geometry expands behind the central spire & occluded guardian with mirrored lake reflections.',
    conceptSummary:
      'All-features v3.0 study case combining native 16:9 + 9:16 pixel-locked progressive astrolabe portal art, a 3-channel RGB motion mask (lake water shimmer, root-locked shoreline ferns, pink cherry blossom canopy breeze), 2.5D foreground guardian occlusion, shattering crystal & volcanic meteor sprites, all 7 plasma/optical VFX layers, hold-to-charge gravity vortex, draggable before/after wipe, and Web Audio synth.',
    stages: [
      {
        stageId: 'dormant',
        label: 'Dormant',
        scrollPercent: 0,
        lightingMood:
          'Deep twilight over the sunken Angkor obsidian temple lake framed by pink cherry blossom overhangs, shoreline ferns, and the locked armored guardian on the right with zero active portal rings.',
        skyPalette: '#0B1628 → #263E5C · Twilight obsidian temple mirror',
        focalAnchor: 'Locked temple spire silhouette, mirror lake & guardian',
        fxIntensityCurve: 0.22,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf1,
        imageBytes: 224106,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'core-ring',
        label: 'Core Ring',
        scrollPercent: 33,
        lightingMood:
          'Layer 1 ignites behind the central spire: a razor-sharp electric-cyan concentric astrolabe ring casting luminous turquoise reflections across the still mirror lake.',
        skyPalette: '#0B1E36 → #2CE8FF · Cyan astrolabe core ignition',
        focalAnchor: 'Layer 1 luminous cyan core ring & mirror lake reflection',
        fxIntensityCurve: 0.52,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf2,
        imageBytes: 251586,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 4.18,
          edgeCorrelation: 0.968,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'hexagram',
        label: 'Hexagram',
        scrollPercent: 67,
        lightingMood:
          'Layer 2 expands around Layer 1: an interlocking golden-amber and electric-cyan sacred hexagram lattice warming the temple stones, cherry blossoms, and guardian shoulder armor.',
        skyPalette: '#0D1E3B → #38E8FF + #FFB347 · Sacred hexagram bloom',
        focalAnchor: 'Layer 2 golden-cyan sacred hexagram & warm stone rim bounce',
        fxIntensityCurve: 0.82,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf3,
        imageBytes: 335736,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 7.45,
          edgeCorrelation: 0.944,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'eclipse-apex',
        label: 'Eclipse Apex',
        scrollPercent: 100,
        lightingMood:
          'Layer 3 completes the full celestial portal: outer golden-cyan harmonic containment ring, radiant aurora light shafts fanning behind the central spire, and luminous lake reflection.',
        skyPalette: '#0A1C3A → #62F4FF + #FFC062 · Full eclipse corona',
        focalAnchor: 'Full 3-layer celestial portal & aurora corona behind guardian',
        fxIntensityCurve: 1.0,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf4,
        imageBytes: 341492,
        imageWidth: 1376,
        imageHeight: 768,
        drift: {
          mae: 10.62,
          edgeCorrelation: 0.919,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
    mobileStages: [
      {
        stageId: 'dormant',
        label: 'Dormant',
        scrollPercent: 0,
        lightingMood:
          'Deep starlit twilight framed by symmetrical ruined temple arches, hanging vines, turquoise lake, and the hooded armored guardian anchored bottom-center (9:16 mobile).',
        skyPalette: '#081224 → #1F3957 · Dormant starry sanctuary',
        focalAnchor: 'Locked bottom-center hooded guardian & upper starry arch',
        fxIntensityCurve: 0.22,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf1,
        imageBytes: 186264,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 0,
          edgeCorrelation: 1,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'core-ring',
        label: 'Core Ring',
        scrollPercent: 33,
        lightingMood:
          'Layer 1 ignites in the starry upper arch: glowing electric-cyan concentric astrolabe ring reflected in the mirror lake behind the locked guardian (9:16).',
        skyPalette: '#0B1E36 → #2CE8FF · Cyan astrolabe core',
        focalAnchor: 'Layer 1 cyan concentric ring & water reflection',
        fxIntensityCurve: 0.52,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf2,
        imageBytes: 191834,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 4.35,
          edgeCorrelation: 0.964,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'hexagram',
        label: 'Hexagram',
        scrollPercent: 67,
        lightingMood:
          'Layer 2 expands with interlocking golden-cyan sacred hexagram geometry and amber-cyan rim lighting along the guardian hood and mossy walls (9:16).',
        skyPalette: '#0D1E3B → #38E8FF + #FFB347 · Sacred hexagram bloom',
        focalAnchor: 'Layer 2 golden-cyan sacred hexagram',
        fxIntensityCurve: 0.82,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf3,
        imageBytes: 235490,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 7.82,
          edgeCorrelation: 0.938,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
      {
        stageId: 'eclipse-apex',
        label: 'Eclipse Apex',
        scrollPercent: 100,
        lightingMood:
          'Layer 3 completes the outer golden-cyan harmonic containment ring with radiant eclipse aurora beams reflected across the calm sanctuary pool behind the guardian (9:16).',
        skyPalette: '#0A1C3A → #62F4FF + #FFC062 · Full eclipse corona',
        focalAnchor: 'Full 3-layer eclipse portal & aurora shafts',
        fxIntensityCurve: 1.0,
        imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf4,
        imageBytes: 253070,
        imageWidth: 720,
        imageHeight: 1280,
        drift: {
          mae: 10.94,
          edgeCorrelation: 0.916,
          status: 'locked',
          auditedAt: 1735000000000,
          source: 'verified-baseline',
        },
      },
    ],
  },
];

export function getReferenceMaskForPreset(presetId?: string): string | null {
  if (!presetId) return null;
  const preset = CURATED_CATALOG.find((item) => item.id === presetId);
  return preset?.referenceMaskSrc ?? null;
}

export function redistributeScrollPercents(stages: KeyframeStage[]): KeyframeStage[] {
  const count = stages.length;
  if (count <= 1) {
    return stages.map((s) => ({ ...s, scrollPercent: 0 }));
  }
  return stages.map((stage, index) => ({
    ...stage,
    scrollPercent: Math.round((index / (count - 1)) * 100),
  }));
}

const DEFAULT_TIER_LABELS: Record<KeyframeTier, string[]> = {
  4: ['Dawn', 'Noon', 'Ray', 'Gold'],
  6: ['Dawn', 'Morning', 'Noon', 'Sunbeam', 'Golden Hour', 'Twilight'],
  8: ['Pre-Dawn', 'Dawn', 'Morning', 'Midday', 'Sunbeam', 'Afternoon', 'Golden Hour', 'Dusk'],
  10: [
    'First Light',
    'Dawn',
    'Early Morning',
    'Mid-Morning',
    'High Noon',
    'Warm Afternoon',
    'God-Rays',
    'Golden Hour',
    'Amber Dusk',
    'Blue Hour',
  ],
};

export function resizeProjectStages(
  existing: KeyframeStage[],
  targetTier: KeyframeTier,
  projectTitle: string
): KeyframeStage[] {
  const labels = DEFAULT_TIER_LABELS[targetTier];
  if (existing.length === targetTier) {
    return redistributeScrollPercents(existing);
  }
  if (existing.length > targetTier) {
    return redistributeScrollPercents(existing.slice(0, targetTier));
  }
  const next = [...existing];
  for (let idx = existing.length; idx < targetTier; idx++) {
    const label = labels[idx] || `Beat ${idx + 1}`;
    next.push({
      stageId: sanitizeSlug(label) || `stage-${idx + 1}`,
      label,
      scrollPercent: Math.round((idx / (targetTier - 1)) * 100),
      lightingMood: `${label} atmosphere for ${projectTitle}`,
      skyPalette: idx < targetTier / 2 ? '#2B9AD8 → #D6F0FF' : '#2D7FB8 → #FFC77D',
      focalAnchor: 'Locked horizon & open upper-center sky copy pocket',
      fxIntensityCurve: Number((0.35 + (idx / (targetTier - 1)) * 0.65).toFixed(2)),
    });
  }
  return redistributeScrollPercents(next);
}

export interface FxMoodPreset {
  id: string;
  label: string;
  hint: string;
  fx: AmbientFxSettings;
}

export const FX_MOOD_PRESETS: FxMoodPreset[] = [
  {
    id: 'rainforest-breeze',
    label: 'Rainforest Breeze',
    hint: 'Leaves, warm rays & soaring birds',
    fx: createDefaultFx('leaves'),
  },
  {
    id: 'alpine-aurora-snow',
    label: 'Alpine Aurora Snow',
    hint: 'Gentle snowdrift, crisp lake glints',
    fx: {
      windBase: 0.48,
      windGustStrength: 0.8,
      clouds: { enabled: true, density: 48, speed: 0.7, stagePeak: 0.3 },
      birds: { enabled: true, density: 28, speed: 0.8, stagePeak: 0.25 },
      falling: { enabled: true, density: 58, speed: 0.7, stagePeak: 0.85, kind: 'snow' },
      glints: { enabled: true, density: 74, speed: 0.9, stagePeak: 0.5 },
      godRays: { enabled: true, density: 64, speed: 0.8, stagePeak: 0.65 },
      cursorParallax: { enabled: true, strength: 0.9 },
    },
  },
  {
    id: 'sakura-petal-drift',
    label: 'Sakura Petals',
    hint: 'Floating spring petals & soft wind',
    fx: {
      windBase: 0.58,
      windGustStrength: 1.1,
      clouds: { enabled: true, density: 52, speed: 0.8, stagePeak: 0.4 },
      birds: { enabled: true, density: 35, speed: 0.9, stagePeak: 0.4 },
      falling: { enabled: true, density: 72, speed: 0.9, stagePeak: 0.6, kind: 'petals' },
      glints: { enabled: true, density: 60, speed: 1.0, stagePeak: 0.5 },
      godRays: { enabled: true, density: 68, speed: 0.9, stagePeak: 0.7 },
      cursorParallax: { enabled: true, strength: 1.0 },
    },
  },
  {
    id: 'neon-embers',
    label: 'Neon Embers',
    hint: 'Warm glowing motes, zero birds',
    fx: {
      windBase: 0.75,
      windGustStrength: 1.3,
      clouds: { enabled: false, density: 25, speed: 0.6, stagePeak: 0.3 },
      birds: { enabled: false, density: 0, speed: 1.0, stagePeak: 0.4 },
      falling: { enabled: true, density: 68, speed: 1.1, stagePeak: 0.75, kind: 'embers' },
      glints: { enabled: true, density: 82, speed: 1.2, stagePeak: 0.7 },
      godRays: { enabled: true, density: 55, speed: 1.0, stagePeak: 0.8 },
      cursorParallax: { enabled: true, strength: 1.2 },
    },
  },
  {
    id: 'minimal-zen',
    label: 'Minimal Zen',
    hint: 'Ultra-calm water & grass only',
    fx: {
      windBase: 0.38,
      windGustStrength: 0.5,
      clouds: { enabled: true, density: 30, speed: 0.5, stagePeak: 0.4 },
      birds: { enabled: false, density: 0, speed: 0.8, stagePeak: 0.4 },
      falling: { enabled: false, density: 0, speed: 0.8, stagePeak: 0.6, kind: 'leaves' },
      glints: { enabled: true, density: 42, speed: 0.7, stagePeak: 0.5 },
      godRays: { enabled: true, density: 38, speed: 0.7, stagePeak: 0.65 },
      cursorParallax: { enabled: true, strength: 0.7 },
    },
  },
];

export function createLivingProjectFromPreset(presetId = 'tropical-rainforest-lake'): LivingProject {
  if (presetId === 'celestial-sunken-observatory') {
    const base = createShowcaseMasterpieceProject();
    const now = Date.now();
    return {
      ...base,
      id: `hf-v3-celestial-sunken-observatory-${now}`,
      createdAt: now,
      updatedAt: now,
    };
  }
  const preset =
    CURATED_CATALOG.find((item) => item.id === presetId) ?? CURATED_CATALOG[0];
  const now = Date.now();
  const isCanonical = Boolean(preset.hasReferenceMedia);
  const progressionMode: ProgressionMode = preset.progressionMode ?? 'lighting-only';
  const isVfxGenre = progressionMode !== 'lighting-only';
  const fxPreset =
    preset.id === 'nordic-fjord-sanctuary'
      ? FX_MOOD_PRESETS[1].fx
      : createDefaultFx(preset.fallingKind, isVfxGenre);

  const stages = preset.stages.map((st) => ({ ...st }));
  const set16 = createDefaultAspectSet('16:9', stages);
  const set9 = createDefaultAspectSet(
    '9:16',
    preset.mobileStages
      ? preset.mobileStages.map((st) => ({ ...st }))
      : stages.map((st) => ({
          ...st,
          imageSrc: undefined,
          imageBytes: undefined,
          imageWidth: undefined,
          imageHeight: undefined,
          drift: undefined,
        }))
  );

  if (isVfxGenre) {
    // Starter right-anchored half-body humanoid silhouette for 16:9 and bottom-center silhouette for 9:16
    set16.occlusionPolygon = [
      [0.64, 1.0],
      [0.67, 0.72],
      [0.72, 0.56],
      [0.74, 0.34],
      [0.80, 0.25],
      [0.87, 0.27],
      [0.91, 0.42],
      [0.96, 0.62],
      [1.0, 1.0],
    ];
    set9.occlusionPolygon = [
      [0.24, 1.0],
      [0.28, 0.78],
      [0.37, 0.64],
      [0.42, 0.49],
      [0.50, 0.44],
      [0.58, 0.49],
      [0.64, 0.64],
      [0.73, 0.78],
      [0.78, 1.0],
    ];
  }

  const defaultSprites =
    isVfxGenre && isCanonical ? generateProceduralRockSprites() : [];

  return {
    id: `hf-v2-${preset.id}-${now}`,
    title: preset.title,
    slug: sanitizeSlug(preset.title),
    presetId: preset.id,
    progressionMode,
    activeAspectSet: '16:9',
    aspectSets: {
      '16:9': set16,
      '9:16': set9,
    },
    outpaintReferenceSrc: null,
    tactile: createDefaultTactileSettings(isVfxGenre),
    conceptSummary: preset.conceptSummary,
    niche: preset.niche,
    placement: preset.placement,
    aspectRatio: preset.aspectRatio,
    keyframeTier: preset.keyframeTier,
    scrollRunwayVh: preset.scrollRunwayVh,
    lerpFactor: 0.13,
    safeZoneRule: preset.safeZoneRule,
    compositionLockNotes: preset.compositionLockNotes,
    stages,
    kf1Gate: isCanonical
      ? { zeroStrayText: true, cleanCopyPocket: true, zeroFrozenParticles: true }
      : { zeroStrayText: false, cleanCopyPocket: false, zeroFrozenParticles: false },
    mask: {
      maskDataUrl:
        isCanonical && !isVfxGenre
          ? (preset.referenceMaskSrc ?? REFERENCE_ASSETS.mask)
          : null,
      waterMoatPx: 6,
      featherPx: 3,
      waterIntensity: isVfxGenre ? 0 : 1.0,
      grassIntensity: isVfxGenre ? 0 : 1.0,
      canopyIntensity: isVfxGenre ? 0 : 1.0,
      grassRootTaper: 0.24,
      moatVerified: isCanonical || isVfxGenre,
    },
    fx: {
      ...fxPreset,
      clouds: { ...fxPreset.clouds },
      birds: { ...fxPreset.birds },
      falling: { ...fxPreset.falling },
      glints: { ...fxPreset.glints },
      godRays: { ...fxPreset.godRays },
      cursorParallax: { ...fxPreset.cursorParallax },
      spriteEmitter: fxPreset.spriteEmitter
        ? {
            ...fxPreset.spriteEmitter,
            sprites:
              fxPreset.spriteEmitter.sprites.length > 0
                ? [...fxPreset.spriteEmitter.sprites]
                : defaultSprites,
          }
        : {
            ...createDefaultSpriteEmitter(isVfxGenre),
            sprites: defaultSprites,
          },
      energyPack: fxPreset.energyPack
        ? {
            ...fxPreset.energyPack,
            dielectricBolts: { ...fxPreset.energyPack.dielectricBolts },
            crawlingArcs: { ...fxPreset.energyPack.crawlingArcs },
            thermalSparks: { ...fxPreset.energyPack.thermalSparks },
            anamorphicFlare: { ...fxPreset.energyPack.anamorphicFlare },
            diamondStarFlares: { ...fxPreset.energyPack.diamondStarFlares },
            volumetricNebula: { ...fxPreset.energyPack.volumetricNebula },
            orbitalTracers: { ...fxPreset.energyPack.orbitalTracers },
          }
        : createDefaultEnergyVfxPack(isVfxGenre),
    },
    showIndicatorDefault: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function createCustomLivingProject(params: {
  title: string;
  conceptSummary: string;
  niche: string;
  placement: PlacementMode;
  aspectRatio: AspectRatioMode;
  keyframeTier: KeyframeTier;
  progressionMode?: ProgressionMode;
}): LivingProject {
  const now = Date.now();
  const count = params.keyframeTier;
  const progressionMode: ProgressionMode = params.progressionMode ?? 'lighting-only';
  const isVfxGenre = progressionMode !== 'lighting-only';
  const labels =
    isVfxGenre && count === 4
      ? ['Dormant', 'Core Ring', 'Hexagram', 'Full Portal']
      : DEFAULT_TIER_LABELS[count];
  const stages: KeyframeStage[] = labels.map((label, idx) => ({
    stageId: sanitizeSlug(label) || `stage-${idx + 1}`,
    label,
    scrollPercent: Math.round((idx / (count - 1)) * 100),
    lightingMood: isVfxGenre
      ? idx === 0
        ? `Dormant locked base plate for ${params.title} with zero active rings`
        : `Layer ${idx} progressive pure-geometry activation (${label}) for ${params.title}`
      : `${label} atmosphere for ${params.title}`,
    skyPalette: isVfxGenre
      ? idx === 0
        ? '#050811 → #0D1B2E'
        : '#081830 → #38E8FF + #FF9A3C'
      : idx < count / 2
        ? '#2B9AD8 → #D6F0FF'
        : '#2D7FB8 → #FFC77D',
    focalAnchor: isVfxGenre
      ? 'Locked foreground subject & central pure-geometry emitter portal'
      : 'Locked horizon & open upper-center sky copy pocket',
    fxIntensityCurve: Number((0.15 + (idx / (count - 1)) * 0.85).toFixed(2)),
  }));

  const set16 = createDefaultAspectSet('16:9', stages);
  const set9 = createDefaultAspectSet(
    '9:16',
    stages.map((st) => ({ ...st }))
  );

  return {
    id: `hf-v2-custom-${now}`,
    title: params.title.trim() || 'Untitled Living Hyperframe',
    slug: sanitizeSlug(params.title || 'untitled-hyperframe'),
    progressionMode,
    activeAspectSet: params.aspectRatio === '9:16' ? '9:16' : '16:9',
    aspectSets: {
      '16:9': set16,
      '9:16': set9,
    },
    outpaintReferenceSrc: null,
    tactile: createDefaultTactileSettings(isVfxGenre),
    conceptSummary: params.conceptSummary.trim() || 'Locked-camera scroll-reactive website backdrop.',
    niche: params.niche.trim() || 'Editorial website hero',
    placement: params.placement,
    aspectRatio: params.aspectRatio,
    keyframeTier: params.keyframeTier,
    scrollRunwayVh: 400,
    lerpFactor: 0.13,
    safeZoneRule: isVfxGenre
      ? 'Clean dark negative space in the upper-left / upper-center for headline legibility while the foreground subject anchors the right edge (16:9) or lower-center (9:16).'
      : 'Upper-center 50% open sky / clean negative space for crisp website headline contrast.',
    compositionLockNotes: isVfxGenre
      ? '100% locked tripod framing on the foreground subject and background geometry. Strictly text-free pure sacred geometry across all progressive layers.'
      : '100% locked tripod framing, identical horizon line, symmetrical edge framing, and static architectural/terrain silhouettes across all stages.',
    stages,
    kf1Gate: {
      zeroStrayText: false,
      cleanCopyPocket: false,
      zeroFrozenParticles: false,
    },
    mask: {
      maskDataUrl: null,
      waterMoatPx: 6,
      featherPx: 3,
      waterIntensity: isVfxGenre ? 0 : 1.0,
      grassIntensity: isVfxGenre ? 0 : 1.0,
      canopyIntensity: isVfxGenre ? 0 : 1.0,
      grassRootTaper: 0.24,
      moatVerified: isVfxGenre,
    },
    fx: createDefaultFx(isVfxGenre ? 'embers' : 'leaves', isVfxGenre),
    showIndicatorDefault: false,
    createdAt: now,
    updatedAt: now,
  };
}

export const SHOWCASE_MASTERPIECE_ID = 'hf-v3-showcase-celestial-observatory';

/**
 * Full-Featured All-Capabilities Showcase Job ("Celestial Sunken Observatory"):
 * Combines native 16:9 + 9:16 pixel-locked plates, 3-channel RGB Motion Mask (water/ferns/blossoms),
 * 2.5D Foreground Guardian Occlusion Polygons, Spatial Emitter + Strike Nodes, custom transparent
 * crystal & basalt meteor sprites, hybrid Nature + 7-layer Energy VFX, and all 3 tactile runtime modules.
 */
export function createShowcaseMasterpieceProject(): LivingProject {
  const now = Date.now();
  const desktopStages: KeyframeStage[] = [
    {
      stageId: 'dormant',
      label: 'Dormant',
      scrollPercent: 0,
      lightingMood:
        'Deep twilight over the sunken Angkor obsidian temple lake framed by pink cherry blossom overhangs, shoreline ferns, and the locked armored guardian on the right with zero active portal rings.',
      skyPalette: '#0B1628 → #263E5C · Twilight obsidian temple mirror',
      focalAnchor: 'Locked temple spire silhouette, mirror lake & guardian',
      fxIntensityCurve: 0.22,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf1,
      imageBytes: 224106,
      imageWidth: 1376,
      imageHeight: 768,
      drift: {
        mae: 0,
        edgeCorrelation: 1,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'core-ring',
      label: 'Core Ring',
      scrollPercent: 33,
      lightingMood:
        'Layer 1 ignites behind the central spire: a razor-sharp electric-cyan concentric astrolabe ring casting luminous turquoise reflections across the still mirror lake.',
      skyPalette: '#0B1E36 → #2CE8FF · Cyan astrolabe core ignition',
      focalAnchor: 'Layer 1 luminous cyan core ring & mirror lake reflection',
      fxIntensityCurve: 0.52,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf2,
      imageBytes: 251586,
      imageWidth: 1376,
      imageHeight: 768,
      drift: {
        mae: 4.18,
        edgeCorrelation: 0.968,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'hexagram',
      label: 'Hexagram',
      scrollPercent: 67,
      lightingMood:
        'Layer 2 expands around Layer 1: an interlocking golden-amber and electric-cyan sacred hexagram lattice warming the temple stones, cherry blossoms, and guardian shoulder armor.',
      skyPalette: '#0D1E3B → #38E8FF + #FFB347 · Sacred hexagram bloom',
      focalAnchor: 'Layer 2 golden-cyan sacred hexagram & warm stone rim bounce',
      fxIntensityCurve: 0.82,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf3,
      imageBytes: 335736,
      imageWidth: 1376,
      imageHeight: 768,
      drift: {
        mae: 7.45,
        edgeCorrelation: 0.944,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'eclipse-apex',
      label: 'Eclipse Apex',
      scrollPercent: 100,
      lightingMood:
        'Layer 3 completes the full celestial portal: outer golden-cyan harmonic containment ring, radiant aurora light shafts fanning behind the central spire, and luminous lake reflection.',
      skyPalette: '#0A1C3A → #62F4FF + #FFC062 · Full eclipse corona',
      focalAnchor: 'Full 3-layer celestial portal & aurora corona behind guardian',
      fxIntensityCurve: 1.0,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf4,
      imageBytes: 341492,
      imageWidth: 1376,
      imageHeight: 768,
      drift: {
        mae: 10.62,
        edgeCorrelation: 0.919,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
  ];

  const mobileStages: KeyframeStage[] = [
    {
      stageId: 'dormant',
      label: 'Dormant',
      scrollPercent: 0,
      lightingMood:
        'Deep starlit twilight framed by symmetrical ruined temple arches, hanging vines, turquoise lake, and the hooded armored guardian anchored bottom-center (9:16 mobile).',
      skyPalette: '#081224 → #1F3957 · Dormant starry sanctuary',
      focalAnchor: 'Locked bottom-center hooded guardian & upper starry arch',
      fxIntensityCurve: 0.22,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf1,
      imageBytes: 186264,
      imageWidth: 720,
      imageHeight: 1280,
      drift: {
        mae: 0,
        edgeCorrelation: 1,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'core-ring',
      label: 'Core Ring',
      scrollPercent: 33,
      lightingMood:
        'Layer 1 ignites in the starry upper arch: glowing electric-cyan concentric astrolabe ring reflected in the mirror lake behind the locked guardian (9:16).',
      skyPalette: '#0B1E36 → #2CE8FF · Cyan astrolabe core',
      focalAnchor: 'Layer 1 cyan concentric ring & water reflection',
      fxIntensityCurve: 0.52,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf2,
      imageBytes: 191834,
      imageWidth: 720,
      imageHeight: 1280,
      drift: {
        mae: 4.35,
        edgeCorrelation: 0.964,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'hexagram',
      label: 'Hexagram',
      scrollPercent: 67,
      lightingMood:
        'Layer 2 expands with interlocking golden-cyan sacred hexagram geometry and amber-cyan rim lighting along the guardian hood and mossy walls (9:16).',
      skyPalette: '#0D1E3B → #38E8FF + #FFB347 · Sacred hexagram bloom',
      focalAnchor: 'Layer 2 golden-cyan sacred hexagram',
      fxIntensityCurve: 0.82,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf3,
      imageBytes: 235490,
      imageWidth: 720,
      imageHeight: 1280,
      drift: {
        mae: 7.82,
        edgeCorrelation: 0.938,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
    {
      stageId: 'eclipse-apex',
      label: 'Eclipse Apex',
      scrollPercent: 100,
      lightingMood:
        'Layer 3 completes the outer golden-cyan harmonic containment ring with radiant eclipse aurora beams reflected across the calm sanctuary pool behind the guardian (9:16).',
      skyPalette: '#0A1C3A → #62F4FF + #FFC062 · Full eclipse corona',
      focalAnchor: 'Full 3-layer eclipse portal & aurora shafts',
      fxIntensityCurve: 1.0,
      imageSrc: ASTRAL_SHOWCASE_ASSETS.mobile.kf4,
      imageBytes: 253070,
      imageWidth: 720,
      imageHeight: 1280,
      drift: {
        mae: 10.94,
        edgeCorrelation: 0.916,
        status: 'locked',
        auditedAt: now,
        source: 'verified-baseline',
      },
    },
  ];

  const set16: AspectKeyframeSet = {
    aspect: '16:9',
    stages: desktopStages,
    emitter: {
      x: 0.495,
      y: 0.295,
      radiiByStage: [0.06, 0.145, 0.225, 0.305],
    },
    occlusionPolygon: [
      [0.81, 1.0],
      [0.825, 0.78],
      [0.80, 0.63],
      [0.815, 0.45],
      [0.835, 0.35],
      [0.86, 0.25],
      [0.90, 0.26],
      [0.925, 0.36],
      [0.955, 0.48],
      [0.965, 0.72],
      [0.955, 1.0],
    ],
    occlusionFeatherPx: 2.5,
    occlusionBrushDataUrl: null,
    strikeNodes: [
      { x: 0.19, y: 0.48 },
      { x: 0.14, y: 0.24 },
      { x: 0.495, y: 0.39 },
      { x: 0.74, y: 0.50 },
    ],
    objectPositionX: 0.5,
  };

  const set9: AspectKeyframeSet = {
    aspect: '9:16',
    stages: mobileStages,
    emitter: {
      x: 0.5,
      y: 0.35,
      radiiByStage: [0.08, 0.19, 0.29, 0.38],
    },
    occlusionPolygon: [
      [0.39, 1.0],
      [0.40, 0.84],
      [0.38, 0.73],
      [0.42, 0.66],
      [0.46, 0.61],
      [0.50, 0.60],
      [0.54, 0.61],
      [0.59, 0.66],
      [0.63, 0.74],
      [0.60, 0.85],
      [0.59, 1.0],
    ],
    occlusionFeatherPx: 2.5,
    occlusionBrushDataUrl: null,
    strikeNodes: [
      { x: 0.13, y: 0.28 },
      { x: 0.86, y: 0.32 },
      { x: 0.18, y: 0.52 },
      { x: 0.81, y: 0.50 },
    ],
    objectPositionX: 0.5,
  };

  const customSprites = [
    {
      id: 'astral-crystal-meteor',
      name: 'Astral Crystal Meteor',
      dataUrl: ASTRAL_SHOWCASE_ASSETS.sprites.crystal,
      width: 256,
      height: 256,
    },
    {
      id: 'astral-basalt-meteor',
      name: 'Volcanic Basalt Meteor',
      dataUrl: ASTRAL_SHOWCASE_ASSETS.sprites.basalt,
      width: 256,
      height: 256,
    },
  ];

  return {
    id: SHOWCASE_MASTERPIECE_ID,
    title: 'Celestial Sunken Observatory',
    slug: 'celestial-sunken-observatory',
    presetId: 'celestial-sunken-observatory',
    progressionMode: 'additive-layers',
    activeAspectSet: '16:9',
    aspectSets: {
      '16:9': set16,
      '9:16': set9,
    },
    outpaintReferenceSrc: ASTRAL_SHOWCASE_ASSETS.desktop.kf1,
    tactile: {
      gravityChargeVortex: true,
      beforeAfterWipe: true,
      webAudioSynth: true,
    },
    conceptSummary:
      'All-features v3.0 showcase job combining native 16:9 + 9:16 pixel-locked progressive astrolabe portal art, a 3-channel RGB motion mask (lake water shimmer, root-locked shoreline ferns, pink cherry blossom canopy breeze), 2.5D foreground guardian occlusion, shattering crystal & volcanic meteor sprites, all 7 plasma/optical VFX layers, hold-to-charge gravity vortex, draggable before/after wipe, and Web Audio synth.',
    niche: 'Flagship interactive IP showcase, luxury game launch & spatial web studio',
    placement: 'top-hero',
    aspectRatio: 'responsive',
    keyframeTier: 4,
    scrollRunwayVh: 420,
    lerpFactor: 0.13,
    safeZoneRule:
      'Symmetrical twilight sky pocket above the central Angkor spire (16:9) and starry archway (9:16) with high-contrast copy legibility while the armored guardian anchors the foreground.',
    compositionLockNotes:
      '100% locked tripod framing across both native 16:9 and 9:16 chains. Strictly text-free concentric sacred geometry expands behind the central spire & occluded guardian with mirrored lake reflections.',
    stages: desktopStages,
    kf1Gate: {
      zeroStrayText: true,
      cleanCopyPocket: true,
      zeroFrozenParticles: true,
    },
    mask: {
      maskDataUrl: ASTRAL_SHOWCASE_ASSETS.mask,
      waterMoatPx: 6,
      featherPx: 3,
      waterIntensity: 0.92,
      grassIntensity: 0.85,
      canopyIntensity: 0.9,
      grassRootTaper: 0.24,
      moatVerified: true,
    },
    fx: {
      windBase: 0.62,
      windGustStrength: 0.95,
      clouds: { enabled: true, density: 42, speed: 0.75, stagePeak: 0.45 },
      birds: { enabled: false, density: 0, speed: 0.9, stagePeak: 0.4 },
      falling: {
        enabled: true,
        density: 54,
        speed: 0.85,
        stagePeak: 0.72,
        kind: 'petals',
      },
      glints: { enabled: true, density: 72, speed: 0.95, stagePeak: 0.68 },
      godRays: { enabled: true, density: 64, speed: 0.9, stagePeak: 0.88 },
      cursorParallax: { enabled: true, strength: 1.0 },
      spriteEmitter: {
        enabled: true,
        sprites: customSprites,
        count: 11,
        driftSpeed: 0.92,
        gravityPull: 1.05,
        rimWarming: true,
        shatterOnPerimeter: true,
        fragmentCount: 8,
        dustPlumes: true,
        impactRipples: true,
        rimColorHex: '#38e8ff',
      },
      energyPack: {
        enabled: true,
        primaryColor: '#38e8ff',
        secondaryColor: '#ffb347',
        dielectricBolts: { enabled: true, intensity: 0.78 },
        crawlingArcs: { enabled: true, intensity: 0.76 },
        thermalSparks: { enabled: true, intensity: 0.84, forking: true },
        anamorphicFlare: { enabled: true, intensity: 0.66 },
        diamondStarFlares: { enabled: true, intensity: 0.74 },
        volumetricNebula: { enabled: true, intensity: 0.56 },
        orbitalTracers: { enabled: true, intensity: 0.76 },
      },
    },
    showIndicatorDefault: false,
    createdAt: now,
    updatedAt: now,
  };
}
