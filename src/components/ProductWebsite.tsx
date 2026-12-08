import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clapperboard,
  Code2,
  ExternalLink,
  Film,
  Globe,
  Layers,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { StudioMode } from '../types/livingHyperframe';
import sampleCoastalImg from '../assets/images/sample_coastal_motion_1795823558597.jpg';
import {
  buildScrimCss,
  calculateScrollBackdropState,
  calculateSequenceFrameState,
  getCameraPresetPatch,
} from '../utils/hyperframeMath';

interface ProductWebsiteProps {
  onLaunchStudio: (mode?: StudioMode) => void;
}

const ECOSYSTEM_HUB_URL = 'https://avescheong.github.io/GitHub_Aves_Cheong/';
const REPO_URL = 'https://github.com/avescheong/AvESLuTion_Hyperframe';
const ALL_REPOS_URL = 'https://github.com/avescheong?tab=repositories';

const PILLARS: {
  id: string;
  mode: StudioMode;
  title: string;
  badge: string;
  description: string;
  cta: string;
  image: string;
  alt: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'guided-studio',
    mode: 'guided',
    title: '8-Step Guided Hyperframe Studio',
    badge: 'Dual-Aspect 16:9 + 9:16 · 60 FPS Canvas',
    description:
      'Build pixel-locked multi-stage scroll backdrops with Gemini prompt templates, MAE camera-lock drift audits, 3-channel RGB motion masks, and 2.5D foreground occlusion.',
    cta: 'Launch Guided Studio',
    image: './assets/aistudio/astral_16x9_kf4_apex.webp',
    alt: 'Celestial Sunken Observatory illuminated astrolabe portal over mirror temple lake',
    icon: SlidersHorizontal,
  },
  {
    id: 'vfx-physics',
    mode: 'guided',
    title: 'Sprite Shatter & 7-Layer Plasma VFX',
    badge: 'Zero-G Meteors · Hold-to-Charge Vortex',
    description:
      'Layer transparent cutout sprite emitters, perimeter collision shatter physics, dielectric plasma bolts, optical flares, before/after wipe curtains, and Web Audio synthesis.',
    cta: 'Explore VFX Pipeline',
    image: './assets/aistudio/scifi_portal_16x9_kf4_full.webp',
    alt: 'Sci-fi sacred rune portal glowing behind locked foreground silhouette',
    icon: Clapperboard,
  },
  {
    id: 'page-composer',
    mode: 'composer',
    title: 'Multi-Act Page Composer & Orbital Vault',
    badge: 'Act I + II + III · Single Continuous Scroll',
    description:
      'Chain multiple Living Hyperframes with soft-seam transitions and an interactive Act III 3D Orbital Artifact Vault into one unified desktop and mobile showcase.',
    cta: 'Open Page Composer',
    image: './assets/aistudio/kf3_ray_d796b64e.webp',
    alt: 'Tropical rainforest lake illuminated by afternoon volumetric sunbeams',
    icon: Layers,
  },
  {
    id: 'qa-packager',
    mode: 'guided',
    title: 'Dual-Aspect QA Gate & Netlify Packager',
    badge: 'Lean Split ZIP · Standalone Offline HTML',
    description:
      'Run automated 5-gate camera-lock, mask-moat, sticky-CSS, payload-budget, and accessibility checks, then export Netlify-ready split bundles or single-file HTML.',
    cta: 'Open QA & Export',
    image: './assets/aistudio/nordic_kf4_aurora.webp',
    alt: 'Nordic alpine fjord illuminated by glowing cyan aurora borealis reflections',
    icon: Code2,
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Drop Photos or Videos',
    detail:
      'Everything encodes 100% locally in your browser using Canvas and WebGL2 — zero server uploads, zero external tracking.',
  },
  {
    step: '02',
    title: 'Direct Camera, Shaders & Grade',
    detail:
      'Choreograph dolly push, parallax depth, color grading, WCAG AA scrims, and camera-locked spatial hotspots with live desktop and 9:16 mobile previews.',
  },
  {
    step: '03',
    title: 'Ship Anywhere',
    detail:
      'Copy production HTML5, React/TSX, Iframe, or Web Component snippets, or download self-contained offline HTML, ZIP bundles, and WebM reels.',
  },
];

