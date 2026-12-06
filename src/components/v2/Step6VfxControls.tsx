import React, { useState } from 'react';
import {
  Flame,
  Layers,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type {
  AmbientFxSettings,
  EnergyVfxPackConfig,
  SpriteEmitterConfig,
} from '../../types/livingHyperframe';
import {
  createDefaultEnergyVfxPack,
  createDefaultSpriteEmitter,
} from '../../utils/livingCatalog';
import {
  generateProceduralRockSprites,
  ingestSpriteCutoutInBrowser,
} from '../../utils/spriteCutout';

interface Step6VfxControlsProps {
  fx: AmbientFxSettings;
  panel: 'sprites' | 'energy';
  onUpdateFx: (patch: Partial<AmbientFxSettings>) => void;
  onNotify?: (msg: string) => void;
}

export function Step6VfxControls({
  fx,
  panel,
  onUpdateFx,
  onNotify,
}: Step6VfxControlsProps) {
  const [isUploading, setIsUploading] = useState(false);

  const spriteCfg: SpriteEmitterConfig =
    fx.spriteEmitter ?? createDefaultSpriteEmitter(false);
  const energyCfg: EnergyVfxPackConfig =
    fx.energyPack ?? createDefaultEnergyVfxPack(false);

  const updateSprites = (patch: Partial<SpriteEmitterConfig>) => {
    onUpdateFx({
      spriteEmitter: {
        ...spriteCfg,
        ...patch,
      },
    });
  };

  const updateEnergy = (patch: Partial<EnergyVfxPackConfig>) => {
    onUpdateFx({
      energyPack: {
        ...energyCfg,
        ...patch,
      },
    });
  };

  const handleUploadSprites = async (files: FileList) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    setIsUploading(true);
    try {
      const cutouts = await Promise.all(
        list.map((f, i) => ingestSpriteCutoutInBrowser(f, f.name || `Sprite ${i + 1}`, 'auto'))
      );
      updateSprites({
        enabled: true,
        sprites: [...spriteCfg.sprites, ...cutouts],
      });
      onNotify?.(`Added ${cutouts.length} sprite variant${cutouts.length === 1 ? '' : 's'} to Shatter Physics.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to process sprite images.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleLoadProceduralRocks = () => {
    const generated = generateProceduralRockSprites();
    updateSprites({
      enabled: true,
      sprites: generated,
    });
    onNotify?.('Loaded 4 transparent volcanic obsidian rock sprites for instant shatter testing.');
  };

  if (panel === 'sprites') {
    return (
      <div className="space-y-3">
        <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-500" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Custom Transparent Sprite Pack Emitter
              </span>
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={spriteCfg.enabled}
                onChange={(e) => updateSprites({ enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span className="text-slate-600 dark:text-slate-300">Active</span>
            </label>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Zero-G drift runs even at 0% Dormant. Sprites experience emitter-facing rim-warming, gravity pull, and shatter into 6–9 rotating sub-cropped fragments on contact with the active ring.
          </p>

          <div className="flex flex-wrap gap-2">
            <label className="flex-1 cursor-pointer inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold">
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploading ? 'Processing...' : 'Upload PNG/WebP Sprites'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) handleUploadSprites(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleLoadProceduralRocks}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
              <span>Generate 4 Volcanic Rocks</span>
            </button>
          </div>

          {spriteCfg.sprites.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {spriteCfg.sprites.map((sp) => (
                <div
                  key={sp.id}
                  className="relative w-14 h-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:10px_10px] p-1 flex items-center justify-center"
                >
                  <img src={sp.dataUrl} alt={sp.name} className="max-w-full max-h-full object-contain" />
                  <button
                    type="button"
                    onClick={() =>
                      updateSprites({
                        sprites: spriteCfg.sprites.filter((x) => x.id !== sp.id),
                      })
                    }
                    aria-label={`Remove ${sp.name}`}
                    className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-slate-900 text-white hover:bg-red-600"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Sprite Count</span>
                <span className="font-mono tabular-nums">{spriteCfg.count}</span>
              </div>
              <input
                type="range"
                aria-label="Sprite count"
                min={4}
                max={24}
                step={1}
                value={spriteCfg.count}
                onChange={(e) => updateSprites({ count: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Zero-G Drift</span>
                <span className="font-mono tabular-nums">{spriteCfg.driftSpeed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                aria-label="Zero-G drift speed"
                min={0.2}
                max={2.4}
                step={0.1}
                value={spriteCfg.driftSpeed}
                onChange={(e) => updateSprites({ driftSpeed: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Gravity Pull</span>
                <span className="font-mono tabular-nums">{spriteCfg.gravityPull.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                aria-label="Electromagnetic gravity pull"
                min={0}
                max={2}
                step={0.1}
                value={spriteCfg.gravityPull}
                onChange={(e) => updateSprites({ gravityPull: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                <span>Shatter Shards</span>
                <span className="font-mono tabular-nums">{spriteCfg.fragmentCount} pcs</span>
              </div>
              <input
                type="range"
                aria-label="Shatter fragment count"
                min={6}
                max={9}
                step={1}
                value={spriteCfg.fragmentCount}
                onChange={(e) => updateSprites({ fragmentCount: Number(e.target.value) })}
                className="w-full hf-slider"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            {(
              [
                ['rimWarming', 'Emitter Rim-Warming'],
                ['shatterOnPerimeter', 'Perimeter Shatter'],
                ['dustPlumes', 'Expanding Dust Plumes'],
                ['impactRipples', 'Plasma Impact Ripples'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={spriteCfg[k]}
                  onChange={(e) => updateSprites({ [k]: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <span className="text-[11px]">{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-cyan-500" />
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              Energy &amp; Sci-Fi VFX Pack (7 Cinema Layers)
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={energyCfg.enabled}
              onChange={(e) => updateEnergy({ enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span className="text-slate-600 dark:text-slate-300">Master Active</span>
          </label>
        </div>

        {/* Primary & Secondary Energy Palette */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <span className="text-slate-600 dark:text-slate-300">Primary Plasma</span>
            <input
              type="color"
              value={energyCfg.primaryColor}
              onChange={(e) => updateEnergy({ primaryColor: e.target.value })}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            />
          </label>
          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs">
            <span className="text-slate-600 dark:text-slate-300">Secondary Glow</span>
            <input
              type="color"
              value={energyCfg.secondaryColor}
              onChange={(e) => updateEnergy({ secondaryColor: e.target.value })}
              className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
            />
          </label>
        </div>

        {/* 7 Individual Energy Layers */}
        <div className="space-y-2.5 pt-1">
          {(
            [
              ['dielectricBolts', '1. Tapered Dielectric Plasma Bolts'],
              ['crawlingArcs', '2. Crawling Surface Arcs (24 Hz)'],
              ['thermalSparks', '3. Blackbody Thermal Welding Sparks'],
              ['anamorphicFlare', '4. Elliptical Gaussian Anamorphic Flare'],
              ['diamondStarFlares', '5. Concave 4-Point Diamond Star Flares'],
              ['volumetricNebula', '6. 8-Cloud Volumetric Nebula Fog'],
              ['orbitalTracers', '7. Orbital & Hexagram Pulse Tracers'],
            ] as const
          ).map(([key, label]) => {
            const layer = energyCfg[key];
            const safeIntensity = layer.intensity > 1.5 ? layer.intensity / 100 : layer.intensity;
            return (
              <div
                key={key}
                className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-900/40 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layer.enabled}
                      onChange={(e) =>
                        updateEnergy({
                          [key]: { ...layer, enabled: e.target.checked },
                        } as Partial<EnergyVfxPackConfig>)
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>{label}</span>
                  </label>
                  <span className="font-mono text-[11px] tabular-nums text-slate-500">
                    {Math.round(safeIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label={`${label} intensity`}
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  value={safeIntensity}
                  onChange={(e) =>
                    updateEnergy({
                      [key]: { ...layer, intensity: Number(e.target.value) },
                    } as Partial<EnergyVfxPackConfig>)
                  }
                  className="w-full hf-slider"
                />
                {key === 'thermalSparks' && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer pt-0.5">
                    <Flame className="w-3 h-3 text-amber-500" />
                    <input
                      type="checkbox"
                      checked={energyCfg.thermalSparks.forking}
                      onChange={(e) =>
                        updateEnergy({
                          thermalSparks: {
                            ...energyCfg.thermalSparks,
                            forking: e.target.checked,
                          },
                        })
                      }
                      className="h-3 w-3 rounded border-slate-300 text-blue-600"
                    />
                    <span>Enable Mid-Air Spark-Forking Micro-Explosions</span>
                  </label>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
