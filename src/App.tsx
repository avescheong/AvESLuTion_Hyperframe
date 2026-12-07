import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { BatchQueueView } from './components/BatchQueueView';
import { EmbedBuilderView } from './components/EmbedBuilderView';
import { InspectorPanel } from './components/InspectorPanel';
import { PreviewStage } from './components/PreviewStage';
import { ProductWebsite } from './components/ProductWebsite';
import { Sidebar } from './components/Sidebar';
import { StoryDirectorView } from './components/StoryDirectorView';
import { TopBar } from './components/TopBar';
import { LivingHyperframeStudio } from './components/v2/LivingHyperframeStudio';
import type { StudioMode } from './types/livingHyperframe';
import type {
  ConversionSettings,
  EmbedOptions,
  MediaItem,
  WorkspaceTab,
} from './types/hyperframe';
import {
  buildNetlifyConfigFiles,
  createDefaultComposition,
  generateMultiSceneStoryHtml,
  parseComposition,
  serializeComposition,
  type HyperframeComposition,
} from './utils/compositionEngine';
import {
  generateEmbedCode,
  generateSandboxPreviewHtml,
  type StandaloneBundleAssets,
} from './utils/embedGenerator';
import { formatBytes, getDefaultSettings, sanitizeSlug } from './utils/hyperframeMath';
import {
  blobUrlToDataUrl,
  createMediaItemFromFile,
  encodeMediaItem,
  exportPlayableWebmClip,
  extractVideoFrameSequence,
  findQualityForByteBudget,
  probeSampleAsset,
  triggerFileDownload,
} from './utils/mediaProcessor';
import type { QaFixAction } from './utils/qaGate';
import { createInitialSampleItems } from './utils/sampleMedia';
import { exportStoryCompositionVideo } from './utils/storyVideoExporter';
import { createZipArchive, dataUrlToBytes, type ZipEntryInput } from './utils/zipBuilder';

const COMPOSITION_STORAGE_KEY = 'aveslution_hyperframe_composition_v1';

function parseLocationHash(): {
  view: 'website' | 'app';
  studioMode: StudioMode;
  tab: WorkspaceTab;
} {
  if (typeof window === 'undefined') {
    return { view: 'app', studioMode: 'guided', tab: 'studio' };
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    return { view: 'app', studioMode: 'guided', tab: 'studio' };
  }
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'home' || raw === 'website') {
    return { view: 'website', studioMode: 'guided', tab: 'studio' };
  }
  if (raw === 'composer') {
    return { view: 'app', studioMode: 'composer', tab: 'studio' };
  }
  if (raw === 'studio' || raw === 'director' || raw === 'batch' || raw === 'embed') {
    return { view: 'app', studioMode: 'pro', tab: raw };
  }
  return { view: 'app', studioMode: 'guided', tab: 'studio' };
}

