import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeSlug } from '../utils/hyperframeMath';
import {
  DRIVE_FOLDER_MIME,
  DRIVE_SUBFOLDERS,
  buildArchiveMoveUrl,
  buildResumableSessionRequest,
  escapeDriveQueryValue,
  extractDriveFolderId,
  isTrustedGoogleUploadUrl,
} from '../utils/googleDriveSync';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SERVICE_ACCOUNT_SCOPE = 'https://www.googleapis.com/auth/drive';

export const HANDOVER_FILE_NAME = 'HANDOVER_CURRENT.md';

/**
 * Root-level manifest JSON files allowed during a multi-act Drive root pull
 * (everything else in the root folder outside `02_Projects/` is skipped).
 */
export const MULTI_ACT_ROOT_MANIFEST_FILES = new Set([
  'composition.hfcomp.json',
  'studio-manifest.json',
  'vault-manifest.json',
]);

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface OAuthRefreshConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export interface PublishHandoverInfo {
  buildHash: string;
  builtAt: string;
  mode: 'single' | 'multi';
  passed: boolean;
  qaSummary: string;
  liveUrl?: string;
}

export interface DriveUploadedArtifact {
  id: string;
  name: string;
  sizeBytes: number;
  webViewLink?: string;
}

let cachedServiceToken: { token: string; expiresAtMs: number; key: string } | null = null;
let cachedOAuthRefreshToken: { token: string; expiresAtMs: number; key: string } | null = null;

