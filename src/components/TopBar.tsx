import React from 'react';
import { Archive, Download, Loader2, Menu, Play } from 'lucide-react';
import type { MediaItem, WorkspaceTab } from '../types/hyperframe';

interface TopBarProps {
  activeTab: WorkspaceTab;
  activeItem: MediaItem | undefined;
  totalCount: number;
  pendingCount: number;
  isBatchRunning: boolean;
  isExportingBundle?: boolean;
  exportBundleLabel?: string;
  onOpenMobileMenu: () => void;
  onConvertAll: () => void;
  onExportBundle: () => void;
  onExportStoryZip?: () => void;
}

const TAB_LABELS: Record<WorkspaceTab, string> = {
  studio: 'Studio',
  director: 'Story Director',
  batch: 'Batch Queue',
  embed: 'Embed Builder',
};

export function TopBar({
  activeTab,
  activeItem,
  totalCount,
  pendingCount,
  isBatchRunning,
  isExportingBundle = false,
  exportBundleLabel = '',
  onOpenMobileMenu,
  onConvertAll,
  onExportBundle,
  onExportStoryZip,
}: TopBarProps) {
  const showConvertCta = activeTab !== 'embed' && activeTab !== 'director' && (pendingCount > 0 || isBatchRunning);
  const showStoryZipCta = activeTab === 'director' && Boolean(onExportStoryZip);

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
      {/* Zone 1: Contextual breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Menu className="w-5 h-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="inline-flex items-center gap-2 lg:hidden shrink-0">
            <img
              src="./assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
              alt="AvESLuTion logo"
              className="w-6 h-6 rounded-md shrink-0"
            />
            <span className="flex flex-col leading-none">
              <span className="font-display text-xs font-bold tracking-tight text-slate-900 whitespace-nowrap">
                AvESLuTion
              </span>
              <span className="text-[10px] font-mono font-medium text-blue-600 whitespace-nowrap mt-0.5">
                Hyperframe
              </span>
            </span>
          </span>
          <span className="text-slate-300 hidden sm:inline lg:hidden" aria-hidden="true">
            /
          </span>
          <span className="hidden lg:inline text-slate-500 whitespace-nowrap shrink-0">
            AvESLuTion
          </span>
          <span className="hidden lg:inline text-slate-300" aria-hidden="true">
            /
          </span>
          <span className="hidden sm:inline font-medium text-slate-900 whitespace-nowrap shrink-0">
            {TAB_LABELS[activeTab]}
          </span>
          {activeItem && activeTab !== 'batch' && activeTab !== 'director' && (
            <>
              <span className="text-slate-300 hidden md:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-500 truncate max-w-[160px] md:max-w-[260px] hidden md:inline">
                {activeItem.name}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Zone 2: Single primary action button */}
      <div className="flex items-center shrink-0">
        {showStoryZipCta ? (
          <button
            type="button"
            onClick={onExportStoryZip}
            disabled={totalCount === 0 || isExportingBundle}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Story Release .zip</span>
          </button>
        ) : showConvertCta ? (
          <button
            type="button"
            onClick={onConvertAll}
            disabled={isBatchRunning || totalCount === 0}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {isBatchRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Converting...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Convert All ({totalCount})</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onExportBundle}
            disabled={totalCount === 0 || isExportingBundle}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-500/80 disabled:cursor-wait rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            {isExportingBundle ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="tabular-nums">{exportBundleLabel || 'Packing Frames...'}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>
                  Export<span className="hidden sm:inline"> Embed Bundle</span>
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </header>
  );
}
