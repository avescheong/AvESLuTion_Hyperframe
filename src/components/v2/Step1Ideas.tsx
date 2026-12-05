import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Loader2,
  Play,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  AiMode,
  AspectRatioMode,
  KeyframeTier,
  LivingProject,
  PlacementMode,
  ScoutedIdea,
} from '../../types/livingHyperframe';
import {
  CURATED_CATALOG,
  REFERENCE_ASSETS,
  createCustomLivingProject,
} from '../../utils/livingCatalog';
import {
  buildIdeaScoutBridgePrompt,
  parseIdeaScoutJson,
} from '../../utils/livingPromptCompiler';

interface Step1IdeasProps {
  project: LivingProject;
  aiMode: AiMode;
  directApiAvailable: boolean;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onLoadPreset: (presetId: string) => void;
  onCreateProject: (nextProject: LivingProject) => void;
  onSwitchToBridge: () => void;
  onNextStep: () => void;
  onJumpToLiveStage: () => void;
  onNotify: (msg: string) => void;
}

const PLACEMENT_OPTIONS: { id: PlacementMode; label: string; hint: string }[] = [
  { id: 'top-hero', label: 'Top Hero Scroll Backdrop', hint: 'Sticky 400vh above-the-fold sanctuary' },
  { id: 'full-page-story', label: 'Full-Page Story', hint: 'Multi-chapter editorial scroll arc' },
  { id: 'product-reveal', label: 'Product Reveal', hint: 'Locked studio lighting sweep' },
];

const ASPECT_OPTIONS: { id: AspectRatioMode; label: string }[] = [
  { id: '16:9', label: '16:9 Desktop' },
  { id: '9:16', label: '9:16 Mobile' },
  { id: 'responsive', label: 'Responsive Adaptive' },
];

const TIER_OPTIONS: { id: KeyframeTier; label: string; budget: string }[] = [
  { id: 4, label: '4 KFs', budget: '~700 KB light arc' },
  { id: 6, label: '6 KFs', budget: 'Extended arc' },
  { id: 8, label: '8 KFs', budget: 'Multi-beat story' },
  { id: 10, label: '10 KFs', budget: 'Full chronology' },
];