export function clearServerDriveTokenCaches(): void {
  cachedServiceToken = null;
  cachedOAuthRefreshToken = null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function isConfinedPath(candidate: string, rootDir: string): boolean {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(candidate);
  return resolved === normalizedRoot || resolved.startsWith(normalizedRoot + path.sep);
}

function sanitizeSafeSegment(name: string): string {
  const base = path.basename(name).replace(/[\0<>:"|?*]/g, '_').trim();
  if (!base || base === '.' || base === '..') {
    throw new Error(`Unsafe Drive file or folder name: ${name}`);
  }
  return base;
}

/**
 * Returns true for native Google Workspace files (Docs, Sheets, Slides, Shortcuts, Forms, etc.)
 * that cannot be downloaded with `?alt=media`, while returning false for Drive folders.
 */
export function isNativeGoogleWorkspaceMime(mimeType: string): boolean {
  const lower = mimeType.trim().toLowerCase();
  return lower.startsWith('application/vnd.google-apps.') && lower !== DRIVE_FOLDER_MIME;
}

export function formatUtcArchiveTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    '-',
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('');
}

export function buildArchivedFileName(
  slug: string,
  originalName: string,
  date = new Date()
): string {
  const safeSlug = sanitizeSlug(slug) || 'hyperframe-build';
  const safeOriginal = sanitizeSafeSegment(originalName);
  return `${safeSlug}_${formatUtcArchiveTimestamp(date)}_${safeOriginal}`;
}

export function buildHandoverMarkdown(options: {
  slug: string;
  publishedFolderId: string;
  archivedCount: number;
  uploaded: DriveUploadedArtifact[];
  handover?: PublishHandoverInfo;
  updatedAt?: string;
}): string {
  const timestamp = options.handover?.builtAt || options.updatedAt || new Date().toISOString();
  const buildHash = options.handover?.buildHash || 'n/a';
  const modeLabel = options.handover?.mode === 'single' ? 'Single-Act Build' : 'Multi-Act Showcase Build';
  const qaStatus =
    options.handover === undefined
      ? 'PUBLISHED'
      : options.handover.passed
        ? 'PASS'
        : 'PUBLISHED WITH WARNINGS';
  const qaSummary = options.handover?.qaSummary || 'Artifacts published to Google Drive.';
  const folderLink = `https://drive.google.com/drive/folders/${encodeURIComponent(options.publishedFolderId)}`;

  const lines: string[] = [
    '# AvEsLuTion Hyperframe — Current Build Handover',
    '',
    `- **Project / Slug:** \`${options.slug}\``,
    `- **Build Mode:** ${modeLabel}`,
    `- **QA Status:** ${qaStatus}`,
    `- **Build Hash (SHA-256):** \`${buildHash}\``,
    `- **Published At (UTC):** \`${timestamp}\``,
    `- **Published Drive Folder:** [Open in Google Drive](${folderLink})`,
    `- **Superseded Files Archived:** ${options.archivedCount}`,
  ];

  if (options.handover?.liveUrl) {
    lines.push(`- **Local Live Preview Path:** \`${options.handover.liveUrl}\``);
  }

  lines.push('', '## QA Summary', '', qaSummary, '', '## Published Artifacts', '');

  if (options.uploaded.length === 0) {
    lines.push('_No build artifacts uploaded._');
  } else {
    lines.push('| Artifact | Size | Google Drive Link |');
    lines.push('| --- | ---: | --- |');
    for (const item of options.uploaded) {
      const sizeKb = (item.sizeBytes / 1024).toFixed(1);
      const link =
        item.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(item.id)}/view`;
      lines.push(`| \`${item.name}\` | ${sizeKb} KB | [Open File](${link}) |`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

function loadOAuthRefreshConfigFromEnv(): OAuthRefreshConfig | null {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }
  return { clientId, clientSecret, refreshToken };
}

export function isOAuthRefreshConfigured(): boolean {
  return loadOAuthRefreshConfigFromEnv() !== null;
}

function loadServiceAccountFromEnv(): ServiceAccountKey | null {
  const inlineJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    const parsed = JSON.parse(inlineJson) as Partial<ServiceAccountKey>;
    if (parsed.client_email && parsed.private_key) {
      return {
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
        token_uri: GOOGLE_TOKEN_URL,
      };
    }
  }

  const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (keyPath && fs.existsSync(keyPath)) {
    const parsed = JSON.parse(fs.readFileSync(keyPath, 'utf8')) as Partial<ServiceAccountKey>;
    if (parsed.client_email && parsed.private_key) {
      return {
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
        token_uri: GOOGLE_TOKEN_URL,
      };
    }
  }

  return null;
}

export function isServiceAccountConfigured(): boolean {
  try {
    return loadServiceAccountFromEnv() !== null;
  } catch {
    return false;
  }
}

export function signServiceAccountJwt(
  sa: ServiceAccountKey,
  nowSec = Math.floor(Date.now() / 1000)
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: SERVICE_ACCOUNT_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  return `${signingInput}.${signature}`;
}

/**
 * Triple-mode Drive access token resolver:
 * 1. Browser-delegated Bearer token (`Authorization: Bearer <token>`) — used in AI Studio & public web sessions.
 * 2. Personal-Gmail OAuth2 Refresh Token (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REFRESH_TOKEN`) — recommended for personal `@gmail.com` My Drive (avoids Service Account 0 GB quota error).
 * 3. Self-hosted Service Account (`GOOGLE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`) — for Google Workspace Shared Drives.
 */
export async function resolveServerDriveAccessToken(
  callerBearerToken?: string | null
): Promise<{ accessToken: string; authMode: 'bearer' | 'oauth-refresh' | 'service-account' }> {
  const cleanedBearer = callerBearerToken?.trim();
  if (cleanedBearer) {
    return { accessToken: cleanedBearer, authMode: 'bearer' };
  }

  const oauthCfg = loadOAuthRefreshConfigFromEnv();
  if (oauthCfg) {
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${oauthCfg.clientId}\0${oauthCfg.refreshToken}`)
      .digest('hex');

    if (
      cachedOAuthRefreshToken &&
      cachedOAuthRefreshToken.key === cacheKey &&
      Date.now() < cachedOAuthRefreshToken.expiresAtMs - 60_000
    ) {
      return { accessToken: cachedOAuthRefreshToken.token, authMode: 'oauth-refresh' };
    }

    const body = new URLSearchParams({
      client_id: oauthCfg.clientId,
      client_secret: oauthCfg.clientSecret,
      refresh_token: oauthCfg.refreshToken,
      grant_type: 'refresh_token',
    });

    const resp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!resp.ok) {
      throw new Error(`OAuth2 refresh token exchange failed (HTTP ${resp.status}).`);
    }
    const data = (await resp.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error('OAuth2 refresh token response did not include access_token.');
    }

    cachedOAuthRefreshToken = {
      token: data.access_token,
      expiresAtMs: Date.now() + (Number(data.expires_in) || 3600) * 1000,
      key: cacheKey,
    };
    return { accessToken: data.access_token, authMode: 'oauth-refresh' };
  }

  const sa = loadServiceAccountFromEnv();
  if (!sa) {
    throw new Error(
      'Google Drive credentials missing. Provide an Authorization: Bearer token from Google Sign-In, configure GOOGLE_OAUTH_CLIENT_ID/GOOGLE_OAUTH_CLIENT_SECRET/GOOGLE_OAUTH_REFRESH_TOKEN for personal Gmail My Drive, or configure GOOGLE_SERVICE_ACCOUNT_JSON/GOOGLE_APPLICATION_CREDENTIALS for Shared Drives.'
    );
  }

  const saKey = crypto.createHash('sha256').update(sa.client_email).digest('hex');
  if (
    cachedServiceToken &&
    cachedServiceToken.key === saKey &&
    Date.now() < cachedServiceToken.expiresAtMs - 60_000
  ) {
    return { accessToken: cachedServiceToken.token, authMode: 'service-account' };
  }

  const assertion = signServiceAccountJwt(sa);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const resp = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) {
    throw new Error(`Service account token exchange failed (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Service account token response did not include access_token.');
  }

  cachedServiceToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    key: saKey,
  };
  return { accessToken: data.access_token, authMode: 'service-account' };
}

async function serverDriveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const resp = await fetch(url, { ...init, headers });
  if (!resp.ok) {
    let detail = `Google Drive API error (HTTP ${resp.status})`;
    try {
      const json = (await resp.json()) as { error?: { message?: string } };
      if (json?.error?.message) detail = json.error.message;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return resp;
}

async function findChildByName(
  accessToken: string,
  parentId: string,
  name: string,
  folderOnly = false
): Promise<{ id: string; name: string; mimeType: string } | null> {
  const mimeClause = folderOnly ? ` and mimeType='${DRIVE_FOLDER_MIME}'` : '';
  const query = `'${escapeDriveQueryValue(parentId)}' in parents and name='${escapeDriveQueryValue(name)}' and trashed=false${mimeClause}`;
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&pageSize=1&fields=files(id,name,mimeType)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const resp = await serverDriveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{ id: string; name: string; mimeType: string }>;
  };
  return data.files?.[0] ?? null;
}

async function ensureServerSubfolder(
  accessToken: string,
  parentId: string,
  name: string
): Promise<string> {
  const existing = await findChildByName(accessToken, parentId, name, true);
  if (existing) return existing.id;

  const resp = await serverDriveFetch(
    `${DRIVE_FILES_API}?fields=id,name&supportsAllDrives=true`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        name,
        mimeType: DRIVE_FOLDER_MIME,
        parents: [parentId],
      }),
    }
  );
  const created = (await resp.json()) as { id?: string };
  if (!created.id) {
    throw new Error(`Failed to create Drive folder "${name}".`);
  }
  return created.id;
}

