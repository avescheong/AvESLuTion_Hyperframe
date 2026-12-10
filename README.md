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
3. **Gemini Prompt Studio:** Compile pixel-locked `16:9` & `9:16` prompts, subject reference prompts, and sprite cutout prompts with automatic prompt-hygiene checks, clipboard paste (`Ctrl+V`) return-upload, and **auto-advance to the next empty frame** (`Next paste → KFn`).
4. **Dual-Aspect Keyframes, Visual Compare & 1-Click Mobile Crops:** Upload, batch-drop, or paste (`Ctrl+V` with automatic **Next paste → KFn** auto-advance across empty slots), **drag cards (or use arrow buttons) to reorder frames** in place, slice contact sheets, normalize to WebP, run automated camera alignment audits against KF1, inspect any frame via the **Visual Alignment Compare modal (Onion-Skin opacity slider, Auto/Manual Blink, and Split Wipe)**, and generate native `720×1280` **9:16 mobile plates from 16:9 desktop frames** in one click with a live horizontal focal-point preview.
5. **Motion Masks, Inline Live Motion Preview & Paint Hotkeys:** Paint 3-channel RGB motion masks (water shimmer, root-locked grass, canopy breeze) with 2x loupe, **inline "Preview Motion Live" (`P`) toggle** right on the canvas to audition water/grass/canopy motion at 60 FPS without leaving Step 5, brushstroke-first `Ctrl+Z` undo, paint hotkeys (`1`/`2`/`3` channels, `E` eraser, `[` / `]` brush size), plus optional advanced 2.5D foreground cutout polygons and per-stage spatial emitters.
6. **60 FPS Ambient FX & Energy VFX:** Layer wind gusts, clouds, birds, falling petals/leaves/snow/embers, shattering sprites, and 7 plasma/optical VFX modules with instant mood presets.
7. **Live Tactile Stage & 1-Click Loop Video:** Audition responsive `16:9` and `9:16` scroll scrubbing, auto-breathe playback, draggable before/after wipe, hold-to-charge gravity vortex, Web Audio synth, keyboard shortcuts (`Space` play/pause, `←`/`→` scrub, `Shift+←`/`→` fine scrub, `Home`/`End`), and **1-click "Record 6s Loop Video"** (`0% → 100% → 0%` living WebGL + VFX clip at `16:9` or `9:16`).
8. **Dual-Aspect QA, Web Payload Optimizer & Cloud Packager:** Run automated pre-flight quality checks with 1-click fixes, toggle **Optimize for Web (`Original` / `Balanced WebP 84%` / `Ultra-Light WebP 68%`)** with live KB saved before export, record a **6s Loop Preview Clip**, export lean Netlify Split-Asset ZIPs, Standalone Preview ZIPs, or Offline HTML files locally, **save final builds directly to Google Drive** with confirmation, trigger **1-click "Publish Live via Server Bridge"** on self-hosted instances, and reveal copy-ready embed snippets.

### 2. Multi-Act Page Composer (`#composer`)
- Combine multiple Living Hyperframe scenes into a unified multi-act landing page (Act I Hero, Act II Story, Act III Orbital/Helix Product Vault) with shared sprite deduplication, manifest generation (`vault-manifest.json`, `studio-manifest.json`), and modular ZIP packaging.
- **Auto-Saved Locally & Synced with Studio:** Your multi-act sequence, custom titles, nav labels, seam bridges, and Orbital Vault configuration auto-save to IndexedDB across mode switches and browser reloads. Jump straight from any act card via **"Edit in Studio"**, and pull newer Studio edits back in one click via **"Sync Latest"** / **"Sync All Updated"**.

