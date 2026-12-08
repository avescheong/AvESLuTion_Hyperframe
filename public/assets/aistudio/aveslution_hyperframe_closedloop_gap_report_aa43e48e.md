# AvESLuTion Hyperframe — Closed-Loop Self-Hosted Google Drive Gap Analysis & Engineering Spec

- **Target Repository / Drive Folder:** `AvEsLuTion_HyperFrame` (`1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_`)
- **Audit Date:** 2026-12-07
- **Audit Scope:** End-to-end readiness when an external AI agent (Gemini / VM) is pointed at the Google Drive folder to create, verify, and publish a Hyperframe in a closed-loop self-hosted Google Drive workflow.
- **Intended Audience:** Google AI Studio / Engineering Implementation Session

---

## 1. Executive Summary

`AvEsLuTion_HyperFrame` already has a strong core engine: Dual-Aspect (`16:9` + `9:16`) WebGL/Canvas scroll rendering, 2.5D foreground occlusion, `driftAuditor.ts` pure-math camera-lock metrics, `closedLoopBuilder.ts` atomic staging, and browser-side Google Drive JSON sync.

However, the product currently consists of **two disconnected halves** that cannot complete a closed loop:

1. **Browser-only Google Drive Sync** (`src/utils/googleDriveAuth.ts`, `src/utils/googleDriveSync.ts`, `src/components/v2/GoogleDriveSyncDrawer.tsx`) — uses `drive.file` scope (blind to externally uploaded/agent-created files), only handles flat JSON files under the 5 MB multipart ceiling, excludes subfolders, and holds OAuth tokens only in memory.
2. **Local-disk-only Closed-Loop VM Builder** (`scripts/build-closed-loop.ts`, `src/utils/closedLoopBuilder.ts`, `server.ts`) — only reads assets from `public/`, only accepts a full 3-Act `MultiActCompositionConfig`, only writes to local `.closed-loop-dist/`, and has zero Google Drive API connectivity.

Because Google Drive cannot natively host interactive HTML5/WebGL/ES-module websites (Drive strips `<script>` and breaks relative ES module imports), a **true closed-loop self-hosted Google Drive architecture** requires:
- **Google Drive** as the canonical Single Source of Truth (SSOT) & sync bus (inputs, projects, binary plates, manifests, versioned `.zip` releases, `qa-report.json`, and `agent.md`).
- **Self-hosted `server.ts`** (local PC, VPS, Docker, or Cloud Run) pulling from Drive, running headless atomic builds + live pixel drift audits, serving `/closed-loop-live/`, and pushing verified outputs back to Drive.

---

## 2. Priority Gap Matrix

| Priority | Gap | Primary Files Affected | Loop Impact |
| :--- | :--- | :--- | :--- |
| **P0-1** | `studio-manifest.json` vs. CLI `--manifest` schema mismatch | `src/utils/multiActExporter.ts`, `scripts/build-closed-loop.ts` | CLI crashes immediately on Drive-synced manifest |
| **P0-2** | `drive.file` scope blinds web app to agent-created files & creates duplicate folders | `src/utils/googleDriveAuth.ts`, `src/utils/googleDriveSync.ts` | One-way blind spot; duplicate `AvEsLuTion_HyperFrame` folders |
| **P0-3** | JSON-only Drive sync & 5 MB multipart upload ceiling | `src/utils/googleDriveSync.ts`, `src/utils/projectStorage.ts` | Cannot sync `.webp`/`.png`/`.zip` assets; base64 JSON > 5 MB fails |
| **P0-4** | No headless single-act CLI & hardcoded `public/` asset root | `scripts/build-closed-loop.ts`, `src/utils/closedLoopBuilder.ts` | Cannot build a single `.hfproj.json` from a downloaded Drive folder |
| **P0-5** | Zero server-side Google Drive sync bridge | `server.ts` | Self-hosted server cannot pull from or publish back to Drive |
| **P1-6** | Headless QA trusts cached JSON drift scores instead of live pixel buffers | `src/utils/closedLoopBuilder.ts`, `src/utils/driftAuditor.ts` | Drift gate can pass stale/fabricated numbers without auditing plates |
| **P1-7** | Hardcoded preview model ID & unbuilt `server.ts` start script | `server.ts`, `package.json`, `PageComposerView.tsx` | Fails on self-hosted Node/API key setups and 404s on static hosts |
| **P1-8** | Flat Drive root, missing `agent.md` contract & permanent `DELETE` | Drive root, `GoogleDriveSyncDrawer.tsx` | Violates Archive-Never-Delete; mixes source code with runtime artifacts |
| **P2-9** | Windows ZIP attributes, inline `</script>` escaping & sticky-scroll host guard | `scripts/build-release.mjs`, `src/utils/zipBuilder.ts`, `src/utils/livingExporter.ts` | Edge-case breakage on Windows Explorer, Canvas previews & CMS embeds |

