import React from 'react';
import {
  Check,
  Cloud,
  Download,
  FolderOpen,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  AiMode,
  GuidedStepId,
  StepCompletionMap,
  StudioMode,
  ThemeMode,
} from '../../types/livingHyperframe';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import { GoogleSignInButton } from './GoogleDriveSyncDrawer';

export const PIPELINE_STEPS: { id: GuidedStepId; shortLabel: string; title: string }[] = [
  { id: 1, shortLabel: '1. Ideas', title: 'Concept & Idea Scout' },
  { id: 2, shortLabel: '2. KF Plan', title: 'Scroll Arc & Blueprint' },
  { id: 3, shortLabel: '3. Prompt Studio', title: 'Gemini Image Prompt Studio & Return-Upload' },
  { id: 4, shortLabel: '4. Keyframes', title: 'Dual-Aspect KF1 Gate & Drift Audit' },
  { id: 5, shortLabel: '5. Masks', title: 'RGB Motion, 2.5D Occlusion & Spatial Emitter' },
  { id: 6, shortLabel: '6. Ambient FX', title: '60 FPS Living Atmosphere, Sprites & Energy VFX' },
  { id: 7, shortLabel: '7. Live Stage', title: 'Tactile Dual-Aspect Scroll Stage' },
  { id: 8, shortLabel: '8. QA & Export', title: 'Dual-Aspect QA & Packager' },
];

interface CommandBarProps {
  projectTitle: string;
  studioMode: StudioMode;
  onStudioModeChange: (mode: StudioMode) => void;
  aiMode: AiMode;
  onAiModeChange: (mode: AiMode) => void;
  directApiAvailable: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeStep: GuidedStepId;
  onSelectStep: (step: GuidedStepId) => void;
  completion: StepCompletionMap;
  projectCount: number;
  onSaveWork: () => void;
  onOpenProjects: () => void;
  onOpenProductSite: () => void;
  driveUser: GoogleAccountProfile | null;
  driveConnected: boolean;
  isSigningIn: boolean;
  onGoogleSignIn: () => void;
  onOpenDriveSync: () => void;
}

export function CommandBar({
  projectTitle,
  studioMode,
  onStudioModeChange,
  aiMode,
  onAiModeChange,
  directApiAvailable,
  theme,
  onToggleTheme,
  activeStep,
  onSelectStep,
  completion,
  projectCount,
  onSaveWork,
  onOpenProjects,
  onOpenProductSite,
  driveUser,
  driveConnected,
  isSigningIn,
  onGoogleSignIn,
  onOpenDriveSync,
}: CommandBarProps) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shrink-0">
      {/* Tier 1: Brand + Breadcrumb + Global Studio Controls */}
      <div className="h-14 px-2.5 sm:px-5 lg:px-6 flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
        {/* Left: Brand & Project Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenProductSite}
            title="View product overview"
            className="inline-flex items-center gap-2 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <img
              src="./assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
              alt="AvESLuTion logo"
              className="w-7 h-7 rounded-md shrink-0"
            />
            <span className="hidden sm:flex flex-col leading-none">
              <span className="font-display text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                AvESLuTion Hyperframe
              </span>
              <span className="text-[10px] font-mono font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap mt-0.5">
                v4.0 Multi-Act Studio
              </span>
            </span>
          </button>

          <span className="text-slate-300 dark:text-slate-700 hidden md:inline" aria-hidden="true">
            /
          </span>
          <span className="hidden md:inline text-xs font-medium text-slate-600 dark:text-slate-300 truncate max-w-[180px] lg:max-w-[260px]">
            {projectTitle}
          </span>
        </div>

        {/* Right: Mode Toggles, Theme, Save Work, Projects */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0">
          {/* Guided | Page Composer Mode Toggle */}
          <div
            role="group"
            aria-label="Workspace mode"
            className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => onStudioModeChange('guided')}
              aria-pressed={studioMode === 'guided'}
              className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                studioMode === 'guided'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Guided
            </button>
            <button
              type="button"
              onClick={() => onStudioModeChange('composer')}
              aria-pressed={studioMode === 'composer'}
              className={`px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                studioMode === 'composer'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span className="sm:hidden">Composer</span>
              <span className="hidden sm:inline">Page Composer</span>
            </button>
          </div>

          {/* Gemini Bridge | Direct API Toggle (desktop/tablet) */}
          <div
            role="group"
            aria-label="AI workflow mode"
            className="hidden lg:inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => onAiModeChange('bridge')}
              aria-pressed={aiMode === 'bridge'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                aiMode === 'bridge'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Gemini Bridge
            </button>
            <button
              type="button"
              onClick={() => onAiModeChange('direct')}
              aria-pressed={aiMode === 'direct'}
              title={
                directApiAvailable
                  ? 'Server GEMINI_API_KEY ready'
                  : 'Requires GEMINI_API_KEY in server environment'
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                aiMode === 'direct'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
              <span>Direct API</span>
            </button>
          </div>

          {/* Light / Dark Theme Switch */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            className="p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
          </button>

          {/* Save Work (.hfproj.json) */}
          <button
            type="button"
            onClick={onSaveWork}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save Work</span>
          </button>

          {/* Projects Drawer */}
          <button
            type="button"
            onClick={onOpenProjects}
            aria-label={`Projects (${projectCount})`}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Projects</span>
            <span className="font-mono tabular-nums text-[11px] opacity-90">({projectCount})</span>
          </button>

          {/* Google Account Sign-In / Drive Sync */}
          {driveConnected && driveUser ? (
            <button
              type="button"
              onClick={onOpenDriveSync}
              title={`Connected to Google Drive as ${driveUser.email || driveUser.displayName}`}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-200 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {driveUser.photoURL ? (
                <img
                  src={driveUser.photoURL}
                  alt={driveUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full shrink-0"
                />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span className="hidden md:inline max-w-[110px] truncate">
                {driveUser.displayName}
              </span>
              <span className="md:hidden">Drive</span>
            </button>
          ) : (
            <GoogleSignInButton
              compact
              onClick={driveUser ? onOpenDriveSync : onGoogleSignIn}
              disabled={isSigningIn}
              label={
                isSigningIn
                  ? 'Signing in...'
                  : driveUser
                    ? 'Reconnect Drive'
                    : 'Sign in with Google'
              }
            />
          )}
        </div>
      </div>

      {/* Tier 2: 8-Step Numbered Production Pipeline Rail (Guided Mode) */}
      {studioMode === 'guided' && (
        <nav
          aria-label="8-Step Production Pipeline"
          className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F6F7F9]/90 dark:bg-[#080C16]/90 px-3 sm:px-5 lg:px-6"
        >
          <ol className="flex items-center gap-1 overflow-x-auto py-2 no-scrollbar">
            {PIPELINE_STEPS.map((step) => {
              const isActive = activeStep === step.id;
              const isDone = completion[step.id];
              return (
                <li key={step.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectStep(step.id)}
                    aria-current={isActive ? 'step' : undefined}
                    title={step.title}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{step.shortLabel}</span>
                    {isDone && (
                      <span
                        aria-label="Completed"
                        className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${
                          isActive
                            ? 'bg-emerald-400/25 text-emerald-200'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
    </header>
  );
}
