import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import {
  auditPromptHygiene,
  compileAllPromptsMarkdown,
  compileLockedCameraPrompt,
  stripUnsafePromptPhrases,
} from '../../utils/livingPromptCompiler';
import { triggerFileDownload } from '../../utils/mediaProcessor';

interface Step3PromptsProps {
  project: LivingProject;
  onUpdateProject: (patch: Partial<LivingProject>) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
  onNotify: (msg: string) => void;
}

export function Step3Prompts({
  project,
  onUpdateProject,
  onPrevStep,
  onNextStep,
  onNotify,
}: Step3PromptsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const compiledPrompts = useMemo(
    () => project.stages.map((_, idx) => compileLockedCameraPrompt(project, idx)),
    [project]
  );

  const hygieneByStage = useMemo(
    () => compiledPrompts.map((p) => auditPromptHygiene(p)),
    [compiledPrompts]
  );

  const totalFindings = hygieneByStage.reduce((sum, list) => sum + list.length, 0);

  const handleCopy = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify(`Copied ${label} to clipboard.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      onNotify('Clipboard unavailable — select and copy text directly.');
    }
  };

  const handleEditStagePrompt = (idx: number, nextText: string) => {
    const nextStages = project.stages.map((st, i) =>
      i === idx ? { ...st, customPrompt: nextText } : st
    );
    onUpdateProject({ stages: nextStages });
  };

  const handleStripAllUnsafe = () => {
    const nextStages = project.stages.map((st, idx) => {
      const current = compiledPrompts[idx];
      const cleaned = stripUnsafePromptPhrases(current);
      return cleaned !== current ? { ...st, customPrompt: cleaned } : st;
    });
    onUpdateProject({ stages: nextStages });
    onNotify('Stripped unsafe drift & frozen-particle phrases across all prompts.');
  };

  const handleDownloadPack = () => {
    const md = compileAllPromptsMarkdown(project);
    triggerFileDownload(
      `${project.slug}-prompt-pack.md`,
      new Blob([md], { type: 'text/markdown;charset=utf-8' })
    );
    onNotify('Downloaded 2-Stage Prompt Pack (.md).');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Step 3 of 8 · 2-Stage Anchor-Locked Prompt Pack
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-1">
            Compile Zero-Drift Prompts
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Generate Stage A (KF1 Master Anchor) first, verify it visually in Step 4, then attach KF1 as the locked-camera reference for KF2–KF{project.stages.length}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              handleCopy('all', compileAllPromptsMarkdown(project), 'All Prompts Pack (.md)')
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
            <span>Upload 4. Keyframes</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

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
                ? 'Prompt Hygiene Guard Passed — Zero Drift or Frozen-Particle Triggers'
                : `Prompt Hygiene Guard Flagged ${totalFindings} Unsafe Phrase${totalFindings === 1 ? '' : 's'}`}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {totalFindings === 0
                ? 'All prompts enforce locked camera geometry, clean open sky pockets, zero baked text, and zero frozen mid-air birds or loose leaves.'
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

      {/* Stage A & Stage B Prompt Cards */}
      <div className="space-y-4">
        {project.stages.map((stage, idx) => {
          const isMaster = idx === 0;
          const promptText = compiledPrompts[idx];
          const findings = hygieneByStage[idx];
          const copyKey = `kf-${idx}`;
          return (
            <article
              key={`${stage.stageId}-${idx}`}
              className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                    {isMaster
                      ? 'STAGE A · KF1 MASTER ANCHOR PROMPT'
                      : `STAGE B · KF${idx + 1} CHAINED LOCKED-CAMERA (ATTACH KF1 AS REFERENCE)`}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    KF{idx + 1} — {stage.label}{' '}
                    <span className="font-mono text-xs font-normal text-slate-500 tabular-nums">
                      ({stage.scrollPercent}% scroll)
                    </span>
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {stage.customPrompt && (
                    <button
                      type="button"
                      onClick={() => handleEditStagePrompt(idx, '')}
                      title="Revert to auto-compiled blueprint prompt"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Auto-Compile</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(copyKey, promptText, `KF${idx + 1} (${stage.label}) Prompt`)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white whitespace-nowrap"
                  >
                    {copiedId === copyKey ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === copyKey ? 'Copied' : `Copy KF${idx + 1} Prompt`}</span>
                  </button>
                </div>
              </div>

              <label htmlFor={`prompt-editor-${idx}`} className="sr-only">
                Prompt for KF{idx + 1} {stage.label}
              </label>
              <textarea
                id={`prompt-editor-${idx}`}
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
                    onClick={() =>
                      handleEditStagePrompt(idx, stripUnsafePromptPhrases(promptText))
                    }
                    className="px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-medium whitespace-nowrap"
                  >
                    Clean KF{idx + 1}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