---

## 3. P0 Critical Blockers (Must-Fix to Close the Loop)

### P0-1. Schema Mismatch: `studio-manifest.json` vs. `scripts/build-closed-loop.ts`
- **Verified Behavior:**
  - `src/utils/multiActExporter.ts` (`generateStudioManifestJson`, lines 740–775) generates a **summary-only** manifest containing `slotId`, `instanceId`, `presetId`, `title`, `slug`, `stageCount`, `scrollRunwayVh`, `navLabel`, `bridgeAfter`, and `deferHydration`. It omits `acts[].project` (`LivingProject` with keyframes, `aspectSets`, `emitter`, `occlusionPolygon`, `mask`, `fx`, `tactile`, `stageCopy`) and omits `orbitalVault.meteors` / `reserveArchetypes`.
  - `scripts/build-closed-loop.ts` (lines 31–35) reads `--manifest` and casts it directly to `MultiActCompositionConfig`, then passes it into `runClosedLoopVmBuild()`, which accesses `slot.project.title`, `slot.project.stages`, and `slot.project.aspectSets`.
- **Required Fix:**
  1. Export and push a full canonical **`composition.hfcomp.json`** (complete `MultiActCompositionConfig`) from `PageComposerView.tsx` alongside `studio-manifest.json`, **OR**
  2. Teach `scripts/build-closed-loop.ts` to detect summary `studio-manifest.json` files and hydrate them by loading referenced `*.hfproj.json` files + `vault-manifest.json` from a `--projects-dir <dir>` argument.

### P0-2. `drive.file` Scope Prevents Reading Agent-Created Files & Duplicates Folders
- **Verified Behavior:**
  - `src/utils/googleDriveAuth.ts` (line 13): `export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;`
  - `src/utils/googleDriveSync.ts` (`ensureStudioFolder`, lines 102–127) searches by folder name `AvEsLuTion_HyperFrame`. Under `drive.file`, the Drive API hides any folder or file not created by this exact OAuth client ID—so when an AI agent or user places files in an existing `AvEsLuTion_HyperFrame` folder, the web app cannot see them and creates a duplicate folder.
- **Required Fix:**
  1. Integrate the **Google Picker API** inside `GoogleDriveSyncDrawer.tsx` so users can select an existing `AvEsLuTion_HyperFrame` folder or agent-created `.hfproj.json`/asset files (granting per-item access while staying within the non-restricted `drive.file` scope).
  2. Support pinning an explicit `folderId` (persisted in local settings / `.env` / URL query) instead of creating duplicate folders by name.

### P0-3. JSON-Only Drive Sync & 5 MB Multipart Ceiling (No Binary Asset Sync)
- **Verified Behavior:**
  - `src/utils/googleDriveSync.ts` only implements `saveJsonToDrive()` and `downloadDriveJsonFile()` with hardcoded `application/json` and `uploadType=multipart`.
  - `listDriveStudioFiles()` (line 135) explicitly filters out folders (`mimeType!='application/vnd.google-apps.folder'`), and `classifyDriveFile()` only classifies `.hfproj.json`, `vault-manifest.json`, and `studio-manifest.json`.
  - `serializeProjectBackup()` embeds all `16:9` and `9:16` plates as base64 data URLs inside `.hfproj.json`. A real Dual-Aspect 4-KF project easily exceeds Google Drive's **5 MB** multipart upload limit.
- **Required Fix:**
  1. Implement **resumable uploads** (`uploadType=resumable`) and binary upload/download helpers (`image/webp`, `image/png`, `application/zip`, `application/octet-stream`).
  2. Support folder traversal and recursive subfolder sync (`02_Projects/<slug>/assets/`).
  3. Support **externalized-asset `.hfproj.json`** format where image fields reference relative paths (`./assets/16x9/kf1.webp`) instead of multi-megabyte base64 blobs.

### P0-4. No Headless Single-Act CLI & Hardcoded `public/` Asset Root
- **Verified Behavior:**
  - `scripts/build-closed-loop.ts` (line 55) and `server.ts` (line 372) hardcode `allowedAssetRoots: [publicDir]`. An agent cannot point the builder at a downloaded Drive folder without copying assets into `public/`.
  - There is no CLI path to compile a **single-act** `.hfproj.json` (the default request when a user asks to "create a hyperframe for me"), nor flags to emit a Netlify `.zip` and a self-contained single-file preview `.html`.
