import type {
  AspectRatioMode,
  DriftMetrics,
  KeyframeStage,
  KeyframeTier,
  LivingProject,
  NativeAspectKey,
  PlacementMode,
  ProgressionMode,
  ScoutedIdea,
} from '../types/livingHyperframe';
import { sanitizeSlug } from './hyperframeMath';

export interface HygieneFinding {
  phrase: string;
  category: 'camera-drift' | 'frozen-particles' | 'text-overlay';
  reason: string;
}

const HYGIENE_RULES: {
  pattern: RegExp;
  category: HygieneFinding['category'];
  reason: string;
}[] = [
  {
    pattern: /\b(zoom\s+in|zoom\s+out|dolly\s+in|push\s+in|pull\s+back|pan\s+left|pan\s+right|tilt\s+up|tilt\s+down|different\s+angle|new\s+camera\s+angle|aerial\s+view\s+change|close[- ]up\s+shot|camera\s+moves?)\b/gi,
    category: 'camera-drift',
    reason: 'Breaks locked-camera registration and triggers crossfade ghosting.',
  },
  {
    pattern: /\b(birds?\s+flying(\s+in\s+the\s+sky)?|flock\s+of\s+birds|flying\s+birds|falling\s+leaves|floating\s+loose\s+leaves|drifting\s+petals|snowflakes?\s+falling|floating\s+embers)\b/gi,
    category: 'frozen-particles',
    reason: 'Causes frozen double-ghosted particles; Step 6 animates wildlife & particles live at 60 FPS.',
  },
  {
    pattern: /\b(add\s+text|with\s+title\s+text|headline\s+text|typography\s+overlay|brand\s+logo|watermark)\b/gi,
    category: 'text-overlay',
    reason: 'Bakes uneditable text into art instead of keeping #hero-slot wordless.',
  },
];

