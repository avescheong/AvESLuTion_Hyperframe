import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiMode,
  KeyframeStage,
  LivingProject,
  ProgressionMode,
} from '../../types/livingHyperframe';
import {
  createDefaultRadiiByStage,
  ensureDualAspectSets,
  redistributeScrollPercents,
} from '../../utils/livingCatalog';
import {
  buildBlueprintBridgePrompt,
  getProjectProgressionMode,
  parseBlueprintJson,
} from '../../utils/livingPromptCompiler';
import { sanitizeSlug } from '../../utils/hyperframeMath';

interface Step2KfPlanProps {
  project: LivingProject;
  aiMode: AiMode;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify: (msg: string) => void;
}

export function Step2KfPlan({
  project,
  aiMode,
  onUpdateProject,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step2KfPlanProps) {
  const [bridgeJson, setBridgeJson] = useState('');
  const [bridgeError, setBridgeError] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  const progressionMode = getProjectProgressionMode(project);
  const blueprintPrompt = buildBlueprintBridgePrompt(project);

  const handleSetProgressionMode = (mode: ProgressionMode) => {
    onUpdateProject({ progressionMode: mode });
    const label =
      mode === 'lighting-only'
        ? 'Lighting-Only (Nature)'
        : mode === 'additive-layers'
          ? 'Additive Layers (Sci-Fi / VFX)'
          : 'Subject Outpaint (Ref-Anchored)';
    onNotify(`Switched progression mode to ${label}.`);
  };

  const handleApplyProgressiveStarter = () => {
    const nextStages: KeyframeStage[] = [
      {
        stageId: 'dormant',
        label: 'Dormant',
        scrollPercent: 0,
        lightingMood:
          'Deep volcanic twilight with unlit dormant geometry behind the locked foreground subject; subtle cool rim light only',
        skyPalette: '#0B1020 → #1B2740',
        focalAnchor: 'Locked foreground silhouette + dark negative space behind shoulders',
        fxIntensityCurve: 0.15,
      },
      {
        stageId: 'core-ring',
        label: 'Core Ring',
        scrollPercent: 33,
        lightingMood:
          'Ignite ONLY Layer 1: a razor-sharp luminous inner sacred concentric ring glowing electric cyan behind the subject',
        skyPalette: '#0C172E → #1ED6FF',
        focalAnchor: 'Inner cyan energy ring + crisp rim bounce on subject edges',
        fxIntensityCurve: 0.48,
      },
      {
        stageId: 'hexagram',
        label: 'Hexagram',
        scrollPercent: 66,
        lightingMood:
          'Keep Layer 1 identical and ignite Layer 2: interlocking pure geometric hexagram vectors and secondary outer ring with violet-cyan glow',
        skyPalette: '#111635 → #59E0FF → #A78BFA',
        focalAnchor: 'Interlocking text-free sacred hexagram + elevated bounce light',
        fxIntensityCurve: 0.78,
      },
      {
        stageId: 'full-portal',
        label: 'Full Portal',
        scrollPercent: 100,
        lightingMood:
          'Keep Layers 1-2 identical and ignite Layer 3: full outer arcane mandala rings, radiant core corona, and dramatic cyan-magenta rim illumination',
        skyPalette: '#0A0F29 → #7AF0FF → #C084FC',
        focalAnchor: 'Full activated text-free portal array behind occluded foreground subject',
        fxIntensityCurve: 1.0,
      },
    ];
    const sets = ensureDualAspectSets(project);
    const fresh16 = nextStages.map((s) => ({ ...s }));
    const fresh9 = nextStages.map((s) => ({ ...s }));
    onUpdateProject({
      progressionMode: progressionMode === 'lighting-only' ? 'additive-layers' : progressionMode,
      keyframeTier: 4,
      stages: fresh16,
      aspectSets: {
        '16:9': {
          ...sets['16:9'],
          stages: fresh16,
          emitter: {
            ...sets['16:9'].emitter,
            radiiByStage: createDefaultRadiiByStage(fresh16.length, '16:9'),
          },
        },
        '9:16': {
          ...sets['9:16'],
          stages: fresh9,
          emitter: {
            ...sets['9:16'].emitter,
            radiiByStage: createDefaultRadiiByStage(fresh9.length, '9:16'),
          },
        },
      },
      compositionLockNotes:
        'Foreground subject pose, facial features, edge crop, and background silhouettes 100% locked across all stages; strictly text-free pure sacred geometry.',
    });
    onNotify('Applied 4-Stage Progressive Additive VFX Arc (Dormant → Core Ring → Hexagram → Full Portal).');
  };

  const updateStage = (idx: number, patch: Partial<KeyframeStage>) => {
    const next = project.stages.map((st, i) => (i === idx ? { ...st, ...patch } : st));
    onUpdateProject({ stages: next });
  };

  const brandLockup = project.brandLockup ?? {
    enabled: false,
    wordmark: project.title || 'AvEsLuTion',
    tagline: '',
    preset: 'cobalt-obsidian' as const,
  };

  const handleUpdateBrandLockup = (patch: Partial<typeof brandLockup>) => {
    onUpdateProject({
      brandLockup: {
        ...brandLockup,
        ...patch,
      },
    });
  };

  const handleAddStage = () => {
    if (project.stages.length >= 10) return;
    const nextIndex = project.stages.length + 1;
    const newStage: KeyframeStage = {
      stageId: `stage-${nextIndex}`,
      label: `Beat ${nextIndex}`,
      scrollPercent: 100,
      lightingMood: 'Luminous atmospheric lighting shift with locked horizon',
      skyPalette: '#2D7FB8 → #FFC77D',
      focalAnchor: 'Locked horizon & open sky copy pocket',
      fxIntensityCurve: 0.75,
    };
    const sets = ensureDualAspectSets(project);
    const next16 = redistributeScrollPercents([...sets['16:9'].stages, { ...newStage }]);
    const next9 = redistributeScrollPercents([...sets['9:16'].stages, { ...newStage }]);
    onUpdateProject({
      stages: next16,
      aspectSets: {
        '16:9': {
          ...sets['16:9'],
          stages: next16,
          emitter: {
            ...sets['16:9'].emitter,
            radiiByStage: createDefaultRadiiByStage(next16.length, '16:9'),
          },
        },
        '9:16': {
          ...sets['9:16'],
          stages: next9,
          emitter: {
            ...sets['9:16'].emitter,
            radiiByStage: createDefaultRadiiByStage(next9.length, '9:16'),
          },
        },
      },
    });
    onNotify(`Added stage ${nextIndex}. Scroll percentages redistributed.`);
  };

  const handleRemoveStage = (idx: number) => {
    if (project.stages.length <= 2) return;
    const sets = ensureDualAspectSets(project);
    const next16 = redistributeScrollPercents(sets['16:9'].stages.filter((_, i) => i !== idx));
    const next9 = redistributeScrollPercents(sets['9:16'].stages.filter((_, i) => i !== idx));
    onUpdateProject({
      stages: next16,
      aspectSets: {
        '16:9': {
          ...sets['16:9'],
          stages: next16,
          emitter: {
            ...sets['16:9'].emitter,
            radiiByStage: createDefaultRadiiByStage(next16.length, '16:9'),
          },
        },
        '9:16': {
          ...sets['9:16'],
          stages: next9,
          emitter: {
            ...sets['9:16'].emitter,
            radiiByStage: createDefaultRadiiByStage(next9.length, '9:16'),
          },
        },
      },
    });
  };

  const handleMoveStage = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= project.stages.length) return;
    const sets = ensureDualAspectSets(project);
    const copy16 = [...sets['16:9'].stages];
    const [moved16] = copy16.splice(idx, 1);
    copy16.splice(target, 0, moved16);

    const copy9 = [...sets['9:16'].stages];
    if (idx < copy9.length && target < copy9.length) {
      const [moved9] = copy9.splice(idx, 1);
      copy9.splice(target, 0, moved9);
    }

    const anchorChanged = idx === 0 || target === 0;
    const sanitizeDrift = (list: KeyframeStage[]): KeyframeStage[] =>
      anchorChanged
        ? list.map((st, i) =>
            i === 0
              ? {
                  ...st,
                  drift: st.imageSrc
                    ? {
                        mae: 0,
                        edgeCorrelation: 1,
                        status: 'locked',
                        auditedAt: Date.now(),
                        source: 'computed',
                      }
                    : undefined,
                  driftOverride: false,
                }
              : { ...st, drift: undefined, driftOverride: false }
          )
        : list;

    const next16 = redistributeScrollPercents(sanitizeDrift(copy16));
    const next9 = redistributeScrollPercents(sanitizeDrift(copy9));
    onUpdateProject({
      stages: next16,
      aspectSets: {
        '16:9': { ...sets['16:9'], stages: next16 },
        '9:16': { ...sets['9:16'], stages: next9 },
      },
    });
  };

  const handleApplyBridgeJson = () => {
    setBridgeError('');
    const parsed = parseBlueprintJson(bridgeJson);
    if (!parsed.ok) {
      setBridgeError(parsed.error);
      return;
    }
    const patch: Partial<LivingProject> = {
      stages: parsed.blueprint.stages,
    };
    if (parsed.blueprint.title) patch.title = parsed.blueprint.title;
    if (parsed.blueprint.safeZoneRule) patch.safeZoneRule = parsed.blueprint.safeZoneRule;
    if (parsed.blueprint.compositionLockNotes) {
      patch.compositionLockNotes = parsed.blueprint.compositionLockNotes;
    }
    onUpdateProject(patch);
    onNotify(`Applied ${parsed.blueprint.stages.length}-stage Hyperframe Blueprint.`);
  };

  const handleDirectBlueprint = async () => {
    setBridgeError('');
    setIsGenerating(true);
    try {
      const resp = await fetch('/api/gemini/blueprint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: `${project.title}: ${project.conceptSummary}`,
          niche: project.niche,
          placement: project.placement,
          aspectRatio: project.aspectRatio,
          keyframeCount: project.keyframeTier,
          progressionMode,
        }),
      });
      const payload = await resp.json();
      if (!resp.ok) {
        setBridgeError(payload?.error || 'Direct API blueprint generation failed.');
        return;
      }
      const parsed = parseBlueprintJson(JSON.stringify(payload));
      if (!parsed.ok) {
        setBridgeError(parsed.error);
        return;
      }
      onUpdateProject({
        safeZoneRule: parsed.blueprint.safeZoneRule || project.safeZoneRule,
        compositionLockNotes:
          parsed.blueprint.compositionLockNotes || project.compositionLockNotes,
        stages: parsed.blueprint.stages,
      });
      onNotify(`Generated ${parsed.blueprint.stages.length}-stage blueprint via Direct API.`);
    } catch (err) {
      setBridgeError(err instanceof Error ? err.message : 'Network error.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 2 of 8 · Scroll Arc &amp; Keyframe Blueprint
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Choreograph Locked-Camera Scroll Beats
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Plan 4–10 scroll keyframes, lock your Safe-Zone Copy Pocket, and dial in your sticky scroll runway height.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <span>Open 3. Prompt Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Progression Mode Selector (v3.0 Multi-Genre Engine) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Progression Architecture
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose whether keyframes shift lighting only (Nature), ignite additive pure-geometry layers sequentially (Sci-Fi / VFX), or outpaint from a locked subject photo.
            </p>
          </div>
          {progressionMode !== 'lighting-only' && (
            <button
              type="button"
              onClick={handleApplyProgressiveStarter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load 4-Layer Rune Portal Arc</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'lighting-only' as const,
                title: 'Lighting-Only (Nature)',
                badge: 'KF1 → KF(n)',
                desc: 'Atmosphere, sky color & reflections evolve while silhouettes stay 100% locked.',
              },
              {
                id: 'additive-layers' as const,
                title: 'Additive Layers (Sci-Fi / VFX)',
                badge: 'KF(n-1) → KF(n)',
                desc: 'Progressively ignite element-by-element text-free sacred geometry behind a locked subject.',
              },
              {
                id: 'subject-outpaint' as const,
                title: 'Subject Outpaint (Ref-Anchored)',
                badge: 'REF → 16:9 / 9:16',
                desc: 'Anchor a hero character or product reference, then outpaint native 16:9 & 9:16 progressive chains.',
              },
            ]
          ).map((item) => {
            const active = progressionMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSetProgressionMode(item.id)}
                className={`text-left p-3.5 rounded-xl border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </span>
                  <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                    {item.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {item.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Scroll Runway & Composition Lock Rules */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="scroll-runway-slider" className="font-semibold text-slate-900 dark:text-white">
                Sticky Scroll Runway
              </label>
              <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                {project.scrollRunwayVh}vh
              </span>
            </div>
            <input
              id="scroll-runway-slider"
              type="range"
              min={250}
              max={600}
              step={10}
              value={project.scrollRunwayVh}
              onChange={(e) => onUpdateProject({ scrollRunwayVh: Number(e.target.value) })}
              className="w-full hf-slider"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
              <span>250vh (Snappy)</span>
              <span>400vh (Recommended)</span>
              <span>600vh (Epic)</span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="lerp-inertia-slider" className="font-semibold text-slate-900 dark:text-white">
                Scroll Smoothing (Lerp)
              </label>
              <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                {project.lerpFactor.toFixed(2)}
              </span>
            </div>
            <input
              id="lerp-inertia-slider"
              type="range"
              min={0.06}
              max={0.22}
              step={0.01}
              value={project.lerpFactor}
              onChange={(e) => onUpdateProject({ lerpFactor: Number(e.target.value) })}
              className="w-full hf-slider"
            />
          </div>
        </div>

        <div className="lg:col-span-4">
          <label
            htmlFor="safe-zone-rule"
            className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5"
          >
            Safe-Zone Sky / Copy Pocket Rule
          </label>
          <textarea
            id="safe-zone-rule"
            rows={4}
            value={project.safeZoneRule}
            onChange={(e) => onUpdateProject({ safeZoneRule: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="lg:col-span-4">
          <label
            htmlFor="composition-lock-notes"
            className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5"
          >
            Composition Lock Rules (Static Horizon &amp; Framing)
          </label>
          <textarea
            id="composition-lock-notes"
            rows={4}
            value={project.compositionLockNotes}
            onChange={(e) => onUpdateProject({ compositionLockNotes: e.target.value })}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
      </section>

      {/* Brand Lockup & Stage-Synced Editorial Slot (v4.0) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Brand Lockup Slot (&lt;aveslution-brand-motion&gt;)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Optional sanctuary brand lockup rendered cleanly inside .rf-hero-slot above your WebGL canvas.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={brandLockup.enabled}
              onChange={(e) => handleUpdateBrandLockup({ enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>Enable Brand Lockup</span>
          </label>
        </div>
        {brandLockup.enabled && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            <div>
              <label
                htmlFor="brand-wordmark"
                className="block text-[10px] font-mono uppercase text-slate-500 mb-1"
              >
                Wordmark
              </label>
              <input
                id="brand-wordmark"
                type="text"
                value={brandLockup.wordmark}
                onChange={(e) => handleUpdateBrandLockup({ wordmark: e.target.value })}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="brand-tagline"
                className="block text-[10px] font-mono uppercase text-slate-500 mb-1"
              >
                Tagline
              </label>
              <input
                id="brand-tagline"
                type="text"
                value={brandLockup.tagline}
                onChange={(e) => handleUpdateBrandLockup({ tagline: e.target.value })}
                placeholder="Closed-Loop Interactive Showcase"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="brand-preset"
                className="block text-[10px] font-mono uppercase text-slate-500 mb-1"
              >
                Lockup Preset
              </label>
              <select
                id="brand-preset"
                value={brandLockup.preset}
                onChange={(e) =>
                  handleUpdateBrandLockup({
                    preset: e.target.value as typeof brandLockup.preset,
                  })
                }
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="cobalt-obsidian">Cobalt Obsidian</option>
                <option value="sanctuary-center">Sanctuary Center</option>
                <option value="minimal-editorial">Minimal Editorial</option>
              </select>
            </div>
          </div>
        )}
      </section>

      {/* Interactive Scroll Arc Editor */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Interactive Scroll Keyframe Arc ({project.stages.length} Stages)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {project.stages.map((s) => `${s.label} ${s.scrollPercent}%`).join(' → ')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateProject({ stages: redistributeScrollPercents(project.stages) })
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Evenly Space %
            </button>
            <button
              type="button"
              onClick={handleAddStage}
              disabled={project.stages.length >= 10}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Stage</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {project.stages.map((stage, idx) => (
            <div
              key={`${stage.stageId}-${idx}`}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-3.5 space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    KF{idx + 1} · {stage.scrollPercent}%
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveStage(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${stage.label} earlier`}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveStage(idx, 1)}
                      disabled={idx === project.stages.length - 1}
                      aria-label={`Move ${stage.label} later`}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveStage(idx)}
                      disabled={project.stages.length <= 2}
                      aria-label={`Remove ${stage.label}`}
                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 disabled:opacity-30 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label
                      htmlFor={`stage-label-${idx}`}
                      className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                    >
                      Stage Label
                    </label>
                    <input
                      id={`stage-label-${idx}`}
                      type="text"
                      value={stage.label}
                      onChange={(e) =>
                        updateStage(idx, {
                          label: e.target.value,
                          stageId: sanitizeSlug(e.target.value) || `stage-${idx + 1}`,
                        })
                      }
                      className="w-full px-2 py-1 text-xs font-semibold rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`stage-pct-${idx}`}
                      className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                    >
                      Scroll %
                    </label>
                    <input
                      id={`stage-pct-${idx}`}
                      type="number"
                      min={0}
                      max={100}
                      value={stage.scrollPercent}
                      onChange={(e) =>
                        updateStage(idx, {
                          scrollPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full px-2 py-1 text-xs font-mono tabular-nums rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`stage-mood-${idx}`}
                    className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                  >
                    Lighting Mood
                  </label>
                  <textarea
                    id={`stage-mood-${idx}`}
                    rows={2}
                    value={stage.lightingMood}
                    onChange={(e) => updateStage(idx, { lightingMood: e.target.value })}
                    className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`stage-palette-${idx}`}
                    className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                  >
                    Sky Palette
                  </label>
                  <input
                    id={`stage-palette-${idx}`}
                    type="text"
                    value={stage.skyPalette}
                    onChange={(e) => updateStage(idx, { skyPalette: e.target.value })}
                    className="w-full px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`stage-headline-${idx}`}
                    className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                  >
                    Stage Headline (Optional)
                  </label>
                  <input
                    id={`stage-headline-${idx}`}
                    type="text"
                    value={stage.headline ?? ''}
                    onChange={(e) => updateStage(idx, { headline: e.target.value })}
                    placeholder="Synced headline on hf:stagechange"
                    className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`stage-subline-${idx}`}
                    className="block text-[10px] font-mono uppercase text-slate-500 mb-0.5"
                  >
                    Stage Subline (Optional)
                  </label>
                  <input
                    id={`stage-subline-${idx}`}
                    type="text"
                    value={stage.subline ?? ''}
                    onChange={(e) => updateStage(idx, { subline: e.target.value })}
                    placeholder="Supporting narrative line"
                    className="w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mb-0.5">
                    <span>FX INTENSITY CURVE</span>
                    <span className="tabular-nums">{Math.round(stage.fxIntensityCurve * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label={`${stage.label} FX intensity`}
                    min={0}
                    max={1}
                    step={0.05}
                    value={stage.fxIntensityCurve}
                    onChange={(e) =>
                      updateStage(idx, { fxIntensityCurve: Number(e.target.value) })
                    }
                    className="w-full hf-slider"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* AI Blueprint Generator (Gemini Bridge / Direct API) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Generate All-in-One Blueprint ({aiMode === 'bridge' ? 'Gemini Bridge' : 'Direct API'})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically populate stages, lighting moods, sky palettes, and composition lock rules.
            </p>
          </div>
          {aiMode === 'bridge' ? (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(blueprintPrompt);
                  setCopiedPrompt(true);
                  onNotify('Copied Blueprint Bridge prompt.');
                  window.setTimeout(() => setCopiedPrompt(false), 2000);
                } catch {
                  onNotify('Copy directly from the box below.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 text-white whitespace-nowrap"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPrompt ? 'Copied' : 'Copy Blueprint Prompt'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDirectBlueprint}
              disabled={isGenerating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isGenerating ? 'Generating...' : 'Generate Blueprint via Direct API'}</span>
            </button>
          )}
        </div>

        {bridgeError && (
          <p className="text-xs text-red-600 dark:text-red-400">{bridgeError}</p>
        )}

        {aiMode === 'bridge' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <textarea
              readOnly
              rows={5}
              aria-label="Blueprint Bridge prompt"
              value={blueprintPrompt}
              className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
            />
            <div className="space-y-2">
              <textarea
                rows={5}
                aria-label="Paste Blueprint JSON response"
                value={bridgeJson}
                onChange={(e) => setBridgeJson(e.target.value)}
                placeholder='Paste Gemini Blueprint JSON: { "safeZoneRule": "...", "stages": [ ... ] }'
                className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleApplyBridgeJson}
                disabled={!bridgeJson.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold disabled:opacity-40"
              >
                Apply Pasted Blueprint JSON
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