- **Required Fix:**
  - Extend `scripts/build-closed-loop.ts` (and `src/utils/closedLoopBuilder.ts`) with:
    - `--mode single|multi`
    - `--project <path/to/project.hfproj.json>` (single-act input)
    - `--manifest <path/to/composition.hfcomp.json>` (multi-act input)
    - `--assets-dir <path/to/assets>` (validated & added to `allowedAssetRoots`)
    - `--emit-zip` (writes `<slug>-netlify.zip` with `index.html < 500 KB`, `netlify.toml`, `_redirects`)
    - `--emit-preview-html` (writes self-contained `<slug>-preview.html` with `</script>` escaped)

### P0-5. Zero Server-Side Google Drive Sync Bridge
- **Verified Behavior:**
  - `server.ts` (426 lines) contains zero Google Drive imports or sync logic. `/api/closed-loop/build` only reads local `public/` and writes local `.closed-loop-dist/`.
- **Required Fix:**
  1. Create `src/server/driveBridge.ts` supporting either a Google Service Account (`GOOGLE_APPLICATION_CREDENTIALS` / JSON env) or OAuth2 Refresh Token (`GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`) locked to `DRIVE_ROOT_FOLDER_ID`.
  2. Add endpoints in `server.ts`:
     - `POST /api/closed-loop/pull-drive` — pulls `02_Projects/<slug>/` or `composition.hfcomp.json` + binary assets into a confined local workspace cache.
     - `POST /api/closed-loop/build-and-publish-drive` — runs `runClosedLoopVmBuild()`, atomically updates `/closed-loop-live/`, and uploads `qa-report.json`, `<slug>-netlify.zip`, and `<slug>-preview.html` to `03_Published_Builds/<slug>/` in Drive.
     - Protect mutating endpoints with a shared secret header (`CLOSED_LOOP_API_TOKEN`) when self-hosted.

---

## 4. P1 Architectural & Verification Gaps

### P1-6. Headless QA Gate Does Not Run Live Pixel-Level Drift Audits
- **Verified Behavior:**
  - `src/utils/closedLoopBuilder.ts` runs `runLivingQaGate(slot.project)`, which inspects cached `driftMetrics` stored in the JSON object rather than decoding the actual `.webp`/`.png` files on disk.
  - `src/utils/driftAuditor.ts` already exports pure-math `computeDriftMetricsFromRgba(baseRgba, targetRgba, width, height, maskRgba)`, but it is unused in the Node CLI build path.
- **Required Fix:**
  - Decode resolved `kf1..kf4` plates for both `16:9` and `9:16` in Node (e.g., via `sharp` or pure-JS decoder) inside `runClosedLoopVmBuild()` and run `computeDriftMetricsFromRgba()` live. Block promotion if `status === 'warning'` (unless `--allow-warnings` is passed) and record live computed MAE + Sobel Edge Correlation in `data/qa-report.json`.

### P1-7. Hardcoded Preview Model ID & Self-Hosted Build/Start Gaps
- **Verified Behavior:**
  - `server.ts` (line 14): `const GEMINI_MODEL = 'gemini-4-hydrogen';` — hardcoded and not configurable via `process.env.GEMINI_MODEL` (unlike `GEMINI_IMAGE_MODEL` on line 15). Will fail with HTTP 404 on standard self-hosted `GEMINI_API_KEY` setups.
  - `package.json` (line 9): `"start": "node server.ts"`, while `"build": "vite build"` never compiles `server.ts` to JS (`server.js`/`dist/server.mjs`).
  - `PageComposerView.tsx` calls `/api/closed-loop/status` unconditionally, producing 404s when hosted statically on GitHub Pages or Netlify.
- **Required Fix:**
  - Change line 14 of `server.ts` to `const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';` (and document both `GEMINI_MODEL` and `GEMINI_IMAGE_MODEL` in `.env.example`).
  - Add `"build:server": "esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=dist/server.mjs"` and update `"start": "NODE_ENV=production node dist/server.mjs"`.
  - Add a `Dockerfile`, `docker-compose.yml`, and `SELF_HOSTING.md`.
  - Detect static-host mode cleanly in `PageComposerView.tsx` (graceful fallback when `/api/closed-loop/status` returns 404).

### P1-8. Drive Folder Taxonomy, `agent.md` Contract & Archive-Never-Delete Custody
- **Verified Behavior:**
  - The root of `AvEsLuTion_HyperFrame` currently mixes app source code (`src/`, `server.ts`, `package.json`, `bun.lock`, `firebase-applet-config.json`), compiled site output (`.closed-loop-dist/`), and release ZIPs (`release/`), with no `agent.md` router or `HANDOVER_CURRENT.md`.
  - `GoogleDriveSyncDrawer.tsx` (lines 231–263) permanently deletes Drive files via `DELETE /drive/v3/files/{id}`, violating Archive-Never-Delete custody.