### 3. Google Account Sign-In & User-Controlled Google Drive Sync
- **Choose What You Want After Sign-In:** Logging into Google opens a clean **"What would you like to do?"** menu — Save Current Project, Open from Drive, Choose/Browse Folders, Switch to Page Composer, or keep working in Studio — plus a **"Resume Last Action"** top shortcut (e.g., *Quick Save back to "Client Showcase"*) after reconnecting.
- **Direct Save from Step 8, Sync Freshness & Self-Hosted Publish:** Push final Netlify ZIP or Offline HTML exports straight to your chosen Drive folder from Step 8; see a subtle **"Unpushed edits"** indicator next to the top-bar Drive button whenever local edits are newer than your last Drive sync; surface a 1-click **"Publish Live via Server Bridge"** action in Step 8 whenever a self-hosted server reports `driveBridgeConfigured: true`; and pick any folder via Google Picker (wired with `setAppId()` so non-restricted `drive.file` grants access to selected folders without requiring CASA-restricted `drive.metadata.readonly`), create a new subfolder, paste a Drive folder link/ID, or use the default `AvEsLuTion_HyperFrame` folder.
- **Safe by Default & Automated Handover:** Browser OAuth access tokens stay strictly in memory (never written to `localStorage`), every write/update/archive requires explicit confirmation, superseded builds are timestamp-archived (`<slug>_<YYYYMMDD-HHMMSS>_<originalName>`) into `99_Archive_Superseded/` rather than deleted, and headless Drive publishes auto-update `HANDOVER_CURRENT.md` in the Drive root with the build hash, QA summary, and Drive links.

### 4. Everyday Studio Convenience & Accessibility
- **Drag-and-Drop Import Anywhere:** Drop any `.hfproj.json` project backup or `.hfcomp.json` multi-act composition onto any screen in the studio to open and persist it immediately (while leaving Step 3 & Step 4 image dropzones completely untouched).
- **Simple / Advanced Mode & Plain-Language Labels:** Switch between **Simple** (plain-English labels like *Scroll Length* and *Hide On-Screen Indicator*, with drift math, cutout polygons, and embed code tucked behind optional toggles) and **Advanced** (full technical telemetry) from the top-right **More** menu.
- **Full Mobile & Tablet Parity:** A compact **More (`...`)** menu in the top bar gives phone and tablet users full access to **Undo / Redo**, **Save Work (`.hfproj.json`)**, **Gemini Bridge / Direct API**, and **Simple / Advanced** mode without crowding the header.
- **Discoverable Keyboard Shortcuts (`?`), Quick Step Jump & Undo/Redo:** Press `?` (or open **Keyboard Shortcuts** from the `...` **More** menu) to view every hotkey at a glance; jump directly between steps with `Alt+1`–`Alt+8`; use Undo (`Ctrl+Z` / `Cmd+Z`), Redo (`Ctrl+Shift+Z` / `Cmd+Shift+Z`), and Quick Local Backup (`Ctrl+S` / `Cmd+S`) globally; use Step 5 paint hotkeys (`1`/`2`/`3`, `E`, `[`/`]`, `P`); and scrub Step 7 with `Space`, `←`/`→`, `Home`/`End`.
- **Remember Where You Left Off:** Auto-saves both active Studio projects and Page Composer multi-act builds locally with subtle `"Saving..."` / `"Saved"` feedback and remembers the last active step for each project across reloads.
- **My Projects Drawer & Inline Rename:** Rename the active project directly in the top bar or inside **My Projects**, browse projects with KF1 thumbnails and live search, jump straight to Google Drive, and delete safely with inline confirmation plus a 1-click **Undo** toast.

---

## Keyboard Shortcuts

| Context | Shortcut | Action |
| :--- | :--- | :--- |
| **Global Studio** | `?` | Open or close the Keyboard Shortcuts overlay |
| **Global Studio** | `Alt+1` – `Alt+8` | Jump directly to Pipeline Steps 1 through 8 |
| **Global Studio** | `Ctrl+Z` / `Cmd+Z` | Undo last project edit (or brushstroke while painting in Step 5) |
| **Global Studio** | `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo project edit |
| **Global Studio** | `Ctrl+S` / `Cmd+S` | Quick local project backup (`.hfproj.json`) |
| **Step 3 & Step 4** | `Ctrl+V` / `Cmd+V` | Paste clipboard image & auto-advance to next empty slot |
| **Step 4 Visual Compare** | `Space` / `Esc` | Flip Blink frame (`KF1` ↔ `KFn`) or close Alignment Compare modal |
| **Step 5 Motion Masks** | `1` / `2` / `3` / `E` | Switch brush: Water `[R]`, Grass `[G]`, Canopy `[B]`, or Eraser |
| **Step 5 Motion Masks** | `[` / `]` | Decrease or increase brush radius |
| **Step 5 Motion Masks** | `P` | Toggle inline 60 FPS Live Motion Preview on canvas |
| **Step 7 Live Stage** | `Space` | Play / Pause Auto-Breathe playback |
| **Step 7 Live Stage** | `←` / `→` (`Shift` for fine) | Scrub scroll progress (`±5%`, or `±1%` with `Shift`) |
| **Step 7 Live Stage** | `Home` / `End` | Jump to `0%` start or `100%` end of scroll arc |

---

## Quick Start (Local Development & Self-Hosting)

```bash
# Install dependencies
npm install

