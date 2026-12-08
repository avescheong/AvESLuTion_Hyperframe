# AvESLuTion Hyperframe

> 🌐 **Part of the [avescheong Unified Ecosystem Hub](https://avescheong.github.io/GitHub_Aves_Cheong/)** — explore the live interactive map, 3D Cosmos, and all connected Creative & Media Suite projects.

**v4.0 Living Hyperframe Studio, Multi-Act Page Composer & Google Drive Sync**

**Pillar:** AvEsLution Creative & Media Suite · **Stage 3:** Interactive Scenes · **Stack:** TypeScript, React 19, Vite, Tailwind CSS 4, WebGL2, Firebase Auth + Google Drive v3

---

## Live Product Website & Online App

Run **AvESLuTion Hyperframe** directly in your browser — local-first IndexedDB workspace with optional Google Account sign-in for user-controlled Google Drive sync:

- **Launch Guided Studio:** [avescheong.github.io/AvESLuTion_Hyperframe/#guided](https://avescheong.github.io/AvESLuTion_Hyperframe/#guided)
- **Launch Multi-Act Page Composer:** [avescheong.github.io/AvESLuTion_Hyperframe/#composer](https://avescheong.github.io/AvESLuTion_Hyperframe/#composer)
- **Product Website & Interactive Preview:** [avescheong.github.io/AvESLuTion_Hyperframe/#home](https://avescheong.github.io/AvESLuTion_Hyperframe/#home)

---

## Workspaces & Key Capabilities

### 1. 8-Step Guided Studio (`#guided` / `#studio`)
1. **Ideas & Reference Sanctuaries:** Start from 4 verified production references (`Tropical Rainforest Lake`, `Nordic Fjord`, `Sci-Fi Sacred Rune Portal`, `Celestial Sunken Observatory`), saved custom templates, starter archetypes, or Gemini Bridge / Direct API idea scouting.
2. **Keyframe Plan & Scroll Arc:** Configure `4 / 6 / 8 / 10` keyframe tiers, scroll runway (`vh`), lighting-only vs. additive VFX vs. subject-outpaint progression, and editorial copy beats.
3. **Gemini Prompt Studio:** Compile pixel-locked `16:9` & `9:16` prompts, subject reference prompts, and sprite cutout prompts with automatic prompt-hygiene checks and clipboard paste (`Ctrl+V`) return-upload.
4. **Dual-Aspect Keyframes & Drift Audit:** Upload or batch-drop native `16:9` desktop and `9:16` mobile keyframes, slice contact sheets, normalize to WebP, and run automated Sobel edge-lock drift audits against KF1.
5. **Motion Masks, 2.5D Occlusion & Spatial Emitter:** Paint 3-channel RGB motion masks (water shimmer, root-locked grass, canopy breeze) with 2x loupe and undo, trace 2.5D foreground occlusion polygons, and tune per-stage spatial emitters.
6. **60 FPS Ambient FX & Energy VFX:** Layer wind gusts, clouds, birds, falling petals/leaves/snow/embers, shattering sprites, and 7 plasma/optical VFX modules with instant mood presets.
7. **Live Tactile Stage:** Audition responsive `16:9` and `9:16` scroll scrubbing, auto-breathe playback, draggable before/after wipe, hold-to-charge gravity vortex, and Web Audio synth.
8. **Dual-Aspect QA & Packager:** Run automated pre-flight QA checks with 1-click fixes and export lean Netlify Split-Asset ZIPs, Standalone Preview ZIPs, self-contained Offline HTML files, or copy-ready embed snippets.

### 2. Multi-Act Page Composer (`#composer`)
- Combine multiple Living Hyperframe scenes into a unified multi-act landing page (Act I Hero, Act II Story, Act III Orbital/Helix Product Vault) with shared sprite deduplication, manifest generation (`vault-manifest.json`, `studio-manifest.json`), and modular ZIP packaging.

### 3. Google Account Sign-In & User-Controlled Google Drive Sync
- **Choose What You Want After Sign-In:** Logging into Google opens a clean **"What would you like to do?"** menu — Save Current Project, Open from Drive, Choose/Browse Folders, Switch to Page Composer, or keep working in Studio.
- **Full User Control:** Pick any Google Drive folder via Google Picker, create a new subfolder, paste a Drive folder link/ID, or use the default `AvEsLuTion_HyperFrame` folder. Choose the exact files to upload (`.hfproj.json`, externalized binary asset folders, Netlify ZIP, or Offline HTML).
- **Safe by Default:** OAuth access tokens stay strictly in memory (never written to `localStorage`), every write/update/archive requires explicit confirmation, and archiving moves old versions into `99_Archive_Superseded/` rather than deleting files.

### 4. Everyday Studio Convenience
- **Project-Level Undo / Redo:** Undo (`Ctrl+Z` / `Cmd+Z`) and Redo (`Ctrl+Shift+Z` / `Cmd+Shift+Z`) edits per project right from the keyboard or top bar.
- **Remember Where You Left Off:** Auto-saves changes locally with subtle `"Saving..."` / `"Saved"` feedback and remembers the last active step for each project across reloads.
- **My Projects Drawer & Inline Rename:** Rename the active project directly in the top bar or inside **My Projects**, browse projects with KF1 thumbnails and live search, jump straight to Google Drive, and delete safely with inline confirmation plus a 1-click **Undo** toast.

---

## Quick Start (Local Development)

```bash
# Install dependencies
npm install

# Start Express + Vite dev server (http://localhost:3000)
npm run dev

# Type-check and run all unit tests
npm run lint
npm test

# Build production bundle & release ZIP package
npm run build
npm run release
```

---

## Project Structure

```text
├── .github/workflows/deploy-pages.yml      # Automated GitHub Pages build, test & deploy
├── public/assets/aistudio/                 # Brand assets & verified reference artwork
├── scripts/
│   ├── build-closed-loop.ts                # Closed-loop manifest & Drive bundle builder
│   └── build-release.mjs                   # Production release packager & SHA-256 manifest
├── server.ts                               # Express dev/prod server + optional Gemini API proxy
├── src/
│   ├── components/
│   │   ├── ProductWebsite.tsx              # Product landing site & interactive overview
│   │   └── v2/
│   │       ├── LivingHyperframeStudio.tsx  # Main workspace shell, undo/redo & project state
│   │       ├── CommandBar.tsx              # Header, inline rename, undo/redo & 8-step rail
│   │       ├── ProjectsDrawer.tsx          # My Projects drawer (thumbnails, search, safe delete)
│   │       ├── GoogleDriveSyncDrawer.tsx   # Post-login action chooser & Google Drive sync UI
│   │       ├── PageComposerView.tsx        # Multi-act page composer & modular Drive sync
│   │       └── Step1Ideas.tsx .. Step8QaExport.tsx
│   ├── types/livingHyperframe.ts           # Shared TypeScript interfaces
│   └── utils/                              # Renderer, exporters, Drive sync, undo history & tests
├── CHANGELOG.md
├── LICENSE
├── package.json
└── vite.config.ts
```

---

## Ecosystem & Links

- **Live Studio:** [avescheong.github.io/AvESLuTion_Hyperframe](https://avescheong.github.io/AvESLuTion_Hyperframe/)
- **avescheong Unified Ecosystem Hub:** [avescheong.github.io/GitHub_Aves_Cheong](https://avescheong.github.io/GitHub_Aves_Cheong/)
- **All Repositories:** [github.com/avescheong](https://github.com/avescheong?tab=repositories)

---

## License

Licensed under the [MIT License](./LICENSE).
