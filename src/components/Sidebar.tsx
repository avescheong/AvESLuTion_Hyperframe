import React from 'react';
import {
  ArrowLeft,
  Clapperboard,
  Code2,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Layers,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { MediaItem, WorkspaceTab } from '../types/hyperframe';
import { computeSavings, formatBytes } from '../utils/hyperframeMath';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  items: MediaItem[];
  sceneCount?: number;
  selectedId: string | null;
  onSelectItem: (id: string) => void;
  onTriggerUpload: () => void;
  onOpenProductSite?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'studio', label: 'Studio', icon: SlidersHorizontal },
  { id: 'director', label: 'Story Director', icon: Clapperboard },
  { id: 'batch', label: 'Batch Queue', icon: Layers },
  { id: 'embed', label: 'Embed Builder', icon: Code2 },
];

export function Sidebar({
  activeTab,
  onTabChange,
  items,
  sceneCount = 0,
  selectedId,
  onSelectItem,
  onTriggerUpload,
  onOpenProductSite,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const totalOriginal = items.reduce((sum, item) => sum + item.originalBytes, 0);
  const totalOutput = items.reduce(
    (sum, item) => sum + (item.result ? item.result.outputBytes : item.originalBytes),
    0
  );
  const convertedCount = items.filter((item) => item.status === 'converted').length;
  const totalSavings = computeSavings(totalOriginal, totalOutput);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 select-none">
      {/* Brand header */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200 shrink-0">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onTabChange('studio');
            onCloseMobile();
          }}
          className="inline-flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
        >
          <img
            src="./assets/aistudio/aveslution-logo-cobalt_dd8bafcc.svg"
            alt="AvESLuTion logo"
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <span className="flex flex-col leading-none min-w-0">
            <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap">
              AvESLuTion
            </span>
            <span className="mt-0.5 text-[11px] font-mono font-medium tracking-wide text-blue-600 whitespace-nowrap">
              Hyperframe
            </span>
          </span>
        </a>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav aria-label="Workspace views" className="px-3 py-4 border-b border-slate-200 space-y-1 shrink-0">
        {NAV_ITEMS.map((nav) => {
          const Icon = nav.icon;
          const isActive = activeTab === nav.id;
          const badgeCount =
            nav.id === 'batch' ? items.length : nav.id === 'director' && sceneCount > 0 ? sceneCount : null;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                onTabChange(nav.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{nav.label}</span>
              </span>
              {badgeCount !== null && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Media assets rail */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2 shrink-0">
        <span className="text-xs font-semibold text-slate-500">Media Assets</span>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 py-1 px-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Media</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 pb-4 space-y-1">
        {items.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-slate-500 mb-3">No photos or videos queued.</p>
            <button
              type="button"
              onClick={onTriggerUpload}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
            >
              Upload Files
            </button>
          </div>
        ) : (
          items.map((item) => {
            const isSelected = item.id === selectedId;
            const savings = item.result
              ? computeSavings(item.originalBytes, item.result.outputBytes)
              : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectItem(item.id);
                  if (activeTab === 'batch') {
                    onTabChange('studio');
                  }
                  onCloseMobile();
                }}
                aria-label={`Select ${item.name}`}
                aria-pressed={isSelected}
                className={`w-full flex items-center gap-2.5 p-2 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isSelected
                    ? 'bg-blue-50/90 text-slate-900 ring-1 ring-blue-600/25'
                    : 'hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="w-10 h-10 rounded-md overflow-hidden bg-slate-900 shrink-0 relative flex items-center justify-center">
                  {item.posterUrl ? (
                    <img
                      src={item.result?.posterUrl || item.posterUrl}
                      alt={item.altText}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : item.kind === 'video' ? (
                    <Film className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-900 truncate">{item.name}</p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums truncate">
                    <span>{item.kind === 'video' ? 'Video' : 'Photo'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.result
                        ? formatBytes(item.result.outputBytes)
                        : formatBytes(item.originalBytes)}
                    </span>
                    {savings && savings.isSmaller && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-medium">-{savings.savedPercent}%</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Quiet session summary footer (real computed batch totals, no fake telemetry) */}
      <div className="px-4 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Converted</span>
          <span className="font-mono tabular-nums font-medium text-slate-900">
            {convertedCount} / {items.length}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
          <span>Payload Reduction</span>
          <span
            className={`font-mono tabular-nums font-medium ${
              totalSavings.isSmaller ? 'text-emerald-700' : 'text-slate-700'
            }`}
          >
            {totalSavings.isSmaller ? `-${totalSavings.savedPercent}%` : '0%'}
          </span>
        </div>
        <div className="mt-3 pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2 text-[11px]">
          {onOpenProductSite && (
            <button
              type="button"
              onClick={() => {
                onOpenProductSite();
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Product Site</span>
            </button>
          )}
          <a
            href="https://avescheong.github.io/GitHub_Aves_Cheong/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700 transition-colors ml-auto"
          >
            <span>Ecosystem Hub</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 h-screen sticky top-0">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
