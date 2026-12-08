# AvEsLuTion Hyperframe — Closed-Loop Agent VM Operating Handbook

This repository supports a fully autonomous, QA-gated closed loop between **Google Drive (`AvEsLuTion_HyperFrame`)**, the **Studio Web UI**, and a **Headless Agent VM**.

## 1. Canonical Google Drive Taxonomy (`AvEsLuTion_HyperFrame`)

All automated agents and Studio sync operations share this 4-folder layout under the pinned Drive root (default reference folder ID: `1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_`):

```text
AvEsLuTion_HyperFrame/
├── 01_Inputs/                  # Raw source plates, masks, sprites, prompts
├── 02_Projects/
│   └── <project-slug>/         # Externalized relative-path project bundle
│       ├── project.hfproj.json # Lean manifest (< 50 KB, relative asset paths)
│       ├── 16x9/kf1..kfn.webp  # Desktop 16:9 plates (resumable binary upload)
│       ├── 9x16/kf1..kfn.webp  # Mobile 9:16 plates (resumable binary upload)
│       ├── motion_mask.png     # Optional 3-channel RGB motion mask
│       └── sprites/            # Optional transparent PNG sprites
├── 03_Published_Builds/
│   └── <project-slug>/         # QA-verified build outputs
│       ├── <slug>-netlify.zip  # Split-asset Netlify deploy ZIP (index.html < 500 KB)
│       ├── <slug>-preview.html # Self-contained single-file offline preview HTML
│       └── qa-report.json      # SHA-256 fingerprint + live pixel drift metrics
└── 99_Archive_Superseded/      # Archive-Never-Delete destination for replaced files
```

## 2. Non-Negotiable Safety Invariants

1. **Archive-Never-Delete**: Never issue permanent `DELETE /drive/v3/files/{id}` calls. Move superseded files or bundles into `99_Archive_Superseded/` via `PATCH ?addParents=<archiveId>&removeParents=<oldParentId>`.
2. **Resumable Binary Uploads**: Never embed multi-megabyte WebP/PNG plates as base64 inside `.hfproj.json` when pushing via Drive. Store externalized binary assets using `uploadType=resumable` (automatic for files >= 4 MB).
3. **Live Pixel Drift Gate**: Headless builds decode real `16:9` (320x180) and `9:16` (180x320) plates on disk and compute exposure-compensated static-region MAE and Sobel Edge Correlation against KF1.
   - Pass target: `MAE < 10.0` & `Edge Corr >= 0.88` (or dramatic lighting lock `Edge Corr >= 0.92` & `MAE < 18.0`).
   - Any un-overridden `warning` blocks promotion unless `--allow-warnings` is explicitly passed.
4. **Atomic Rollback-Safe Publishing**: Headless builds write to a sibling `.staging-*` directory, verify all QA gates and `index.html < 500 KB`, embed `data/qa-report.json` with a deterministic SHA-256 `buildHash`, and swap atomically.
5. **Single-File Script Safety**: All single-file HTML exporters escape `</script` to `<\/script` inside inline `<script>` payloads.
6. **Windows Explorer ZIP Compatibility**: All PKZIP builders set MS-DOS `FILE_ATTRIBUTE_ARCHIVE` (`0x20`) in Central Directory external attributes.

## 3. Headless CLI Commands

```bash
# Single-Act build (from externalized project folder)
npm run build:closed-loop -- \
  --mode single \
  --project ./02_Projects/<slug>/project.hfproj.json \
  --assets-dir ./02_Projects/<slug> \
  --out ./.closed-loop-dist \
  --emit-zip \
  --emit-preview-html

# Multi-Act build (canonical composition.hfcomp.json OR summary studio-manifest.json)
npm run build:closed-loop -- \
  --mode multi \
  --manifest ./composition.hfcomp.json \
  --projects-dir ./02_Projects \
  --out ./.closed-loop-dist \
  --emit-zip \
  --emit-preview-html
```

## 4. Server Drive Bridge API

- `GET /api/closed-loop/status` — Latest build fingerprint, QA pass counts, and Service Account bridge status.
- `POST /api/closed-loop/pull-drive` — Pulls Drive workspace or `02_Projects/<slug>/` into `.closed-loop-cache/`.
- `POST /api/closed-loop/build-and-publish-drive` — Pulls from Drive, runs QA-gated build with live drift audit, archives superseded artifacts to `99_Archive_Superseded/`, and uploads fresh ZIP + preview HTML + `qa-report.json` to `03_Published_Builds/<slug>/`.