async function listServerChildren(
  accessToken: string,
  parentId: string
): Promise<Array<{ id: string; name: string; mimeType: string; size?: string }>> {
  const query = `'${escapeDriveQueryValue(parentId)}' in parents and trashed=false`;
  const allFiles: Array<{ id: string; name: string; mimeType: string; size?: string }> = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const params = new URLSearchParams({
      q: query,
      pageSize: '200',
      fields: 'nextPageToken,files(id,name,mimeType,size)',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }
    const url = `${DRIVE_FILES_API}?${params.toString()}`;
    const resp = await serverDriveFetch(url, accessToken);
    const data = (await resp.json()) as {
      nextPageToken?: string;
      files?: Array<{ id: string; name: string; mimeType: string; size?: string }>;
    };
    if (Array.isArray(data.files)) {
      allFiles.push(...data.files);
    }
    pageToken = data.nextPageToken?.trim() || undefined;
    pageCount++;
  } while (pageToken && pageCount < 50);

  return allFiles;
}

async function downloadDriveFileToDisk(
  accessToken: string,
  fileId: string,
  destPath: string,
  allowedRoot: string
): Promise<number> {
  if (!isConfinedPath(destPath, allowedRoot)) {
    throw new Error('Blocked write outside closed-loop cache directory.');
  }
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const resp = await serverDriveFetch(url, accessToken);
  const buf = Buffer.from(await resp.arrayBuffer());
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return buf.byteLength;
}

