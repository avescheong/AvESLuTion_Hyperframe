import type {
  AspectRatioMode,
  DriftMetrics,
  KeyframeStage,
  KeyframeTier,
  LivingProject,
  PlacementMode,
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

export function compileMasterAnchorPrompt(project: LivingProject): string {
  const kf1 = project.stages[0];
  if (!kf1) return '';
  if (kf1.customPrompt && kf1.customPrompt.trim().length > 0) {
    return kf1.customPrompt.trim();
  }

  const aspectLabel =
    project.aspectRatio === '9:16'
      ? 'vertical 9:16 mobile hero'
      : project.aspectRatio === 'responsive'
        ? 'wide 16:9 composition with centered safe focal framing for 9:16 crop'
        : 'wide-angle 16:9';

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

export function compileLockedCameraPrompt(project: LivingProject, stageIndex: number): string {
  const stage = project.stages[stageIndex];
  if (!stage) return '';
  if (stageIndex === 0) {
    return compileMasterAnchorPrompt(project);
  }
  if (stage.customPrompt && stage.customPrompt.trim().length > 0) {
    return stage.customPrompt.trim();
  }

  return [
    `Attach KF1 (${project.stages[0]?.label || 'Stage 1'}) as the reference image.`,
    `Keep the exact camera angle, framing, horizon, silhouettes, shoreline, and foreground geometry 100% locked and unchanged from KF1.`,
    `Change ONLY the lighting, sky atmosphere, and reflections to match Stage ${stageIndex + 1} — "${stage.label}" (${stage.scrollPercent}% scroll): ${stage.lightingMood}.`,
    `Target sky palette: ${stage.skyPalette}. Emphasize ${stage.focalAnchor}.`,
    `Keep strictly text-free with zero watermarks, zero frozen birds, and zero floating loose leaves.`,
  ].join(' ');
}

export function compileAllPromptsMarkdown(project: LivingProject): string {
  const lines: string[] = [
    `# ${project.title} — 2-Stage Anchor-Locked Prompt Pack`,
    ``,
    `- **Placement:** ${project.placement}`,
    `- **Aspect Ratio:** ${project.aspectRatio}`,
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
        ? `## Stage A — KF1 Master Anchor: ${stage.label} (${stage.scrollPercent}%)`
        : `## Stage B — KF${idx + 1} Locked-Camera Chain: ${stage.label} (${stage.scrollPercent}%)`;
    lines.push(heading);
    lines.push('');
    lines.push(compileLockedCameraPrompt(project, idx));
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
  const base = compileLockedCameraPrompt(project, stageIndex);
  const driftNote = drift
    ? `Previous render drifted (Static MAE ${drift.mae.toFixed(2)}/255, Edge Lock ${drift.edgeCorrelation.toFixed(3)}).`
    : 'Previous render showed geometry drift.';
  return `RE-ROLL CORRECTION — ${driftNote} Use KF1 as a pixel-strict structural anchor. Do NOT shift the horizon, tree silhouettes, shoreline curves, or foreground grass positions by even 1%. Re-render ONLY lighting and atmospheric color changes.\n\n${base}`;
}

export function buildIdeaScoutBridgePrompt(
  niche: string,
  placement: PlacementMode,
  aspectRatio: AspectRatioMode,
  keyframeTier: KeyframeTier
): string {
  return `You are an expert art director for AvESLuTion Hyperframe v2.0 (scroll-driven locked-camera living website backdrops).
Generate 15 original Living Hyperframe concepts for this website niche/brand vibe: "${niche || 'editorial nature & studio flagship'}".
Placement: ${placement} | Aspect Ratio: ${aspectRatio} | Keyframe Tier: ${keyframeTier} stages.

Rules:
- Camera must stay 100% locked across stages (only lighting, sky atmosphere, mist, and reflections change).
- Reserve a clean open upper-center sky/copy pocket for website typography.
- Never include frozen birds or floating leaves in static frames (animated separately at 60 FPS).

Return ONLY valid JSON matching this exact structure:
{
  "ideas": [
    {
      "title": "Short memorable scene title",
      "tagline": "One-line mood hook",
      "arcSummary": "2-sentence visual arc from 0% to 100% scroll",
      "lightingProgression": ["Dawn", "Noon", "Ray", "Gold"],
      "recommendedMotionZones": "Water (R), Foreground foliage (G), Overhanging canopy (B)",
      "ambientFxPreset": "leaves | petals | snow | embers"
    }
  ]
}`;
}

export function buildBlueprintBridgePrompt(project: LivingProject): string {
  return `Design a locked-camera Living Hyperframe Blueprint for "${project.title}".
Concept: ${project.conceptSummary}
Placement: ${project.placement} | Aspect Ratio: ${project.aspectRatio} | Stages: ${project.keyframeTier} (ordered from 0% to 100%).

Rules:
- Keep camera angle, horizon, silhouettes, and foreground framing 100% locked across every stage.
- Define a crisp Safe-Zone Sky/Copy Pocket for website hero typography.
- Strictly zero text, zero watermarks, zero static birds, zero frozen falling leaves.

Return ONLY valid JSON:
{
  "title": "${project.title}",
  "safeZoneRule": "Exact open copy pocket description",
  "compositionLockNotes": "Locked camera framing & static anchor list",
  "stages": [
    {
      "stageId": "dawn",
      "label": "Dawn",
      "scrollPercent": 0,
      "lightingMood": "Detailed lighting and reflection atmosphere",
      "skyPalette": "#HEX1 -> #HEX2",
      "focalAnchor": "Key visual anchor",
      "fxIntensityCurve": 0.35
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