const HeroInteractivePreview = React.memo(function HeroInteractivePreview({
  onLaunchStudio,
}: {
  onLaunchStudio: (mode?: StudioMode) => void;
}) {
  const [heroProgress, setHeroProgress] = useState(0.24);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);

  useEffect(() => {
    if (!isAutoPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      setHeroProgress((prev) => (prev + dt * 0.14) % 1);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isAutoPlaying]);

  const heroCam = calculateScrollBackdropState(
    heroProgress,
    getCameraPresetPatch('dolly-zoom'),
    'scroll-scrub',
    12.4
  );
  const heroFrame = calculateSequenceFrameState(heroProgress, 120, true);
  const heroScrim = buildScrimCss('bottom-gradient', 64);

  return (
    <div className="lg:col-span-6">
      <div className="rounded-2xl overflow-hidden border border-slate-200 bg-[#080C16] shadow-xl">
        <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span className="truncate">Interactive Hyperframe Preview · Dolly Push</span>
          <span className="text-blue-400 tabular-nums shrink-0">
            Frame {String(heroFrame.frameNumber).padStart(3, '0')} / {heroFrame.totalFrames}
          </span>
        </div>

        <div className="relative aspect-[16/10] overflow-hidden bg-[#080C16]">
          <img
            src={sampleCoastalImg}
            alt="Interactive coastal dawn Hyperframe preview"
            style={{
              transform: `translate3d(${heroCam.translateXPercent}%, ${heroCam.translateYPercent}%, 0) scale(${heroCam.scale}) rotate(${heroCam.rotateDeg}deg)`,
              transformOrigin: 'center center',
            }}
            className="w-full h-full object-cover will-change-transform"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{ background: heroScrim }}
          />
          <div className="absolute inset-0 p-6 flex flex-col justify-end text-white pointer-events-none">
            <p className="font-mono text-[11px] text-blue-200 mb-1.5 drop-shadow-xs">
              Scroll Camera · {heroCam.scale.toFixed(2)}× · Y{' '}
              {heroCam.translateYPercent >= 0 ? '+' : ''}
              {heroCam.translateYPercent.toFixed(1)}%
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight drop-shadow-xs">
              Smooth inertia-damped cinema in one drop-in bundle.
            </h2>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-0.5 bg-white/15">
            <div
              className="h-full bg-blue-500"
              style={{ width: `${Math.round(heroProgress * 100)}%` }}
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setIsAutoPlaying((p) => !p)}
            aria-label={isAutoPlaying ? 'Pause hero preview' : 'Play hero preview'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-800 hover:bg-slate-700 rounded-md transition-colors shrink-0"
          >
            {isAutoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isAutoPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <label htmlFor="website-hero-scrubber" className="sr-only">
            Scrub hero Hyperframe preview
          </label>
          <input
            id="website-hero-scrubber"
            type="range"
            min={0}
            max={100}
            value={Math.round(heroProgress * 100)}
            onChange={(e) => {
              setIsAutoPlaying(false);
              setHeroProgress(Number(e.target.value) / 100);
            }}
            className="hf-slider flex-1 min-w-[120px]"
          />
          <button
            type="button"
            onClick={() => onLaunchStudio('guided')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 whitespace-nowrap shrink-0"
          >
            <span>Open in Full Studio</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
});

export function ProductWebsite({ onLaunchStudio }: ProductWebsiteProps) {

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Sticky Navbar */}
      <header className="sticky top-0 z-40 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
          >
            <img
              src="./assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
              alt="AvESLuTion logo"
              className="w-8 h-8 rounded-lg shrink-0"
            />
            <span className="flex flex-col leading-none">
              <span className="font-display text-[15px] font-bold tracking-tight text-slate-900">
                AvESLuTion
              </span>
              <span className="mt-0.5 text-[11px] font-mono font-medium tracking-wide text-blue-600">
                Hyperframe
              </span>
            </span>
          </a>

          <nav aria-label="Product navigation" className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-600">
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-slate-900 transition-colors"
            >
              Features
            </a>
            <a
              href="#workflow"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-slate-900 transition-colors"
            >
              Workflow
            </a>
            <a
              href="#ecosystem"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('ecosystem')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="hover:text-slate-900 transition-colors"
            >
              Ecosystem
            </a>
            <a
              href={ECOSYSTEM_HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 transition-colors"
            >
              <span>Ecosystem Hub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-slate-900 transition-colors"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onLaunchStudio('composer')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Page Composer</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio('guided')}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <span>Launch Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section with Live Interactive Scrubber */}
        <section className="relative overflow-hidden border-b border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <a
                href={ECOSYSTEM_HUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/80 text-xs font-medium text-blue-700 hover:bg-blue-100/80 transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>AvEsLution Creative &amp; Media Suite · Stage 3</span>
                <ExternalLink className="w-3 h-3" />
              </a>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.08] text-balance">
                Convert Photos &amp; Videos into 60fps Scroll-Linked Web Cinema.
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                AvESLuTion Hyperframe runs 100% in your browser — turning raw media into GPU
                frame-stack backdrops, WebGL2 multi-scene stories, responsive embeds, and zero-CDN
                offline bundles with deterministic <code className="font-mono text-sm text-slate-800">window.__hf</code> playback.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onLaunchStudio('guided')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <Film className="w-4 h-4" />
                  <span>Run Hyperframe Studio Live</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchStudio('composer')}
                  className="inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Open Page Composer</span>
                </button>
                <a
                  href={ECOSYSTEM_HUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 rounded-xl transition-colors"
                >
                  <span>Ecosystem Hub</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>
              </div>

              {/* Metrics Strip */}
              <div className="pt-4 grid grid-cols-2 sm:grid-cols-5 gap-4 border-t border-slate-100">
                {[
                  { value: '24–300', label: 'Canvas Frames' },
                  { value: '6 Shaders', label: 'WebGL2 Cuts' },
                  { value: '5 Grades', label: 'Cinema LUTs' },
                  { value: '0.00 CLS', label: 'Layout Shift' },
                  { value: '100%', label: 'In-Browser', spanMobile: true },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className={stat.spanMobile ? 'col-span-2 sm:col-span-1' : ''}
                  >
                    <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {stat.value}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Live Hyperframe Mini-Scrubber */}
            <HeroInteractivePreview onLaunchStudio={onLaunchStudio} />
          </div>
        </section>

        {/* 4 Workspace Pillars */}
        <section id="features" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-600">
              Four Integrated Workspaces
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Every tool you need — runnable directly in your browser.
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Jump straight into any workspace below with preloaded sample photography and video, or
              drop your own files to export immediately.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors shadow-xs"
                >
                  <div className="relative h-48 bg-[#080C16] overflow-hidden">
                    <img
                      src={pillar.image}
                      alt={pillar.alt}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-950/80 border border-white/15 text-[11px] font-mono text-slate-100 backdrop-blur-sm">
                      <Icon className="w-3.5 h-3.5 text-blue-400" />
                      <span>{pillar.badge}</span>
                    </span>
                  </div>
                  <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <h3 className="font-display text-xl font-bold text-slate-900">
                        {pillar.title}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        {pillar.description}
                      </p>
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => onLaunchStudio(pillar.mode)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-600 rounded-lg transition-colors"
                      >
                        <span>{pillar.cta}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3-Step Workflow */}
        <section id="workflow" className="scroll-mt-20 bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-600">
                  Zero-Upload Pipeline
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  From raw asset to production embed in three steps.
                </h2>
              </div>
              <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg self-start sm:self-auto">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>WCAG AA &amp; 0.00 CLS QA-Gated</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5"
                >
                  <span className="font-mono text-xs font-bold text-blue-600">
                    STEP {item.step}
                  </span>
                  <h3 className="font-display text-lg font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Unified Ecosystem Hub Banner */}
        <section id="ecosystem" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="rounded-2xl bg-[#080C16] text-white p-8 sm:p-10 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-mono text-blue-300">
                <Globe className="w-4 h-4" />
                <span>AVESCHEONG UNIFIED ECOSYSTEM HUB</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Explore the Interactive Map, 3D Cosmos &amp; Full Media Suite.
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                AvESLuTion Hyperframe is Stage 3 (Interactive Scenes) of the AvEsLution Creative
                &amp; Media Suite. Visit the central hub to discover all connected tools, live
                deployments, and open-source repositories.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={ECOSYSTEM_HUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-950 bg-white hover:bg-blue-50 rounded-xl transition-colors whitespace-nowrap"
              >
                <span>Visit avescheong Ecosystem Hub</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => onLaunchStudio('guided')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
              >
                <span>Launch App Now</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src="./assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
              alt="AvESLuTion logo"
              className="w-6 h-6 rounded-md"
            />
            <span className="font-medium text-slate-800">
              AvESLuTion Hyperframe v4.0 · MIT License
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onLaunchStudio('guided')}
              className="hover:text-slate-900 font-medium transition-colors"
            >
              Guided Studio
            </button>
            <button
              type="button"
              onClick={() => onLaunchStudio('composer')}
              className="hover:text-slate-900 font-medium transition-colors"
            >
              Page Composer
            </button>
            <a
              href={ECOSYSTEM_HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium"
            >
              <span>Ecosystem Hub</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={ALL_REPOS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-slate-900"
            >
              <span>All Repositories</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