export function auditPromptHygiene(prompt: string): HygieneFinding[] {
  const findings: HygieneFinding[] = [];
  const seen = new Set<string>();

  for (const rule of HYGIENE_RULES) {
    rule.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = rule.pattern.exec(prompt)) !== null) {
      const matched = match[0];
      // Ignore negated constraints like "zero birds in the sky" or "no falling leaves"
      const prefix = prompt.slice(Math.max(0, match.index - 16), match.index).toLowerCase();
      if (/\b(zero|no|without|never|avoid|remove)\s+$/.test(prefix)) {
        continue;
      }
      const key = `${rule.category}:${matched.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        findings.push({
          phrase: matched,
          category: rule.category,
          reason: rule.reason,
        });
      }
    }
  }
  return findings;
}

export function stripUnsafePromptPhrases(prompt: string): string {
  let cleaned = prompt;
  for (const rule of HYGIENE_RULES) {
    cleaned = cleaned.replace(rule.pattern, (match, _g1, offset) => {
      const prefix = cleaned.slice(Math.max(0, Number(offset) - 16), Number(offset)).toLowerCase();
      if (/\b(zero|no|without|never|avoid|remove)\s+$/.test(prefix)) {
        return match;
      }
      return '';
    });
  }
  return cleaned
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .trim();
}

export function getProjectProgressionMode(project: LivingProject): ProgressionMode {
  return project.progressionMode ?? 'lighting-only';
}

export function compileMasterAnchorPrompt(
  project: LivingProject,
  targetAspect?: NativeAspectKey
): string {
  const kf1 = project.stages[0];
  if (!kf1) return '';

  const mode = getProjectProgressionMode(project);
  const resolvedAspect: NativeAspectKey =
    targetAspect ??
    (project.aspectRatio === '9:16'
      ? '9:16'
      : project.aspectRatio === '16:9'
        ? '16:9'
        : project.activeAspectSet ?? '16:9');

  const aspectCustom = project.aspectSets?.[resolvedAspect]?.stages?.[0]?.customPrompt;
  const effectiveCustom =
    aspectCustom && aspectCustom.trim().length > 0
      ? aspectCustom.trim()
      : resolvedAspect === '16:9' || !project.aspectSets
        ? kf1.customPrompt?.trim() || ''
        : '';
  if (effectiveCustom.length > 0) {
    return effectiveCustom;
  }

  const aspectLabel =
    resolvedAspect === '9:16'
      ? 'vertical 9:16 portrait composition'
      : project.aspectRatio === 'responsive' && !targetAspect
        ? 'wide 16:9 composition with centered safe focal framing for 9:16 crop'
        : 'wide-angle 16:9';

  if (mode === 'subject-outpaint') {
    const framingNote =
      resolvedAspect === '16:9'
        ? 'Outpaint smoothly leftward/outward to native 16:9 (1376x768) while keeping the foreground subject anchored cleanly on the edge with identical face, glasses, posture, lighting angle, and edge crop.'
        : 'Outpaint smoothly upward/downward to native 9:16 vertical framing while keeping the foreground subject identical in angle, expression, clothing, and sharpness.';
    return [
      `Attach the uploaded subject angle reference image. Native ${aspectLabel} hero plate for "${project.title}".`,
      framingNote,
      project.conceptSummary,
      `Stage 1 (${kf1.label} · ${kf1.scrollPercent}%): ${kf1.lightingMood}.`,
      `Color palette: ${kf1.skyPalette}. Focal anchor: ${kf1.focalAnchor}.`,
      `Safe-zone rule: ${project.safeZoneRule}`,
      `Geometry lock: ${project.compositionLockNotes}`,
      `Strictly text-free pure geometry — zero written rune alphabets, zero letters, zero digits, zero watermarks, zero logos, and zero frozen mid-air debris or loose particles (animated live at 60 FPS).`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  if (mode === 'additive-layers') {
    return [
      `Native ${aspectLabel} cinematic VFX artwork for "${project.title}".`,
      project.conceptSummary,
      `Stage 1 Base Plate (${kf1.label} · ${kf1.scrollPercent}%): ${kf1.lightingMood}.`,
      `Color & atmosphere palette: ${kf1.skyPalette}.`,
      `Focal composition anchor: ${kf1.focalAnchor}.`,
      `Safe-zone rule: ${project.safeZoneRule}`,
      `Geometry lock: ${project.compositionLockNotes}`,
      `Foreground character or product subjects are allowed and must stay 100% locked in pose, silhouette, and scale across all stages. Strictly text-free pure sacred geometry — zero written rune alphabets, zero letters, zero numbers, zero watermarks, zero logos, and zero frozen mid-air particles or flying debris (shattering sprites and plasma VFX are simulated live at 60 FPS).`,
    ]
      .filter(Boolean)
      .join(' ');
  }

  return [
    `Wide ${aspectLabel} editorial environment artwork for "${project.title}".`,
    project.conceptSummary,
    `Stage 1 (${kf1.label} · ${kf1.scrollPercent}%): ${kf1.lightingMood}.`,
    `Sky & color palette: ${kf1.skyPalette}.`,
    `Focal composition anchor: ${kf1.focalAnchor}.`,
    `Safe-zone rule: ${project.safeZoneRule}`,
    `Geometry lock: ${project.compositionLockNotes}`,
    `Strictly text-free, zero watermarks, zero logos, zero people or boats, zero birds in the sky, and zero floating loose leaves or frozen mid-air particles.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function compileLockedCameraPrompt(
  project: LivingProject,
  stageIndex: number,
  targetAspect?: NativeAspectKey
): string {
  const stage = project.stages[stageIndex];
  if (!stage) return '';
  if (stageIndex === 0) {
    return compileMasterAnchorPrompt(project, targetAspect);
  }
  const resolvedAspect: NativeAspectKey =
    targetAspect ??
    (project.aspectRatio === '9:16'
      ? '9:16'
      : project.aspectRatio === '16:9'
        ? '16:9'
        : project.activeAspectSet ?? '16:9');
  const aspectCustom =
    project.aspectSets?.[resolvedAspect]?.stages?.[stageIndex]?.customPrompt;
  const effectiveCustom =
    aspectCustom && aspectCustom.trim().length > 0
      ? aspectCustom.trim()
      : resolvedAspect === '16:9' || !project.aspectSets
        ? stage.customPrompt?.trim() || ''
        : '';
  if (effectiveCustom.length > 0) {
    return effectiveCustom;
  }

  const mode = getProjectProgressionMode(project);

  if (mode === 'additive-layers' || mode === 'subject-outpaint') {
    const prevStage = project.stages[stageIndex - 1];
    const prevRefLabel = `KF${stageIndex} (${prevStage?.label || `Stage ${stageIndex}`})`;
    return [
      `Attach ${prevRefLabel} as the direct sequential reference image.`,
      `Keep the exact camera angle, framing, foreground subject pose/face/edges, background silhouette, and EVERY geometric layer already illuminated in ${prevRefLabel} 100% locked and pixel-aligned (MAE < 10/255).`,
      `Progressively ADD ONLY Layer ${stageIndex} for Stage ${stageIndex + 1} — "${stage.label}" (${stage.scrollPercent}% scroll): ${stage.lightingMood}.`,
      `Target emission & bounce palette: ${stage.skyPalette}. Emphasize ${stage.focalAnchor}.`,
      `Enforce Pure Sacred Geometry Rule: strictly text-free pure geometric shapes, concentric rings, and harmonic lines — zero written rune alphabets, zero letters, zero digits, zero watermarks, and zero frozen mid-air flying sparks or rocks.`,
    ].join(' ');
  }

  return [
    `Attach KF1 (${project.stages[0]?.label || 'Stage 1'}) as the reference image.`,
    `Keep the exact camera angle, framing, horizon, silhouettes, shoreline, and foreground geometry 100% locked and unchanged from KF1.`,
    `Change ONLY the lighting, sky atmosphere, and reflections to match Stage ${stageIndex + 1} — "${stage.label}" (${stage.scrollPercent}% scroll): ${stage.lightingMood}.`,
    `Target sky palette: ${stage.skyPalette}. Emphasize ${stage.focalAnchor}.`,
    `Keep strictly text-free with zero watermarks, zero frozen birds, and zero floating loose leaves.`,
  ].join(' ');
}

export function compileAllPromptsMarkdown(
  project: LivingProject,
  targetAspect?: NativeAspectKey
): string {
  const mode = getProjectProgressionMode(project);
  const chainLabel =
    mode === 'lighting-only'
      ? 'KF1 Anchor Lock'
      : 'Sequential KF(n-1) → KF(n) Progressive Additive Chain';

  const lines: string[] = [
    `# ${project.title} — ${chainLabel} Prompt Pack`,
    ``,
    `- **Progression Mode:** ${mode}`,
    `- **Placement:** ${project.placement}`,
    `- **Target Aspect:** ${targetAspect || project.aspectRatio}`,
    `- **Stages:** ${project.stages.length} (${project.stages.map((s) => `${s.label} ${s.scrollPercent}%`).join(' → ')})`,
    `- **Safe-Zone Rule:** ${project.safeZoneRule}`,
    `- **Composition Lock:** ${project.compositionLockNotes}`,
    ``,
    `---`,
    ``,
  ];

  project.stages.forEach((stage, idx) => {
    const heading =
      idx === 0
        ? mode === 'subject-outpaint'
          ? `## Stage A — KF1 Reference-Anchored Subject Outpaint: ${stage.label} (${stage.scrollPercent}%)`
          : `## Stage A — KF1 Master Anchor: ${stage.label} (${stage.scrollPercent}%)`
        : mode === 'lighting-only'
          ? `## Stage B — KF${idx + 1} Locked-Camera Chain: ${stage.label} (${stage.scrollPercent}%)`
          : `## Stage B — KF${idx + 1} Sequential Additive Layer (Attach KF${idx}): ${stage.label} (${stage.scrollPercent}%)`;
    lines.push(heading);
    lines.push('');
    lines.push(compileLockedCameraPrompt(project, idx, targetAspect));
    lines.push('');
  });

  return lines.join('\n');
}

export function buildRerollPrompt(
  project: LivingProject,
  stageIndex: number,
  drift?: DriftMetrics
): string {
  const stage = project.stages[stageIndex];
  if (!stage) return '';
  const mode = getProjectProgressionMode(project);
  const base = compileLockedCameraPrompt(project, stageIndex);
  const driftNote = drift
    ? `Previous render drifted (Static MAE ${drift.mae.toFixed(2)}/255, Edge Lock ${drift.edgeCorrelation.toFixed(3)}).`
    : 'Previous render showed geometry drift.';
  const anchorRef =
    mode === 'lighting-only' || stageIndex <= 1 ? 'KF1' : `KF${stageIndex}`;
  const lockDirective =
    mode === 'lighting-only'
      ? `Do NOT shift the horizon, tree silhouettes, shoreline curves, or foreground grass positions by even 1%. Re-render ONLY lighting and atmospheric color changes.`
      : `Do NOT shift the foreground subject silhouette, facial features, edge crop, or existing geometric rings by even 1%. Add ONLY this stage's pure geometric layer with zero text or letters.`;
  return `RE-ROLL CORRECTION — ${driftNote} Use ${anchorRef} as a pixel-strict structural anchor. ${lockDirective}\n\n${base}`;
}

export function compileSubjectReferencePrompt(
  project: LivingProject,
  subjectHint?: string,
  targetAspect: NativeAspectKey = '16:9'
): string {
  const aspectText =
    targetAspect === '9:16'
      ? 'vertical 9:16 portrait composition'
      : 'cinematic wide 16:9 composition';
  const focus =
    subjectHint?.trim() ||
    project.conceptSummary ||
    `Hero subject and atmospheric environment for "${project.title}"`;
  return [
    `Create a crisp, high-resolution ${aspectText} concept & master subject reference plate for "${project.title}".`,
    focus,
    `Safe-zone rule: ${project.safeZoneRule}`,
    `Framing & lock guidance: ${project.compositionLockNotes}`,
    `Photorealistic cinematic lighting, razor-sharp silhouette edges for clean foreground masking, zero text, zero letters, zero logos, zero watermarks, and zero frozen mid-air particles.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function compileSpriteCutoutPrompt(
  spriteSubject: string,
  variantIndex: number,
  backdrop: 'pure-black' | 'pure-white' = 'pure-black',
  projectTitle?: string
): string {
  const subject = spriteSubject.trim() || 'jagged volcanic obsidian space rock asteroid fragment';
  const bgSpec =
    backdrop === 'pure-black'
      ? 'isolated centered on a 100% solid pure pitch-black (#000000) studio backdrop with zero cast shadows, zero haze, and crisp silhouette edges for clean alpha cutout'
      : 'isolated centered on a 100% solid pure white (#FFFFFF) studio backdrop with zero cast shadows, zero floor plane, and crisp silhouette edges for clean alpha cutout';
  const angles = [
    'three-quarter front angle with rugged facets and subtle micro-cracks',
    'tilted diagonal silhouette with sharp fractured ridge and weathered surface',
    'compact irregular angular chunk viewed slightly from below with strong rim detail',
    'elongated jagged shard silhouette rotated 35 degrees with crystalline striations',
  ];
  const angleNote = angles[variantIndex % angles.length];
  return [
    `Single standalone photorealistic VFX sprite asset (Variant #${variantIndex + 1}) for ${projectTitle || 'AvEsLuTion Hyperframe'}: ${subject},`,
    `${angleNote}, ${bgSpec}.`,
    `Square 1:1 studio product macro shot, dramatic rim lighting, razor-sharp edges, full object inside frame with 15% clean padding around all sides. Strictly one single object only, zero text, zero labels, zero watermark.`,
  ].join(' ');
}

export function buildIdeaScoutBridgePrompt(
  niche: string,
  placement: PlacementMode,
  aspectRatio: AspectRatioMode,
  keyframeTier: KeyframeTier
): string {
  return `You are an expert art director for AvESLuTion Hyperframe v3.0 (universal multi-genre scroll-driven locked-camera VFX & living website backdrops).
Generate 15 original Hyperframe concepts for this website niche/brand vibe: "${niche || 'editorial nature, sci-fi VFX & flagship hardware'}".
Placement: ${placement} | Aspect Ratio: ${aspectRatio} | Keyframe Tier: ${keyframeTier} stages.

Rules:
- Camera must stay 100% locked across stages (either lighting/atmosphere progression OR progressive element-by-element additive geometric layers behind an occluded foreground subject).
- Reserve a clean open copy pocket for website typography.
- Never include text, written alphabets, frozen birds, or frozen mid-air particles in static frames (animated separately at 60 FPS).

Return ONLY valid JSON matching this exact structure:
{
  "ideas": [
    {
      "title": "Short memorable scene title",
      "tagline": "One-line mood hook",
      "arcSummary": "2-sentence visual arc from 0% to 100% scroll",
      "lightingProgression": ["Dormant", "Core Ring", "Hexagram", "Full Portal"],
      "recommendedMotionZones": "Foreground Occlusion Mask + Spatial Emitter + Shattering Sprites (or Water/Grass/Canopy RGB)",
      "ambientFxPreset": "leaves | petals | snow | embers | scifi-vfx"
    }
  ]
}`;
}

export function buildBlueprintBridgePrompt(project: LivingProject): string {
  const mode = getProjectProgressionMode(project);
  const modeRules =
    mode === 'lighting-only'
      ? `- Keep camera angle, horizon, silhouettes, and foreground framing 100% locked across every stage.\n- Change ONLY lighting, atmosphere, and reflections.\n- Strictly zero text, zero watermarks, zero static birds, zero frozen falling leaves.`
      : `- Keep camera angle, foreground subject pose/silhouette, and background framing 100% locked across every stage.\n- Progressively ignite pure geometric / VFX layers one beat at a time (KF1 Dormant -> KF2 Layer 1 -> KF3 Layer 2 -> KF4 Full Activation).\n- Strictly text-free pure geometry (zero rune letters/alphabets, zero watermarks, zero frozen mid-air debris).`;

  return `Design a locked-camera Living Hyperframe v3.0 Blueprint for "${project.title}" (Mode: ${mode}).
Concept: ${project.conceptSummary}
Placement: ${project.placement} | Aspect Ratio: ${project.aspectRatio} | Stages: ${project.keyframeTier} (ordered from 0% to 100%).

Rules:
${modeRules}
- Define a crisp Safe-Zone Copy Pocket for website hero typography.

Return ONLY valid JSON:
{
  "title": "${project.title}",
  "safeZoneRule": "Exact open copy pocket description",
  "compositionLockNotes": "Locked camera framing & static anchor list",
  "stages": [
    {
      "stageId": "${mode === 'lighting-only' ? 'dawn' : 'dormant'}",
      "label": "${mode === 'lighting-only' ? 'Dawn' : 'Dormant'}",
      "scrollPercent": 0,
      "lightingMood": "Detailed lighting or progressive geometric layer activation description",
      "skyPalette": "#HEX1 -> #HEX2",
      "focalAnchor": "Key visual anchor",
      "fxIntensityCurve": 0.25
    }
  ]
}`;
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  const start =
    firstBrace === -1
      ? firstBracket
      : firstBracket === -1
        ? firstBrace
        : Math.min(firstBrace, firstBracket);
  if (start >= 0) {
    return trimmed.slice(start).trim();
  }
  return trimmed;
}

export function parseIdeaScoutJson(
  raw: string
): { ok: true; ideas: ScoutedIdea[] } | { ok: false; error: string } {
  try {
    const cleaned = extractJsonBlock(raw);
    const parsed = JSON.parse(cleaned);
    const list = Array.isArray(parsed) ? parsed : parsed?.ideas;
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, error: 'JSON must include a non-empty "ideas" array.' };
    }
    const ideas: ScoutedIdea[] = list.slice(0, 15).map((item, idx) => ({
      id: `idea-${idx + 1}-${sanitizeSlug(String(item?.title || idx))}`,
      title: String(item?.title || `Hyperframe Concept ${idx + 1}`).trim(),
      tagline: String(item?.tagline || 'Locked-camera atmospheric scroll backdrop').trim(),
      arcSummary: String(item?.arcSummary || '').trim(),
      lightingProgression: Array.isArray(item?.lightingProgression)
        ? item.lightingProgression.map((s: unknown) => String(s)).slice(0, 10)
        : ['Dawn', 'Noon', 'Ray', 'Gold'],
      recommendedMotionZones: String(
        item?.recommendedMotionZones || 'Water shimmer (R), Foreground sway (G), Canopy breeze (B)'
      ).trim(),
      ambientFxPreset: String(item?.ambientFxPreset || 'leaves').trim(),
    }));
    return { ok: true, ideas };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON payload.',
    };
  }
}