- **Required Fix:**
  - Adopt a clean Drive folder contract:
    ```text
    AvEsLuTion_HyperFrame/
    ├── agent.md                      # 1-read agent router: folder IDs, CLI commands, schema versions
    ├── HANDOVER_CURRENT.md           # Active session custody & latest build hash
    ├── CLOSED_LOOP_CONTRACT.json     # Machine-readable folder IDs & schema spec
    ├── 01_Inputs/                    # User-dropped turnarounds, logos, reference frames, briefs
    ├── 02_Projects/
    │   └── <slug>/
    │       ├── project.hfproj.json   # Lightweight manifest (relative asset paths)
    │       ├── 16x9/kf1..kf4.webp
    │       ├── 9x16/kf1..kf4.webp
    │       ├── solo_cutout.png
    │       └── motion_mask.png
    ├── 03_Published_Builds/
    │   └── <slug>/
    │       ├── <slug>-netlify.zip    # Production split-asset ZIP (index.html < 500 KB)
    │       ├── <slug>-preview.html   # Self-contained single-file Canvas preview
    │       └── qa-report.json        # Live pixel MAE/Corr + SHA-256 build fingerprint
    └── 99_Archive_Superseded/        # Archive-Never-Delete target for replaced files
    ```
  - Update `deleteDriveFile()` in `src/utils/googleDriveSync.ts` to **move** files into `99_Archive_Superseded/` (`PATCH /drive/v3/files/{id}?addParents=<archiveId>&removeParents=<oldParentId>`) instead of calling `DELETE`.

---

## 5. P2 Hardening & Compatibility Polish

- **Windows Explorer ZIP Compatibility (`scripts/build-release.mjs` & `src/utils/zipBuilder.ts`):** Set external file attributes to `0x20` (`FILE_ATTRIBUTE_ARCHIVE`) alongside `versionMadeBy = 0x0014` (currently `0` in `build-release.mjs` line 93) and verify with `zipfile.testzip()`.
- **Single-File HTML `<\/script>` Escaping (`src/utils/multiActExporter.ts`, `src/utils/livingExporter.ts`):** Escape all `</script>` occurrences inside inline `<script>` payloads to `<\/script>` so JSDoc comments or strings never prematurely close the script block in Canvas/iframe previews.
- **Host-Page Sticky-Scroll Guard (`src/utils/livingExporter.ts`):** `.rf-hyperframe-stage` uses `position: sticky`, which fails silently if an external CMS wraps it in `overflow-x: hidden`. Add a runtime ancestor overflow check or optional `position: fixed; inset: 0` runway mode.
- **Self-Hostable Auth Config (`firebase-applet-config.json`):** Support `.env` overrides (`VITE_FIREBASE_*`) so self-hosters are not coupled to a hardcoded Firebase project config, and add clear token-refresh / expiry recovery UX in `googleDriveAuth.ts`.

---

## 6. Target Closed-Loop Workflow (End-to-End)

1. **User Input:** User drops a character/product reference + brief into `AvEsLuTion_HyperFrame/01_Inputs/` and tells Gemini: *"Create a Hyperframe for me using this folder."*
2. **Agent Orientation:** Gemini reads `agent.md` + `CLOSED_LOOP_CONTRACT.json` in 1 call to get canonical folder IDs and schema rules.
3. **Generation & Local Audit:** Gemini generates `1:1` Solo Cutout + native `16:9` and `9:16` KF1–KF4 plates (with mandatory KF1 visual gate), writes lightweight `project.hfproj.json`, and runs:
   ```bash
   npm run build:closed-loop -- \
     --mode single \
     --project ./work/<slug>/project.hfproj.json \
     --assets-dir ./work/<slug>/assets \
     --out ./out/<slug> \
     --emit-zip \
     --emit-preview-html
   ```
4. **Live Pixel QA Gate:** `closedLoopBuilder.ts` decodes actual `16:9` and `9:16` plates, verifies live pixel MAE `< 10/255` and Sobel Edge Correlation `>= 0.88`, checks `< 500 KB` split `index.html`, computes SHA-256 `buildHash`, and emits `data/qa-report.json`.
5. **Drive Custody & Self-Hosted Live Sync:**
   - Agent uploads `02_Projects/<slug>/` (manifest + binary plates) and `03_Published_Builds/<slug>/` (`.zip`, `-preview.html`, `qa-report.json`) to Drive, archiving any superseded version in `99_Archive_Superseded/`.
   - Self-hosted `server.ts` pulls the update via `POST /api/closed-loop/pull-drive` (or webhook/poll), atomically swaps `/closed-loop-live/`, and serves the live Hyperframe immediately—while the browser Studio UI can also open and edit the exact same project via Google Picker.

