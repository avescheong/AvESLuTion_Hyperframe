import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Layers,
  Monitor,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AmbientFxSettings,
  LivingProject,
  NativeAspectKey,
} from '../../types/livingHyperframe';
import {
  createDefaultSpriteEmitter,
  ensureDualAspectSets,
} from '../../utils/livingCatalog';
import {
  auditPromptHygiene,
  compileAllPromptsMarkdown,
  compileLockedCameraPrompt,
  compileSpriteCutoutPrompt,
  compileSubjectReferencePrompt,
  getProjectProgressionMode,
  stripUnsafePromptPhrases,
} from '../../utils/livingPromptCompiler';
import {
  auditKeyframePairInBrowser,
  normalizeImageToWebp,
} from '../../utils/driftAuditor';
import { formatBytes } from '../../utils/hyperframeMath';
import { triggerFileDownload } from '../../utils/mediaProcessor';
import { ingestSpriteCutoutInBrowser } from '../../utils/spriteCutout';
import { findNextPasteSlotIndex } from '../../utils/studioWorkspaceUtils';

type PromptStudioTab = 'subject-ref' | '16:9' | '9:16' | 'sprites';

interface Step3PromptsProps {
  project: LivingProject;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onUpdateFx: (patch: Partial<AmbientFxSettings>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify: (msg: string) => void;
}

export function Step3Prompts({
  project,
  onUpdateProject,
  onUpdateFx,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step3PromptsProps) {
  const mode = getProjectProgressionMode(project);
  const dualSets = useMemo(() => ensureDualAspectSets(project), [project]);

  const [activeTab, setActiveTab] = useState<PromptStudioTab>(() =>
    mode === 'subject-outpaint'
      ? 'subject-ref'
      : project.aspectRatio === '9:16'
        ? '9:16'
        : '16:9'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [focusedUploadSlot, setFocusedUploadSlot] = useState<number>(0);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [subjectHint, setSubjectHint] = useState<string>(project.conceptSummary);
  const [subjectAspect, setSubjectAspect] = useState<NativeAspectKey>('16:9');
  const [spriteSubject, setSpriteSubject] = useState<string>(
    'photorealistic jagged volcanic obsidian space rock asteroid fragment'
  );
  const [spriteBackdrop, setSpriteBackdrop] = useState<'pure-black' | 'pure-white'>('pure-black');
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  useEffect(() => {
    setSubjectHint(project.conceptSummary);
    const initialStages =
      activeTab === '9:16' ? dualSets['9:16'].stages : dualSets['16:9'].stages;
    const firstEmpty = initialStages.findIndex((s) => !s.imageSrc);
    setFocusedUploadSlot(firstEmpty >= 0 ? firstEmpty : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.conceptSummary]);

  useEffect(() => {
    if (activeTab !== '16:9' && activeTab !== '9:16') return;
    const stagesForTab = dualSets[activeTab].stages;
    const firstEmpty = stagesForTab.findIndex((s) => !s.imageSrc);
    if (firstEmpty >= 0) {
      setFocusedUploadSlot(firstEmpty);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  useEffect(() => {
    setFocusedUploadSlot((prev) => Math.max(0, Math.min(prev, Math.max(0, project.stages.length - 1))));
  }, [project.stages.length]);

  const activeAspectForPrompts: NativeAspectKey =
    activeTab === '9:16' ? '9:16' : '16:9';

  const compiledPrompts = useMemo(
    () =>
      project.stages.map((_, idx) =>
        compileLockedCameraPrompt(project, idx, activeAspectForPrompts)
      ),
    [activeAspectForPrompts, project]
  );

  const hygieneByStage = useMemo(
    () => compiledPrompts.map((p) => auditPromptHygiene(p)),
    [compiledPrompts]
  );

  const totalFindings = hygieneByStage.reduce((sum, list) => sum + list.length, 0);

  const count16x9 = dualSets['16:9'].stages.filter((s) => Boolean(s.imageSrc)).length;
  const count9x16 = dualSets['9:16'].stages.filter((s) => Boolean(s.imageSrc)).length;
  const spriteList = project.fx.spriteEmitter?.sprites ?? [];

  const handleCopy = async (id: string, text: string, label: string, nextFocusIdx?: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      if (typeof nextFocusIdx === 'number') {
        setFocusedUploadSlot(nextFocusIdx);
      }
      onNotify(`Copied ${label} — generate in Gemini, then come back & paste (Ctrl+V) or drop here.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2400);
    } catch {
      onNotify('Clipboard unavailable — select and copy text directly.');
    }
  };

  const handleEditStagePrompt = (idx: number, nextText: string) => {
    const sets = ensureDualAspectSets(project);
    const targetSet = sets[activeAspectForPrompts];
    const nextAspectStages = targetSet.stages.map((st, i) =>
      i === idx ? { ...st, customPrompt: nextText } : st
    );
    const nextAspectSets = {
      ...sets,
      [activeAspectForPrompts]: {
        ...targetSet,
        stages: nextAspectStages,
      },
    };
    const patch: Partial<LivingProject> = {
      aspectSets: nextAspectSets,
    };
    if (activeAspectForPrompts === '16:9') {
      patch.stages = project.stages.map((st, i) =>
        i === idx ? { ...st, customPrompt: nextText } : st
      );
    }
    onUpdateProject(patch);
  };

  const handleStripAllUnsafe = () => {
    const sets = ensureDualAspectSets(project);
    const targetSet = sets[activeAspectForPrompts];
    const nextAspectStages = targetSet.stages.map((st, idx) => {
      const current = compiledPrompts[idx];
      const cleaned = stripUnsafePromptPhrases(current);
      return cleaned !== current ? { ...st, customPrompt: cleaned } : st;
    });
    const nextAspectSets = {
      ...sets,
      [activeAspectForPrompts]: {
        ...targetSet,
        stages: nextAspectStages,
      },
    };
    const patch: Partial<LivingProject> = {
      aspectSets: nextAspectSets,
    };
    if (activeAspectForPrompts === '16:9') {
      patch.stages = project.stages.map((st, idx) => {
        const current = compiledPrompts[idx];
        const cleaned = stripUnsafePromptPhrases(current);
        return cleaned !== current ? { ...st, customPrompt: cleaned } : st;
      });
    }
    onUpdateProject(patch);
    onNotify(`Stripped unsafe drift & frozen-particle phrases across ${activeAspectForPrompts} prompts.`);
  };

  const handleDownloadPack = () => {
    const md = [
      compileAllPromptsMarkdown(project, '16:9'),
      '',
      '---',
      '',
      compileAllPromptsMarkdown(project, '9:16'),
    ].join('\n');
    triggerFileDownload(
      `${project.slug}-dual-aspect-prompt-pack.md`,
      new Blob([md], { type: 'text/markdown;charset=utf-8' })
    );
    onNotify('Downloaded Dual-Aspect Gemini Image Prompt Pack (.md).');
  };

  // Return-Upload: Subject Reference image back into project
  const handleUploadSubjectRef = useCallback(
    async (file: File | Blob) => {
      setUploadingKey('subject-ref');
      try {
        const dims = subjectAspect === '9:16' ? { w: 720, h: 1280 } : { w: 1376, h: 768 };
        const encoded = await normalizeImageToWebp(file, dims.w, dims.h, 0.93);
        onUpdateProject({ outpaintReferenceSrc: encoded.dataUrl });
        onNotify(`Uploaded Subject Reference (${encoded.width}×${encoded.height} WebP · ${formatBytes(encoded.bytes)}).`);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to decode subject reference image.');
      } finally {
        setUploadingKey(null);
      }
    },
    [onNotify, onUpdateProject, subjectAspect]
  );

  // Return-Upload: Keyframe directly into 16:9 or 9:16 aspect set from the Prompt Studio card
  const handleUploadKeyframe = useCallback(
    async (aspect: NativeAspectKey, slotIdx: number, file: File | Blob) => {
      const uploadId = `${aspect}-${slotIdx}`;
      setUploadingKey(uploadId);
      try {
        const dims = aspect === '9:16' ? { w: 720, h: 1280 } : { w: 1376, h: 768 };
        const encoded = await normalizeImageToWebp(file, dims.w, dims.h, 0.93);
        const sets = ensureDualAspectSets(project);
        const targetSet = sets[aspect];

        const updatedStages = targetSet.stages.map((st, i) =>
          i === slotIdx
            ? {
                ...st,
                imageSrc: encoded.dataUrl,
                imageBytes: encoded.bytes,
                imageWidth: encoded.width,
                imageHeight: encoded.height,
                driftOverride: false,
              }
            : st
        );

        const anchorSrc = updatedStages[0]?.imageSrc;
        if (slotIdx === 0) {
          updatedStages[0] = {
            ...updatedStages[0],
            drift: {
              mae: 0,
              edgeCorrelation: 1,
              status: 'locked',
              auditedAt: Date.now(),
              source: 'computed',
            },
          };
        } else if (anchorSrc) {
          try {
            const metrics = await auditKeyframePairInBrowser(
              anchorSrc,
              encoded.dataUrl,
              aspect === '9:16' ? null : project.mask.maskDataUrl
            );
            updatedStages[slotIdx] = { ...updatedStages[slotIdx], drift: metrics };
          } catch {
            // keep image even if audit fails
          }
        }

        const nextAspectSets = {
          ...sets,
          [aspect]: {
            ...targetSet,
            stages: updatedStages,
          },
        };

        const has16x9Images = nextAspectSets['16:9'].stages.some((s) => Boolean(s.imageSrc));
        const patch: Partial<LivingProject> = {
          aspectSets: nextAspectSets,
          stages: aspect === '16:9' || !has16x9Images ? updatedStages : nextAspectSets['16:9'].stages,
        };
        if (slotIdx > 0 || updatedStages.filter((s) => s.imageSrc).length >= 2) {
          patch.kf1Gate = {
            zeroStrayText: true,
            cleanCopyPocket: true,
            zeroFrozenParticles: true,
          };
        }

        onUpdateProject(patch);
        const nextSlot = findNextPasteSlotIndex(updatedStages, slotIdx, 0);
        setFocusedUploadSlot(nextSlot);
        const hasMoreEmpty = updatedStages.some((s) => !s.imageSrc);
        onNotify(
          `Uploaded ${aspect} KF${slotIdx + 1} (${encoded.width}×${encoded.height} WebP · ${formatBytes(encoded.bytes)}).${
            hasMoreEmpty ? ` Next paste → KF${nextSlot + 1}.` : ''
          }`
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to encode returned image.');
      } finally {
        setUploadingKey(null);
      }
    },
    [onNotify, onUpdateProject, project]
  );

  // Return-Upload: Sprite cutout image back into Step 6 Sprite Emitter
  const handleUploadSpriteFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (list.length === 0) return;
      setUploadingKey('sprites');
      try {
        const ingested = await Promise.all(
          list.map((f, idx) =>
            ingestSpriteCutoutInBrowser(f, f.name || `Sprite ${idx + 1}`, spriteBackdrop)
          )
        );
        const existing = project.fx.spriteEmitter ?? createDefaultSpriteEmitter();
        onUpdateFx({
          spriteEmitter: {
            ...existing,
            enabled: true,
            sprites: [...existing.sprites, ...ingested],
          },
        });
        onNotify(
          `Added ${ingested.length} transparent sprite cutout${ingested.length === 1 ? '' : 's'} to Step 6 Shatter Physics.`
        );
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Sprite cutout upload failed.');
      } finally {
        setUploadingKey(null);
      }
    },
    [onNotify, onUpdateFx, project.fx.spriteEmitter, spriteBackdrop]
  );

  const handleRemoveSprite = (spriteId: string) => {
    const existing = project.fx.spriteEmitter ?? createDefaultSpriteEmitter();
    onUpdateFx({
      spriteEmitter: {
        ...existing,
        sprites: existing.sprites.filter((sp) => sp.id !== spriteId),
      },
    });
  };

  // Global Ctrl+V paste return-upload right into the active Prompt Studio tab & focused slot!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          if (activeTab === 'subject-ref') {
            handleUploadSubjectRef(blob);
          } else if (activeTab === 'sprites') {
            const file = new File([blob], `pasted-sprite-${Date.now()}.png`, { type: blob.type });
            handleUploadSpriteFiles([file]);
          } else {
            handleUploadKeyframe(activeTab, focusedUploadSlot, blob);
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    activeTab,
    focusedUploadSlot,
    handleUploadKeyframe,
    handleUploadSpriteFiles,
    handleUploadSubjectRef,
  ]);

  const subjectRefPrompt = useMemo(
    () => compileSubjectReferencePrompt(project, subjectHint, subjectAspect),
    [project, subjectAspect, subjectHint]
  );

  const activeSetStages =
    activeTab === '9:16' ? dualSets['9:16'].stages : dualSets['16:9'].stages;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 3 of 8 · Gemini Image Prompt Studio &amp; Return-Upload Hub
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Generate Image Prompts &amp; Upload Back Here
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
            Zero paid API key required. Copy any tailored prompt below, generate the image in Gemini during brainstorming, then come right back and drop or <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[11px]">Ctrl+V</kbd> paste it straight into its slot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://gemini.google.com/app"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/80 dark:hover:bg-blue-950/70 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Gemini</span>
          </a>
          <button
            type="button"
            onClick={() =>
              handleCopy(
                'all',
                [
                  compileAllPromptsMarkdown(project, '16:9'),
                  '',
                  '---',
                  '',
                  compileAllPromptsMarkdown(project, '9:16'),
                ].join('\n'),
                'Full Dual-Aspect Prompt Pack (.md)'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {copiedId === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Copy All (.md)</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPack}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download .md</span>
          </button>
          <button
            type="button"
            onClick={onPrevStep}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
          >
            <span>Audit 4. Keyframes</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 4-Step Round-Trip Guide Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            step: '01',
            title: 'Copy Exact Prompt',
            desc:
              mode === 'lighting-only'
                ? 'Locked-camera anchor prompts keep geometry pixel-stable.'
                : 'Sequential KF(n-1) → KF(n) prompts add 1 pure geometric layer at a time.',
          },
          {
            step: '02',
            title: 'Generate in Gemini',
            desc: 'Attach the indicated reference image in Gemini and generate at full resolution.',
          },
          {
            step: '03',
            title: 'Upload / Ctrl+V Back Here',
            desc: 'Drop or paste the image directly onto the matching card — auto-encoded to WebP 0.93.',
          },
          {
            step: '04',
            title: 'Dual-Aspect Ready',
            desc: `Synced live: 16:9 (${count16x9}/${project.stages.length}), 9:16 (${count9x16}/${project.stages.length}), Sprites (${spriteList.length}).`,
          },
        ].map((item) => (
          <div
            key={item.step}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1525] p-3.5"
          >
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold text-blue-600 dark:text-blue-400">
                {item.step}
              </span>
              <h2 className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {item.desc}
            </p>
          </div>
        ))}
      </section>

      {/* Asset Pack Tab Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-3">
        <div role="tablist" aria-label="Image prompt asset packs" className="flex flex-wrap gap-1.5">
          {(
            [
              {
                id: 'subject-ref' as const,
                label: 'Subject / Concept Ref',
                count: project.outpaintReferenceSrc ? '1/1' : '0/1',
                icon: ImagePlus,
              },
              {
                id: '16:9' as const,
                label: '16:9 Desktop Chain',
                count: `${count16x9}/${project.stages.length}`,
                icon: Monitor,
              },
              {
                id: '9:16' as const,
                label: '9:16 Mobile Chain',
                count: `${count9x16}/${project.stages.length}`,
                icon: Smartphone,
              },
              {
                id: 'sprites' as const,
                label: 'Sprite Cutouts (FX)',
                count: `${spriteList.length}`,
                icon: Layers,
              },
            ]
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                    selected
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {(activeTab === '16:9' || activeTab === '9:16') && (
            <span
              data-testid="step3-next-paste-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
            >
              <span>Next paste → KF{focusedUploadSlot + 1}</span>
              <kbd className="px-1 rounded bg-white/80 dark:bg-slate-900/80 text-[10px]">Ctrl+V</kbd>
            </span>
          )}
          <span className="hidden sm:inline">
            MODE: <span className="font-semibold text-blue-600 dark:text-blue-400 uppercase">{mode}</span>
          </span>
        </div>
      </section>

      {/* TAB 1: Brainstorm Subject / Concept Reference Prompt + Return-Upload */}
      {activeTab === 'subject-ref' && (
        <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                  OPTIONAL BRAINSTORM ANCHOR · SUBJECT / HERO REFERENCE
                </span>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  Generate Your Locked Hero Subject or Base Scene
                </h2>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
                {(['16:9', '9:16'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setSubjectAspect(ar)}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold ${
                      subjectAspect === ar
                        ? 'bg-slate-900 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="subject-direction-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Hero Subject / Character / Product Direction
              </label>
              <textarea
                id="subject-direction-input"
                rows={2}
                value={subjectHint}
                onChange={(e) => setSubjectHint(e.target.value)}
                placeholder="e.g. Half-body futuristic cyber-mage anchored on the right edge facing slightly left, obsidian armor, dark volcanic temple backdrop..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-mono uppercase text-slate-500">
                  Compiled Gemini Image Prompt
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('subject-ref', subjectRefPrompt, 'Subject Reference Prompt')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white"
                >
                  {copiedId === 'subject-ref' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'subject-ref' ? 'Copied' : 'Copy Subject Prompt'}</span>
                </button>
              </div>
              <textarea
                readOnly
                rows={5}
                aria-label="Subject reference image prompt"
                value={subjectRefPrompt}
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between gap-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId('subject-ref');
              }}
              onDragLeave={() => setDragOverId(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverId(null);
                const f = e.dataTransfer?.files?.[0];
                if (f) handleUploadSubjectRef(f);
              }}
              className={`relative aspect-video rounded-xl overflow-hidden border-2 border-dashed flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-950 transition-colors ${
                dragOverId === 'subject-ref'
                  ? 'border-blue-500 ring-2 ring-blue-500/30'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              {project.outpaintReferenceSrc ? (
                <>
                  <img
                    src={project.outpaintReferenceSrc}
                    alt="Uploaded Subject Reference"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateProject({ outpaintReferenceSrc: null })}
                    aria-label="Remove subject reference"
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/80 text-white hover:bg-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <div className="p-4 text-center space-y-1.5">
                  <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Return-Upload Subject Reference
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Drop image here or press Ctrl+V after generating in Gemini
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex-1 cursor-pointer inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploadingKey === 'subject-ref'
                    ? 'Encoding WebP...'
                    : project.outpaintReferenceSrc
                      ? 'Replace Reference'
                      : 'Upload Reference Back Here'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadSubjectRef(f);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => setActiveTab('16:9')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>Next: 16:9 Chain</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2 & TAB 3: 16:9 Desktop & 9:16 Mobile Progressive Keyframe Prompt + Return-Upload Chains */}
      {(activeTab === '16:9' || activeTab === '9:16') && (
        <div className="space-y-4">
          {/* Prompt Hygiene Guard Status Bar */}
          <section
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              totalFindings === 0
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
            }`}
          >
            <div className="flex items-start gap-3">
              {totalFindings === 0 ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                  {totalFindings === 0
                    ? `Prompt Hygiene Guard Passed (${activeTab} Native Chain)`
                    : `Prompt Hygiene Guard Flagged ${totalFindings} Unsafe Phrase${totalFindings === 1 ? '' : 's'}`}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {totalFindings === 0
                    ? mode === 'lighting-only'
                      ? 'Enforces locked camera geometry, clean sky copy pocket, zero baked text, and zero frozen mid-air particles.'
                      : 'Enforces sequential KF(n-1) → KF(n) chaining, locked foreground silhouette, strictly text-free pure sacred geometry, and zero frozen particles.'
                    : 'Detected camera movement, baked text, or frozen mid-air particle phrases that cause double-ghosting against Step 6 live FX.'}
                </p>
              </div>
            </div>
            {totalFindings > 0 && (
              <button
                type="button"
                onClick={handleStripAllUnsafe}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Strip Unsafe Phrases</span>
              </button>
            )}
          </section>

          {/* Per-Stage Prompt + Inline Return-Upload Cards */}
          <div className="space-y-4">
            {project.stages.map((stage, idx) => {
              const isMaster = idx === 0;
              const promptText = compiledPrompts[idx];
              const findings = hygieneByStage[idx];
              const copyKey = `${activeTab}-kf-${idx}`;
              const slotStage = activeSetStages[idx] ?? stage;
              const isFocused = focusedUploadSlot === idx;
              const attachBadge = isMaster
                ? mode === 'subject-outpaint'
                  ? 'ATTACH SUBJECT REFERENCE → OUTPAINT KF1'
                  : `STAGE A · GENERATE ${activeTab} KF1 MASTER ANCHOR`
                : mode === 'lighting-only'
                  ? `STAGE B · ATTACH ${activeTab} KF1 AS LOCKED-CAMERA REFERENCE`
                  : `STAGE B · SEQUENTIAL CHAIN — ATTACH ${activeTab} KF${idx} (${project.stages[idx - 1]?.label || `Stage ${idx}`})`;

              return (
                <article
                  key={`${activeTab}-${stage.stageId}-${idx}`}
                  onClick={() => setFocusedUploadSlot(idx)}
                  className={`bg-white dark:bg-[#0E1525] border rounded-xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 transition-colors ${
                    isFocused
                      ? 'border-blue-600 ring-1 ring-blue-600/25'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {/* Left: Prompt Copy & Edit */}
                  <div className="lg:col-span-8 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {attachBadge}
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                          {activeTab} KF{idx + 1} — {stage.label}{' '}
                          <span className="font-mono text-xs font-normal text-slate-500 tabular-nums">
                            ({stage.scrollPercent}% scroll)
                          </span>
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {Boolean(
                          slotStage.customPrompt ||
                            (activeAspectForPrompts === '16:9' && stage.customPrompt)
                        ) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEditStagePrompt(idx, '');
                            }}
                            title="Revert to auto-compiled blueprint prompt"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Auto-Compile</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopy(
                              copyKey,
                              promptText,
                              `${activeTab} KF${idx + 1} (${stage.label}) Prompt`,
                              idx
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white whitespace-nowrap"
                        >
                          {copiedId === copyKey ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedId === copyKey ? 'Copied Prompt' : `Copy KF${idx + 1} Prompt`}
                          </span>
                        </button>
                      </div>
                    </div>

                    <label htmlFor={`prompt-editor-${activeTab}-${idx}`} className="sr-only">
                      Prompt for {activeTab} KF{idx + 1} {stage.label}
                    </label>
                    <textarea
                      id={`prompt-editor-${activeTab}-${idx}`}
                      rows={isMaster ? 5 : 4}
                      value={promptText}
                      onChange={(e) => handleEditStagePrompt(idx, e.target.value)}
                      className="w-full px-3.5 py-2.5 text-xs leading-relaxed font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />

                    {findings.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-xs text-amber-700 dark:text-amber-300 space-y-0.5">
                          {findings.map((f) => (
                            <div key={`${f.category}-${f.phrase}`}>
                              Flagged <span className="font-mono font-semibold">&ldquo;{f.phrase}&rdquo;</span> — {f.reason}
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEditStagePrompt(idx, stripUnsafePromptPhrases(promptText));
                          }}
                          className="px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-medium whitespace-nowrap"
                        >
                          Clean KF{idx + 1}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Right: Inline Return-Upload Slot (Chibi-Studio style) */}
                  <div className="lg:col-span-4 flex flex-col justify-between gap-2.5">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverId(copyKey);
                      }}
                      onDragLeave={() => setDragOverId(null)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverId(null);
                        const f = e.dataTransfer?.files?.[0];
                        if (f) handleUploadKeyframe(activeTab, idx, f);
                      }}
                      className={`relative rounded-xl overflow-hidden border-2 border-dashed bg-slate-100 dark:bg-slate-950 flex items-center justify-center transition-colors ${
                        activeTab === '9:16' ? 'aspect-[9/12] max-h-56 mx-auto w-40' : 'aspect-video w-full'
                      } ${
                        dragOverId === copyKey
                          ? 'border-blue-500 ring-2 ring-blue-500/30'
                          : slotStage.imageSrc
                            ? 'border-emerald-500/70 border-solid'
                            : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {slotStage.imageSrc ? (
                        <img
                          src={slotStage.imageSrc}
                          alt={`${activeTab} KF${idx + 1} ${stage.label}`}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="p-3 text-center space-y-1">
                          <Upload className="w-4 h-4 text-slate-400 mx-auto" />
                          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Return-Upload {activeTab} KF{idx + 1}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Drop file or click card + Ctrl+V
                          </p>
                        </div>
                      )}
                      {slotStage.imageSrc && (
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-[10px] font-mono text-white">
                          READY
                        </span>
                      )}
                      {isFocused && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-blue-600/95 text-[10px] font-mono font-semibold text-white">
                          Next paste · Ctrl+V
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {slotStage.imageWidth && slotStage.imageHeight
                          ? `${slotStage.imageWidth}×${slotStage.imageHeight}${slotStage.imageBytes ? ` · ${formatBytes(slotStage.imageBytes)}` : ''}`
                          : activeTab === '9:16'
                            ? 'Target 720×1280 WebP'
                            : 'Target 1376×768 WebP'}
                      </span>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>
                          {uploadingKey === `${activeTab}-${idx}`
                            ? 'Encoding...'
                            : slotStage.imageSrc
                              ? 'Replace'
                              : 'Upload Back'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadKeyframe(activeTab, idx, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: Transparent Sprite Cutout Prompts + Return-Upload to Step 6 */}
      {activeTab === 'sprites' && (
        <div className="space-y-4">
          <section className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex-1 space-y-2">
                <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                  SPRITE PACK PROMPT GENERATOR · SHATTER PHYSICS CUTOUTS
                </span>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Generate Isolated Floating Sprites &amp; Auto-Cutout Back Here
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
                  <div className="sm:col-span-8">
                    <label
                      htmlFor="sprite-subject-input"
                      className="block text-[11px] font-mono uppercase text-slate-500 mb-1"
                    >
                      Sprite Object Description
                    </label>
                    <input
                      id="sprite-subject-input"
                      type="text"
                      value={spriteSubject}
                      onChange={(e) => setSpriteSubject(e.target.value)}
                      placeholder="e.g. jagged volcanic obsidian space rock asteroid fragment, glowing amethyst shard..."
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <span className="block text-[11px] font-mono uppercase text-slate-500 mb-1">
                      Cutout Backdrop Key
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['pure-black', 'Pure Black #000'],
                          ['pure-white', 'Pure White #FFF'],
                        ] as const
                      ).map(([bgKey, bgLabel]) => (
                        <button
                          key={bgKey}
                          type="button"
                          onClick={() => setSpriteBackdrop(bgKey)}
                          className={`px-2 py-2 rounded-lg border text-[11px] font-semibold ${
                            spriteBackdrop === bgKey
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {bgLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <label className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap shrink-0">
                <Upload className="w-4 h-4" />
                <span>
                  {uploadingKey === 'sprites'
                    ? 'Cutting Out Alpha...'
                    : 'Upload & Auto-Cutout Sprites'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleUploadSpriteFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {/* Uploaded Sprite Gallery */}
            {spriteList.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-[11px] font-mono uppercase text-slate-500 mb-2">
                  Uploaded Transparent Sprite Pack ({spriteList.length} Ready for Step 6 Shatter Physics)
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {spriteList.map((sp) => (
                    <div
                      key={sp.id}
                      className="relative w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:12px_12px] p-1.5 flex items-center justify-center"
                    >
                      <img
                        src={sp.dataUrl}
                        alt={sp.name}
                        className="max-w-full max-h-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSprite(sp.id)}
                        aria-label={`Remove sprite ${sp.name}`}
                        className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-slate-900 text-white hover:bg-red-600"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((vIdx) => {
              const prompt = compileSpriteCutoutPrompt(
                spriteSubject,
                vIdx,
                spriteBackdrop,
                project.title
              );
              const copyKey = `sprite-${vIdx}`;
              return (
                <article
                  key={copyKey}
                  className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Sprite Variant #{vIdx + 1} ({spriteBackdrop === 'pure-black' ? '#000 Key' : '#FFF Key'})
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopy(copyKey, prompt, `Sprite Variant #${vIdx + 1} Prompt`)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
                    >
                      {copiedId === copyKey ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === copyKey ? 'Copied' : 'Copy Prompt'}</span>
                    </button>
                  </div>
                  <textarea
                    readOnly
                    rows={4}
                    aria-label={`Sprite variant ${vIdx + 1} prompt`}
                    value={prompt}
                    className="w-full px-3 py-2 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                  />
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