export function parseBlueprintJson(
  raw: string
):
  | {
      ok: true;
      blueprint: {
        title?: string;
        safeZoneRule?: string;
        compositionLockNotes?: string;
        stages: KeyframeStage[];
      };
    }
  | { ok: false; error: string } {
  try {
    const cleaned = extractJsonBlock(raw);
    const parsed = JSON.parse(cleaned);
    const rawStages = Array.isArray(parsed) ? parsed : parsed?.stages;
    if (!Array.isArray(rawStages) || rawStages.length < 2) {
      return { ok: false, error: 'Blueprint JSON must contain at least 2 stages.' };
    }
    const clamped = rawStages.slice(0, 10);
    const stages: KeyframeStage[] = clamped.map((st, idx) => {
      const label = String(st?.label || `Stage ${idx + 1}`).trim();
      const pct = Number.isFinite(Number(st?.scrollPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(st.scrollPercent))))
        : Math.round((idx / (clamped.length - 1)) * 100);
      const fx = Number.isFinite(Number(st?.fxIntensityCurve))
        ? Math.max(0, Math.min(1, Number(st.fxIntensityCurve)))
        : Number((0.35 + (idx / (clamped.length - 1)) * 0.65).toFixed(2));
      return {
        stageId: sanitizeSlug(String(st?.stageId || label)) || `stage-${idx + 1}`,
        label,
        scrollPercent: pct,
        lightingMood: String(st?.lightingMood || `${label} atmospheric lighting`).trim(),
        skyPalette: String(st?.skyPalette || '#2B9AD8 → #FFE8B5').trim(),
        focalAnchor: String(st?.focalAnchor || 'Locked horizon & sky pocket').trim(),
        fxIntensityCurve: fx,
      };
    });
    return {
      ok: true,
      blueprint: {
        title: typeof parsed?.title === 'string' ? parsed.title.trim() : undefined,
        safeZoneRule:
          typeof parsed?.safeZoneRule === 'string' ? parsed.safeZoneRule.trim() : undefined,
        compositionLockNotes:
          typeof parsed?.compositionLockNotes === 'string'
            ? parsed.compositionLockNotes.trim()
            : undefined,
        stages,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON payload.',
    };
  }
}