/**
 * Pulls either a specific project folder (`02_Projects/<slug>/`) or the multi-act workspace
 * (`02_Projects/` + root manifest JSON files) from Google Drive into a strictly confined local
 * `.closed-loop-cache/` directory.
 */
export async function pullDriveWorkspaceToCache(options: {
  accessToken: string;
  rootFolderId: string;
  cacheRootDir: string;
  projectSlug?: string;
}): Promise<{
  workspaceDir: string;
  downloadedFiles: string[];
  totalBytes: number;
  detectedManifestPath?: string;
  detectedProjectPath?: string;
}> {
  const safeRootId = extractDriveFolderId(options.rootFolderId);
  if (!safeRootId) {
    throw new Error('Invalid Google Drive root folder ID.');
  }

  const safeCacheRoot = path.resolve(options.cacheRootDir);
  const targetSlug = options.projectSlug ? sanitizeSlug(options.projectSlug) : 'workspace';
  const workspaceDir = path.resolve(safeCacheRoot, targetSlug || 'workspace');
  if (!isConfinedPath(workspaceDir, safeCacheRoot)) {
    throw new Error('Invalid cache workspace path.');
  }
  fs.mkdirSync(workspaceDir, { recursive: true });

  const downloadedFiles: string[] = [];
  let totalBytes = 0;

  const mirrorFolder = async (folderId: string, localDir: string, depth: number): Promise<void> => {
    if (depth > 4) return;
    const children = await listServerChildren(options.accessToken, folderId);
    for (const item of children) {
      const safeName = sanitizeSafeSegment(item.name);
      const localPath = path.resolve(localDir, safeName);
      if (!isConfinedPath(localPath, workspaceDir)) continue;
      if (item.mimeType === DRIVE_FOLDER_MIME) {
        if (safeName === DRIVE_SUBFOLDERS.archive || safeName === DRIVE_SUBFOLDERS.published) {
          continue;
        }
        fs.mkdirSync(localPath, { recursive: true });
        await mirrorFolder(item.id, localPath, depth + 1);
      } else if (isNativeGoogleWorkspaceMime(item.mimeType)) {
        // Skip native Google Docs/Sheets/Slides/Shortcuts — they cannot be fetched via ?alt=media
        continue;
      } else {
        const bytes = await downloadDriveFileToDisk(
          options.accessToken,
          item.id,
          localPath,
          workspaceDir
        );
        downloadedFiles.push(path.relative(workspaceDir, localPath).replace(/\\/g, '/'));
        totalBytes += bytes;
      }
    }
  };

  if (options.projectSlug) {
    let targetProjectDir: { id: string; name: string; mimeType: string } | null = null;
    const projectsDir = await findChildByName(
      options.accessToken,
      safeRootId,
      DRIVE_SUBFOLDERS.projects,
      true
    );
    if (projectsDir) {
      targetProjectDir = await findChildByName(
        options.accessToken,
        projectsDir.id,
        targetSlug,
        true
      );
    }
    if (!targetProjectDir) {
      targetProjectDir = await findChildByName(
        options.accessToken,
        safeRootId,
        targetSlug,
        true
      );
    }
    if (!targetProjectDir) {
      throw new Error(
        `Project folder "${targetSlug}" not found inside "${DRIVE_SUBFOLDERS.projects}/" or the selected Drive folder.`
      );
    }
    await mirrorFolder(targetProjectDir.id, workspaceDir, 0);
  } else {
    // Multi-act pull: only mirror `02_Projects/` and canonical root manifest JSON files
    // so source code, `public/`, `release/`, `.closed-loop-dist/`, or Google Docs are never pulled.
    const rootChildren = await listServerChildren(options.accessToken, safeRootId);
    for (const item of rootChildren) {
      const safeName = sanitizeSafeSegment(item.name);
      const localPath = path.resolve(workspaceDir, safeName);
      if (!isConfinedPath(localPath, workspaceDir)) continue;

      if (item.mimeType === DRIVE_FOLDER_MIME && safeName === DRIVE_SUBFOLDERS.projects) {
        fs.mkdirSync(localPath, { recursive: true });
        await mirrorFolder(item.id, localPath, 1);
      } else if (
        item.mimeType !== DRIVE_FOLDER_MIME &&
        !isNativeGoogleWorkspaceMime(item.mimeType) &&
        MULTI_ACT_ROOT_MANIFEST_FILES.has(safeName.toLowerCase())
      ) {
        const bytes = await downloadDriveFileToDisk(
          options.accessToken,
          item.id,
          localPath,
          workspaceDir
        );
        downloadedFiles.push(path.relative(workspaceDir, localPath).replace(/\\/g, '/'));
        totalBytes += bytes;
      }
    }
  }

  const candidateManifests = [
    path.join(workspaceDir, 'composition.hfcomp.json'),
    path.join(workspaceDir, 'studio-manifest.json'),
  ];
  const detectedManifestPath = candidateManifests.find((p) => fs.existsSync(p));

  const candidateProjects = [
    path.join(workspaceDir, 'project.hfproj.json'),
    path.join(workspaceDir, `${targetSlug}.hfproj.json`),
  ];
  let detectedProjectPath = candidateProjects.find((p) => fs.existsSync(p));
  if (!detectedProjectPath) {
    const anyProject = downloadedFiles.find((f) => f.toLowerCase().endsWith('.hfproj.json'));
    if (anyProject) {
      const candidate = path.resolve(workspaceDir, anyProject);
      if (isConfinedPath(candidate, workspaceDir) && fs.existsSync(candidate)) {
        detectedProjectPath = candidate;
      }
    }
  }

  return {
    workspaceDir,
    downloadedFiles,
    totalBytes,
    detectedManifestPath,
    detectedProjectPath,
  };
}

function guessMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.zip': 'application/zip',
    '.html': 'text/html; charset=UTF-8',
    '.json': 'application/json',
    '.md': 'text/markdown; charset=UTF-8',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.css': 'text/css; charset=UTF-8',
    '.js': 'application/javascript; charset=UTF-8',
  };
  return map[ext] || 'application/octet-stream';
}

async function uploadBufferResumableServer(
  accessToken: string,
  parentId: string,
  fileName: string,
  bytes: Buffer,
  mimeType: string,
  existingFileId?: string
): Promise<DriveUploadedArtifact> {
  const metadata: Record<string, unknown> = existingFileId
    ? { name: fileName, mimeType }
    : { name: fileName, mimeType, parents: [parentId] };

  const sessionReq = buildResumableSessionRequest({
    metadata,
    mimeType,
    byteLength: bytes.byteLength,
    existingFileId,
  });

  const initResp = await serverDriveFetch(sessionReq.url, accessToken, {
    method: sessionReq.method,
    headers: sessionReq.headers,
    body: sessionReq.body,
  });
  const uploadUrl = initResp.headers.get('Location') || initResp.headers.get('location');
  if (!uploadUrl || !isTrustedGoogleUploadUrl(uploadUrl)) {
    throw new Error(`Resumable upload session did not return a valid Location URL for "${fileName}".`);
  }

  const putResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(bytes.byteLength),
    },
    body: new Uint8Array(bytes),
  });
  if (!putResp.ok) {
    throw new Error(`Resumable upload failed for "${fileName}" (HTTP ${putResp.status}).`);
  }
  const saved = (await putResp.json()) as {
    id: string;
    name: string;
    size?: string;
    webViewLink?: string;
  };
  return {
    id: saved.id,
    name: saved.name,
    sizeBytes: Number(saved.size || bytes.byteLength),
    webViewLink: saved.webViewLink,
  };
}

