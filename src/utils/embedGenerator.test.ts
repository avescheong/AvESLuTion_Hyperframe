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

test('generateEmbedCode produces Canvas Frame-Sequence and Video-Scrub scroll-backdrop code with multi-axis camera rig', () => {
  const sequenceVideo: MediaItem = {
    ...sampleVideoItem,
    settings: {
      ...sampleVideoItem.settings,
      scrollEngine: 'frame-sequence',
      sequenceFrameCount: 180,
      scrollDamping: 80,
      scrollRunwayVh: 420,
      frameBlending: true,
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

  // High-density Canvas Frame-Sequence mode (default)
  const seqHtml = generateEmbedCode([sequenceVideo], sequenceVideo, {
    ...baseOptions,
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(seqHtml.includes('<canvas'));
  assert.ok(seqHtml.includes('min-height:420vh'));
  assert.ok(seqHtml.includes('const TOTAL = 180'));
  assert.ok(seqHtml.includes('const LERP ='));
  assert.ok(seqHtml.includes('prefers-reduced-motion'));
  assert.ok(seqHtml.includes('180 Frames'));

  const seqReact = generateEmbedCode([sequenceVideo], sequenceVideo, {
    ...baseOptions,
    framework: 'react',
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(seqReact.includes('HyperframeSequenceBackdrop'));
  assert.ok(seqReact.includes('const TOTAL_FRAMES = 180'));
  assert.ok(seqReact.includes("minHeight: '420vh'"));

  const seqWc = generateEmbedCode([sequenceVideo], sequenceVideo, {
    ...baseOptions,
    framework: 'webcomponent',
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(seqWc.includes('engine="frame-sequence"'));
  assert.ok(seqWc.includes('frames="180"'));
  assert.ok(seqWc.includes('damping="80"'));
  assert.ok(seqWc.includes('runway-vh="420"'));
  assert.ok(seqWc.includes('frame-blend'));
  assert.ok(seqWc.includes('parallax="75"'));
  assert.ok(seqWc.includes('parallax-direction="up"'));
  assert.ok(seqWc.includes('pan-x="16"'));
  assert.ok(seqWc.includes('tilt-deg="2.5"'));
  assert.ok(seqWc.includes('easing="dramatic"'));

  // Video / CSS Scroll-Scrub mode
  const videoScrubItem: MediaItem = {
    ...sequenceVideo,
    settings: {
      ...sequenceVideo.settings,
      scrollEngine: 'video-scrub',
    },
  };
  const scrubHtml = generateEmbedCode([videoScrubItem], videoScrubItem, {
    ...baseOptions,
    embedPlacement: 'scroll-backdrop',
  });
  assert.ok(scrubHtml.includes('position:sticky;top:0;height:100vh'));
  assert.ok(scrubHtml.includes('media.currentTime = p * media.duration'));
  assert.ok(scrubHtml.includes('rotate(${rot}deg)'));

  const scrubReact = generateEmbedCode(
    [{ ...sampleImageItem, settings: { ...sampleImageItem.settings, scrollEngine: 'video-scrub' } }],
    { ...sampleImageItem, settings: { ...sampleImageItem.settings, scrollEngine: 'video-scrub' } },
    {
      ...baseOptions,
      framework: 'react',
      embedPlacement: 'scroll-backdrop',
    }
  );
  assert.ok(scrubReact.includes('HyperframeScrollBackdrop'));
  assert.ok(scrubReact.includes("position: 'sticky'"));
  assert.ok(scrubReact.includes('rotate(${rot}deg)'));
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

test('generateSandboxPreviewHtml returns valid self-contained preview document with real video frames and zero dead blob URLs', () => {
  const doc = generateSandboxPreviewHtml([sampleImageItem], sampleImageItem, baseOptions);
  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(doc.includes('Responsive Layout Integration'));
  assert.ok(doc.includes('Twilight study'));

  // Scroll backdrop with real extracted video frames renders GPU canvas sequence + getBoundingClientRect scroll + Auto-Scroll
  const frameUrls = [
    'data:image/webp;base64,FRAME01',
    'data:image/webp;base64,FRAME02',
    'data:image/webp;base64,FRAME03',
  ];
  const seqBundleDoc = generateSandboxPreviewHtml(
    [sampleVideoItem],
    sampleVideoItem,
    { ...baseOptions, embedPlacement: 'scroll-backdrop' },
    { sequenceFrames: frameUrls }
  );
  assert.ok(seqBundleDoc.includes('sticky-stage'));
  assert.ok(seqBundleDoc.includes('<canvas id="stage-canvas"'));
  assert.ok(seqBundleDoc.includes('data:image/webp;base64,FRAME01'));
  assert.ok(seqBundleDoc.includes('data:image/webp;base64,FRAME03'));
  assert.ok(seqBundleDoc.includes('wrap.getBoundingClientRect()'));
  assert.ok(seqBundleDoc.includes('Auto-Scroll'));

  // Scroll backdrop in Video / CSS engine with embedded video data URL renders real <video> scrubbing
  const videoScrubItem: MediaItem = {
    ...sampleVideoItem,
    sourceUrl: 'blob:http://localhost:3000/temp-video',
    settings: { ...sampleVideoItem.settings, scrollEngine: 'video-scrub' },
  };
  const videoBundleDoc = generateSandboxPreviewHtml(
    [videoScrubItem],
    videoScrubItem,
    { ...baseOptions, embedPlacement: 'scroll-backdrop' },
    { inlineVideoDataUrl: 'data:video/webm;base64,WEBMVIDEO' }
  );
  assert.ok(videoBundleDoc.includes('<video id="media"'));
  assert.ok(videoBundleDoc.includes('data:video/webm;base64,WEBMVIDEO'));
  assert.ok(videoBundleDoc.includes('media.currentTime = desired'));
  assert.equal(videoBundleDoc.includes('blob:http://localhost:3000'), false);

  // Inline-frame export replaces temporary blob: video URL with embedded video data URL
  const inlineFrameDoc = generateSandboxPreviewHtml(
    [videoScrubItem],
    videoScrubItem,
    { ...baseOptions, embedPlacement: 'inline-frame' },
    { inlineVideoDataUrl: 'data:video/webm;base64,WEBMVIDEO' }
  );
  assert.ok(inlineFrameDoc.includes('data:video/webm;base64,WEBMVIDEO'));
  assert.equal(inlineFrameDoc.includes('blob:http://localhost:3000'), false);

  // Self-Contained Inline embed code embeds INLINE_FRAMES when provided
  const inlineSeqCode = generateEmbedCode(
    [sampleVideoItem],
    sampleVideoItem,
    { ...baseOptions, embedPlacement: 'scroll-backdrop', deliveryMode: 'inline' },
    { sequenceFrames: frameUrls }
  );
  assert.ok(inlineSeqCode.includes('INLINE_FRAMES'));
  assert.ok(inlineSeqCode.includes('data:image/webp;base64,FRAME02'));
});

test('deliveryMode inline eliminates all external CDN URLs across backdrop and inline-frame modes and generates valid scripts', () => {
  const modes: Array<{
    item: MediaItem;
    placement: EmbedOptions['embedPlacement'];
    framework: EmbedOptions['framework'];
    engine: MediaItem['settings']['scrollEngine'];
  }> = [
    { item: sampleImageItem, placement: 'scroll-backdrop', framework: 'html5', engine: 'frame-sequence' },
    { item: sampleImageItem, placement: 'scroll-backdrop', framework: 'react', engine: 'frame-sequence' },
    { item: sampleImageItem, placement: 'scroll-backdrop', framework: 'webcomponent', engine: 'frame-sequence' },
    { item: sampleVideoItem, placement: 'scroll-backdrop', framework: 'html5', engine: 'frame-sequence' },
    { item: sampleVideoItem, placement: 'scroll-backdrop', framework: 'html5', engine: 'video-scrub' },
    { item: sampleVideoItem, placement: 'scroll-backdrop', framework: 'react', engine: 'video-scrub' },
    { item: sampleVideoItem, placement: 'inline-frame', framework: 'html5', engine: 'frame-sequence' },
    { item: sampleVideoItem, placement: 'inline-frame', framework: 'react', engine: 'frame-sequence' },
    { item: sampleVideoItem, placement: 'inline-frame', framework: 'webcomponent', engine: 'frame-sequence' },
  ];

  for (const m of modes) {
    const targetItem: MediaItem = {
      ...m.item,
      settings: { ...m.item.settings, scrollEngine: m.engine },
    };
    const code = generateEmbedCode([targetItem], targetItem, {
      ...baseOptions,
      embedPlacement: m.placement,
      framework: m.framework,
      deliveryMode: 'inline',
    });
    assert.equal(
      code.includes('cdn.site.dev'),
      false,
      `Expected no external CDN URL in ${m.framework}/${m.placement}/${m.engine}`
    );

    const scriptMatch = code.match(/<script>([\s\S]*?)<\/script>/);
    if (scriptMatch) {
      assert.doesNotThrow(() => new Function(scriptMatch[1]));
    }
  }
});
