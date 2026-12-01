# Deep Research Report: HeyGen HyperFrames vs. AvESLuTion_Hyperframe & Offline-First Upgrade Plan

**Research Date:** December 1, 2026  
**Repositories Audited:**
- [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) (`v0.10.4`, Apache-2.0)
- [avescheong/AvESLuTion_Hyperframe](https://github.com/avescheong/AvESLuTion_Hyperframe) (`main` commit `2381c62`, Pillar 2 Stage 3)

---

## 1. Executive Verdict

Despite sharing a name, **[heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)** (`v0.10.4`) and **[avescheong/AvESLuTion_Hyperframe](https://github.com/avescheong/AvESLuTion_Hyperframe)** solve **complementary halves** of the modern interactive media pipeline rather than competing for the same job:

- **HeyGen HyperFrames** is a **deterministic HTML-to-video rendering framework and agentic production toolchain** (*"Write HTML. Render video. Built for agents"*, Apache-2.0, 93.8k stars) ([GitHub README](https://github.com/heygen-com/hyperframes/blob/main/README.md), [GitHub Repo](https://github.com/heygen-com/hyperframes)). It takes authored HTML/CSS/GSAP/Three.js compositions, steps them deterministically frame-by-frame via headless Chromium (`HeadlessExperimental.beginFrame` on Linux or `Page.captureScreenshot` on macOS/Windows), and encodes MP4, WebM, MOV, GIF, PNG sequences, and HLS VOD via FFmpeg ([HTML to Video](https://www.heygen.com/research/html-to-video), [CLI Reference](https://hyperframes.heygen.com/packages/cli)).
- **AvESLuTion_Hyperframe** is a **100% client-side responsive media optimizer and scroll-scrubbed web embed studio** (React 19 + TypeScript 7 + Vite 8 + Tailwind CSS 4) ([avescheong/AvESLuTion_Hyperframe](https://github.com/avescheong/AvESLuTion_Hyperframe)). It runs entirely in the user's browser using HTML5 Canvas 2D and `HTMLVideoElement` to transcode, resize, compress (AVIF-to-WebP fallback, 24 px LQIP), extract 24–300 video frame sequences, apply LERP-damped 3D camera-rig presets, simulate network loading races (`NetworkRaceStage`), and emit self-contained web embeds (`html5`, `iframe`, `react`, `webcomponent`) in `cdn` or `inline` base64 modes.

**Strategic Conclusion:** You do **not** need to rewrite `AvESLuTion_Hyperframe` into a HeyGen clone. Instead, adopting five strictly offline architectural patterns from HeyGen—(1) deterministic `window.__hf.seek(t)` time-stepping, (2) WebGL2 fragment-shader transitions, (3) a structured pre-export `lint`/`check` QA gate, (4) a declarative JSON/HTML composition contract, and (5) an optional local CLI-to-FFmpeg MP4 bridge—while **rejecting** all telemetry, CDN defaults, and cloud paywalls upgrades `AvESLuTion_Hyperframe` into a unified offline-first interactive-scene and video-ready studio.

---

## 2. Deep Dive: `heygen-com/hyperframes` (`v0.10.4`)

### 2.1 Repository Scale & Monorepo Architecture
- **Metrics (Dec 1, 2026):** 93.8k stars, 8.8k forks, 8,389 commits, 716 tags, **Apache-2.0** license (updated from MIT), ~132–135 open issues, ~184–201 open PRs ([GitHub Repo](https://github.com/heygen-com/hyperframes), [Releases](https://github.com/heygen-com/hyperframes/releases)).
- **Tooling & Runtime:** TypeScript ESM monorepo (`hyperframes-monorepo`) built with **Bun 1.4.4**, `esbuild`, `tsx`, `vitest`, `happy-dom`, `oxlint`, `oxfmt`, `knip`, and `lefthook` ([root `package.json`](https://github.com/heygen-com/hyperframes/blob/main/package.json)). Runtime CLI requires **Node.js 22.19+** (enforced in `v0.10.0`) and **FFmpeg 5.0+** ([CLI Reference](https://hyperframes.heygen.com/packages/cli), [Releases](https://github.com/heygen-com/hyperframes/releases)).
- **Core Packages (`packages/*`):**
  - `hyperframes` (`packages/cli`): CLI binary (`packages/cli/bin/hyperframes.mjs`) for `init`, `lint`, `check`, `preview`, `render`, `snapshot`, `keyframes`, `reverse`, `measure`, `diff`, `tts`, `transcribe`, `normalize-audio`, `beats`, and `catalog`/`add` ([CLI Reference](https://hyperframes.heygen.com/packages/cli)).
  - `@hyperframes/core` & `@hyperframes/parsers`: HTML/variable compilers and standalone HTML/GSAP AST/timeline parsing ([`@hyperframes/core` docs](https://hyperframes.heygen.com/packages/core)).
  - `@hyperframes/lint` & `@hyperframes/sdk`: Static HTML/CSS/GSAP/media linter and headless composition editing engine with JSON patches, undo/redo, and persistence adapters ([`@hyperframes/sdk` docs](https://hyperframes.heygen.com/packages/sdk)).
  - `@hyperframes/engine` & `@hyperframes/producer`: Puppeteer + Chrome CDP frame capture (`HeadlessExperimental.beginFrame` / `Page.captureScreenshot`), FFmpeg encoders, Hono HTTP render server, and distributed render primitives (`plan`, `renderChunk`, `assemble`) ([`@hyperframes/engine` docs](https://hyperframes.heygen.com/packages/engine), [`@hyperframes/producer` docs](https://hyperframes.heygen.com/packages/producer)).
  - `@hyperframes/studio` & `@hyperframes/studio-server`: React 19 browser editor (port `3002`) with canvas drag/resize/rotate/crop, keyframe diamonds, gesture recording (`R`), and local media proxy/waveform caching ([Studio Canvas Docs](https://hyperframes.heygen.com/studio/canvas)).
  - `@hyperframes/player` & `@hyperframes/shader-transitions`: Embeddable `<hyperframes-player>` Shadow DOM Web Component ([`@hyperframes/player` docs](https://hyperframes.heygen.com/packages/player)) and 14 WebGL fragment-shader scene transitions with IndexedDB preview caching ([`@hyperframes/shader-transitions` docs](https://hyperframes.heygen.com/packages/shader-transitions)).
  - `@hyperframes/aws-lambda` & `@hyperframes/gcp-cloud-run`: Serverless cloud render handlers ([`@hyperframes/aws-lambda` docs](https://hyperframes.heygen.com/packages/aws-lambda)).

### 2.2 Core Engineering Patterns
1. **Authoring & Variables:** Plain HTML (`index.html`, no build step) with `data-composition-id`, `data-width`, `data-height`, `data-fps`, `data-start`, `data-duration`, `class="clip"`, `<template>` nested compositions (`data-composition-src`), and typed `data-composition-variables` (`string`, `number`, `color`, `boolean`, `enum`, `font`, `image`) ([Compositions](https://hyperframes.heygen.com/concepts/compositions), [Data Attributes](https://hyperframes.heygen.com/concepts/data-attributes)).
2. **Seek, Don't Play (`HfProtocol`):** Every composition exposes `window.__hf = { duration, seek(timeSeconds) }` ([HTML to Video](https://www.heygen.com/research/html-to-video), [Releases](https://github.com/heygen-com/hyperframes/releases)). Timestamps are quantized via `Math.round(time * fps) / fps`, and a SHA-256 hash of the runtime bundle ensures Studio preview and headless render execute identical code. Custom engines hook in via `FrameAdapter` or `window.__hyperframes.registerFrameSource`.
3. **Deterministic Chromium Capture & Flipbook Video:** On Linux (`chrome-headless-shell`), CDP `HeadlessExperimental.beginFrame` freezes Chrome's event loop, so a 33 ms `noDisplayUpdates: true` warmup loop settles `document.fonts.ready` and `window.__hf`. Embedded `<video>` elements are pre-extracted by FFmpeg into numbered JPEGs/PNGs ("flipbook" mode) and injected frame-by-frame to avoid video-decoder jitter. Multi-worker capture (`--workers 1..24`) pipes frames via `image2pipe` to FFmpeg, with **Segmented Capture** (`HF_SEGMENTED_CAPTURE`, 3,000 frames/segment) and HMAC-signed `--resume` checkpoints ([HTML to Video](https://www.heygen.com/research/html-to-video), [Rendering Guide](https://hyperframes.heygen.com/guides/rendering)).
4. **Agent-Closed Verification Loop:** `lint` (static) → `check` (single-browser sweep auditing runtime errors, layout overflow/occlusion, OpenCV face-overlap, WCAG AA contrast, 9:16 social safe-zones, `first_frame_empty`/`dead_stretch` craft warnings, and `*.motion.json` assertions) → `snapshot --review` → `keyframes --shot` → `reverse` / `measure` / `diff` (SSIM + audio offset) ([CLI Reference](https://hyperframes.heygen.com/packages/cli)).
5. **Local AI vs. Cloud Split:**
   - *Local/Offline:* Core render/preview, **Kokoro-82M** TTS (~325 MB), **Parakeet TDT 0.6B v3** / **whisper.cpp** ASR, **u2net_human_seg** ONNX background removal (~168 MB), **MusicGen** BGM, local FFmpeg EBU R128 normalization, and beat tracking ([Authentication Docs](https://hyperframes.heygen.com/guides/authentication), [CLI Reference](https://hyperframes.heygen.com/packages/cli)).
   - *Cloud/Telemetry Caveats:* PostHog telemetry is **on by default** (requires `HYPERFRAMES_NO_TELEMETRY=1` or `DO_NOT_TRACK=1`), default `init` templates reference GSAP on `cdn.jsdelivr.net` and Google Fonts unless vendored, and `hyperframes cloud render`, `share`, `templates pull`, `/reverse-any-video`, `/style-sampling`, hosted MCP (`mcp.heygen.com`), and `/v3/audio/stems` require HeyGen servers or the **$25/month Pro** plan ([HyScaler Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/), [FAQ](https://hyperframes.heygen.com/faq)).
6. **Known Limitations:** Pre-1.0 daily churn (`v0.9.104`→`v0.10.4` in 4 days), macOS/Windows falling back to lower-determinism `Page.captureScreenshot`, multi-worker decoder exhaustion on video-heavy timelines, no incremental frame caching ([CodeReel paper](https://arxiv.org/html/2611.22967v1)), and Windows Studio worker focus-stealing bugs ([Issue #9143](https://github.com/heygen-com/hyperframes/issues/9143)).

---

## 3. Deep Dive: `avescheong/AvESLuTion_Hyperframe` & Drive Ecosystem

### 3.1 Repository Overview & File Tree
- **Metadata (Dec 1, 2026):** Public repository generated from `google-gemini/aistudio-repository-template`, default branch `main`, 5 commits (`2381c62` *"docs: link README to avescheong Unified Ecosystem Hub"*, `3650a3e` *"feat: add frame sequence extraction for standalone bundles"*, `6506111` *"feat: scaffold Hyperframe Studio project"*), 0 tags/releases ([avescheong/AvESLuTion_Hyperframe](https://github.com/avescheong/AvESLuTion_Hyperframe)).
- **Ecosystem Position:** Pillar 2 (*AvEsLution Creative & Media Suite*) — **Stage 3 (Interactive Scenes)**, paired with `AvEsLution_Voice` (Stage 1), `Image_Effects_Animator` (Stage 2), and `Swift_Cut_Pro` (Stage 4) ([ECOSYSTEM_LINKING_BLUEPRINT.md](https://docs.google.com/document/d/12KGgA6tj_cseDQV-_Icn5aKZJPQBE_UdJGy0uEd5dnA/edit?usp=drivesdk&ouid=105403315594343730003), [ecosystem-registry.json](https://drive.google.com/file/d/1dbceywjhCUQbaHaQMTpLmHYelJ5w7L6A/view?usp=drivesdk)). Currently listed as `liveUrl: null` (`"Next deploy"`) and not yet backed up in [000_Github_Backup](https://drive.google.com/drive/folders/1ltkE71xaVrIq_Rs2vusOaXqf8up210j6).
- **Tech Stack (`package.json`):** React `^19.0.1`, React DOM `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, `@vitejs/plugin-react` `^6.1.1`, Tailwind CSS `^4.3.3`, `lucide-react` `^0.546.0`, `motion` `^12.23.24`, plus unused AI Studio template dependencies (`express ^4.21.2`, `dotenv ^17.2.3`, `@google/genai ^2.4.0`). No custom `bin` CLI entry.
- **Verified File Tree:**
  - `vite.config.ts`: Custom `copy-unbundled-src-assets` build plugin copying `src/assets` to `dist/src/assets`.
  - `src/types/hyperframe.ts`: Studio state model (`MediaItem`, `ConversionSettings`, `ConversionResult`, `EmbedOptions`, `backdropMotion`: `scroll-scrub` / `ambient-loop`, `scrollEngine`: `frame-sequence` / `video-scrub`, `sequenceFrameCount`: `24–300`, `scrollDamping`: `0–100`, `scrollRunwayVh`: `150–600`, `cameraPreset`: `dolly-zoom` / `pull-reveal` / `horizon-pan` / `deep-parallax` / `static-lock` / `custom`, `scrimStyle`: `dark-wash` / `bottom-gradient` / `vignette` / `none`).
  - `src/utils/mediaProcessor.ts`: Client-side HTML5 Canvas 2D + `HTMLVideoElement` processing (`encodeCanvasWithFallback` AVIF→WebP, `generateLqip` 24 px WebP at 0.35 quality, `captureVideoFrame`, `extractVideoFrameSequence`, `exportPlayableWebmClip`, `findQualityForByteBudget`).
  - `src/utils/hyperframeMath.ts` (+ `.test.ts`): `calculateLerpFactor`, `stepSmoothedProgress`, 3D camera rig transforms (`translate3d`, `scale`, `rotate` with safe-floor edge-clipping prevention), `buildScrimCss`, `calculateSequenceFrameState`, `NetworkProfile` (`3g`, `wifi`, `4g`, `broadband`), and `ReadinessCheck`.
  - `src/utils/embedGenerator.ts` (+ `.test.ts`): Emits 4 targets (`html5`, `iframe`, `react`, `webcomponent`) × 2 delivery modes (`cdn` srcset/numbered frames, `inline` base64) × 2 placements (`scroll-backdrop`, `inline-frame`), plus standalone/batch HTML bundles and sandbox previews.
  - `src/components/`: `BatchQueueView.tsx`, `EmbedBuilderView.tsx`, `InspectorPanel.tsx`, `NetworkRaceStage.tsx`, `PreviewStage.tsx`, `ScrollBackdropStage.tsx`, `Sidebar.tsx`, `TopBar.tsx`.

### 3.2 Sibling Offline Engines in Your Drive Ecosystem
Your Google Drive already houses three complementary offline Hyperframe systems that `AvESLuTion_Hyperframe` can bridge into:
1. **`hyperframe-scroll-studio`** ([SKILL.md](https://drive.google.com/file/d/1ZdpRvtcp61C23zVFv3mGXoosZMQLXrJk/view?usp=drivesdk)) & **`acve_sprite_tool.py`** ([acve_sprite_tool.py](https://drive.google.com/file/d/1utctXE-M6ct56MEj-ansRiRZ6Hpi_-7Z/view?usp=drivesdk)): 4-keyframe locked-camera generation (MAE `< 10/255`), BFS alpha-stripping, `HyperframeScrubber.js` / [`scrollcraft.js`](https://drive.google.com/file/d/18JEiXQx3TebpO_5UQjfwFYAzf_EDWvtQ/view?usp=drivesdk), and `< 500 KB` Netlify deployment rules ([Graft Learning](https://docs.google.com/document/d/1Cdy3D73h7WzKfUeE8uEEHew-mKicAnQXgYqAyisxM70/edit?usp=drivesdk&ouid=105403315594343730003)).
2. **Python Video Insert Engine** ([`hyperframe_insert.py`](https://drive.google.com/file/d/1BVzG8FFkZduGOLw30DFbgb8H6tvnPhk-/view?usp=drivesdk)): OpenCV/NumPy/Pillow/FFmpeg KF0→KF5 scrub renderer supporting `16:9`, `9:16`, and `1:1` with atmospheric blur backdrops, push-in zoom, and 30 fps H.264 output.
3. **`AvEsLuTion — REA Video`** ([08\_REA\_Video](https://www.google.com/search?q=https://drive.google.com/drive/folders/1l27to9cYwvnKSMl5EmN7pipq9sQ4GtVO), [HyperFrames Feasibility Report](https://docs.google.com/document/d/1SOyCd-khuTfviZaWeOcwuPo9cYOBj0PTbSHYgh1Y9oY/edit?usp=drivesdk&ouid=105403315594343730003)): Free offline Style DNA reverse-engineering (HSV Bhattacharyya adaptive cuts, sparse optical-flow camera tracking, K-Means++ palettes) replacing HeyGen's $25/mo Pro `/reverse-any-video` skill.

---

## 4. Side-by-Side Technical Comparison Matrix

| Dimension | `heygen-com/hyperframes` (`v0.10.4`) | `avescheong/AvESLuTion_Hyperframe` (`main`) |
| :--- | :--- | :--- |
| **Core Purpose** | Deterministic HTML-to-video rendering framework, studio, and agentic CLI toolchain | 100% client-side responsive media optimizer & scroll-scrubbed web embed studio |
| **Scale & Maturity** | Apache-2.0, 93.8k stars, 8,389 commits, 716 tags, 14+ monorepo packages | Public single Vite app, 5 commits (`2381c62`), 0 tags/releases, `liveUrl: null` |
| **Tech Stack** | TS ESM monorepo, Bun 1.4.4, Node 22.19+, React 19, Puppeteer + CDP, FFmpeg 5.0+ | React 19, TS 7, Vite 8, Tailwind 4, `motion`, unused `express`/`@google/genai` |
| **Authoring Model** | Plain HTML (`data-composition-*`, `data-start`, `data-duration`, `<template>` scenes, variables) | GUI state in `src/types/hyperframe.ts` (`MediaItem`, `ConversionSettings`, `EmbedOptions`) |
| **Render Engine** | Linux `HeadlessExperimental.beginFrame` + multi-worker `image2pipe` → FFmpeg (`--resume`) | Main-thread Canvas 2D + `HTMLVideoElement` (`mediaProcessor.ts`, 24–300 frames) |
| **Animation & Shaders** | `window.__hf.seek(t)`, paused GSAP, `FrameAdapter`, 14 WebGL shader transitions, motion blur | LERP scroll damping (0–100) + 3D camera rig safe-floor math (`hyperframeMath.ts`); Canvas 2D only |
| **Media & Audio** | FFmpeg flipbooks, proxies, EBU R128 mix, Kokoro TTS, Parakeet/whisper.cpp ASR, `u2net_human_seg` | Image/video transcoding, byte-budget search, batch queue; no audio/TTS/bg-removal |
| **Preview & QA** | `lint`, `check` (overflow, face-overlap, WCAG AA, 9:16 safe-zones, craft), `snapshot`, `diff` | `PreviewStage`, `ScrollBackdropStage`, `NetworkRaceStage` (3G–Broadband), `ReadinessCheck` |
| **Export Targets** | MP4, WebM (+alpha), MOV (ProRes 4444), GIF, PNG sequence, HLS VOD, `<hyperframes-player>` | `html5`, `iframe`, `react`, `webcomponent` × (`cdn` / `inline` base64) + WebM clip |
| **Offline Purity** | Core local, but PostHog telemetry on by default; CDN GSAP/Fonts in scaffolds; Pro/Cloud gates | Zero telemetry & zero runtime network calls; lacks PWA Service Worker & IndexedDB persistence |
| **Agent & CLI UX** | 9 agent skills, `--json` CLI with hints, WebMCP, 450 registry blocks | GUI-only studio; no `bin` CLI, no JSON composition contract |

---

## 5. What to Adopt vs. What to Reject (Strict Offline Filter)

### Adopt (100% Offline-Viable)
1. **Deterministic `window.__hf.seek(t)` & Time Quantization:** Quantize timestamps with `Math.round(time * fps) / fps` and expose `window.__hf = { duration, fps, seek(t), getVariables() }` on all exported embeds so scenes behave identically under live scroll and headless frame capture.
2. **WebGL2 Fragment-Shader Transitions:** Build a lightweight zero-dependency GLSL transition engine (6–8 transitions: cross-dissolve, directional wipe, radial reveal, zoom-blur, luma-fade, film-burn) modeled on `@hyperframes/shader-transitions` for ~6x faster compositing than Canvas 2D pixel loops.
3. **Structured Pre-Export QA Gate:** Expand `ReadinessCheck` in `hyperframeMath.ts` into a deterministic `lint`/`check` audit covering WCAG AA contrast over `scrimStyle`, 9:16 and 16:9 safe zones, non-blank first frames, and byte-budget limits.
4. **Declarative JSON/HTML Composition Contract:** Extract scene timelines, timed overlays, and typed variables out of ephemeral React state into serializable `.hfproj` / HTML contracts for Git versioning and agent/script automation.
5. **Optional Local CLI + Offline Chromium/FFmpeg Bridge:** Provide `bin/av-hyperframe.mjs` to drive local Playwright/Chromium `window.__hf.seek(t)` piped via `image2pipe` to local FFmpeg for deterministic MP4/WebM/ProRes exports.

### Reject (Cloud, Telemetry, or Bloat)
1. **PostHog Telemetry (On by Default):** Reject completely; maintain zero telemetry in both Studio and CLI.
2. **HeyGen Cloud, $25/mo Pro Paywall & Hosted MCP:** Reject cloud render, `share`, `templates pull`, `mcp.heygen.com`, `/v3/audio/stems`, and paywalled `/reverse-any-video` (your `AvEsLuTion — REA Video` already reverse-engineers Style DNA offline for free).
3. **CDN-Dependent Default Scaffolds:** Reject external jsDelivr GSAP and remote Google Fonts in generated embeds; inline or bundle local assets by default.
4. **Multi-Cloud Serverless Packages:** Omit `@hyperframes/aws-lambda` and `@hyperframes/gcp-cloud-run`.
5. **Pre-1.0 Daily Churn:** Keep dependencies minimal and pinned to avoid platform-specific worker regressions (such as HeyGen's Windows Studio focus-stealing [Issue #9143](https://github.com/heygen-com/hyperframes/issues/9143)).

---

## 6. File-Level Architectural Gaps in `AvESLuTion_Hyperframe`

| File / Area | Current Implementation | Gap / Bottleneck |
| :--- | :--- | :--- |
| `package.json` & `vite.config.ts` | AI Studio template (`express`, `dotenv`, `@google/genai`); `copy-unbundled-src-assets` plugin | Dead server/cloud packages; no PWA/Service Worker for offline reload; no CLI `bin` entry. |
| `src/types/hyperframe.ts` | Single-item `MediaItem`, `ConversionSettings`, `EmbedOptions`, `cameraPreset`, `scrimStyle` | No multi-scene timeline, timed caption/overlay tracks (`data-start`/`data-duration`), or typed variables. |
| `src/utils/mediaProcessor.ts` | Main-thread Canvas 2D + `HTMLVideoElement`, 24 px LQIP, `extractVideoFrameSequence`, `exportPlayableWebmClip` | Blocks React UI thread during 24–300 frame extraction; `MediaRecorder` WebM lacks deterministic FPS and MP4/H.264. |
| `src/utils/hyperframeMath.ts` | LERP damping, 3D camera rig safe-floor math, `NetworkProfile`, `ReadinessCheck` | Coupled to `scrollY`; lacks `quantizeTime(t, fps)`, WCAG/safe-zone checks, and blank-frame detection. |
| `src/utils/embedGenerator.ts` | 4 targets (`html5`, `iframe`, `react`, `webcomponent`) × 2 modes (`cdn`, `inline`) | Lacks `window.__hf.seek(t)` hook and Netlify `netlify.toml` / `_redirects` immutable asset headers. |
| `src/components/*` | In-memory React state across `BatchQueueView`, `EmbedBuilderView`, `InspectorPanel` | Zero persistence—page reload wipes queued media, extracted frames, and camera settings (no IndexedDB/OPFS). |
| Pillar 2 Ecosystem Link | Standalone repo (`liveUrl: null`), absent from `000_Github_Backup` | Not wired to ingest 4-KF sets from `hyperframe-scroll-studio` or emit `timeline.json` for `hyperframe_insert.py` / REA Video. |

---

## 7. Phased Offline-First Implementation Plan (16–24 Engineering Days)

### Phase 1: Bloat Removal & Offline Hardening (Days 1–3)
- **Modify `package.json`:** Remove `express`, `dotenv`, `@google/genai`; add `idb` (~1.2 KB) and devDependency `vite-plugin-pwa`.
- **Modify `vite.config.ts` & `index.html`:** Configure Workbox `generateSW` to precache all local JS/CSS/icons; verify zero external CDN `<link>` or `<script>` tags.
- **Create `src/utils/projectStore.ts`:** Persist `MediaItem` blobs (OPFS/IndexedDB) and `ConversionSettings` across reloads, plus `.hfproj` JSON export/import.
- **Modify `src/utils/embedGenerator.ts`:** Add Netlify zero-bloat deploy bundle export (`netlify.toml` + `_redirects` with `/* /index.html 200` and 1-year immutable `/assets/*` headers).
- **Done-Proof Gate:** `npm run build` outputs zero references to `@google/genai` or CDNs; Chrome DevTools Offline reload restores queued media from IndexedDB.

### Phase 2: Worker Offloading & WebGL2 Shader Transitions (Days 4–9)
- **Create `src/workers/mediaWorker.ts`:** Move AVIF/WebP encoding, Lanczos downscaling, 24 px LQIP, and `findQualityForByteBudget` off the main thread using `OffscreenCanvas` + `createImageBitmap` (pooled up to 4 workers).
- **Modify `src/utils/mediaProcessor.ts`:** Add pooled worker dispatcher with automatic main-thread fallback.
- **Create `src/utils/shaderTransitions.ts`:** Implement 6–8 zero-dependency WebGL2 GLSL transitions (cross-dissolve, directional wipe, radial reveal, zoom-blur, luma-fade, film-burn).
- **Modify `src/components/ScrollBackdropStage.tsx` & `PreviewStage.tsx`:** Integrate WebGL2 transition layer with Canvas 2D fallback.
- **Done-Proof Gate:** Extracting 120 frames at 1080p keeps UI frame times `< 16 ms`; WebGL transitions scrub at 60 fps offline.

### Phase 3: Deterministic `window.__hf` Seek Protocol & Multi-Scene Timeline (Days 10–14)
- **Modify `src/types/hyperframe.ts`:** Add `HyperframeComposition` schema (ordered `scenes[]`, `data-start`/`data-duration` timed overlays, typed `variables`).
- **Modify `src/utils/hyperframeMath.ts`:** Add `quantizeTime(timeSec, fps)` (`Math.round(timeSec * fps) / fps`) and pure `evaluateCompositionAt(composition, timeSec)`.
- **Modify `src/utils/embedGenerator.ts`:** Inject `window.__hf = { duration, fps, seek(t), getVariables() }` into all 4 embed targets (`html5`, `iframe`, `react`, `webcomponent`).
- **Create `src/components/TimelineStrip.tsx`:** Add multi-scene ordering, trim handles, and frame-stepped scrubbing to Studio UI.
- **Done-Proof Gate:** `window.__hf.seek(t)` produces byte-identical canvas frames across repeated seeks in all 4 embed targets; unit tests pass.

### Phase 4: Pre-Export QA Gate & Optional Local CLI-to-FFmpeg Bridge (Days 15–19)
- **Create `src/utils/qaGate.ts` & update `src/components/EmbedBuilderView.tsx`:** Expand `ReadinessCheck` to audit WCAG AA contrast over `scrimStyle`, 9:16/16:9 safe zones, first-frame non-blank checks, and byte budgets.
- **Create `bin/av-hyperframe.mjs` & update `package.json` (`bin`):** Provide zero-telemetry local CLI (`lint`, `check --json`, `snapshot`, `render`) driving local Playwright/Chromium `window.__hf.seek(t)` piped via `image2pipe` to local FFmpeg for deterministic H.264 MP4, VP9 WebM, or ProRes 4444 output.
- **Done-Proof Gate:** `av-hyperframe check --json` catches intentional contrast/safe-zone faults; `av-hyperframe render` outputs a valid MP4 locally with network disabled.

### Phase 5: Pillar 2 Ecosystem Sync & REA Video Integration (Days 20–24)
- **Create `src/utils/ecosystemBridge.ts`:** Support 1-click import of 4-KF locked-camera sets and 1:1 transparent cutouts from `hyperframe-scroll-studio` / `acve_sprite_tool.py`, and export `timeline.json` + offline HTML scaffolds for `hyperframe_insert.py` and `AvEsLuTion — REA Video v6`.
- **Deploy & Archive:** Publish static PWA build, update `liveUrl` in `ecosystem-registry.json`, and archive a tagged release snapshot into `000_Github_Backup`.
- **Done-Proof Gate:** End-to-end round-trip import of a 4-KF set and export of `timeline.json` verified locally.

---

## 8. Sources
1. [heygen-com/hyperframes — GitHub Repository](https://github.com/heygen-com/hyperframes)
2. [heygen-com/hyperframes — README.md](https://github.com/heygen-com/hyperframes/blob/main/README.md)
3. [heygen-com/hyperframes — Root package.json](https://github.com/heygen-com/hyperframes/blob/main/package.json)
4. [heygen-com/hyperframes — Releases](https://github.com/heygen-com/hyperframes/releases)
5. [heygen-com/hyperframes — Issue #9143](https://github.com/heygen-com/hyperframes/issues/9143)
6. [HeyGen Research — HTML to Video Architecture](https://www.heygen.com/research/html-to-video)
7. [HyperFrames Docs — CLI Reference](https://hyperframes.heygen.com/packages/cli)
8. [HyperFrames Docs — Compositions](https://hyperframes.heygen.com/concepts/compositions)
9. [HyperFrames Docs — Data Attributes](https://hyperframes.heygen.com/concepts/data-attributes)
10. [HyperFrames Docs — Rendering Guide](https://hyperframes.heygen.com/guides/rendering)
11. [HyperFrames Docs — Authentication & Local Models](https://hyperframes.heygen.com/guides/authentication)
12. [HyperFrames Docs — @hyperframes/shader-transitions](https://hyperframes.heygen.com/packages/shader-transitions)
13. [HyperFrames Docs — @hyperframes/player](https://hyperframes.heygen.com/packages/player)
14. [HyperFrames Docs — FAQ](https://hyperframes.heygen.com/faq)
15. [HyScaler — HyperFrames Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/)
16. [avescheong/AvESLuTion_Hyperframe — GitHub Repository](https://github.com/avescheong/AvESLuTion_Hyperframe)
17. [Drive — ECOSYSTEM_LINKING_BLUEPRINT.md](https://docs.google.com/document/d/12KGgA6tj_cseDQV-_Icn5aKZJPQBE_UdJGy0uEd5dnA/edit?usp=drivesdk&ouid=105403315594343730003)
18. [Drive — ecosystem-registry.json](https://drive.google.com/file/d/1dbceywjhCUQbaHaQMTpLmHYelJ5w7L6A/view?usp=drivesdk)
19. [Drive — HyperFrames (v0.10.4) Offline Feasibility & REA Video Report](https://docs.google.com/document/d/1SOyCd-khuTfviZaWeOcwuPo9cYOBj0PTbSHYgh1Y9oY/edit?usp=drivesdk&ouid=105403315594343730003)
20. [Drive — 2026-11-18 Frontend Hyperframe & Zero-Bloat Deploy](https://docs.google.com/document/d/1Cdy3D73h7WzKfUeE8uEEHew-mKicAnQXgYqAyisxM70/edit?usp=drivesdk&ouid=105403315594343730003)
21. [Drive — hyperframe-scroll-studio SKILL.md](https://drive.google.com/file/d/1ZdpRvtcp61C23zVFv3mGXoosZMQLXrJk/view?usp=drivesdk)
22. [Drive — acve_sprite_tool.py](https://drive.google.com/file/d/1utctXE-M6ct56MEj-ansRiRZ6Hpi_-7Z/view?usp=drivesdk)
23. [Drive — hyperframe_insert.py](https://drive.google.com/file/d/1BVzG8FFkZduGOLw30DFbgb8H6tvnPhk-/view?usp=drivesdk)
24. [Drive — 000_Github_Backup Folder](https://drive.google.com/drive/folders/1ltkE71xaVrIq_Rs2vusOaXqf8up210j6)
