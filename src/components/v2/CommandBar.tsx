import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  FolderOpen,
  HelpCircle,
  Keyboard,
  Moon,
  MoreHorizontal,
  Pencil,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import type {
  AiMode,
  GuidedStepId,
  StepCompletionMap,
  StudioMode,
  ThemeMode,
} from '../../types/livingHyperframe';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import type { WorkspaceUiMode } from '../../utils/studioWorkspaceUtils';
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
  onRenameProject: (nextTitle: string) => void;
  studioMode: StudioMode;
  onStudioModeChange: (mode: StudioMode) => void;
  aiMode: AiMode;
  onAiModeChange: (mode: AiMode) => void;
  uiMode: WorkspaceUiMode;
  onUiModeChange: (mode: WorkspaceUiMode) => void;
  directApiAvailable: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  activeStep: GuidedStepId;
  onSelectStep: (step: GuidedStepId) => void;
  completion: StepCompletionMap;
  projectCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  saveStatus: 'idle' | 'saving' | 'saved';
  onSaveWork: () => void;
  onOpenProjects: () => void;
  onOpenProductSite: () => void;
  driveUser: GoogleAccountProfile | null;
  driveConnected: boolean;
  hasUnpushedDriveEdits?: boolean;
  isSigningIn: boolean;
  onGoogleSignIn: () => void;
  onOpenDriveSync: () => void;
  onOpenShortcuts?: () => void;
}

