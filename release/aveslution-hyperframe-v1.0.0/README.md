# AvESLuTion Hyperframe

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected Creative & Media Suite projects.

**Scroll-Linked Cinema, WebGL2 Story Director & Responsive Media Embed Studio**

**Pillar:** AvEsLution Creative & Media Suite · **Stage 3:** Interactive Scenes · **Stack:** TypeScript, React 19, Vite, Tailwind CSS 4, WebGL2

---

## Live Product Website & Online App

Run **AvESLuTion Hyperframe** directly in your browser — 100% client-side, zero uploads, zero external telemetry:

- **Product Website & Interactive Preview:** [avescheong.github.io/AvESLuTion_Hyperframe](https://avescheong.github.io/AvESLuTion_Hyperframe/)
- **Launch Hyperframe Studio:** [avescheong.github.io/AvESLuTion_Hyperframe/#studio](https://avescheong.github.io/AvESLuTion_Hyperframe/#studio)
- **Launch Story Director:** [avescheong.github.io/AvESLuTion_Hyperframe/#director](https://avescheong.github.io/AvESLuTion_Hyperframe/#director)
- **Launch Batch Queue:** [avescheong.github.io/AvESLuTion_Hyperframe/#batch](https://avescheong.github.io/AvESLuTion_Hyperframe/#batch)
- **Launch Embed Builder:** [avescheong.github.io/AvESLuTion_Hyperframe/#embed](https://avescheong.github.io/AvESLuTion_Hyperframe/#embed)

---

## Workspaces & Key Capabilities

### 1. Studio (`#studio`)
- **Scroll Backdrop Stage:** GPU `<canvas>` frame-stack playback (`24–300` frames, `60f / 120f / 180f / 240f` presets), inertia damping (`0–100%`), scroll runway (`150vh–600vh`), optical sub-frame cross-blending, and native `Video / CSS` scrub mode.
- **Multi-Axis Camera Rig:** `Dolly Push`, `Deep Parallax`, `Pull-Back Reveal`, `Horizon Track`, `Locked Tripod`, and `Custom` camera controls (`Parallax Depth`, `Standard / Inverted`, `Zoom Start / End`, `Horizontal Pan`, `Camera Tilt`, easing curves, and automatic edge-safe overscan math).
- **Inspection Modes:** `Scroll Backdrop`, `Split Compare` (draggable divider with `100% / 150% / 200%` zoom), `Load Race` (3G / Wi-Fi / 4G simulation with LQIP & CLS comparison), and `Responsive` (`Desktop / Tablet / Mobile` across Hero, Editorial Article, and Product Card layouts).
- **Encoding & Optimization:** Client-side WebP / AVIF / JPEG / PNG / WebM / Poster encoding, 3×3 focal anchor, responsive `srcset` breakpoints, and binary-search **Auto-Fit Target Size** (`≤ 40 KB`, `≤ 80 KB`, `≤ 150 KB`, or video budgets).

### 2. Story Director (`#director`)
- **WebGL2 Shader Cinema:** 6 GLSL fragment transitions (`Cross Dissolve`, `Directional Wipe`, `Radial Iris Reveal`, `Whip Zoom Blur`, `Luma Threshold`, `Warm Film Burn`) with Canvas 2D fallback.
- **Cinema Color Grading:** 5 presets (`Neutral Raw`, `Cobalt Cinema`, `Warm Kodak`, `Noir Matte`, `Teal Editorial`) plus per-scene Exposure, Contrast, Saturation, Temperature, and 35mm Film Grain.
- **Camera-Tracked Spatial Hotspots:** Drop pins directly onto the cinema frame that stay locked under zoom, pan, and tilt; configure spec cards, scene jumps, or sanitized external links.
- **Deterministic Playback & Export:** Exposes quantized `window.__hf = { duration, fps, seek(t), getVariables() }`, saves/imports `.hfproj.json`, exports 100% offline multi-scene `.html` / `.zip` bundles, and renders `16:9` or `9:16` WebM reels offline via `MediaRecorder`.

### 3. Batch Processing Queue (`#batch`)
- Drag-and-drop multiple photos and videos, filter by type/status, apply 1-click presets (`Scroll Backdrop`, `Responsive Card`, `Ultra-Light Fast Load`), inspect payload savings, and export JSON manifests or release `.zip` packages.

### 4. Cross-Platform Embed Builder & QA Gate (`#embed`)
- Generate copy-ready **HTML5 Responsive**, **Standalone Iframe**, **React / TSX**, and **Web Component** snippets in either **CDN Responsive** or **Self-Contained Inline** mode.
- **Pre-Export QA Gate:** Automated checks for WCAG AA scrim contrast (`≥ 4.5:1`), `16:9` & `9:16` safe-zone lock (`0.00 CLS`), `window.__hf` deterministic seek, payload budget, and zero-telemetry offline purity with 1-click auto-fixes.

---

## Quick Start (Local Development)

```bash
# Install dependencies
npm install

# Start Vite dev server (http://localhost:3000)
npm run dev

# Type-check and run unit tests
npm run lint
npm test

# Build production bundle & release ZIP package
npm run build
npm run release
```

---

## Project Structure

```text
├── .github/workflows/deploy-pages.yml   # Automated GitHub Pages build, test & deploy
├── public/assets/aistudio/              # AvESLuTion SVG brand icon
├── scripts/build-release.mjs            # Production release packager & SHA-256 manifest
├── src/
│   ├── assets/images/                   # Bundled sample photography & motion reel frames
│   ├── components/
│   │   ├── ProductWebsite.tsx           # Product showcase landing site & interactive preview
│   │   ├── PreviewStage.tsx             # Studio Scroll Backdrop / Split Compare / Load Race / Responsive
│   │   ├── ScrollBackdropStage.tsx      # 60fps canvas frame-stack & video-scrub simulator
│   │   ├── InspectorPanel.tsx           # Camera rig, format, resizing & budget solver controls
│   │   ├── StoryDirectorView.tsx        # Multi-scene WebGL2 timeline, grading & spatial pins
│   │   ├── BatchQueueView.tsx           # Multi-asset batch processing table & presets
│   │   ├── EmbedBuilderView.tsx         # Cross-platform code generator, QA Gate & live sandbox
│   │   ├── Sidebar.tsx                  # Workspace navigation, asset rail & hub links
│   │   └── TopBar.tsx                   # Contextual header & primary export actions
│   ├── types/hyperframe.ts              # Shared TypeScript interfaces
│   └── utils/                           # Math, media encoding, WebGL2 shaders, ZIP & tests
├── CHANGELOG.md
├── LICENSE
├── package.json
└── vite.config.ts
```

---

## Ecosystem & Links

- **Live Product Website & Studio:** [avescheong.github.io/AvESLuTion_Hyperframe](https://avescheong.github.io/AvESLuTion_Hyperframe/)
- **avescheong Unified Ecosystem Hub:** [avescheong.github.io/GitHub_Aves_Cheong](https://avescheong.github.io/GitHub_Aves_Cheong/)
- **All Repositories:** [github.com/avescheong](https://github.com/avescheong?tab=repositories)

---

## License

Licensed under the [MIT License](./LICENSE).