export function Step1Ideas({
  project,
  aiMode,
  directApiAvailable,
  onUpdateProject,
  onLoadPreset,
  onCreateProject,
  onSwitchToBridge,
  onNextStep,
  onJumpToLiveStage,
  onNotify,
}: Step1IdeasProps) {
  const [nicheInput, setNicheInput] = useState(project.niche || 'Eco-retreat, wellness & editorial brand');
  const [customTitle, setCustomTitle] = useState('');
  const [customConcept, setCustomConcept] = useState('');
  const [bridgeJsonInput, setBridgeJsonInput] = useState('');
  const [bridgeError, setBridgeError] = useState('');
  const [scoutedIdeas, setScoutedIdeas] = useState<ScoutedIdea[]>([]);
  const [isScouting, setIsScouting] = useState(false);
  const [apiError, setApiError] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const canonical = CURATED_CATALOG[0];
  const otherPresets = CURATED_CATALOG.slice(1);
  const scoutPrompt = buildIdeaScoutBridgePrompt(
    nicheInput,
    project.placement,
    project.aspectRatio,
    project.keyframeTier
  );

  const handleCopyScoutPrompt = async () => {
    try {
      await navigator.clipboard.writeText(scoutPrompt);
      setCopiedPrompt(true);
      onNotify('Copied 15-Idea Gemini Bridge prompt to clipboard.');
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      onNotify('Clipboard blocked — copy directly from the prompt box.');
    }
  };

  const handleParseBridgeJson = () => {
    setBridgeError('');
    const result = parseIdeaScoutJson(bridgeJsonInput);
    if (!result.ok) {
      setBridgeError(result.error);
      return;
    }
    setScoutedIdeas(result.ideas);
    onNotify(`Imported ${result.ideas.length} Living Hyperframe ideas from Gemini Bridge.`);
  };

  const handleDirectApiScout = async () => {
    setApiError('');
    setIsScouting(true);
    try {
      const resp = await fetch('/api/gemini/scout-ideas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          niche: nicheInput,
          placement: project.placement,
          aspectRatio: project.aspectRatio,
          keyframeCount: project.keyframeTier,
        }),
      });
      const payload = await resp.json();
      if (!resp.ok) {
        setApiError(payload?.error || 'Direct API request failed.');
        return;
      }
      const parsed = parseIdeaScoutJson(JSON.stringify(payload));
      if (!parsed.ok) {
        setApiError(parsed.error);
        return;
      }
      setScoutedIdeas(parsed.ideas);
      onNotify(`Scouted ${parsed.ideas.length} fresh Living Hyperframe concepts.`);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Network error calling Direct API.');
    } finally {
      setIsScouting(false);
    }
  };

  const handleUseCustomConcept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const created = createCustomLivingProject({
      title: customTitle,
      conceptSummary:
        customConcept.trim() ||
        `Locked-camera living scroll hyperframe for ${customTitle.trim()}.`,
      niche: nicheInput,
      placement: project.placement,
      aspectRatio: project.aspectRatio,
      keyframeTier: project.keyframeTier,
    });
    onCreateProject(created);
    onNotify(`Created "${created.title}" (${created.stages.length} KFs).`);
    onNextStep();
  };

  const handleAdoptIdea = (idea: ScoutedIdea) => {
    const created = createCustomLivingProject({
      title: idea.title,
      conceptSummary: `${idea.tagline}. ${idea.arcSummary}`.trim(),
      niche: nicheInput,
      placement: project.placement,
      aspectRatio: project.aspectRatio,
      keyframeTier: project.keyframeTier,
    });
    if (idea.lightingProgression.length >= 2) {
      const count = Math.min(10, idea.lightingProgression.length);
      created.stages = idea.lightingProgression.slice(0, count).map((lbl, idx) => ({
        stageId: lbl.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `stage-${idx + 1}`,
        label: lbl,
        scrollPercent: Math.round((idx / (count - 1)) * 100),
        lightingMood: `${lbl} lighting chapter for ${idea.title}`,
        skyPalette: idx < count / 2 ? '#2B9AD8 → #D6F0FF' : '#2D7FB8 → #FFC77D',
        focalAnchor: idea.recommendedMotionZones,
        fxIntensityCurve: Number((0.35 + (idx / (count - 1)) * 0.65).toFixed(2)),
      }));
    }
    onCreateProject(created);
    onNotify(`Loaded scouted idea "${idea.title}".`);
    onNextStep();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 1 of 8 · Concept &amp; Idea Scout
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Define Your Living Hyperframe Concept
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Start from our verified locked-camera Tropical Rainforest Lake reference, pick a curated archetype, or scout 15 brand-tailored ideas.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span>Continue to 2. KF Plan</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Project Setup Strip */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div>
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Placement Mode
          </p>
          <div className="space-y-1.5">
            {PLACEMENT_OPTIONS.map((opt) => {
              const active = project.placement === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateProject({ placement: opt.id })}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Aspect Ratio
          </p>
          <div className="grid grid-cols-1 gap-1.5">
            {ASPECT_OPTIONS.map((opt) => {
              const active = project.aspectRatio === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateProject({ aspectRatio: opt.id })}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-medium text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Keyframe Tier
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {TIER_OPTIONS.map((opt) => {
              const active = project.keyframeTier === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateProject({ keyframeTier: opt.id })}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="text-xs font-semibold font-mono tabular-nums">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.budget}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Canonical Slot #1 Reference Project Card */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400">
                CANONICAL REFERENCE #1 · 4 VERIFIED WEBP KEYFRAMES + 3-CHANNEL RGB MASK
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                {canonical.title}
              </h2>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Dawn (0%) → Noon (33%) → Ray (67%) → Gold (100%) · 400vh · ~702 KB ZIP
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                {canonical.conceptSummary}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  onLoadPreset(canonical.id);
                  onNotify('Loaded Reference #1: Tropical Rainforest Lake Sanctuary.');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {project.presetId === canonical.id
                    ? 'Active Reference Loaded'
                    : 'Load Reference Project'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (project.presetId !== canonical.id) {
                    onLoadPreset(canonical.id);
                  }
                  onJumpToLiveStage();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Audition Live Stage (Step 7)</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 bg-slate-100 dark:bg-slate-950 p-3 sm:p-4 grid grid-cols-2 gap-2.5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
            {[
              { label: 'KF1 · Dawn (0%)', src: REFERENCE_ASSETS.kf1 },
              { label: 'KF2 · Noon (33%)', src: REFERENCE_ASSETS.kf2 },
              { label: 'KF3 · Ray (67%)', src: REFERENCE_ASSETS.kf3 },
              { label: 'KF4 · Gold (100%)', src: REFERENCE_ASSETS.kf4 },
            ].map((kf) => (
              <figure key={kf.label} className="relative rounded-lg overflow-hidden aspect-video bg-slate-900">
                <img
                  src={kf.src}
                  alt={kf.label}
                  className="w-full h-full object-cover"
                />
                <figcaption className="absolute bottom-1.5 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono text-white tabular-nums">
                  {kf.label}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Starter Archetypes + Custom Concept */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Curated Starter Archetypes
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {otherPresets.length} templates
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {otherPresets.map((preset) => {
              const isCurrent = project.presetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`p-3.5 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                    isCurrent
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {preset.title}
                      </h3>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {preset.stages.length} KFs
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {preset.subtitle}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 line-clamp-2">
                      {preset.conceptSummary}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadPreset(preset.id);
                      onNotify(`Loaded starter archetype: ${preset.title}`);
                      onNextStep();
                    }}
                    className="w-full py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-900 hover:text-white dark:hover:bg-blue-600 transition-colors"
                  >
                    Use Archetype
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Custom Concept Form */}
        <section className="xl:col-span-5 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Start Custom Concept
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Type your scene title &amp; visual mood directly to generate a locked-camera blueprint.
          </p>
          <form onSubmit={handleUseCustomConcept} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="custom-concept-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Project Title
              </label>
              <input
                id="custom-concept-title"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Nordic Fjord Cabin — Dawn to Aurora"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="custom-concept-summary"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Scene &amp; Atmosphere Direction
              </label>
              <textarea
                id="custom-concept-summary"
                rows={4}
                value={customConcept}
                onChange={(e) => setCustomConcept(e.target.value)}
                placeholder="Describe the locked-camera scene, open upper-center sky pocket, and what changes across scroll stages..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={!customTitle.trim()}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Create Custom Blueprint ({project.keyframeTier} KFs)</span>
            </button>
          </form>
        </section>
      </div>

      {/* Scout 15 Fresh Hyperframe Ideas (Gemini Bridge / Direct API) */}
      <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Scout 15 Fresh Hyperframe Ideas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {aiMode === 'bridge'
                ? 'Gemini Bridge (Zero-API-Key): Copy the structured prompt into Gemini and paste the JSON response back below.'
                : 'Direct API: Runs on server-side Gemini 4 Hydrogen without exposing API keys to the browser.'}
            </p>
          </div>
          <span className="text-xs font-mono text-blue-600 dark:text-blue-400">
            Mode: {aiMode === 'bridge' ? 'Gemini Bridge' : 'Direct API'}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="brand-niche-input" className="sr-only">
            Website niche or brand vibe
          </label>
          <input
            id="brand-niche-input"
            type="text"
            value={nicheInput}
            onChange={(e) => {
              setNicheInput(e.target.value);
              onUpdateProject({ niche: e.target.value });
            }}
            placeholder="Website niche / brand vibe (e.g. boutique botanical skincare, electric yacht studio)"
            className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {aiMode === 'bridge' ? (
            <button
              type="button"
              onClick={handleCopyScoutPrompt}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPrompt ? 'Copied Prompt' : 'Copy 15-Idea Prompt'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDirectApiScout}
              disabled={isScouting}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              {isScouting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isScouting ? 'Scouting 15 Ideas...' : 'Scout 15 Ideas via Direct API'}</span>
            </button>
          )}
        </div>

        {aiMode === 'direct' && !directApiAvailable && !apiError && (
          <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              Server GEMINI_API_KEY is not configured in this environment. Switch to Gemini Bridge for zero-API-key workflow.
            </span>
            <button
              type="button"
              onClick={onSwitchToBridge}
              className="px-2.5 py-1 rounded bg-amber-900 text-white text-xs font-medium whitespace-nowrap"
            >
              Use Gemini Bridge
            </button>
          </div>
        )}

        {apiError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-200 flex flex-wrap items-center justify-between gap-2">
            <span>{apiError}</span>
            <button
              type="button"
              onClick={onSwitchToBridge}
              className="px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-medium whitespace-nowrap"
            >
              Switch to Gemini Bridge
            </button>
          </div>
        )}

        {aiMode === 'bridge' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400 mb-1.5">
                Ready-to-Copy Bridge Prompt
              </p>
              <textarea
                readOnly
                rows={6}
                aria-label="Gemini Bridge idea scout prompt"
                value={scoutPrompt}
                className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="bridge-ideas-json"
                  className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400"
                >
                  Paste Gemini JSON Response
                </label>
                <button
                  type="button"
                  onClick={handleParseBridgeJson}
                  disabled={!bridgeJsonInput.trim()}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40"
                >
                  Import JSON Ideas
                </button>
              </div>
              <textarea
                id="bridge-ideas-json"
                rows={6}
                value={bridgeJsonInput}
                onChange={(e) => setBridgeJsonInput(e.target.value)}
                placeholder='Paste JSON returned by Gemini: { "ideas": [ ... ] }'
                className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {bridgeError && (
                <p className="text-xs text-red-600 dark:text-red-400 mt-1">{bridgeError}</p>
              )}
            </div>
          </div>
        )}

        {scoutedIdeas.length > 0 && (
          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {scoutedIdeas.map((idea) => (
              <div
                key={idea.id}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex flex-col justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {idea.title}
                  </h3>
                  <p className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">{idea.tagline}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                    {idea.arcSummary}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-2">
                    {idea.lightingProgression.join(' → ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleAdoptIdea(idea)}
                  className="w-full py-1.5 px-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-medium hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors"
                >
                  Select &amp; Plan Keyframes
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
