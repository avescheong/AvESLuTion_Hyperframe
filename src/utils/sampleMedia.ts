import type { MediaItem } from '../types/hyperframe';
import { getDefaultSettings } from './hyperframeMath';

export interface SampleAssetSeed {
  id: string;
  name: string;
  altText: string;
  kind: 'image' | 'video';
  sourceUrl: string;
  posterUrl: string;
  fallbackBytes: number;
  fallbackWidth: number;
  fallbackHeight: number;
  durationSec?: number;
  isSyntheticVideo?: boolean;
}

export const SAMPLE_MEDIA_SEEDS: SampleAssetSeed[] = [
  {
    id: 'sample-pavilion',
    name: 'architecture-pavilion.jpg',
    altText: 'Minimalist concrete and glass pavilion reflecting over still water at twilight',
    kind: 'image',
    sourceUrl: './src/assets/images/sample_architecture_pavilion_1795823556780.jpg',
    posterUrl: './src/assets/images/sample_architecture_pavilion_1795823556780.jpg',
    fallbackBytes: 720_839,
    fallbackWidth: 1376,
    fallbackHeight: 768,
  },
  {
    id: 'sample-botanical',
    name: 'botanical-macro.jpg',
    altText: 'Macro photograph of emerald fern fronds and monstera leaves with morning dew',
    kind: 'image',
    sourceUrl: './src/assets/images/sample_botanical_macro_1795823557940.jpg',
    posterUrl: './src/assets/images/sample_botanical_macro_1795823557940.jpg',
    fallbackBytes: 932_353,
    fallbackWidth: 1200,
    fallbackHeight: 896,
  },
  {
    id: 'sample-headphones',
    name: 'titanium-headphones.jpg',
    altText: 'Brushed titanium and matte charcoal studio headphones on cool slate stone',
    kind: 'image',
    sourceUrl: './src/assets/images/sample_studio_headphones_1795823558492.jpg',
    posterUrl: './src/assets/images/sample_studio_headphones_1795823558492.jpg',
    fallbackBytes: 651_174,
    fallbackWidth: 1024,
    fallbackHeight: 1024,
  },
  {
    id: 'sample-coastal-reel',
    name: 'coastal-dawn-reel.mp4',
    altText: 'Aerial North Atlantic ocean waves rolling past basalt sea cliffs at dawn',
    kind: 'video',
    sourceUrl: './src/assets/images/sample_coastal_motion_1795823558597.jpg',
    posterUrl: './src/assets/images/sample_coastal_motion_1795823558597.jpg',
    fallbackBytes: 17_346_978,
    fallbackWidth: 1376,
    fallbackHeight: 768,
    durationSec: 12.4,
    isSyntheticVideo: true,
  },
];

export function createInitialSampleItems(): MediaItem[] {
  return SAMPLE_MEDIA_SEEDS.map((seed) => ({
    id: seed.id,
    name: seed.name,
    altText: seed.altText,
    kind: seed.kind,
    sourceUrl: seed.sourceUrl,
    posterUrl: seed.posterUrl,
    originalBytes: seed.fallbackBytes,
    originalWidth: seed.fallbackWidth,
    originalHeight: seed.fallbackHeight,
    durationSec: seed.durationSec,
    isDemo: true,
    isSyntheticVideo: seed.isSyntheticVideo,
    settings: getDefaultSettings(seed.kind, seed.fallbackWidth, seed.fallbackHeight),
    status: 'pending',
    progress: 0,
  }));
}