export default function App() {
  const initialRoute = useMemo(() => parseLocationHash(), []);
  const [viewMode, setViewMode] = useState<'website' | 'app'>(initialRoute.view);
  const [studioMode, setStudioMode] = useState<StudioMode>(initialRoute.studioMode);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialRoute.tab);
  const [items, setItems] = useState<MediaItem[]>(() => createInitialSampleItems());
  // Default to the coastal video reel so users immediately experience scroll-linked movie backgrounds
  const [selectedId, setSelectedId] = useState<string | null>('sample-coastal-reel');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isEncodingPreview, setIsEncodingPreview] = useState(false);
  const [isOptimizingBudget, setIsOptimizingBudget] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [isExportingBundle, setIsExportingBundle] = useState(false);
  const [isRenderingStoryVideo, setIsRenderingStoryVideo] = useState(false);
  const [storyRenderProgress, setStoryRenderProgress] = useState<{
    rendered: number;
    total: number;
  } | null>(null);
  const [exportBundleLabel, setExportBundleLabel] = useState('');
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [toastMessage, setToastMessage] = useState<string>('');
  const storyRenderAbortRef = useRef<AbortController | null>(null);
  const [composition, setComposition] = useState<HyperframeComposition>(() => {
    try {
      const saved = window.localStorage.getItem(COMPOSITION_STORAGE_KEY);
      if (saved) {
        const parsed = parseComposition(saved);
        if (parsed.ok) return parsed.composition;
      }
    } catch {
      // Ignore storage access errors in restricted sandboxes
    }
    return createDefaultComposition(createInitialSampleItems());
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(COMPOSITION_STORAGE_KEY, serializeComposition(composition));
    } catch {
      // Ignore quota / sandbox errors
    }
  }, [composition]);

  const [embedOptions, setEmbedOptions] = useState<EmbedOptions>({
    framework: 'html5',
    embedPlacement: 'scroll-backdrop',
    deliveryMode: 'cdn',
    layoutMode: 'fluid',
    aspectRatioLock: true,
    includeLqip: true,
    includeFrameBorder: true,
    borderRadius: 8,
    cdnBaseUrl: 'https://cdn.aveslution.com/hyperframes',
    caption: '',
    includeAllBatch: false,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const itemsRef = useRef<MediaItem[]>(items);
  itemsRef.current = items;

  const activeItem = useMemo(
    () => items.find((item) => item.id === selectedId) ?? items[0],
    [items, selectedId]
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('');
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Probe true dimensions/byte sizes for seeded sample assets and run initial real preview encoding
  useEffect(() => {
    let cancelled = false;

    async function hydrateSamples() {
      const initial = itemsRef.current;
      const initialSnapshots = new Map(
        initial.map((item) => [
          item.id,
          { settingsKey: JSON.stringify(item.settings), altText: item.altText },
        ])
      );
      const updates = await Promise.all(
        initial.map(async (item) => {
          if (!item.isDemo) return item;
          const probed = await probeSampleAsset(item);
          const hydrated: MediaItem = { ...item, ...probed };
          try {
            const result = await encodeMediaItem(hydrated);
            return {
              ...hydrated,
              result,
              status: 'converted' as const,
              progress: 100,
            };
          } catch {
            return hydrated;
          }
        })
      );

      if (!cancelled) {
        setItems((current) =>
          current.map((cur) => {
            const updated = updates.find((u) => u.id === cur.id);
            if (!updated) return cur;
            const snap = initialSnapshots.get(cur.id);
            const userEdited =
              snap &&
              (JSON.stringify(cur.settings) !== snap.settingsKey || cur.altText !== snap.altText);
            if (userEdited) {
              return {
                ...cur,
                originalBytes: updated.originalBytes,
                originalWidth: updated.originalWidth,
                originalHeight: updated.originalHeight,
              };
            }
            return updated;
          })
        );
      }
    }

    hydrateSamples();
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-time debounced encoding whenever active item settings change
  const activeSettingsKey = activeItem ? JSON.stringify(activeItem.settings) : '';
  const activeId = activeItem?.id;

  useEffect(() => {
    if (!activeId) return;
    const current = itemsRef.current.find((i) => i.id === activeId);
    if (!current) return;

    let cancelled = false;
    setIsEncodingPreview(true);

    const timer = window.setTimeout(async () => {
      try {
        const latest = itemsRef.current.find((i) => i.id === activeId);
        if (!latest) return;
        const previousPosterUrl = latest.result?.posterUrl;
        const result = await encodeMediaItem(latest, latest.settings);
        if (cancelled) {
          if (result.posterUrl && result.posterUrl !== latest.posterUrl) {
            URL.revokeObjectURL(result.posterUrl);
          }
          return;
        }

        setItems((prev) =>
          prev.map((item) => {
            if (item.id !== activeId) return item;
            return {
              ...item,
              result,
              status: 'converted',
              progress: 100,
              errorMessage: undefined,
            };
          })
        );
        if (
          previousPosterUrl &&
          previousPosterUrl !== latest.posterUrl &&
          previousPosterUrl !== result.posterUrl
        ) {
          URL.revokeObjectURL(previousPosterUrl);
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Encoding failed';
        setItems((prev) =>
          prev.map((item) =>
            item.id === activeId
              ? { ...item, status: 'error', progress: 0, errorMessage: message }
              : item
          )
        );
      } finally {
        if (!cancelled) {
          setIsEncodingPreview(false);
        }
      }
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeId, activeSettingsKey]);

  const handleUpdateActiveSettings = useCallback(
    (patch: Partial<ConversionSettings>) => {
      if (!activeId) return;
      setItems((prev) =>
        prev.map((item) =>
          item.id === activeId
            ? {
                ...item,
                status: 'pending',
                settings: { ...item.settings, ...patch },
              }
            : item
        )
      );
    },
    [activeId]
  );

  const handleUpdateAltText = useCallback(
    (altText: string) => {
      if (!activeId) return;
      setItems((prev) =>
        prev.map((item) => (item.id === activeId ? { ...item, altText } : item))
      );
    },
    [activeId]
  );

  const handleResetActiveItem = useCallback(() => {
    if (!activeItem) return;
    const defaults = getDefaultSettings(
      activeItem.kind,
      activeItem.originalWidth,
      activeItem.originalHeight
    );
    handleUpdateActiveSettings(defaults);
    showToast(`Reset settings for ${activeItem.name} to defaults.`);
  }, [activeItem, handleUpdateActiveSettings, showToast]);

  const handleOptimizeBudgetKb = useCallback(
    async (targetKb: number) => {
      if (!activeItem || isOptimizingBudget) return;
      setIsOptimizingBudget(true);
      try {
        const targetBytes = targetKb * 1024;
        const solved = await findQualityForByteBudget(activeItem, targetBytes);
        handleUpdateActiveSettings({
          format: activeItem.settings.format === 'png' ? 'webp' : activeItem.settings.format,
          quality: solved.quality,
        });
        showToast(
          solved.metBudget
            ? `Auto-tuned quality to ${solved.quality}% (${formatBytes(solved.achievedBytes)} ≤ ${targetKb} KB).`
            : `Closest fit at Q${solved.quality}% (${formatBytes(solved.achievedBytes)}) — reduce width to hit ≤ ${targetKb} KB.`
        );
      } finally {
        setIsOptimizingBudget(false);
      }
    },
    [activeItem, isOptimizingBudget, handleUpdateActiveSettings, showToast]
  );

  const handleApplySettingsToAll = useCallback(() => {
    if (!activeItem) return;
    const src = activeItem.settings;
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        status: 'pending',
        progress: 0,
        settings: {
          ...item.settings,
          quality: src.quality,
          optimizationProfile: src.optimizationProfile,
          fit: src.fit,
          focalX: src.focalX,
          focalY: src.focalY,
          backdropMotion: src.backdropMotion,
          scrollEngine: src.scrollEngine,
          sequenceFrameCount: src.sequenceFrameCount,
          scrollDamping: src.scrollDamping,
          scrollRunwayVh: src.scrollRunwayVh,
          frameBlending: src.frameBlending,
          scrimStyle: src.scrimStyle,
          scrimOpacity: src.scrimOpacity,
          cameraPreset: src.cameraPreset,
          parallaxStrength: src.parallaxStrength,
          parallaxDirection: src.parallaxDirection,
          cameraZoomStart: src.cameraZoomStart,
          cameraZoomEnd: src.cameraZoomEnd,
          cameraPanX: src.cameraPanX,
          cameraTiltDeg: src.cameraTiltDeg,
          cameraEasing: src.cameraEasing,
          breakpoints: [...src.breakpoints],
          fallbackChain: src.fallbackChain,
          blurUpPlaceholder: src.blurUpPlaceholder,
          loadingStrategy: src.loadingStrategy,
          ...(item.kind === activeItem.kind ? { format: src.format } : {}),
          ...(src.presetId !== 'custom'
            ? {
                presetId: src.presetId,
                width: src.width,
                height: src.height,
                lockAspect: src.lockAspect,
              }
            : {}),
        },
      }))
    );
    showToast(`Applied studio settings to all ${itemsRef.current.length} assets.`);
  }, [activeItem, showToast]);

  const handleFilesAdded = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter(
        (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
      );
      if (files.length === 0) {
        showToast('Please select supported photo or video files.');
        return;
      }

      const created: MediaItem[] = [];
      for (const file of files) {
        try {
          const mediaItem = await createMediaItemFromFile(file);
          created.push(mediaItem);
        } catch {
          // Skip unreadable files gracefully
        }
      }

      if (created.length > 0) {
        setItems((prev) => [...created, ...prev]);
        setSelectedId(created[0].id);
        showToast(`Added ${created.length} media ${created.length === 1 ? 'file' : 'files'} to queue.`);

        // Background-encode any additional uploaded files beyond the active selection so every asset is immediately export-ready
        const extras = created.slice(1);
        if (extras.length > 0) {
          void (async () => {
            for (const extra of extras) {
              setItems((prev) =>
                prev.map((item) =>
                  item.id === extra.id ? { ...item, status: 'processing', progress: 20 } : item
                )
              );
              try {
                const encoded = await encodeMediaItem(extra, extra.settings);
                setItems((prev) =>
                  prev.map((item) =>
                    item.id === extra.id
                      ? { ...item, result: encoded, status: 'converted', progress: 100, errorMessage: undefined }
                      : item
                  )
                );
              } catch (err) {
                const message = err instanceof Error ? err.message : 'Encoding failed';
                setItems((prev) =>
                  prev.map((item) =>
                    item.id === extra.id ? { ...item, status: 'error', progress: 0, errorMessage: message } : item
                  )
                );
              }
            }
          })();
        }
      }
    },
    [showToast]
  );

  const handleConvertIds = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0 || isBatchRunning) return;
      setIsBatchRunning(true);

      let successCount = 0;
      for (const id of ids) {
        const target = itemsRef.current.find((item) => item.id === id);
        if (!target) continue;

        setItems((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, status: 'processing', progress: 15, errorMessage: undefined } : item
          )
        );

        try {
          const result = await encodeMediaItem(target, target.settings, (pct) => {
            setItems((prev) =>
              prev.map((item) => (item.id === id ? { ...item, progress: pct } : item))
            );
          });

          setItems((prev) =>
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    result,
                    status: 'converted',
                    progress: 100,
                    errorMessage: undefined,
                  }
                : item
            )
          );
          successCount += 1;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Conversion failed';
          setItems((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, status: 'error', progress: 0, errorMessage: message } : item
            )
          );
        }
      }

      setIsBatchRunning(false);
      showToast(`Converted ${successCount} of ${ids.length} assets into Hyperframes.`);
    },
    [isBatchRunning, showToast]
  );

  const handleApplyBatchPreset = useCallback(
    (preset: 'scroll-backdrop' | 'web-card' | 'ultra-light') => {
      const updatedIds = itemsRef.current.map((i) => i.id);
      setItems((prev) =>
        prev.map((item) => {
          const ratio = item.originalWidth / Math.max(1, item.originalHeight);
          if (preset === 'scroll-backdrop') {
            return {
              ...item,
              status: 'pending',
              settings: {
                ...item.settings,
                presetId: 'hero-16-9',
                width: 1920,
                height: 1080,
                lockAspect: false,
                fit: 'cover',
                quality: 78,
                backdropMotion: 'scroll-scrub',
                scrimStyle: 'dark-wash',
                scrimOpacity: 42,
                loadingStrategy: 'eager',
                format: item.kind === 'video' ? 'webm' : 'webp',
              },
            };
          }
          if (preset === 'web-card') {
            const w = Math.min(1200, item.originalWidth);
            return {
              ...item,
              status: 'pending',
              settings: {
                ...item.settings,
                presetId: 'custom',
                width: w,
                height: Math.max(32, Math.round(w / ratio)),
                lockAspect: true,
                quality: 75,
                optimizationProfile: 'balanced',
                format: item.kind === 'video' ? 'webm' : 'webp',
              },
            };
          }
          const w = Math.min(960, item.originalWidth);
          return {
            ...item,
            status: 'pending',
            settings: {
              ...item.settings,
              presetId: 'custom',
              width: w,
              height: Math.max(32, Math.round(w / ratio)),
              lockAspect: true,
              quality: 58,
              optimizationProfile: 'fast-load',
              format: item.kind === 'video' ? 'webm' : 'webp',
            },
          };
        })
      );

      setTimeout(() => {
        handleConvertIds(updatedIds);
      }, 40);
    },
    [handleConvertIds]
  );

  const handleDownloadItem = useCallback(
    async (item: MediaItem) => {
      if (!item.result) return;
      const slug = sanitizeSlug(item.name);

      // Export real playable WebM/video clip for video items when video output is selected
      if (item.kind === 'video' && item.settings.format !== 'hyperframe-poster') {
        if (!item.isSyntheticVideo && item.sourceUrl) {
          fetch(item.sourceUrl)
            .then((res) => res.blob())
            .then((blob) => {
              const actualExt = blob.type.includes('mp4')
                ? 'mp4'
                : blob.type.includes('quicktime')
                ? 'mov'
                : 'webm';
              const filename = `${slug}-hyperframe.${actualExt}`;
              triggerFileDownload(filename, blob, blob.type || `video/${actualExt}`);
              showToast(`Downloaded ${filename}.`);
            })
            .catch(() => {});
          return;
        }

        setIsExportingVideo(true);
        const recorded = await exportPlayableWebmClip(item);
        setIsExportingVideo(false);
        if (recorded && recorded.size > 0) {
          triggerFileDownload(`${slug}-backdrop.webm`, recorded, recorded.type || 'video/webm');
          showToast(`Exported playable ${slug}-backdrop.webm (${formatBytes(recorded.size)}).`);
          return;
        }
      }

      const ext =
        item.settings.format === 'jpeg'
          ? 'jpg'
          : item.kind === 'video'
          ? 'webp'
          : item.settings.format;
      const filename = `${slug}-${item.result.outputWidth}w.${ext}`;
      fetch(item.result.posterUrl)
        .then((res) => res.blob())
        .then((blob) => {
          triggerFileDownload(filename, blob, blob.type);
          showToast(`Saved ${filename}.`);
        })
        .catch(() => {});
    },
    [showToast]
  );

  const handleExportManifest = useCallback(() => {
    const manifest = {
      generator: 'AvESLuTion Hyperframe',
      generatedAt: new Date().toISOString(),
      totalAssets: items.length,
      assets: items.map((item) => ({
        name: item.name,
        kind: item.kind,
        originalBytes: item.originalBytes,
        outputBytes: item.result?.outputBytes ?? null,
        outputDimensions: item.result
          ? { width: item.result.outputWidth, height: item.result.outputHeight }
          : { width: item.settings.width, height: item.settings.height },
        focalPoint: { x: item.settings.focalX, y: item.settings.focalY },
        backdropMotion: item.settings.backdropMotion,
        frameSequence: {
          engine: item.settings.scrollEngine,
          frameCount: item.settings.sequenceFrameCount,
          scrollDamping: item.settings.scrollDamping,
          scrollRunwayVh: item.settings.scrollRunwayVh,
          frameBlending: item.settings.frameBlending,
        },
        cameraRig: {
          preset: item.settings.cameraPreset,
          parallaxStrength: item.settings.parallaxStrength,
          parallaxDirection: item.settings.parallaxDirection,
          zoomStart: item.settings.cameraZoomStart,
          zoomEnd: item.settings.cameraZoomEnd,
          panX: item.settings.cameraPanX,
          tiltDeg: item.settings.cameraTiltDeg,
          easing: item.settings.cameraEasing,
        },
        format: item.settings.format,
        quality: item.settings.quality,
        breakpoints: item.settings.breakpoints,
        embedSnippet: generateEmbedCode(items, item, { ...embedOptions, includeAllBatch: false }),
      })),
    };
    triggerFileDownload(
      'aveslution-hyperframe-manifest.json',
      JSON.stringify(manifest, null, 2),
      'application/json'
    );
    showToast('Downloaded AvESLuTion Hyperframe batch manifest JSON.');
  }, [items, embedOptions, showToast]);

  const handleExportBundle = useCallback(async () => {
    if (isExportingBundle) return;
    setIsExportingBundle(true);
    setExportBundleLabel('Preparing...');

    try {
      const includeBatch =
        embedOptions.includeAllBatch ||
        (activeTab === 'batch' && embedOptions.embedPlacement === 'inline-frame');
      const exportOpts: EmbedOptions = {
        ...embedOptions,
        includeAllBatch: includeBatch,
      };

      const bundleAssets: StandaloneBundleAssets = {};
      let packedSummary = '';

      if (includeBatch) {
        const batchInlineVideos: Record<string, string> = {};
        const uploadedVideos = items.filter(
          (i) => i.kind === 'video' && !i.isSyntheticVideo && Boolean(i.sourceUrl)
        );
        for (let idx = 0; idx < uploadedVideos.length; idx++) {
          const vid = uploadedVideos[idx];
          setExportBundleLabel(`Packing video ${idx + 1}/${uploadedVideos.length}...`);
          const dataUrl = await blobUrlToDataUrl(vid.sourceUrl, 16 * 1024 * 1024);
          if (dataUrl) {
            batchInlineVideos[vid.id] = dataUrl;
          }
        }
        bundleAssets.batchInlineVideos = batchInlineVideos;
      } else if (
        activeItem &&
        activeItem.kind === 'video' &&
        !activeItem.isSyntheticVideo &&
        activeItem.sourceUrl
      ) {
        const useFrameSequence =
          exportOpts.embedPlacement === 'scroll-backdrop' &&
          activeItem.settings.scrollEngine === 'frame-sequence';

        if (useFrameSequence) {
          const targetFrames = activeItem.settings.sequenceFrameCount;
          const extracted = await extractVideoFrameSequence(
            activeItem.sourceUrl,
            {
              frameCount: targetFrames,
              maxWidth: activeItem.settings.width,
              aspectWidth: activeItem.settings.width,
              aspectHeight: activeItem.settings.height,
              fit: activeItem.settings.fit,
              focalX: activeItem.settings.focalX,
              focalY: activeItem.settings.focalY,
              quality: activeItem.settings.quality,
              fallbackDurationSec: activeItem.durationSec,
            },
            (cur, total) => {
              setExportBundleLabel(`Packing ${cur}/${total}...`);
            }
          );
          bundleAssets.sequenceFrames = extracted.dataUrls;
          packedSummary = ` with ${extracted.dataUrls.length} video frames`;
        } else {
          setExportBundleLabel('Embedding video...');
          const inlineVideo = await blobUrlToDataUrl(activeItem.sourceUrl, 24 * 1024 * 1024);
          if (inlineVideo) {
            bundleAssets.inlineVideoDataUrl = inlineVideo;
            packedSummary = ' with embedded video';
          } else if (exportOpts.embedPlacement === 'scroll-backdrop') {
            // Fallback for very large raw video files (>24 MB): pack a smooth 96-frame WebP stack
            const extracted = await extractVideoFrameSequence(
              activeItem.sourceUrl,
              {
                frameCount: Math.min(96, activeItem.settings.sequenceFrameCount),
                maxWidth: Math.min(activeItem.settings.width, 854),
                aspectWidth: activeItem.settings.width,
                aspectHeight: activeItem.settings.height,
                fit: activeItem.settings.fit,
                focalX: activeItem.settings.focalX,
                focalY: activeItem.settings.focalY,
                quality: Math.min(activeItem.settings.quality, 72),
                fallbackDurationSec: activeItem.durationSec,
              },
              (cur, total) => {
                setExportBundleLabel(`Packing ${cur}/${total}...`);
              }
            );
            bundleAssets.sequenceFrames = extracted.dataUrls;
            packedSummary = ` with ${extracted.dataUrls.length} compressed frames`;
          }
        }
      }

      const html = generateSandboxPreviewHtml(items, activeItem, exportOpts, bundleAssets);
      const slug =
        includeBatch || !activeItem ? 'hyperframe-bundle' : sanitizeSlug(activeItem.name);
      const htmlBlob = new Blob([html], { type: 'text/html;charset=utf-8' });
      triggerFileDownload(`${slug}-hyperframe.html`, htmlBlob, 'text/html;charset=utf-8');
      showToast(
        `Exported standalone ${slug}-hyperframe.html${packedSummary} (${formatBytes(htmlBlob.size)}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to pack video frames.';
      showToast(`Export error: ${msg}`);
    } finally {
      setIsExportingBundle(false);
      setExportBundleLabel('');
    }
  }, [items, activeItem, embedOptions, activeTab, isExportingBundle, showToast]);

  const handleExportReleaseZip = useCallback(async () => {
    if (isExportingBundle || !activeItem) return;
    setIsExportingBundle(true);
    setExportBundleLabel('Building ZIP...');

    try {
      const slug = sanitizeSlug(activeItem.name);
      const bundleAssets: StandaloneBundleAssets = {};
      const zipEntries: ZipEntryInput[] = [];
      let frameFileCount = 0;

      if (activeItem.kind === 'video' && !activeItem.isSyntheticVideo && activeItem.sourceUrl) {
        if (activeItem.settings.scrollEngine === 'frame-sequence') {
          const extracted = await extractVideoFrameSequence(
            activeItem.sourceUrl,
            {
              frameCount: activeItem.settings.sequenceFrameCount,
              maxWidth: activeItem.settings.width,
              aspectWidth: activeItem.settings.width,
              aspectHeight: activeItem.settings.height,
              fit: activeItem.settings.fit,
              focalX: activeItem.settings.focalX,
              focalY: activeItem.settings.focalY,
              quality: activeItem.settings.quality,
              fallbackDurationSec: activeItem.durationSec,
            },
            (cur, total) => setExportBundleLabel(`Packing ${cur}/${total}...`)
          );
          bundleAssets.sequenceFrames = extracted.dataUrls;
          extracted.dataUrls.forEach((dataUrl, idx) => {
            const decoded = dataUrlToBytes(dataUrl);
            if (decoded) {
              const name = `frames/frame-${String(idx + 1).padStart(4, '0')}.${decoded.ext}`;
              zipEntries.push({ path: name, data: decoded.bytes });
              frameFileCount += 1;
            }
          });
        } else {
          setExportBundleLabel('Embedding video...');
          const inlineVideo = await blobUrlToDataUrl(activeItem.sourceUrl, 24 * 1024 * 1024);
          if (inlineVideo) {
            bundleAssets.inlineVideoDataUrl = inlineVideo;
            const decoded = dataUrlToBytes(inlineVideo);
            if (decoded) {
              zipEntries.push({ path: `media/${slug}.${decoded.ext}`, data: decoded.bytes });
            }
          }
        }
      }

      // Include optimized poster / image output inside media/
      let resolvedResult = activeItem.result;
      if (!resolvedResult) {
        resolvedResult = await encodeMediaItem(activeItem);
      }
      const posterDataUrl = resolvedResult.inlineDataUrl;
      if (posterDataUrl) {
        const decodedPoster = dataUrlToBytes(posterDataUrl);
        if (decodedPoster) {
          const w = resolvedResult.outputWidth ?? activeItem.settings.width;
          zipEntries.push({
            path: `media/${slug}-${w}w.${decodedPoster.ext}`,
            data: decodedPoster.bytes,
          });
        }
      }

      const standaloneHtml = generateSandboxPreviewHtml(
        items,
        activeItem,
        { ...embedOptions, includeAllBatch: false },
        bundleAssets
      );
      zipEntries.push({ path: 'index.html', data: standaloneHtml });

      // Cross-platform production embed snippets
      zipEntries.push({
        path: 'embed/html5-snippet.html',
        data: generateEmbedCode(items, activeItem, {
          ...embedOptions,
          framework: 'html5',
          includeAllBatch: false,
        }),
      });
      zipEntries.push({
        path: 'embed/HyperframeBackdrop.tsx',
        data: generateEmbedCode(items, activeItem, {
          ...embedOptions,
          framework: 'react',
          includeAllBatch: false,
        }),
      });
      zipEntries.push({
        path: 'embed/webcomponent.html',
        data: generateEmbedCode(items, activeItem, {
          ...embedOptions,
          framework: 'webcomponent',
          includeAllBatch: false,
        }),
      });
      zipEntries.push({
        path: 'embed/iframe.html',
        data: generateEmbedCode(items, activeItem, {
          ...embedOptions,
          framework: 'iframe',
          includeAllBatch: false,
        }),
      });

      const releaseManifest = {
        generator: 'AvESLuTion Hyperframe',
        releaseVersion: '1.0.0',
        generatedAt: new Date().toISOString(),
        asset: {
          name: activeItem.name,
          slug,
          kind: activeItem.kind,
          outputDimensions: {
            width: activeItem.result?.outputWidth ?? activeItem.settings.width,
            height: activeItem.result?.outputHeight ?? activeItem.settings.height,
          },
          scrollEngine: activeItem.settings.scrollEngine,
          sequenceFrameCount: frameFileCount || activeItem.settings.sequenceFrameCount,
          scrollDamping: activeItem.settings.scrollDamping,
          scrollRunwayVh: activeItem.settings.scrollRunwayVh,
          frameBlending: activeItem.settings.frameBlending,
          cameraRig: {
            preset: activeItem.settings.cameraPreset,
            parallaxStrength: activeItem.settings.parallaxStrength,
            parallaxDirection: activeItem.settings.parallaxDirection,
            zoomStart: activeItem.settings.cameraZoomStart,
            zoomEnd: activeItem.settings.cameraZoomEnd,
            panX: activeItem.settings.cameraPanX,
            tiltDeg: activeItem.settings.cameraTiltDeg,
            easing: activeItem.settings.cameraEasing,
          },
        },
        files: zipEntries.map((e) => e.path),
      };
      zipEntries.push({
        path: 'manifest.json',
        data: JSON.stringify(releaseManifest, null, 2) + '\n',
      });

      const readmeTxt = `# AvESLuTion Hyperframe — Release Package (${activeItem.name})

Generated by AvESLuTion Hyperframe v1.0.0 on ${new Date().toISOString().slice(0, 10)}.

## Package Contents
- \`index.html\` — Ready-to-open self-contained scrolling preview (double-click to view locally or deploy directly).
${frameFileCount > 0 ? `- \`frames/\` — ${frameFileCount} compressed WebP frames ready to upload to your CDN (\`${embedOptions.cdnBaseUrl}/${slug}/\`).\n` : ''}- \`media/\` — Optimized poster / video output asset.
- \`embed/html5-snippet.html\` — Drop-in HTML5 responsive embed snippet.
- \`embed/HyperframeBackdrop.tsx\` — Ready-to-use React / TypeScript component.
- \`embed/webcomponent.html\` — Framework-agnostic Web Component snippet.
- \`embed/iframe.html\` — Standalone iframe embed snippet.
- \`manifest.json\` — Complete camera rig, frame-sequence, and dimension metadata.
`;
      const { netlifyToml, redirects } = buildNetlifyConfigFiles();
      zipEntries.push({ path: 'netlify.toml', data: netlifyToml });
      zipEntries.push({ path: '_redirects', data: redirects });
      zipEntries.push({ path: 'README.md', data: readmeTxt });

      const zipBytes = createZipArchive(zipEntries);
      const zipBlob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      triggerFileDownload(`${slug}-hyperframe-release.zip`, zipBlob, 'application/zip');
      showToast(
        `Exported ${slug}-hyperframe-release.zip (${zipEntries.length} files · ${formatBytes(zipBlob.size)}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create release ZIP.';
      showToast(`Release export error: ${msg}`);
    } finally {
      setIsExportingBundle(false);
      setExportBundleLabel('');
    }
  }, [items, activeItem, embedOptions, isExportingBundle, showToast]);

  const handleSaveProjectJson = useCallback(() => {
    const slug = sanitizeSlug(composition.title);
    const json = serializeComposition(composition);
    triggerFileDownload(`${slug}.hfproj.json`, json, 'application/json');
    showToast(`Saved composition contract ${slug}.hfproj.json.`);
  }, [composition, showToast]);

  const handleImportProjectJson = useCallback(
    (rawJson: string) => {
      const parsed = parseComposition(rawJson);
      if (!parsed.ok) {
        showToast(`Import failed: ${parsed.error}`);
        return;
      }
      setComposition(parsed.composition);
      showToast(
        `Imported "${parsed.composition.title}" (${parsed.composition.scenes.length} scenes).`
      );
    },
    [showToast]
  );

  const ensureStoryItemsEncoded = useCallback(async (sourceItems: MediaItem[]) => {
    const referencedIds = new Set(composition.scenes.map((s) => s.mediaItemId));
    const hydrated = await Promise.all(
      sourceItems.map(async (item) => {
        if (!referencedIds.has(item.id)) return item;
        if (item.result?.inlineDataUrl) return item;
        try {
          const encoded = await encodeMediaItem(item, item.settings);
          return { ...item, result: encoded, status: 'converted' as const, progress: 100 };
        } catch {
          if (item.posterUrl && item.posterUrl.startsWith('blob:')) {
            const dataUrl = await blobUrlToDataUrl(item.posterUrl);
            if (dataUrl) return { ...item, posterUrl: dataUrl };
          }
          return item;
        }
      })
    );
    return hydrated;
  }, [composition.scenes]);

  const handleExportStoryHtml = useCallback(async () => {
    const slug = sanitizeSlug(composition.title);
    const readyItems = await ensureStoryItemsEncoded(items);
    const html = generateMultiSceneStoryHtml(composition, readyItems);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerFileDownload(`${slug}-story.html`, blob, 'text/html;charset=utf-8');
    showToast(`Exported offline multi-scene ${slug}-story.html (${formatBytes(blob.size)}).`);
  }, [composition, items, ensureStoryItemsEncoded, showToast]);

  const handleExportStoryZip = useCallback(async () => {
    const slug = sanitizeSlug(composition.title);
    const readyItems = await ensureStoryItemsEncoded(items);
    const html = generateMultiSceneStoryHtml(composition, readyItems);
    const projectJson = serializeComposition(composition);
    const { netlifyToml, redirects } = buildNetlifyConfigFiles();
    const zipEntries: ZipEntryInput[] = [
      { path: 'index.html', data: html },
      { path: 'composition.hfproj.json', data: projectJson },
      { path: 'netlify.toml', data: netlifyToml },
      { path: '_redirects', data: redirects },
      {
        path: 'README.md',
        data: `# ${composition.title} — AvESLuTion Hyperframe Story Release\n\n100% offline-first multi-scene scroll cinema package with deterministic \`window.__hf.seek(t)\` protocol and zero-bloat Netlify headers.\n\n## Files\n- \`index.html\` — Open directly or deploy to Netlify / Cloudflare Pages.\n- \`composition.hfproj.json\` — Declarative scene timeline and shader transition contract.\n- \`netlify.toml\` & \`_redirects\` — 1-year immutable asset caching and SPA routing.\n`,
      },
    ];
    const zipBytes = createZipArchive(zipEntries);
    const zipBlob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
    triggerFileDownload(`${slug}-story-release.zip`, zipBlob, 'application/zip');
    showToast(
      `Exported ${slug}-story-release.zip (${zipEntries.length} files · ${formatBytes(zipBlob.size)}).`
    );
  }, [composition, items, ensureStoryItemsEncoded, showToast]);

  const handleRenderStoryVideo = useCallback(
    async (aspect: '16:9' | '9:16') => {
      if (isRenderingStoryVideo) return;
      const controller = new AbortController();
      storyRenderAbortRef.current = controller;
      setIsRenderingStoryVideo(true);
      setStoryRenderProgress({ rendered: 0, total: 1 });

      try {
        const result = await exportStoryCompositionVideo(composition, items, {
          aspect,
          fps: Math.min(30, composition.fps),
          signal: controller.signal,
          onProgress: (rendered, total) => setStoryRenderProgress({ rendered, total }),
        });
        const slug = sanitizeSlug(composition.title);
        const tag = aspect === '9:16' ? '9x16' : '16x9';
        triggerFileDownload(`${slug}-${tag}.webm`, result.blob, result.mimeType);
        showToast(
          `Rendered ${slug}-${tag}.webm (${result.width}×${result.height} · ${formatBytes(result.blob.size)}).`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to render story video.';
        showToast(msg === 'Render cancelled.' ? 'Cancelled offline video render.' : `Video render error: ${msg}`);
      } finally {
        storyRenderAbortRef.current = null;
        setIsRenderingStoryVideo(false);
        setStoryRenderProgress(null);
      }
    },
    [composition, items, isRenderingStoryVideo, showToast]
  );

  const handleCancelStoryVideo = useCallback(() => {
    storyRenderAbortRef.current?.abort();
  }, []);

  const handleAutoFixQa = useCallback(
    (action: QaFixAction) => {
      if (!activeItem) return;
      if (action === 'boost-scrim') {
        handleUpdateActiveSettings({
          scrimStyle:
            activeItem.settings.scrimStyle === 'none'
              ? 'dark-wash'
              : activeItem.settings.scrimStyle,
          scrimOpacity: 52,
        });
        showToast('Raised contrast scrim to 52% for WCAG AA legibility.');
      } else if (action === 'enable-fallback') {
        handleUpdateActiveSettings({ fallbackChain: true });
        showToast('Enabled universal cross-browser fallback chain.');
      } else if (action === 'enable-aspect-lock') {
        setEmbedOptions((prev) => ({ ...prev, aspectRatioLock: true }));
        showToast('Enabled CSS aspect-ratio lock for 0.00 CLS.');
      } else if (action === 'switch-inline') {
        setEmbedOptions((prev) => ({ ...prev, deliveryMode: 'inline' }));
        showToast('Switched delivery mode to 100% offline Self-Contained Inline.');
      } else if (action === 'set-alt') {
        handleUpdateAltText(`Optimized AvESLuTion Hyperframe visual for ${activeItem.name}`);
        showToast('Populated accessible alt description.');
      }
    },
    [activeItem, handleUpdateActiveSettings, handleUpdateAltText, showToast]
  );

  const handleRemoveItem = useCallback(
    (id: string) => {
      setItems((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [selectedId]
  );

  const handleClearAll = useCallback(() => {
    setItems([]);
    setSelectedId(null);
    showToast('Cleared batch queue.');
  }, [showToast]);

  const handleLoadSamples = useCallback(() => {
    const fresh = createInitialSampleItems();
    setItems(fresh);
    setSelectedId('sample-coastal-reel');
    setTimeout(() => {
      handleConvertIds(fresh.map((i) => i.id));
    }, 50);
  }, [handleConvertIds]);

  const pendingCount = useMemo(
    () => items.filter((item) => item.status !== 'converted').length,
    [items]
  );

  useEffect(() => {
    const onHashChange = () => {
      const next = parseLocationHash();
      setViewMode(next.view);
      setStudioMode(next.studioMode);
      if (next.view === 'app') {
        setActiveTab(next.tab);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleTabChange = useCallback((nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    try {
      window.history.replaceState(null, '', `#${nextTab}`);
    } catch {
      // Ignore history restriction in sandboxed environments
    }
  }, []);

  const handleLaunchStudio = useCallback((tab?: WorkspaceTab) => {
    if (tab && tab !== 'studio') {
      setActiveTab(tab);
      setStudioMode('pro');
    } else {
      setStudioMode('guided');
    }
    setViewMode('app');
    try {
      window.location.hash = tab && tab !== 'studio' ? `#${tab}` : '#guided';
    } catch {
      // Ignore hash assignment errors
    }
    window.scrollTo(0, 0);
  }, []);

  const handleOpenProductSite = useCallback(() => {
    setViewMode('website');
    try {
      window.location.hash = '#home';
    } catch {
      // Ignore hash assignment errors
    }
    window.scrollTo(0, 0);
  }, []);

  if (viewMode === 'website') {
    return <ProductWebsite onLaunchStudio={handleLaunchStudio} />;
  }

  const proWorkspace = (
    <div className="flex-1 flex bg-[#F8FAFC] text-[#0F172A] min-h-0">
      {/* Hidden global file input triggered from Sidebar or empty states */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*"
        aria-label="Upload photos or videos"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesAdded(e.target.files);
            e.target.value = '';
          }
        }}
        className="sr-only"
      />

      <Sidebar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        items={items}
        sceneCount={composition.scenes.length}
        selectedId={activeItem?.id ?? null}
        onSelectItem={(id) => setSelectedId(id)}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onOpenProductSite={handleOpenProductSite}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <TopBar
          activeTab={activeTab}
          activeItem={activeItem}
          totalCount={items.length}
          pendingCount={pendingCount}
          isBatchRunning={isBatchRunning}
          isExportingBundle={isExportingBundle}
          exportBundleLabel={exportBundleLabel}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onConvertAll={() => handleConvertIds(items.map((i) => i.id))}
          onExportBundle={handleExportBundle}
          onExportStoryZip={handleExportStoryZip}
        />

        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          {activeTab === 'studio' && (
            <div className="flex-1 xl:flex-none flex flex-col xl:flex-row min-w-0 min-h-0 xl:h-[calc(100vh-3.5rem)] xl:overflow-hidden">
              <PreviewStage
                item={activeItem}
                isEncoding={isEncodingPreview}
                onCapturePosterTime={(timeSec) =>
                  handleUpdateActiveSettings({ posterTimeSec: timeSec })
                }
                onTriggerUpload={() => fileInputRef.current?.click()}
                onLoadSamples={handleLoadSamples}
              />
              <InspectorPanel
                item={activeItem}
                totalItems={items.length}
                isOptimizingBudget={isOptimizingBudget}
                isExportingVideo={isExportingVideo}
                onUpdateSettings={handleUpdateActiveSettings}
                onUpdateAltText={handleUpdateAltText}
                onOptimizeBudgetKb={handleOptimizeBudgetKb}
                onResetItem={handleResetActiveItem}
                onApplyToAll={handleApplySettingsToAll}
                onOpenEmbedBuilder={() => handleTabChange('embed')}
                onDownloadOutput={() => activeItem && handleDownloadItem(activeItem)}
              />
            </div>
          )}

          {activeTab === 'director' && (
            <div className="flex-1 xl:flex-none flex flex-col min-w-0 min-h-0 xl:h-[calc(100vh-3.5rem)] xl:overflow-hidden">
              <StoryDirectorView
                items={items}
                composition={composition}
                onUpdateComposition={setComposition}
                onSaveProjectJson={handleSaveProjectJson}
                onImportProjectJson={handleImportProjectJson}
                onExportStoryHtml={handleExportStoryHtml}
                onRenderStoryVideo={handleRenderStoryVideo}
                onCancelVideoRender={handleCancelStoryVideo}
                isExporting={isExportingBundle}
                isRenderingVideo={isRenderingStoryVideo}
                videoRenderProgress={storyRenderProgress}
              />
            </div>
          )}

          {activeTab === 'batch' && (
            <BatchQueueView
              items={items}
              isBatchRunning={isBatchRunning}
              isExportingBundle={isExportingBundle}
              exportBundleLabel={exportBundleLabel}
              onFilesAdded={handleFilesAdded}
              onInspectItem={(id) => {
                setSelectedId(id);
                handleTabChange('studio');
              }}
              onConvertIds={handleConvertIds}
              onApplyBatchPreset={handleApplyBatchPreset}
              onDownloadItem={handleDownloadItem}
              onRemoveItem={handleRemoveItem}
              onClearAll={handleClearAll}
              onLoadSamples={handleLoadSamples}
              onExportManifest={handleExportManifest}
              onExportReleaseZip={handleExportReleaseZip}
            />
          )}

          {activeTab === 'embed' && (
            <EmbedBuilderView
              items={items}
              activeItem={activeItem}
              onSelectItem={(id) => setSelectedId(id)}
              embedOptions={embedOptions}
              onUpdateOptions={(patch) =>
                setEmbedOptions((prev) => ({ ...prev, ...patch }))
              }
              onAutoFixQa={handleAutoFixQa}
              onExportBundle={handleExportBundle}
              onExportReleaseZip={handleExportReleaseZip}
              isExportingBundle={isExportingBundle}
              exportBundleLabel={exportBundleLabel}
            />
          )}
        </main>

        {/* Visible, accessible action confirmation toast */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-lg shadow-lg border border-slate-700 flex items-center gap-3"
          >
            <span className="leading-snug">{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage('')}
              aria-label="Dismiss notification"
              className="p-0.5 text-slate-400 hover:text-white rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <LivingHyperframeStudio
      studioMode={studioMode}
      onStudioModeChange={(nextMode) => {
        setStudioMode(nextMode);
        try {
          window.history.replaceState(
            null,
            '',
            nextMode === 'guided'
              ? '#guided'
              : nextMode === 'composer'
                ? '#composer'
                : `#${activeTab}`
          );
        } catch {
          // ignore
        }
      }}
      onOpenProductSite={handleOpenProductSite}
      proWorkspaceSlot={proWorkspace}
    />
  );
}
