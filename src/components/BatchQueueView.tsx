import React, { useMemo, useState } from 'react';
import {
  Archive,
  Download,
  Eye,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BatchFilter, MediaItem } from '../types/hyperframe';
import { computeSavings, formatBytes } from '../utils/hyperframeMath';

interface BatchQueueViewProps {
  items: MediaItem[];
  isBatchRunning: boolean;
  isExportingBundle?: boolean;
  exportBundleLabel?: string;
  onFilesAdded: (files: FileList | File[]) => void;
  onInspectItem: (id: string) => void;
  onConvertIds: (ids: string[]) => void;
  onApplyBatchPreset: (preset: 'scroll-backdrop' | 'web-card' | 'ultra-light') => void;
  onDownloadItem: (item: MediaItem) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onLoadSamples: () => void;
  onExportManifest: () => void;
  onExportReleaseZip: () => void;
}

const FILTER_TABS: { id: BatchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Photos' },
  { id: 'video', label: 'Videos' },
  { id: 'converted', label: 'Converted' },
  { id: 'pending', label: 'Pending' },
];

export function BatchQueueView({
  items,
  isBatchRunning,
  isExportingBundle = false,
  exportBundleLabel = '',
  onFilesAdded,
  onInspectItem,
  onConvertIds,
  onApplyBatchPreset,
  onDownloadItem,
  onRemoveItem,
  onClearAll,
  onLoadSamples,
  onExportManifest,
  onExportReleaseZip,
}: BatchQueueViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<BatchFilter>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter === 'image' && item.kind !== 'image') return false;
      if (activeFilter === 'video' && item.kind !== 'video') return false;
      if (activeFilter === 'converted' && item.status !== 'converted') return false;
      if (activeFilter === 'pending' && item.status === 'converted') return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.altText.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, activeFilter, searchQuery]);

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => items.some((i) => i.id === id)),
    [selectedIds, items]
  );

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((item) => validSelectedIds.includes(item.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((i) => i.id));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesAdded(e.dataTransfer.files);
    }
  };

  const totalOriginalBytes = items.reduce((sum, i) => sum + i.originalBytes, 0);
  const totalOutputBytes = items.reduce(
    (sum, i) => sum + (i.result ? i.result.outputBytes : i.originalBytes),
    0
  );
  const totalSavings = computeSavings(totalOriginalBytes, totalOutputBytes);
  const convertedCount = items.filter((i) => i.status === 'converted').length;

  return (
    <div className="flex-1 p-5 lg:p-6 max-w-[1280px] w-full mx-auto space-y-6">
      {/* Header & Summary Metrics Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Batch Processing Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload multiple photos or videos, apply consistent sizing and compression, and convert in
            one pass.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs">
          <div>
            <div className="text-slate-500">Queue</div>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {convertedCount} / {items.length} ready
            </div>
          </div>
          <div>
            <div className="text-slate-500">Original Total</div>
            <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatBytes(totalOriginalBytes)}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Optimized Total</div>
            <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
              {formatBytes(totalOutputBytes)}
              {totalSavings.isSmaller ? ` (-${totalSavings.savedPercent}%)` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-file Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed transition-colors p-5 flex flex-col sm:flex-row items-center justify-between gap-4 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/70'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex items-center gap-3.5 text-center sm:text-left">
          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5 text-slate-600" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-900">
              Drop photos or videos here to queue for batch Hyperframe conversion
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Supports JPG, PNG, WebP, AVIF, MP4, WebM, and MOV — processed directly in your browser.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
          <Upload className="w-3.5 h-3.5" />
          <span>Choose Files</span>
          <input
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onFilesAdded(e.target.files);
                e.target.value = '';
              }
            }}
            className="sr-only"
          />
        </label>
      </div>

      {/* 1-Click Batch Optimization Presets */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
          <span className="text-xs font-semibold text-slate-700">1-Click Batch Presets</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={() => onApplyBatchPreset('scroll-backdrop')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-blue-600/50 hover:text-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Scroll Backdrop (16:9 · Q78)
            </button>
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={() => onApplyBatchPreset('web-card')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-blue-600/50 hover:text-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Responsive Card (1200w · Q75)
            </button>
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={() => onApplyBatchPreset('ultra-light')}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:border-blue-600/50 hover:text-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Ultra-Light Fast Load (960w · Q58)
            </button>
          </div>
        </div>
      )}

      {/* Toolbar: Search, Filters & Bulk Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="batch-search-input" className="sr-only">
              Filter media queue
            </label>
            <input
              id="batch-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search filename..."
              className="h-9 w-56 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter queue by type or status"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg gap-0.5"
          >
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBatchRunning || items.length === 0}
            onClick={() =>
              onConvertIds(
                validSelectedIds.length > 0 ? validSelectedIds : items.map((item) => item.id)
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isBatchRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>
              {validSelectedIds.length > 0
                ? `Convert Selected (${validSelectedIds.length})`
                : `Convert All (${items.length})`}
            </span>
          </button>

          <button
            type="button"
            disabled={items.length === 0 || isExportingBundle}
            onClick={onExportReleaseZip}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isExportingBundle ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            )}
            <span className="tabular-nums">
              {isExportingBundle ? exportBundleLabel || 'Packing...' : 'Release .zip'}
            </span>
          </button>

          <button
            type="button"
            disabled={items.length === 0}
            onClick={onExportManifest}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Manifest</span>
          </button>

          {items.length > 0 && (
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 bg-white border border-slate-200 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Queue</span>
            </button>
          )}
        </div>
      </div>

      {/* High-density Data Table or Empty State */}
      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h2 className="font-display text-lg font-bold text-slate-900">Your batch queue is empty</h2>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            Add local photos or video clips above, or load the built-in sample pack to test batch
            resizing, compression, and embed generation.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onLoadSamples}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Load Sample Pack
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600">No media items match the current search or filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setActiveFilter('all');
            }}
            className="mt-3 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible assets"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                  </th>
                  <th className="py-2.5 px-3">Asset</th>
                  <th className="py-2.5 px-3">Target Format</th>
                  <th className="py-2.5 px-3 text-right">Source Size</th>
                  <th className="py-2.5 px-3 text-right">Output Size</th>
                  <th className="py-2.5 px-3 text-right">Savings</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => {
                  const isChecked = validSelectedIds.includes(item.id);
                  const savings = item.result
                    ? computeSavings(item.originalBytes, item.result.outputBytes)
                    : null;

                  return (
                    <tr
                      key={item.id}
                      data-testid={`batch-row-${item.id}`}
                      className="hover:bg-slate-50/90 transition-colors"
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name} for batch action`}
                          checked={isChecked}
                          onChange={() => toggleRow(item.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="w-9 h-9 rounded-md overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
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
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[220px]">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {item.kind === 'video' ? 'Video' : 'Photo'} · {item.originalWidth}×
                              {item.originalHeight}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {item.settings.format.toUpperCase()} · {item.settings.width}×
                        {item.settings.height} · Q{item.settings.quality}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatBytes(item.originalBytes)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {item.result ? formatBytes(item.result.outputBytes) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {savings ? (
                          <span
                            className={
                              savings.isSmaller
                                ? 'text-emerald-700 font-semibold'
                                : 'text-amber-700 font-medium'
                            }
                          >
                            {savings.isSmaller
                              ? `-${savings.savedPercent}%`
                              : `+${Math.abs(savings.savedPercent)}%`}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {item.status === 'processing' ? (
                          <div className="w-28 space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-amber-700 font-medium">
                              <span>Converting</span>
                              <span className="font-mono tabular-nums">{item.progress}%</span>
                            </div>
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-600 transition-all duration-150"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          </div>
                        ) : item.status === 'converted' ? (
                          <span className="text-emerald-700 font-medium">Converted</span>
                        ) : item.status === 'error' ? (
                          <span className="text-red-600 font-medium" title={item.errorMessage}>
                            Failed
                          </span>
                        ) : (
                          <span className="text-slate-500">Pending</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onInspectItem(item.id)}
                            aria-label={`Inspect ${item.name} in Studio`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onConvertIds([item.id])}
                            disabled={isBatchRunning}
                            aria-label={`Convert ${item.name}`}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-40 rounded-md transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadItem(item)}
                            disabled={!item.result}
                            aria-label={`Download converted ${item.name}`}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-35 rounded-md transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id)}
                            disabled={isBatchRunning}
                            aria-label={`Remove ${item.name}`}
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