export function CommandBar({
  projectTitle,
  onRenameProject,
  studioMode,
  onStudioModeChange,
  aiMode,
  onAiModeChange,
  uiMode,
  onUiModeChange,
  directApiAvailable,
  theme,
  onToggleTheme,
  activeStep,
  onSelectStep,
  completion,
  projectCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  saveStatus,
  onSaveWork,
  onOpenProjects,
  onOpenProductSite,
  driveUser,
  driveConnected,
  hasUnpushedDriveEdits = false,
  isSigningIn,
  onGoogleSignIn,
  onOpenDriveSync,
  onOpenShortcuts,
}: CommandBarProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(projectTitle);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftTitle(projectTitle);
    setIsRenaming(false);
  }, [projectTitle]);

  useEffect(() => {
    if (isRenaming) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [isRenaming]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  const commitRename = () => {
    setIsRenaming(false);
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== projectTitle) {
      onRenameProject(trimmed);
    } else {
      setDraftTitle(projectTitle);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shrink-0">
      {/* Tier 1: Brand + Breadcrumb + Global Studio Controls */}
      <div className="h-14 px-2.5 sm:px-5 lg:px-6 flex items-center justify-between gap-1.5 sm:gap-3 min-w-0">
        {/* Left: Brand & Editable Project Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0 shrink">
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

          {isRenaming ? (
            <input
              ref={renameInputRef}
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraftTitle(projectTitle);
                  setIsRenaming(false);
                }
              }}
              aria-label="Rename active project"
              className="hidden md:block text-xs font-medium text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-900 border border-blue-500 rounded-md px-2 py-1 w-[170px] lg:w-[220px] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsRenaming(true)}
              title="Click to rename project"
              aria-label={`Rename project ${projectTitle}`}
              className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-1.5 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors min-w-0 max-w-[175px] lg:max-w-[230px] group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <span className="truncate">{projectTitle}</span>
              <Pencil className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity shrink-0" />
            </button>
          )}
        </div>

        {/* Right: Mode Toggles, Undo/Redo, Theme, Save Work, Projects, Google */}
        <div className="flex items-center gap-1 sm:gap-1.5 lg:gap-2 min-w-0 shrink-0">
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

          {/* Gemini Bridge | Direct API Toggle (desktop) */}
          <div
            role="group"
            aria-label="AI workflow mode"
            className="hidden xl:inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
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

          {/* Undo / Redo */}
          <div
            role="group"
            aria-label="Edit history"
            className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo last edit"
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo edit"
              title="Redo (Ctrl+Shift+Z)"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Light / Dark Theme Switch */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            className="p-1.5 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>

          {/* Keyboard Shortcuts (?) Quick Trigger (desktop) */}
          {onOpenShortcuts && (
            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden lg:inline-flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          )}

          {/* Save Work (.hfproj.json) with subtle auto-save cue */}
          <button
            type="button"
            onClick={onSaveWork}
            title={
              saveStatus === 'saving'
                ? 'Auto-saving changes locally — click to download backup'
                : 'Changes auto-saved locally — click to download .hfproj.json backup'
            }
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {saveStatus === 'saved' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {saveStatus === 'saving'
                ? 'Saving...'
                : saveStatus === 'saved'
                  ? 'Saved'
                  : 'Save Work'}
            </span>
          </button>

          {/* My Projects Drawer */}
          <button
            type="button"
            onClick={onOpenProjects}
            aria-label={`My Projects (${projectCount})`}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Projects</span>
            <span className="font-mono tabular-nums text-[11px] opacity-90">({projectCount})</span>
          </button>

          {/* Google Account Sign-In / Drive Sync + Cloud Freshness Indicator */}
          <div className="inline-flex items-center gap-1.5 shrink-0">
            {hasUnpushedDriveEdits && (
              <button
                type="button"
                onClick={driveUser ? onOpenDriveSync : onGoogleSignIn}
                data-testid="drive-unpushed-badge"
                title="Local edits are newer than your last Google Drive save — click to push latest changes"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 text-[11px] font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap shrink-0"
              >
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                />
                <span className="hidden lg:inline">Unpushed edits</span>
                <span className="lg:hidden">Sync</span>
              </button>
            )}
            {driveConnected && driveUser ? (
              <button
                type="button"
                onClick={onOpenDriveSync}
                title={
                  hasUnpushedDriveEdits
                    ? `Connected as ${driveUser.email || driveUser.displayName} · Unpushed local edits`
                    : `Connected to Google Drive as ${driveUser.email || driveUser.displayName}`
                }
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

          {/* Compact More / Workspace Options Menu (Full Mobile/Tablet Parity + Simple/Advanced Mode) */}
          <div ref={moreMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label="More workspace options"
              title="More workspace options (Simple/Advanced view, AI mode, Save backup)"
              className={`p-1.5 sm:p-2 rounded-lg border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                moreMenuOpen
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            {moreMenuOpen && (
              <div
                role="menu"
                aria-label="Workspace options"
                className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1525] shadow-xl p-3 space-y-3 z-50"
              >
                {/* Interface Complexity: Simple vs Advanced */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Studio Interface</span>
                    </span>
                    <span className="text-[10px] font-mono uppercase text-slate-400">
                      {uiMode}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Interface complexity"
                    className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => onUiModeChange('simple')}
                      aria-pressed={uiMode === 'simple'}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        uiMode === 'simple'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Simple
                    </button>
                    <button
                      type="button"
                      onClick={() => onUiModeChange('advanced')}
                      aria-pressed={uiMode === 'advanced'}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        uiMode === 'advanced'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Advanced
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {uiMode === 'simple'
                      ? 'Plain-English labels with drift math, cutout polygons, and embed code tucked away.'
                      : 'Shows full drift math, 2.5D cutout/emitter tabs, and developer embed snippets.'}
                  </p>
                </div>

                {/* AI Workflow Mode (especially helpful on mobile & tablet < xl) */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>AI Workflow Mode</span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {aiMode === 'direct' ? 'Direct API' : 'Bridge'}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="AI workflow mode menu"
                    className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => onAiModeChange('bridge')}
                      aria-pressed={aiMode === 'bridge'}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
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
                      className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        aiMode === 'direct'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span>Direct API</span>
                    </button>
                  </div>
                </div>

                {/* Quick Actions (Undo/Redo & Save Work accessible on mobile/tablet too) */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canUndo}
                      onClick={() => {
                        onUndo();
                        setMoreMenuOpen(false);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!canRedo}
                      onClick={() => {
                        onRedo();
                        setMoreMenuOpen(false);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                      <span>Redo</span>
                    </button>
                  </div>
                  {onOpenShortcuts && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onOpenShortcuts();
                        setMoreMenuOpen(false);
                      }}
                      className="w-full inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Keyboard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Keyboard Shortcuts</span>
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-mono">
                        ?
                      </kbd>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSaveWork();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Download className="w-3.5 h-3.5" />
                      <span>Save Work (.hfproj.json)</span>
                    </span>
                    <kbd className="text-[10px] font-mono opacity-80">Ctrl+S</kbd>
                  </button>
                </div>
              </div>
            )}
          </div>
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
                    title={`${step.title} (Alt+${step.id})`}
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
