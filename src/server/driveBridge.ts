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
} from '../utils/googleDriveSync';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SERVICE_ACCOUNT_SCOPE = 'https://www.googleapis.com/auth/drive';

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedServiceToken: { token: string; expiresAtMs: number } | null = null;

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

export function signServiceAccountJwt(sa: ServiceAccountKey, nowSec = Math.floor(Date.now() / 1000)): string {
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
 * Dual-mode Drive access token resolver:
 * 1. Browser-delegated Bearer token (`Authorization: Bearer <token>`) — used in AI Studio & public web sessions.
 * 2. Self-hosted Service Account (`GOOGLE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`) — used by unattended Agent VMs.
 */
export async function resolveServerDriveAccessToken(
  callerBearerToken?: string | null
): Promise<{ accessToken: string; authMode: 'bearer' | 'service-account' }> {
  const cleanedBearer = callerBearerToken?.trim();
  if (cleanedBearer) {
    return { accessToken: cleanedBearer, authMode: 'bearer' };
  }

  const sa = loadServiceAccountFromEnv();
  if (!sa) {
    throw new Error(
      'Google Drive credentials missing. Provide an Authorization: Bearer token from Google Sign-In, or configure GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_APPLICATION_CREDENTIALS for self-hosted VM mode.'
    );
  }

  if (cachedServiceToken && Date.now() < cachedServiceToken.expiresAtMs - 60_000) {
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
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&pageSize=200&fields=files(id,name,mimeType,size)&supportsAllDrives=true&includeItemsFromAllDrives=true`;
  const resp = await serverDriveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{ id: string; name: string; mimeType: string; size?: string }>;
  };
  return data.files ?? [];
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
 * Pulls either a specific project folder (`02_Projects/<slug>/`) or the root manifests
 * from Google Drive into a strictly confined local `.closed-loop-cache/` workspace directory.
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
    await mirrorFolder(safeRootId, workspaceDir, 0);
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
  mimeType: string
): Promise<{ id: string; name: string; sizeBytes: number; webViewLink?: string }> {
  const sessionReq = buildResumableSessionRequest({
    metadata: { name: fileName, mimeType, parents: [parentId] },
    mimeType,
    byteLength: bytes.byteLength,
  });

  const initResp = await serverDriveFetch(
    `${sessionReq.url}&supportsAllDrives=true`,
    accessToken,
    {
      method: 'POST',
      headers: sessionReq.headers,
      body: sessionReq.body,
    }
  );
  const uploadUrl = initResp.headers.get('Location') || initResp.headers.get('location');
  let validUploadUrl = false;
  if (uploadUrl) {
    try {
      const parsed = new URL(uploadUrl);
      validUploadUrl =
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'www.googleapis.com' || parsed.hostname.endsWith('.googleapis.com'));
    } catch {
      validUploadUrl = false;
    }
  }
  if (!uploadUrl || !validUploadUrl) {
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
 * `99_Archive_Superseded/` first (Archive-Never-Delete policy).
 */
export async function publishBuildArtifactsToDrive(options: {
  accessToken: string;
  rootFolderId: string;
  slug: string;
  artifactPaths: string[];
}): Promise<{
  publishedFolderId: string;
  archivedCount: number;
  uploaded: Array<{ id: string; name: string; sizeBytes: number; webViewLink?: string }>;
}> {
  const safeRootId = extractDriveFolderId(options.rootFolderId);
  if (!safeRootId) {
    throw new Error('Invalid Google Drive root folder ID.');
  }
  const safeSlug = sanitizeSlug(options.slug) || 'hyperframe-build';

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
  const uploaded: Array<{ id: string; name: string; sizeBytes: number; webViewLink?: string }> = [];

  for (const absPath of options.artifactPaths) {
    if (!fs.existsSync(absPath)) continue;
    const fileName = sanitizeSafeSegment(path.basename(absPath));
    const existing = await findChildByName(options.accessToken, slugFolderId, fileName, false);
    if (existing) {
      // Archive superseded build artifact into 99_Archive_Superseded/ instead of deleting
      const moveUrl = `${buildArchiveMoveUrl(existing.id, archiveRootId, slugFolderId)}&supportsAllDrives=true`;
      await serverDriveFetch(moveUrl, options.accessToken, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({}),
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

  return {
    publishedFolderId: slugFolderId,
    archivedCount,
    uploaded,
  };
}
