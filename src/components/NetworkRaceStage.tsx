import React, { useEffect, useState } from 'react';
import { Gauge, RotateCcw } from 'lucide-react';
import type { MediaItem, NetworkProfile } from '../types/hyperframe';
import {
  calculateRaceFrame,
  estimateLoadTimeMs,
  formatBytes,
  formatObjectPosition,
} from '../utils/hyperframeMath';

interface NetworkRaceStageProps {
  item: MediaItem;
  originalSrc: string;
  compressedSrc: string;
  outputBytes: number;
  outputWidth: number;
  outputHeight: number;
  networkProfile: NetworkProfile;
  onNetworkProfileChange: (profile: NetworkProfile) => void;
}

const NETWORK_OPTIONS: { id: NetworkProfile; label: string; speed: string }[] = [
  { id: '3g', label: 'Slow 3G', speed: '1.5 Mbps' },
  { id: 'wifi', label: 'Hotel Wi-Fi', speed: '4 Mbps' },
  { id: '4g', label: 'Fast 4G', speed: '12 Mbps' },
];

export function NetworkRaceStage({
  item,
  originalSrc,
  compressedSrc,
  outputBytes,
  outputWidth,
  outputHeight,
  networkProfile,
  onNetworkProfileChange,
}: NetworkRaceStageProps) {
  // Default race to Slow 3G or current throttled profile so visual difference is dramatic and unmistakable
  const raceProfile: NetworkProfile = networkProfile === 'broadband' ? '3g' : networkProfile;
  const rawLoadMs = Math.max(320, estimateLoadTimeMs(item.originalBytes, raceProfile));
  const hyperLoadMs = Math.max(60, estimateLoadTimeMs(outputBytes, raceProfile));

  // Cap real animation duration to max ~4.2s so large videos don't force users to wait 15s,
  // while keeping exact relative speed proportions and true ms readouts.
  const maxVisualDurationMs = Math.min(4200, Math.max(1400, rawLoadMs));
  const timeScale = rawLoadMs / maxVisualDurationMs;

  const [elapsedSimMs, setElapsedSimMs] = useState(0);
  const [raceRunId, setRaceRunId] = useState(0);

  useEffect(() => {
    setElapsedSimMs(0);
    let rafId = 0;
    const startedAt = performance.now();

    const step = (now: number) => {
      const realElapsed = now - startedAt;
      const simMs = realElapsed * timeScale;
      if (simMs >= rawLoadMs) {
        setElapsedSimMs(rawLoadMs);
        return;
      }
      setElapsedSimMs(simMs);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [item.id, raceProfile, rawLoadMs, hyperLoadMs, timeScale, raceRunId]);

  const frame = calculateRaceFrame(elapsedSimMs, rawLoadMs, hyperLoadMs);
  const objectPos = formatObjectPosition(item.settings.focalX, item.settings.focalY);

  return (
    <div data-testid="network-race-stage" className="w-full max-w-4xl mx-auto space-y-4">
      {/* Race controls bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Gauge className="w-4 h-4 text-blue-600" />
            <span>Live Load Race</span>
          </div>

          <div
            role="radiogroup"
            aria-label="Simulated network throttle"
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
          >
            {NETWORK_OPTIONS.map((opt) => {
              const active = raceProfile === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onNetworkProfileChange(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
            {frame.speedupMultiple}× faster paint
          </span>
          <button
            type="button"
            onClick={() => setRaceRunId((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replay Race</span>
          </button>
        </div>
      </div>

      {/* Dual Browser Race Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Pane: Raw Unoptimized Embed */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Raw Source Embed</span>
            <span className="font-mono tabular-nums text-slate-600">
              {frame.rawFinished ? `${rawLoadMs} ms` : `${Math.round(elapsedSimMs)} ms`} ·{' '}
              {formatBytes(item.originalBytes)}
            </span>
          </div>

          {/* Transfer progress bar */}
          <div className="h-1 bg-slate-100 w-full">
            <div
              className={`h-full transition-none ${frame.rawFinished ? 'bg-slate-500' : 'bg-amber-500'}`}
              style={{ width: `${Math.round(frame.rawProgress * 100)}%` }}
            />
          </div>

          {/* Simulated webpage demonstrating Layout Shift (CLS) on raw embed */}
          <div className="p-4 flex-1 flex flex-col">
            <div className="text-[11px] text-slate-400 mb-2 font-mono tabular-nums flex items-center justify-between">
              <span>No reserved aspect-ratio</span>
              <span className={frame.rawClsScore > 0 ? 'text-red-600 font-semibold' : 'text-slate-500'}>
                CLS {frame.rawClsScore.toFixed(2)}
                {frame.rawClsScore > 0 ? ' (Layout Jump)' : ''}
              </span>
            </div>

            {/* Raw un-dimensioned container collapses until download completes, causing real visual jump */}
            <div
              className="relative w-full overflow-hidden rounded-lg bg-slate-100 transition-all duration-150"
              style={{
                height: frame.rawProgress < 0.12 ? '24px' : '210px',
              }}
            >
              {frame.rawProgress < 0.12 ? (
                <div className="h-full flex items-center px-3 text-[11px] font-mono text-slate-400">
                  Waiting for image headers...
                </div>
              ) : (
                <>
                  <img
                    src={originalSrc}
                    alt={`Raw loading simulation of ${item.name}`}
                    referrerPolicy="no-referrer"
                    style={{
                      objectFit: item.settings.fit,
                      objectPosition: objectPos,
                      clipPath: `inset(0 0 ${Math.max(0, 100 - Math.round(frame.rawProgress * 100))}% 0)`,
                    }}
                    className="w-full h-full block"
                  />
                  {!frame.rawFinished && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 h-0.5 bg-amber-500/90"
                      style={{ top: `${Math.round(frame.rawProgress * 100)}%` }}
                    />
                  )}
                </>
              )}
            </div>

            <p className="mt-3 text-xs text-slate-500 leading-relaxed">
              Page copy below shifts downward abruptly once raw dimensions resolve mid-read.
            </p>
          </div>
        </div>

        {/* Right Pane: Hyperframe Optimized Embed */}
        <div className="bg-white border border-blue-600/35 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 bg-blue-50/50 border-b border-blue-100 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900">Hyperframe Embed</span>
            <span className="font-mono tabular-nums font-semibold text-emerald-700">
              {frame.hyperFinished ? `${hyperLoadMs} ms` : `${Math.round(elapsedSimMs)} ms`} ·{' '}
              {formatBytes(outputBytes)}
            </span>
          </div>

          {/* Transfer progress bar */}
          <div className="h-1 bg-slate-100 w-full">
            <div
              className="h-full bg-emerald-600 transition-none"
              style={{ width: `${Math.round(frame.hyperProgress * 100)}%` }}
            />
          </div>

          <div className="p-4 flex-1 flex flex-col">
            <div className="text-[11px] font-mono tabular-nums mb-2 flex items-center justify-between">
              <span className="text-slate-500">
                Locked {outputWidth}/{outputHeight} + LQIP
              </span>
              <span className="text-emerald-700 font-semibold">CLS 0.00 (Stable)</span>
            </div>

            {/* Locked container: never shifts, shows instant blur-up LQIP then snaps sharp */}
            <div
              className="relative w-full h-[210px] overflow-hidden rounded-lg bg-[#0B0F19]"
              style={{
                backgroundImage:
                  item.settings.blurUpPlaceholder && item.result?.lqipDataUrl && frame.hyperLqipVisible
                    ? `url("${item.result.lqipDataUrl}")`
                    : undefined,
                backgroundSize: 'cover',
                backgroundPosition: objectPos,
              }}
            >
              <img
                src={compressedSrc}
                alt={`Hyperframe loading simulation of ${item.name}`}
                referrerPolicy="no-referrer"
                style={{
                  objectFit: item.settings.fit,
                  objectPosition: objectPos,
                }}
                className={`w-full h-full block transition-opacity duration-200 ${
                  frame.hyperFinished ? 'opacity-100' : 'opacity-0'
                }`}
              />
              {!frame.hyperFinished && frame.hyperLqipVisible && (
                <div className="absolute bottom-2.5 left-2.5 px-2 py-1 rounded bg-slate-950/75 text-white text-[11px] font-mono">
                  Blur-Up Preview (16ms)
                </div>
              )}
              {frame.hyperFinished && !frame.rawFinished && (
                <div className="absolute bottom-2.5 right-2.5 px-2 py-1 rounded bg-emerald-700/90 text-white text-[11px] font-mono tabular-nums">
                  Ready · {rawLoadMs - hyperLoadMs} ms ahead
                </div>
              )}
            </div>

            <p className="mt-3 text-xs text-slate-600 leading-relaxed">
              Container reserves exact geometry at 0ms and paints sharp {item.settings.format.toUpperCase()} bytes{' '}
              <span className="font-mono font-medium text-slate-900">
                {Math.max(0, rawLoadMs - hyperLoadMs)} ms
              </span>{' '}
              earlier.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
