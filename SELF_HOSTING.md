# Self-Hosting AvEsLuTion Hyperframe (Closed-Loop Agent VM Guide)

Run AvEsLuTion Hyperframe on your own Linux VPS, Docker host, or internal Agent VM with automated Google Drive sync and headless single-act / multi-act publishing.

## 1. Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and fill in your environment variables:
   - `GEMINI_API_KEY` (optional, for server-side Direct API generation; Gemini Bridge works without it)
   - `GEMINI_MODEL` (default: `gemini-2.5-flash`)
   - `GEMINI_IMAGE_MODEL` (default: `gemini-3.1-flash-lite-image`)
   - `DRIVE_ROOT_FOLDER_ID` (your `AvEsLuTion_HyperFrame` folder ID, e.g. `1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_`)
   - `CLOSED_LOOP_API_TOKEN` (shared secret protecting `POST /api/closed-loop/*` build & publish endpoints)
   - For unattended VM Drive sync without browser login: set `GOOGLE_SERVICE_ACCOUNT_JSON` or mount a key file and set `GOOGLE_APPLICATION_CREDENTIALS`, then share your `AvEsLuTion_HyperFrame` Drive folder with the service account email as **Editor**.
2. Start the server:
   ```bash
   docker compose up -d --build
   ```
3. Verify health:
   ```bash
   curl http://localhost:3000/api/closed-loop/status
   ```

## 2. Bare-Metal Node.js (v22+)

```bash
npm ci
npm run build
npm run build:server
NODE_ENV=production npm run start:selfhosted
```

## 3. Headless Closed-Loop CLI

- **Single-Act Build (with Netlify ZIP + Self-Contained Preview HTML)**:
  ```bash
  npm run build:closed-loop -- \
    --mode single \
    --project ./projects/my-scene/project.hfproj.json \
    --assets-dir ./projects/my-scene \
    --out ./.closed-loop-dist \
    --emit-zip \
    --emit-preview-html
  ```

- **Multi-Act Build (Canonical `composition.hfcomp.json` OR hydrated `studio-manifest.json`)**:
  ```bash
  npm run build:closed-loop -- \
    --mode multi \
    --manifest ./composition.hfcomp.json \
    --projects-dir ./02_Projects \
    --out ./.closed-loop-dist \
    --emit-zip \
    --emit-preview-html
  ```

## 4. Drive Bridge Endpoints

- `GET /api/closed-loop/status` — Returns latest build fingerprint, QA summary, and whether Service Account Drive bridge is configured.
- `POST /api/closed-loop/pull-drive` — Pulls `02_Projects/<slug>/` or root manifests from Google Drive into `.closed-loop-cache/`.
- `POST /api/closed-loop/build-and-publish-drive` — Pulls from Drive, runs the QA-gated headless builder (with live pixel drift audit), publishes split ZIP + offline HTML + `qa-report.json` to `03_Published_Builds/<slug>/`, and archives superseded files into `99_Archive_Superseded/`.

Pass `x-closed-loop-token: <CLOSED_LOOP_API_TOKEN>` when `CLOSED_LOOP_API_TOKEN` is configured. Browser clients can also delegate their signed-in Google session via `Authorization: Bearer <token>`.

## 5. Custom Domain Firebase Auth Override

When self-hosting on a custom domain, you can supply your own Firebase Web App config via `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` at build time (`npm run build`), and add your custom domain under Firebase Console → Authentication → Settings → Authorized domains.