# Start Express + Vite dev server (http://localhost:3000)
npm run dev

# Type-check and run all unit tests (106 tests)
npm run lint
npm test

# Build client + standalone ESM server (dist/server.mjs) & start in production
npm run build
npm run build:server
npm start

# Build production release ZIP package
npm run release
```

### Self-Hosted Closed-Loop Agent VM & Docker
- **Production Docker Build:** Run `docker compose up -d --build` using the multi-stage Node 22-slim `Dockerfile` (with `libvips42` runtime dependencies for `sharp` and `APP_ROOT`-aware path resolution for `dist/server.mjs`, `.closed-loop-dist`, and `.closed-loop-cache`).
- **Personal Gmail & Shared Drive Auth:** Server Drive Bridge supports browser-delegated Bearer tokens, **Personal Gmail OAuth2 Refresh Tokens** (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN` — avoiding the 0 GB Service Account My Drive quota limit), and Google Workspace Service Accounts, reported in `GET /api/closed-loop/status`.
- **Hardened Closed-Loop Pipeline:** `POST /api/closed-loop/build` supports both `mode: "single"` and `mode: "multi"`; multi-act builds automatically rebase each act's externalized `./` assets relative to `02_Projects/<slug>/`; Drive pulls paginate via `nextPageToken`, skip native Google Workspace docs, and scope multi-act root pulls strictly to `02_Projects/` and canonical manifest JSONs; `POST /api/closed-loop/build-and-publish-drive` returns HTTP `404` if a requested single-act `.hfproj.json` is missing; and headless QA blocks promotion on any plate decode error or zero-pair audit.

For full Docker, OAuth2 refresh token, and CLI instructions, see [`SELF_HOSTING.md`](./SELF_HOSTING.md).

---

## Project Structure

```text
├── .github/workflows/deploy-pages.yml      # Automated GitHub Pages build, test & deploy
├── Dockerfile                              # Multi-stage Node 22-slim production image (sharp/libvips)
├── docker-compose.yml                      # Self-hosted container setup with cache/dist volume mounts
├── public/assets/aistudio/                 # Brand assets & verified reference artwork
├── scripts/
│   ├── build-closed-loop.ts                # Closed-loop manifest & Drive bundle builder CLI
│   └── build-release.mjs                   # Production release packager & SHA-256 manifest
├── server.ts                               # Express dev/prod server, Gemini proxy & closed-loop API
├── src/
│   ├── components/
│   │   ├── ProductWebsite.tsx              # Product landing site & interactive overview
│   │   └── v2/
│   │       ├── LivingHyperframeStudio.tsx  # Main workspace shell, undo/redo, persistence & drop import
│   │       ├── CommandBar.tsx              # Header, inline rename, More menu & 8-step rail
│   │       ├── ProjectsDrawer.tsx          # My Projects drawer (thumbnails, search, safe delete)
│   │       ├── GoogleDriveSyncDrawer.tsx   # Post-login action chooser, Resume shortcut & Drive sync
│   │       ├── PageComposerView.tsx        # Auto-saved multi-act composer, Edit in Studio & sync
│   │       ├── AlignmentCompareModal.tsx   # Step 4 Onion-Skin, Blink & Split Wipe alignment inspector
│   │       ├── ShortcutsModal.tsx          # Discoverable Keyboard Shortcuts (?) reference overlay
│   │       └── Step1Ideas.tsx .. Step8QaExport.tsx
│   ├── server/
│   │   ├── appPaths.ts                     # APP_ROOT & compiled dist/server.mjs path resolution
│   │   └── driveBridge.ts                  # OAuth2 refresh/SA auth, paginated pull, archive & handover
│   ├── types/livingHyperframe.ts           # Shared TypeScript interfaces
│   └── utils/                              # Renderer, loop video & WebP optimizer, exporters, QA/drift & tests
├── .env.example                            # Documented environment variable placeholders
├── CHANGELOG.md
├── CLOSED_LOOP_CONTRACT.json               # Ecosystem closed-loop integration contract
├── LICENSE
├── SELF_HOSTING.md                         # Docker, OAuth2 refresh token & Node self-hosting guide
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