---

## 7. Ready-to-Paste Implementation Prompt for Google AI Studio

Copy and paste the prompt below directly into Google AI Studio alongside this report:

```markdown
Review the attached `AvEsLuTion_HyperFrame_ClosedLoop_Gap_Report.md` and upgrade this repository to achieve a complete Closed-Loop Self-Hosted Google Drive workflow. Implement in the following priority order, keeping all existing unit tests passing and adding new unit tests for every module you touch:

Phase 1 (P0 — Schema, CLI & Single-Act Closed Loop):
1. Fix the manifest schema mismatch between `generateStudioManifestJson` (`src/utils/multiActExporter.ts`) and `scripts/build-closed-loop.ts`:
   - Export/push full `composition.hfcomp.json` (`MultiActCompositionConfig`) alongside `studio-manifest.json`, AND allow `scripts/build-closed-loop.ts` to hydrate `studio-manifest.json` via `--projects-dir <dir>`.
2. Extend `scripts/build-closed-loop.ts` and `src/utils/closedLoopBuilder.ts` with:
   - `--mode single|multi`
   - `--project <path.hfproj.json>` (single-act Dual-Aspect Hyperframe build)
   - `--assets-dir <dir>` (validated and added to `allowedAssetRoots`)
   - `--emit-zip` (production Netlify split-asset ZIP with `index.html < 500 KB`, `netlify.toml`, `_redirects`)
   - `--emit-preview-html` (self-contained single-file HTML preview with `</script>` escaped to `<\/script>`)

Phase 2 (P0 — Google Drive Binary Sync, Picker & Archive-Never-Delete):
3. Upgrade `src/utils/googleDriveSync.ts` and `src/components/v2/GoogleDriveSyncDrawer.tsx`:
   - Add Google Picker API support + pinned `folderId` setting so the app can open agent-created files inside an existing `AvEsLuTion_HyperFrame` folder without creating duplicate folders under `drive.file` scope.
   - Add resumable binary upload/download (`uploadType=resumable`) for `.webp`, `.png`, and `.zip` files, subfolder support (`01_Inputs/`, `02_Projects/<slug>/`, `03_Published_Builds/<slug>/`), and externalized relative-path `.hfproj.json` export/import (no 5 MB base64 JSON trap).
   - Replace permanent `deleteDriveFile` (`DELETE`) with Archive-Never-Delete (move file to `99_Archive_Superseded/`).

Phase 3 (P0/P1 — Self-Hosted Server Drive Bridge & Packaging):
4. Add `src/server/driveBridge.ts` and wire `server.ts`:
   - Support Service Account or OAuth2 refresh token + `DRIVE_ROOT_FOLDER_ID` env config.
   - Add `POST /api/closed-loop/pull-drive` and `POST /api/closed-loop/build-and-publish-drive` (guarded by `CLOSED_LOOP_API_TOKEN` when configured) so `server.ts` pulls from Drive, runs atomic `runClosedLoopVmBuild()`, serves `/closed-loop-live/`, and pushes verified `.zip` + `qa-report.json` back to Drive.
   - Make `GEMINI_MODEL` env-configurable (`process.env.GEMINI_MODEL || 'gemini-2.5-flash'`).
   - Add `npm run build:server` (`esbuild` bundling `server.ts` to `dist/server.mjs`), update `npm start`, add `Dockerfile` + `docker-compose.yml` + `SELF_HOSTING.md`, and gracefully detect static-only hosting in `PageComposerView.tsx`.

Phase 4 (P1/P2 — Live Headless Pixel Drift Audit & Hardening):
5. Wire `computeDriftMetricsFromRgba()` in `src/utils/closedLoopBuilder.ts` to decode actual `16:9` and `9:16` plates on disk during headless builds instead of trusting cached JSON drift scores.
6. Set `FILE_ATTRIBUTE_ARCHIVE = 0x20` in `scripts/build-release.mjs` and `src/utils/zipBuilder.ts`, escape `</script>` in all single-file HTML exporters, and add root `agent.md` + `CLOSED_LOOP_CONTRACT.json` templates.

Run `npm run lint`, `npm test`, `npm run build`, and a dry-run of `npm run build:closed-loop -- --mode single ...` and report exact verification output.
```
