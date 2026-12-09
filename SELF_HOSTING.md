# Self-Hosting AvEsLuTion Hyperframe (Closed-Loop Agent VM Guide)

Run AvEsLuTion Hyperframe on your own Linux VPS, Docker host, or internal Agent VM with automated Google Drive sync and headless single-act / multi-act publishing.

## 1. Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and fill in your environment variables:
   - `GEMINI_API_KEY` (optional, for server-side Direct API generation; Gemini Bridge works without it)
   - `GEMINI_MODEL` (default: `gemini-2.5-flash`)
   - `GEMINI_IMAGE_MODEL` (default: `gemini-3.1-flash-lite-image`)
   - `DRIVE_ROOT_FOLDER_ID` (your `AvEsLuTion_HyperFrame` folder ID, e.g. `1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_`)
   - `CLOSED_LOOP_API_TOKEN` (shared secret protecting `POST /api/closed-loop/*` build & publish endpoints)
   - **Choose ONE unattended Google Drive authentication mode** (see Section 2 below):
     - **Personal `@gmail.com` My Drive (Recommended):** set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REFRESH_TOKEN`.
     - **Google Workspace Shared Drive:** set `GOOGLE_SERVICE_ACCOUNT_JSON` or mount a key file and set `GOOGLE_APPLICATION_CREDENTIALS`, then add the service account email as a Content Manager on the Shared Drive.
2. Start the server:
   ```bash
   docker compose up -d --build
   ```
3. Verify health:
   ```bash
   curl http://localhost:3000/api/closed-loop/status
   ```
   Confirm `oauthRefreshConfigured: true` (or `serviceAccountConfigured: true`) and `driveBridgeConfigured: true`.

## 2. Personal Gmail OAuth2 Refresh Token Mode vs. Service Accounts

> **Important:** Google Service Accounts have **0 GB of My Drive storage quota** and will return `HTTP 403 storageQuotaExceeded` when uploading into a personal `@gmail.com` My Drive folder. Use **OAuth2 Refresh Token mode** for personal Gmail accounts, and reserve Service Accounts for Google Workspace Shared Drives.

### Setting up OAuth2 Refresh Token Mode (Personal Gmail)

1. In Google Cloud Console, create an OAuth 2.0 Client ID (Desktop App or Web App with `https://developers.google.com/oauthplayground` as an authorized redirect URI) and enable the **Google Drive API**.
2. Generate an offline refresh token with the `https://www.googleapis.com/auth/drive.file` (or `https://www.googleapis.com/auth/drive` for full folder mirror) scope using the OAuth 2.0 Playground or a local consent script.
3. Add the three values to your server `.env` (never commit `.env` to git):
   ```env
   GOOGLE_OAUTH_CLIENT_ID=<your-client-id>
   GOOGLE_OAUTH_CLIENT_SECRET=<your-client-secret>
   GOOGLE_OAUTH_REFRESH_TOKEN=<your-refresh-token>
   ```
4. The server automatically exchanges the refresh token at `https://oauth2.googleapis.com/token` and caches short-lived access tokens strictly in memory.

**Token Resolution Priority on Server Drive Bridge:**
1. Caller `Authorization: Bearer <token>` header (browser-delegated session)
2. `GOOGLE_OAUTH_CLIENT_ID` + `GOOGLE_OAUTH_CLIENT_SECRET` + `GOOGLE_OAUTH_REFRESH_TOKEN` (`authMode: "oauth-refresh"`)
3. `GOOGLE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS` (`authMode: "service-account"`)

## 3. Bare-Metal Node.js (v22+)

```bash
npm ci
npm run build
npm run build:server
npm start
```

`npm start` executes `NODE_ENV=production node dist/server.mjs`. The server automatically resolves `APP_ROOT` to the parent directory of `dist/` (or uses an explicit `APP_ROOT` env var), so `.closed-loop-dist/`, `.closed-loop-cache/`, `public/`, and `dist/` always resolve cleanly.

## 4. Headless Closed-Loop CLI

- **Single-Act Build (with Netlify ZIP + Self-Contained Preview HTML):**
  ```bash
  npm run build:closed-loop -- \
    --mode single \
    --project ./02_Projects/my-scene/project.hfproj.json \
    --assets-dir ./02_Projects/my-scene \
    --out ./.closed-loop-dist \
    --emit-zip \
    --emit-preview-html
  ```

- **Multi-Act Build (Canonical `composition.hfcomp.json` OR hydrated `studio-manifest.json`):**
  ```bash
  npm run build:closed-loop -- \
    --mode multi \
    --manifest ./composition.hfcomp.json \
    --projects-dir ./02_Projects \
    --out ./.closed-loop-dist \
    --emit-zip \
    --emit-preview-html
  ```

## 5. Drive Bridge Endpoints

- `GET /api/closed-loop/status` — Returns latest build fingerprint, QA summary, `driveBridgeConfigured`, `oauthRefreshConfigured`, and `serviceAccountConfigured`.
- `POST /api/closed-loop/build` — Runs a local headless build in `mode: "single"` (with `project`) or `mode: "multi"` (with optional `composition`).
- `POST /api/closed-loop/pull-drive` — Pulls `02_Projects/<slug>/` (when `projectSlug` is passed) or only `02_Projects/` + root manifest JSON files (`composition.hfcomp.json`, `studio-manifest.json`, `vault-manifest.json`) into `.closed-loop-cache/`, paginating all folders and skipping native Google Docs/Sheets/Slides.
- `POST /api/closed-loop/build-and-publish-drive` — Pulls from Drive, returns HTTP 404 if `mode: "single"` has no matching `.hfproj.json`, runs the QA-gated headless builder (blocking on unapproved drift, decode errors, or 0 audited pairs), publishes split ZIP + offline HTML + `qa-report.json` to `03_Published_Builds/<slug>/`, renames superseded files to `<slug>_<YYYYMMDD-HHMMSS>_<originalName>` inside `99_Archive_Superseded/`, and updates `HANDOVER_CURRENT.md` in the Drive root.

Pass `x-closed-loop-token: <CLOSED_LOOP_API_TOKEN>` when `CLOSED_LOOP_API_TOKEN` is configured. Browser clients can also delegate their signed-in Google session via `Authorization: Bearer <token>`.

## 6. Custom Domain Firebase Auth & Google Picker Override

When self-hosting on a custom domain, supply your Firebase Web App config via `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID` at build time (`npm run build`), and add your custom domain under Firebase Console → Authentication → Settings → Authorized domains.

Google Picker automatically binds `builder.setAppId(...)` using `VITE_GOOGLE_PICKER_APP_ID` (falling back to `VITE_FIREBASE_MESSAGING_SENDER_ID` / `firebase-applet-config.json` `messagingSenderId`) so non-restricted `drive.file` grants access to user-selected Drive folders without requiring CASA-restricted `drive.metadata.readonly`.
