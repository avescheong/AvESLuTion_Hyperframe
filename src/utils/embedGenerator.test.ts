import test from 'node:test';
import assert from 'node:assert/strict';
import type { EmbedOptions, MediaItem } from '../types/hyperframe';
import {
  escapeHtmlAttr,
  generateEmbedCode,
  generateSandboxPreviewHtml,
  tokenizeCodeLine,
} from './embedGenerator';
import { getDefaultSettings } from './hyperframeMath';

const sampleImageItem: MediaItem = {
  id: 'img-1',
  name: 'studio-hero.jpg',
  altText: 'Pavilion with "glass" & <water>',
  kind: 'image',
  sourceUrl: '/src/assets/images/sample.jpg',
  posterUrl: '/src/assets/images/sample.jpg',
  originalBytes: 1_200_000,
  originalWidth: 1920,
  originalHeight: 1080,
  settings: { ...getDefaultSettings('image', 1920, 1080), focalX: 25, focalY: 75 },
  status: 'converted',
  progress: 100,
  result: {
    blobUrl: 'blob:test',
    posterUrl: 'blob:test',
    inlineDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
    lqipDataUrl: 'data:image/webp;base64,LQIPDATA',
    outputBytes: 48_000,
    outputWidth: 1280,
    outputHeight: 720,
    actualMimeType: 'image/webp',
    variants: [],
    convertedAt: 1,
    processingMs: 18,
  },
};

const sampleVideoItem: MediaItem = {
  id: 'vid-1',
  name: 'coastal-reel.mp4',
  altText: 'Coastal ocean clip',
  kind: 'video',
  sourceUrl: '/src/assets/images/sample.jpg',
  posterUrl: '/src/assets/images/sample.jpg',
  originalBytes: 6_400_000,
  originalWidth: 1920,
  originalHeight: 1080,
  durationSec: 12,
  settings: getDefaultSettings('video', 1920, 1080),
  status: 'converted',
  progress: 100,
};

const baseOptions: EmbedOptions = {
  framework: 'html5',
  embedPlacement: 'inline-frame',
  deliveryMode: 'cdn',
  layoutMode: 'fluid',
  aspectRatioLock: true,
  includeLqip: true,
  includeFrameBorder: true,
  borderRadius: 8,
  cdnBaseUrl: 'https://cdn.site.dev/media',
  caption: 'Twilight study',
  includeAllBatch: false,
};

test('escapeHtmlAttr neutralizes quotes, ampersands, and angle brackets', () => {
  assert.equal(
    escapeHtmlAttr('Pavilion "A" & <script>'),
    'Pavilion &quot;A&quot; &amp; &lt;script&gt;'
  );
});

test('generateEmbedCode produces sticky scroll-backdrop code with multi-axis camera rig and scroll-scrubbing script', () => {
  const customVideo: MediaItem = {
    ...sampleVideoItem,
    settings: {
      ...sampleVideoItem.settings,
      cameraPreset: 'horizon-pan',
      parallaxStrength: 75,
      parallaxDirection: 'up',
      cameraZoomStart: 1.1,
      cameraZoomEnd: 1.35,
      cameraPanX: 16,
      cameraTiltDeg: 2.5,
      cameraEasing: 'dramatic',
    },
  };

  const backdropHtml = generateEmbedCode([customVideo], customVideo, {
    ...baseOptions,
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(backdropHtml.includes('position:sticky;top:0;height:100vh'));
  assert.ok(backdropHtml.includes('media.currentTime = p * media.duration'));
  assert.ok(backdropHtml.includes('prefers-reduced-motion'));
  assert.ok(backdropHtml.includes('rotate(${rot}deg)'));
  assert.ok(backdropHtml.includes('Parallax 75%'));

  const backdropReact = generateEmbedCode([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    framework: 'react',
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(backdropReact.includes('HyperframeScrollBackdrop'));
  assert.ok(backdropReact.includes("position: 'sticky'"));
  assert.ok(backdropReact.includes('rotate(${rot}deg)'));

  const backdropWc = generateEmbedCode([customVideo], customVideo, {
    ...baseOptions,
    framework: 'webcomponent',
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(backdropWc.includes('parallax="75"'));
  assert.ok(backdropWc.includes('parallax-direction="up"'));
  assert.ok(backdropWc.includes('pan-x="16"'));
  assert.ok(backdropWc.includes('tilt-deg="2.5"'));
  assert.ok(backdropWc.includes('easing="dramatic"'));
});

test('generateEmbedCode produces responsive HTML5 picture with fallback, focal point, and escaped alt text', () => {
  const html = generateEmbedCode([sampleImageItem], sampleImageItem, baseOptions);
  assert.ok(html.includes('<picture'));
  assert.ok(html.includes('type="image/webp"'));
  assert.ok(html.includes('type="image/jpeg"'));
  assert.ok(html.includes('object-position:25% 75%'));
  assert.ok(html.includes('alt="Pavilion with &quot;glass&quot; &amp; &lt;water&gt;"'));
  assert.ok(html.includes('aspect-ratio:1280/720'));
});

test('generateEmbedCode supports self-contained inline zero-host delivery mode', () => {
  const inlineHtml = generateEmbedCode([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    deliveryMode: 'inline',
  });
  assert.ok(inlineHtml.includes('data:image/webp;base64,UklGRh4AAABXRUJQVlA4'));
  assert.equal(inlineHtml.includes('cdn.site.dev'), false);

  const inlineIframe = generateEmbedCode([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    framework: 'iframe',
    deliveryMode: 'inline',
  });
  assert.ok(inlineIframe.includes('srcdoc='));
  assert.ok(inlineIframe.includes('data:image/webp;base64'));
});

test('generateEmbedCode supports iframe, react, and webcomponent targets', () => {
  const iframeCode = generateEmbedCode([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    framework: 'iframe',
  });
  assert.ok(iframeCode.includes('<iframe'));
  assert.ok(iframeCode.includes('studio-hero.html'));

  const reactCode = generateEmbedCode([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    framework: 'react',
  });
  assert.ok(reactCode.includes('export function HyperframeMedia()'));
  assert.ok(reactCode.includes("objectPosition: '25% 75%'"));

  const wcCode = generateEmbedCode([sampleVideoItem], sampleVideoItem, {
    ...baseOptions,
    framework: 'webcomponent',
  });
  assert.ok(wcCode.includes('<hyper-frame'));
  assert.ok(wcCode.includes('media-type="video"'));
  assert.ok(wcCode.includes('autoplay muted loop'));
});

test('tokenizeCodeLine classifies HTML tags, attributes, strings, and comments safely', () => {
  const tokens = tokenizeCodeLine('<img src="hero.webp" alt="Pavilion" />');
  assert.ok(tokens.some((t) => t.type === 'tag' && t.value === '<img'));
  assert.ok(tokens.some((t) => t.type === 'attr' && t.value.trim() === 'src'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value === '"hero.webp"'));

  const commentTokens = tokenizeCodeLine('<!-- Self-contained -->');
  assert.equal(commentTokens[0].type, 'comment');
});

test('generateSandboxPreviewHtml returns valid self-contained preview document', () => {
  const doc = generateSandboxPreviewHtml([sampleImageItem], sampleImageItem, baseOptions);
  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('Responsive Layout Integration'));
  assert.ok(doc.includes('Twilight study'));

  const backdropDoc = generateSandboxPreviewHtml([sampleImageItem], sampleImageItem, {
    ...baseOptions,
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(backdropDoc.includes('sticky-stage'));
});