/**
 * Publishes built artifacts (Netlify ZIP, self-contained preview HTML, qa-report.json) to
 * `03_Published_Builds/<slug>/`, archiving any identically-named superseded artifacts into
 * `99_Archive_Superseded/` with timestamped names (`<slug>_<YYYYMMDD-HHMMSS>_<originalName>`)
 * and updating `HANDOVER_CURRENT.md` in the Drive root.
 */
export async function publishBuildArtifactsToDrive(options: {
  accessToken: string;
  rootFolderId: string;
  slug: string;
  artifactPaths: string[];
  handover?: PublishHandoverInfo;
}): Promise<{
  publishedFolderId: string;
  archivedCount: number;
  uploaded: DriveUploadedArtifact[];
  handoverFile?: DriveUploadedArtifact;
}> {
  const safeRootId = extractDriveFolderId(options.rootFolderId);
  if (!safeRootId) {
    throw new Error('Invalid Google Drive root folder ID.');
  }
  const safeSlug = sanitizeSlug(options.slug) || 'hyperframe-build';
  const publishDate = new Date();

  const publishedRootId = await ensureServerSubfolder(
    options.accessToken,
    safeRootId,
    DRIVE_SUBFOLDERS.published
  );
  const slugFolderId = await ensureServerSubfolder(options.accessToken, publishedRootId, safeSlug);
  const archiveRootId = await ensureServerSubfolder(
    options.accessToken,
    safeRootId,
    DRIVE_SUBFOLDERS.archive
  );

  let archivedCount = 0;
  const uploaded: DriveUploadedArtifact[] = [];

  for (const absPath of options.artifactPaths) {
    if (!fs.existsSync(absPath)) continue;
    const fileName = sanitizeSafeSegment(path.basename(absPath));
    const existing = await findChildByName(options.accessToken, slugFolderId, fileName, false);
    if (existing) {
      // Archive superseded build artifact into 99_Archive_Superseded/ with timestamped filename
      const archivedName = buildArchivedFileName(safeSlug, fileName, publishDate);
      const moveUrl = buildArchiveMoveUrl(existing.id, archiveRootId, slugFolderId);
      await serverDriveFetch(moveUrl, options.accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name: archivedName }),
      });
      archivedCount++;
    }

    const bytes = fs.readFileSync(absPath);
    const mimeType = guessMimeType(absPath);
    const result = await uploadBufferResumableServer(
      options.accessToken,
      slugFolderId,
      fileName,
      bytes,
      mimeType
    );
    uploaded.push(result);
  }

  const handoverMd = buildHandoverMarkdown({
    slug: safeSlug,
    publishedFolderId: slugFolderId,
    archivedCount,
    uploaded,
    handover: options.handover,
    updatedAt: publishDate.toISOString(),
  });
  const existingHandover = await findChildByName(
    options.accessToken,
    safeRootId,
    HANDOVER_FILE_NAME,
    false
  );
  const handoverFile = await uploadBufferResumableServer(
    options.accessToken,
    safeRootId,
    HANDOVER_FILE_NAME,
    Buffer.from(handoverMd, 'utf8'),
    'text/markdown; charset=UTF-8',
    existingHandover?.id
  );

  return {
    publishedFolderId: slugFolderId,
    archivedCount,
    uploaded,
    handoverFile,
  };
}
