import defaultFirebaseConfig from '../../firebase-applet-config.json';
import type { LivingProject } from '../types/livingHyperframe';
import { sanitizeSlug } from './hyperframeMath';
import { parseProjectBackup, serializeProjectBackup } from './projectStorage';
import { dataUrlToBytes } from './zipBuilder';

export const DRIVE_STUDIO_FOLDER_NAME = 'AvEsLuTion_HyperFrame';
export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const RESUMABLE_UPLOAD_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 MB safety threshold (< 5 MB multipart limit)

export const DRIVE_SUBFOLDERS = {
  inputs: '01_Inputs',
  projects: '02_Projects',
  published: '03_Published_Builds',
  archive: '99_Archive_Superseded',
} as const;

export const PINNED_DRIVE_FOLDER_STORAGE_KEY = 'aveslution_hf_pinned_drive_folder_v1';
export const SELECTED_DRIVE_FOLDER_NAME_KEY = 'aveslution_hf_selected_drive_folder_name_v1';
export const DRIVE_FOLDER_CHANGED_EVENT = 'aveslution-drive-folder-changed';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export function isTrustedGoogleUploadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.googleapis.com' || parsed.hostname.endsWith('.googleapis.com'))
    );
  } catch {
    return false;
  }
}

export interface SelectedDriveFolder {
  id: string;
  name: string;
}

export type DriveStudioFileKind =
  | 'project'
  | 'project-folder'
  | 'composition'
  | 'vault-manifest'
  | 'studio-manifest'
  | 'archive-zip'
  | 'image'
  | 'other';

export interface DriveStudioFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  sizeBytes: number;
  kind: DriveStudioFileKind;
  webViewLink?: string;
  parentId?: string;
}

export interface PickedDriveItem {
  id: string;
  name: string;
  mimeType: string;
}

export interface ExternalizedAssetEntry {
  relPath: string;
  mimeType: string;
  bytes: Uint8Array;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Your Google Drive session has expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

/**
 * Safely escapes single quotes and backslashes for Google Drive v3 `q` query strings.
 */
export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Extracts a sanitized Google Drive folder ID from either a raw ID or a full Google Drive folder URL.
 */
export function extractDriveFolderId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = /\/folders\/([A-Za-z0-9_-]{10,128})/i.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  const idMatch = /^[A-Za-z0-9_-]{10,128}$/.exec(trimmed);
  return idMatch ? idMatch[0] : null;
}

export function getPinnedDriveFolderId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const urlParam = new URLSearchParams(window.location.search).get('driveFolderId');
    if (urlParam) {
      const parsed = extractDriveFolderId(urlParam);
      if (parsed) return parsed;
    }
    const stored = window.localStorage.getItem(PINNED_DRIVE_FOLDER_STORAGE_KEY);
    return stored ? extractDriveFolderId(stored) : null;
  } catch {
    return null;
  }
}

export function getSelectedDriveFolder(): SelectedDriveFolder | null {
  const id = getPinnedDriveFolderId();
  if (!id) return null;
  let name = '';
  try {
    name = window.localStorage.getItem(SELECTED_DRIVE_FOLDER_NAME_KEY)?.trim() || '';
  } catch {
    // ignore storage errors
  }
  return { id, name: name || `Folder (${id.slice(0, 8)}...)` };
}

export function setSelectedDriveFolder(folder: SelectedDriveFolder | null): SelectedDriveFolder | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!folder || !folder.id.trim()) {
      window.localStorage.removeItem(PINNED_DRIVE_FOLDER_STORAGE_KEY);
      window.localStorage.removeItem(SELECTED_DRIVE_FOLDER_NAME_KEY);
      window.dispatchEvent(new CustomEvent(DRIVE_FOLDER_CHANGED_EVENT, { detail: null }));
      return null;
    }
    const parsedId = extractDriveFolderId(folder.id);
    if (!parsedId) return null;
    const cleanName = folder.name.trim() || `Folder (${parsedId.slice(0, 8)}...)`;
    window.localStorage.setItem(PINNED_DRIVE_FOLDER_STORAGE_KEY, parsedId);
    window.localStorage.setItem(SELECTED_DRIVE_FOLDER_NAME_KEY, cleanName);
    const next = { id: parsedId, name: cleanName };
    window.dispatchEvent(new CustomEvent(DRIVE_FOLDER_CHANGED_EVENT, { detail: next }));
    return next;
  } catch {
    return null;
  }
}

export function setPinnedDriveFolderId(rawId: string | null): string | null {
  if (typeof window === 'undefined') return null;
  if (!rawId || !rawId.trim()) {
    setSelectedDriveFolder(null);
    return null;
  }
  const parsed = extractDriveFolderId(rawId);
  if (!parsed) return null;
  setSelectedDriveFolder({ id: parsed, name: `Folder (${parsed.slice(0, 8)}...)` });
  return parsed;
}

export function buildDriveProjectFileName(titleOrSlug: string): string {
  const trimmed = titleOrSlug.trim();
  const slug = trimmed ? sanitizeSlug(trimmed) : 'hyperframe-project';
  return `${slug || 'hyperframe-project'}.hfproj.json`;
}

export function classifyDriveFile(fileName: string, mimeType = ''): DriveStudioFileKind {
  if (mimeType === DRIVE_FOLDER_MIME) return 'project-folder';
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.hfproj.json')) return 'project';
  if (lower.endsWith('.hfcomp.json')) return 'composition';
  if (lower === 'vault-manifest.json') return 'vault-manifest';
  if (lower === 'studio-manifest.json') return 'studio-manifest';
  if (lower.endsWith('.zip')) return 'archive-zip';
  if (/\.(webp|png|jpe?g|avif)$/i.test(lower)) return 'image';
  return 'other';
}

export function buildMultipartUploadBody(
  metadata: Record<string, unknown>,
  content: string,
  contentType = 'application/json; charset=UTF-8',
  boundary = 'aveslution_hf_drive_boundary'
): { body: string; contentTypeHeader: string } {
  const delimiter = `--${boundary}`;
  const closeDelimiter = `--${boundary}--`;
  const body = [
    delimiter,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    delimiter,
    `Content-Type: ${contentType}`,
    '',
    content,
    closeDelimiter,
  ].join('\r\n');

  return {
    body,
    contentTypeHeader: `multipart/related; boundary=${boundary}`,
  };
}

export function buildResumableSessionRequest(options: {
  metadata: Record<string, unknown>;
  mimeType: string;
  byteLength: number;
  existingFileId?: string;
}): {
  url: string;
  method: 'POST' | 'PATCH';
  headers: Record<string, string>;
  body: string;
} {
  const fields = 'id,name,mimeType,modifiedTime,size,webViewLink,parents';
  const url = options.existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(options.existingFileId)}?uploadType=resumable&supportsAllDrives=true&fields=${fields}`
    : `${DRIVE_UPLOAD_API}?uploadType=resumable&supportsAllDrives=true&fields=${fields}`;
  return {
    url,
    method: options.existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': options.mimeType,
      'X-Upload-Content-Length': String(options.byteLength),
    },
    body: JSON.stringify(options.metadata),
  };
}

/**
 * Builds the Google Drive v3 PATCH URL for Archive-Never-Delete moves into `99_Archive_Superseded/`.
 */
export function buildArchiveMoveUrl(
  fileId: string,
  archiveFolderId: string,
  removeParentId?: string
): string {
  const params = new URLSearchParams({
    addParents: archiveFolderId,
    supportsAllDrives: 'true',
    fields: 'id,name,parents',
  });
  if (removeParentId && removeParentId !== archiveFolderId) {
    params.set('removeParents', removeParentId);
  }
  return `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?${params.toString()}`;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  if (!accessToken) {
    throw new DriveAuthExpiredError();
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const resp = await fetch(url, { ...init, headers });
  if (resp.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!resp.ok) {
    let detail = `Google Drive request failed (HTTP ${resp.status}).`;
    try {
      const errJson = (await resp.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        detail = `Google Drive error: ${errJson.error.message}`;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }
  return resp;
}

export async function ensureStudioFolder(
  accessToken: string,
  pinnedFolderId?: string | null
): Promise<string> {
  const candidatePin = pinnedFolderId ?? getPinnedDriveFolderId();
  if (candidatePin) {
    try {
      const checkUrl = `${DRIVE_FILES_API}/${encodeURIComponent(candidatePin)}?supportsAllDrives=true&fields=id,name,mimeType,trashed`;
      const checkResp = await driveFetch(checkUrl, accessToken);
      const info = (await checkResp.json()) as {
        id?: string;
        mimeType?: string;
        trashed?: boolean;
      };
      if (info.id && info.mimeType === DRIVE_FOLDER_MIME && !info.trashed) {
        return info.id;
      }
    } catch {
      // Fall through to name lookup / creation if pinned folder isn't accessible to this account
    }
  }

  const escaped = escapeDriveQueryValue(DRIVE_STUDIO_FOLDER_NAME);
  const query = `name='${escaped}' and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`;
  const listUrl = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const listResp = await driveFetch(listUrl, accessToken);
  const listData = (await listResp.json()) as { files?: Array<{ id: string; name: string }> };
  const existing = listData.files?.[0];
  if (existing?.id) {
    return existing.id;
  }

  const createResp = await driveFetch(`${DRIVE_FILES_API}?supportsAllDrives=true&fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: DRIVE_STUDIO_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
    }),
  });
  const created = (await createResp.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Failed to create AvEsLuTion_HyperFrame folder in Google Drive.');
  }
  return created.id;
}

export async function ensureSubfolder(
  accessToken: string,
  parentFolderId: string,
  subfolderName: string
): Promise<string> {
  const escapedParent = escapeDriveQueryValue(parentFolderId);
  const escapedName = escapeDriveQueryValue(subfolderName);
  const query = `'${escapedParent}' in parents and name='${escapedName}' and mimeType='${DRIVE_FOLDER_MIME}' and trashed=false`;
  const listUrl = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true`;

  const listResp = await driveFetch(listUrl, accessToken);
  const listData = (await listResp.json()) as { files?: Array<{ id: string; name: string }> };
  if (listData.files?.[0]?.id) {
    return listData.files[0].id;
  }

  const createResp = await driveFetch(`${DRIVE_FILES_API}?supportsAllDrives=true&fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: subfolderName,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [parentFolderId],
    }),
  });
  const created = (await createResp.json()) as { id?: string };
  if (!created.id) {
    throw new Error(`Failed to create subfolder "${subfolderName}" in Google Drive.`);
  }
  return created.id;
}

export async function listDriveFolderChildren(
  accessToken: string,
  parentFolderId: string,
  includeFolders = false
): Promise<DriveStudioFile[]> {
  const escapedFolder = escapeDriveQueryValue(parentFolderId);
  const folderFilter = includeFolders ? '' : ` and mimeType!='${DRIVE_FOLDER_MIME}'`;
  const query = `'${escapedFolder}' in parents and trashed=false${folderFilter}`;
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&orderBy=modifiedTime desc&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,modifiedTime,size,webViewLink,parents)`;

  const resp = await driveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
      parents?: string[];
    }>;
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType || 'application/octet-stream',
    modifiedTime: f.modifiedTime || '',
    sizeBytes: Number(f.size || 0),
    kind: classifyDriveFile(f.name, f.mimeType),
    webViewLink: f.webViewLink,
    parentId: f.parents?.[0] || parentFolderId,
  }));
}

export async function listDriveStudioFiles(
  accessToken: string,
  folderId?: string
): Promise<{
  folderId: string;
  files: DriveStudioFile[];
  projectFolders: DriveStudioFile[];
}> {
  const targetFolderId = folderId || (await ensureStudioFolder(accessToken));
  const rootChildren = await listDriveFolderChildren(accessToken, targetFolderId, true);

  const files = rootChildren.filter((c) => c.mimeType !== DRIVE_FOLDER_MIME);
  let projectFolders: DriveStudioFile[] = [];

  const projectsDir = rootChildren.find(
    (c) => c.mimeType === DRIVE_FOLDER_MIME && c.name === DRIVE_SUBFOLDERS.projects
  );
  if (projectsDir) {
    const insideProjects = await listDriveFolderChildren(accessToken, projectsDir.id, true);
    projectFolders = insideProjects.filter((c) => c.mimeType === DRIVE_FOLDER_MIME);
    // Also surface any loose .hfproj.json files placed directly in 02_Projects/
    for (const f of insideProjects) {
      if (f.mimeType !== DRIVE_FOLDER_MIME && f.kind === 'project') {
        files.push(f);
      }
    }
  }

  return { folderId: targetFolderId, files, projectFolders };
}

export async function findExistingDriveFile(
  accessToken: string,
  folderId: string,
  fileName: string
): Promise<DriveStudioFile | null> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const escapedName = escapeDriveQueryValue(fileName);
  const query = `'${escapedFolder}' in parents and name='${escapedName}' and trashed=false`;
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=files(id,name,mimeType,modifiedTime,size,webViewLink,parents)`;

  const resp = await driveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
      parents?: string[];
    }>;
  };
  const match = data.files?.[0];
  if (!match) return null;
  return {
    id: match.id,
    name: match.name,
    mimeType: match.mimeType || 'application/json',
    modifiedTime: match.modifiedTime || '',
    sizeBytes: Number(match.size || 0),
    kind: classifyDriveFile(match.name, match.mimeType),
    webViewLink: match.webViewLink,
    parentId: match.parents?.[0] || folderId,
  };
}

/**
 * Uploads any binary or large payload (> 4 MB) via Google Drive v3 resumable upload protocol.
 */
export async function uploadBinaryResumableToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  bytes: Uint8Array,
  mimeType: string,
  existingFileId?: string
): Promise<DriveStudioFile> {
  const metadata: Record<string, unknown> = existingFileId
    ? { name: fileName, mimeType }
    : { name: fileName, mimeType, parents: [folderId] };

  const sessionReq = buildResumableSessionRequest({
    metadata,
    mimeType,
    byteLength: bytes.byteLength,
    existingFileId,
  });

  const initResp = await driveFetch(sessionReq.url, accessToken, {
    method: sessionReq.method,
    headers: sessionReq.headers,
    body: sessionReq.body,
  });

  const uploadUrl = initResp.headers.get('Location') || initResp.headers.get('location');
  if (!uploadUrl || !isTrustedGoogleUploadUrl(uploadUrl)) {
    throw new Error(`Google Drive resumable upload did not return a valid session URL for "${fileName}".`);
  }

  const uploadBody = new Uint8Array(bytes.byteLength);
  uploadBody.set(bytes);

  const putResp = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(uploadBody.byteLength),
    },
    body: uploadBody,
  });

  if (putResp.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!putResp.ok) {
    throw new Error(`Google Drive resumable transfer failed for "${fileName}" (HTTP ${putResp.status}).`);
  }

  const saved = (await putResp.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    modifiedTime?: string;
    size?: string;
    webViewLink?: string;
    parents?: string[];
  };

  return {
    id: saved.id,
    name: saved.name,
    mimeType: saved.mimeType || mimeType,
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
    sizeBytes: Number(saved.size || bytes.byteLength),
    kind: classifyDriveFile(saved.name, saved.mimeType || mimeType),
    webViewLink: saved.webViewLink,
    parentId: saved.parents?.[0] || folderId,
  };
}

export async function saveJsonToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  jsonContent: string,
  existingFileId?: string
): Promise<DriveStudioFile> {
  const utf8Bytes = new TextEncoder().encode(jsonContent);
  if (utf8Bytes.byteLength >= RESUMABLE_UPLOAD_THRESHOLD_BYTES) {
    return uploadBinaryResumableToDrive(
      accessToken,
      folderId,
      fileName,
      utf8Bytes,
      'application/json',
      existingFileId
    );
  }

  const metadata: Record<string, unknown> = existingFileId
    ? { name: fileName, mimeType: 'application/json' }
    : { name: fileName, mimeType: 'application/json', parents: [folderId] };

  const { body, contentTypeHeader } = buildMultipartUploadBody(metadata, jsonContent);
  const endpoint = existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,modifiedTime,size,webViewLink,parents`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,modifiedTime,size,webViewLink,parents`;

  const resp = await driveFetch(endpoint, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentTypeHeader },
    body,
  });
  const saved = (await resp.json()) as {
    id: string;
    name: string;
    mimeType?: string;
    modifiedTime?: string;
    size?: string;
    webViewLink?: string;
    parents?: string[];
  };

  return {
    id: saved.id,
    name: saved.name,
    mimeType: saved.mimeType || 'application/json',
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
    sizeBytes: Number(saved.size || utf8Bytes.byteLength),
    kind: classifyDriveFile(saved.name, saved.mimeType),
    webViewLink: saved.webViewLink,
    parentId: saved.parents?.[0] || folderId,
  };
}

export async function downloadDriveJsonFile(
  accessToken: string,
  fileId: string
): Promise<string> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const resp = await driveFetch(url, accessToken);
  return resp.text();
}

export async function downloadDriveBinaryFile(
  accessToken: string,
  fileId: string
): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const resp = await driveFetch(url, accessToken);
  const mimeType = resp.headers.get('Content-Type') || 'application/octet-stream';
  const buf = await resp.arrayBuffer();
  return { bytes: new Uint8Array(buf), mimeType };
}

/**
 * Archive-Never-Delete policy: moves a Drive file or folder into `99_Archive_Superseded/`
 * instead of issuing a permanent DELETE call.
 */
export async function archiveDriveFile(
  accessToken: string,
  rootFolderId: string,
  fileId: string,
  currentParentId?: string
): Promise<{ archiveFolderId: string }> {
  const archiveFolderId = await ensureSubfolder(
    accessToken,
    rootFolderId,
    DRIVE_SUBFOLDERS.archive
  );
  const url = buildArchiveMoveUrl(fileId, archiveFolderId, currentParentId);
  await driveFetch(url, accessToken, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({}),
  });
  return { archiveFolderId };
}

/**
 * Pure helper: splits inline base64 data URLs out of a LivingProject into binary asset entries
 * with clean relative paths (`./16x9/kf1.webp`, `./9x16/kf1.webp`, `./motion_mask.png`, `./sprites/sprite_1.png`),
 * keeping `project.hfproj.json` lightweight (< 50 KB) and Drive-safe.
 */
export function externalizeProjectAssets(project: LivingProject): {
  lightweightProject: LivingProject;
  assets: ExternalizedAssetEntry[];
} {
  const cloned: LivingProject = JSON.parse(JSON.stringify(project)) as LivingProject;
  const assets: ExternalizedAssetEntry[] = [];
  const seenRelPaths = new Set<string>();

  const extractDataUrl = (src: string | null | undefined, targetRelPathWithoutExt: string): string | undefined => {
    if (!src) return undefined;
    if (!src.startsWith('data:')) return src;
    const decoded = dataUrlToBytes(src);
    if (!decoded) return src;
    const relPath = `${targetRelPathWithoutExt}.${decoded.ext}`;
    if (!seenRelPaths.has(relPath)) {
      seenRelPaths.add(relPath);
      assets.push({
        relPath,
        mimeType: decoded.mime,
        bytes: decoded.bytes,
      });
    }
    return `./${relPath}`;
  };

  if (cloned.aspectSets?.['16:9']?.stages) {
    cloned.aspectSets['16:9'].stages.forEach((stage, idx) => {
      const slug = sanitizeSlug(stage.stageId || stage.label) || String(idx + 1);
      const next = extractDataUrl(stage.imageSrc, `16x9/kf${idx + 1}_${slug}`);
      stage.imageSrc = next;
    });
  }

  if (cloned.aspectSets?.['9:16']?.stages) {
    cloned.aspectSets['9:16'].stages.forEach((stage, idx) => {
      const slug = sanitizeSlug(stage.stageId || stage.label) || String(idx + 1);
      const next = extractDataUrl(stage.imageSrc, `9x16/kf${idx + 1}_${slug}`);
      stage.imageSrc = next;
    });
  }

  cloned.stages.forEach((stage, idx) => {
    const slug = sanitizeSlug(stage.stageId || stage.label) || String(idx + 1);
    const matchingDesktop = cloned.aspectSets?.['16:9']?.stages[idx]?.imageSrc;
    if (stage.imageSrc && stage.imageSrc.startsWith('data:')) {
      stage.imageSrc = matchingDesktop || extractDataUrl(stage.imageSrc, `16x9/kf${idx + 1}_${slug}`);
    }
  });

  if (cloned.mask?.maskDataUrl?.startsWith('data:')) {
    cloned.mask.maskDataUrl = extractDataUrl(cloned.mask.maskDataUrl, 'motion_mask') ?? null;
  }

  const sprites = cloned.fx?.spriteEmitter?.sprites;
  if (Array.isArray(sprites)) {
    sprites.forEach((sprite, idx) => {
      if (sprite.dataUrl?.startsWith('data:')) {
        const next = extractDataUrl(sprite.dataUrl, `sprites/sprite_${idx + 1}`);
        if (next) sprite.dataUrl = next;
      }
    });
  }

  return { lightweightProject: cloned, assets };
}

/**
 * Pure helper: rehydrates relative asset paths (`./16x9/...`, `./motion_mask.png`) back into data URLs.
 */
export function rehydrateExternalizedProject(
  project: LivingProject,
  dataUrlByRelPath: Record<string, string>
): LivingProject {
  const cloned: LivingProject = JSON.parse(JSON.stringify(project)) as LivingProject;
  const resolveRel = (src: string | null | undefined): string | undefined => {
    if (!src) return undefined;
    const normalized = src.replace(/^\.\//, '');
    return dataUrlByRelPath[normalized] ?? dataUrlByRelPath[src] ?? src;
  };

  if (cloned.aspectSets?.['16:9']?.stages) {
    cloned.aspectSets['16:9'].stages.forEach((s) => {
      s.imageSrc = resolveRel(s.imageSrc);
    });
  }
  if (cloned.aspectSets?.['9:16']?.stages) {
    cloned.aspectSets['9:16'].stages.forEach((s) => {
      s.imageSrc = resolveRel(s.imageSrc);
    });
  }
  cloned.stages.forEach((s) => {
    s.imageSrc = resolveRel(s.imageSrc);
  });
  if (cloned.mask?.maskDataUrl) {
    cloned.mask.maskDataUrl = resolveRel(cloned.mask.maskDataUrl) ?? null;
  }
  const sprites = cloned.fx?.spriteEmitter?.sprites;
  if (Array.isArray(sprites)) {
    sprites.forEach((sp) => {
      const resolved = resolveRel(sp.dataUrl);
      if (resolved) sp.dataUrl = resolved;
    });
  }
  return cloned;
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const cleanMime = mimeType.split(';')[0].trim() || 'application/octet-stream';
  return `data:${cleanMime};base64,${btoa(binary)}`;
}

/**
 * Looks up human-readable metadata for any user-selected Google Drive folder.
 */
export async function getDriveFolderMetadata(
  accessToken: string,
  folderId: string
): Promise<SelectedDriveFolder | null> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(folderId)}?supportsAllDrives=true&fields=id,name,mimeType,trashed`;
  const resp = await driveFetch(url, accessToken);
  const info = (await resp.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    trashed?: boolean;
  };
  if (!info.id || info.mimeType !== DRIVE_FOLDER_MIME || info.trashed) {
    return null;
  }
  return { id: info.id, name: info.name || DRIVE_STUDIO_FOLDER_NAME };
}

/**
 * Creates a brand-new folder in Google Drive (either inside the user's chosen parent folder or in My Drive root).
 */
export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string | null
): Promise<SelectedDriveFolder> {
  const cleanName = folderName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Folder name cannot be empty.');
  }
  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType: DRIVE_FOLDER_MIME,
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }
  const resp = await driveFetch(`${DRIVE_FILES_API}?supportsAllDrives=true&fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(metadata),
  });
  const created = (await resp.json()) as { id?: string; name?: string };
  if (!created.id) {
    throw new Error(`Failed to create folder "${cleanName}" in Google Drive.`);
  }
  return { id: created.id, name: created.name || cleanName };
}

/**
 * Syncs an externalized project bundle directly into `<parentFolderId>/<slug>/` (with binary plates + lean project.hfproj.json).
 */
export async function syncExternalizedProjectToFolder(
  accessToken: string,
  parentFolderId: string,
  project: LivingProject
): Promise<{ projectFolderId: string; slug: string; uploadedAssets: number }> {
  const slug = sanitizeSlug(project.slug || project.title) || 'hyperframe-project';
  const projectFolderId = await ensureSubfolder(accessToken, parentFolderId, slug);

  const { lightweightProject, assets } = externalizeProjectAssets(project);
  const subfolderCache = new Map<string, string>();

  for (const asset of assets) {
    const parts = asset.relPath.split('/');
    const fileName = parts.pop() || asset.relPath;
    let targetFolder = projectFolderId;
    for (const dir of parts) {
      const cacheKey = `${targetFolder}/${dir}`;
      let nextId = subfolderCache.get(cacheKey);
      if (!nextId) {
        nextId = await ensureSubfolder(accessToken, targetFolder, dir);
        subfolderCache.set(cacheKey, nextId);
      }
      targetFolder = nextId;
    }
    const existing = await findExistingDriveFile(accessToken, targetFolder, fileName);
    await uploadBinaryResumableToDrive(
      accessToken,
      targetFolder,
      fileName,
      asset.bytes,
      asset.mimeType,
      existing?.id
    );
  }

  const projectJson = serializeProjectBackup(lightweightProject);
  const existingJson = await findExistingDriveFile(accessToken, projectFolderId, 'project.hfproj.json');
  await saveJsonToDrive(accessToken, projectFolderId, 'project.hfproj.json', projectJson, existingJson?.id);

  return {
    projectFolderId,
    slug,
    uploadedAssets: assets.length,
  };
}

/**
 * Syncs a project into `02_Projects/<slug>/` under a structured closed-loop root folder.
 */
export async function syncExternalizedProjectToDrive(
  accessToken: string,
  rootFolderId: string,
  project: LivingProject
): Promise<{ projectFolderId: string; slug: string; uploadedAssets: number }> {
  const projectsRootId = await ensureSubfolder(accessToken, rootFolderId, DRIVE_SUBFOLDERS.projects);
  return syncExternalizedProjectToFolder(accessToken, projectsRootId, project);
}

/**
 * Imports an externalized project folder (`02_Projects/<slug>/`), downloading `project.hfproj.json`
 * and rehydrating any relative binary assets (`16x9/`, `9x16/`, `sprites/`, `motion_mask.png`).
 */
export async function importExternalizedProjectFromDrive(
  accessToken: string,
  projectFolderId: string
): Promise<LivingProject> {
  const jsonFile = await findExistingDriveFile(accessToken, projectFolderId, 'project.hfproj.json');
  if (!jsonFile) {
    throw new Error('Selected project folder does not contain a project.hfproj.json file.');
  }
  const rawJson = await downloadDriveJsonFile(accessToken, jsonFile.id);
  const parsed = parseProjectBackup(rawJson);
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  const dataUrlMap: Record<string, string> = {};
  const collectFolder = async (folderId: string, prefix: string): Promise<void> => {
    const children = await listDriveFolderChildren(accessToken, folderId, true);
    for (const child of children) {
      const rel = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.mimeType === DRIVE_FOLDER_MIME) {
        await collectFolder(child.id, rel);
      } else if (child.kind === 'image') {
        const downloaded = await downloadDriveBinaryFile(accessToken, child.id);
        dataUrlMap[rel] = bytesToDataUrl(downloaded.bytes, child.mimeType || downloaded.mimeType);
      }
    }
  };

  await collectFolder(projectFolderId, '');
  return rehydrateExternalizedProject(parsed.project, dataUrlMap);
}

// --- Google Picker API (client-side JS widget, NO developer key per Google Picker guidelines) ---

declare global {
  interface Window {
    gapi?: {
      load: (name: string, callback: () => void) => void;
    };
    google?: {
      picker?: {
        Action: { PICKED: string; CANCEL: string };
        ViewId: { DOCS: string; FOLDERS: string };
        Feature: { MULTISELECT_ENABLED: string };
        DocsView: new (viewId?: string) => {
          setIncludeFolders: (v: boolean) => unknown;
          setSelectFolderEnabled: (v: boolean) => unknown;
          setMimeTypes: (m: string) => unknown;
          setParent: (id: string) => unknown;
        };
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setAppId: (appId: string) => unknown;
          setOrigin: (origin: string) => unknown;
          setCallback: (cb: (data: { action: string; docs?: Array<{ id: string; name: string; mimeType: string }> }) => void) => unknown;
          setTitle: (title: string) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
      };
    };
  }
}

let pickerScriptPromise: Promise<void> | null = null;

/**
 * Resolves the Google Cloud Project Number (`appId`) required by Google Picker's `setAppId()`
 * so `drive.file` grants read/write access to user-selected Drive folders and files.
 */
export function resolveGooglePickerAppId(
  envOverride?: string,
  fallbackMessagingSenderId?: string
): string {
  const direct = envOverride?.trim();
  if (direct) return direct;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const fromEnv =
    env.VITE_GOOGLE_PICKER_APP_ID?.trim() ||
    env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();
  if (fromEnv) return fromEnv;
  const fallback =
    fallbackMessagingSenderId?.trim() ||
    (defaultFirebaseConfig as { messagingSenderId?: string }).messagingSenderId?.trim() ||
    '';
  return fallback;
}

export function resolvePickerOrigin(): string {
  if (typeof window === 'undefined') return '';
  const ancestors = window.location.ancestorOrigins;
  if (ancestors && ancestors.length > 0) {
    return ancestors[ancestors.length - 1];
  }
  return window.location.origin;
}

export function loadGooglePickerApi(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker is only available in a browser.'));
  }
  if (window.google?.picker) {
    return Promise.resolve();
  }
  if (pickerScriptPromise) {
    return pickerScriptPromise;
  }

  pickerScriptPromise = new Promise<void>((resolve, reject) => {
    const fail = (err: Error) => {
      pickerScriptPromise = null;
      reject(err);
    };

    const onScriptLoaded = () => {
      if (!window.gapi?.load) {
        fail(new Error('Google API loader (gapi) did not initialize.'));
        return;
      }
      window.gapi.load('picker', () => {
        if (window.google?.picker) {
          resolve();
        } else {
          fail(new Error('Google Picker library failed to load.'));
        }
      });
    };

    const existing = document.querySelector<HTMLScriptElement>('script[src="https://apis.google.com/js/api.js"]');
    if (existing) {
      if (window.gapi) {
        onScriptLoaded();
      } else {
        existing.addEventListener('load', onScriptLoaded, { once: true });
        existing.addEventListener('error', () => fail(new Error('Failed to load Google Picker script.')), {
          once: true,
        });
      }
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = onScriptLoaded;
    script.onerror = () => {
      fail(new Error('Failed to load Google Picker script (https://apis.google.com/js/api.js).'));
    };
    document.head.appendChild(script);
  });

  return pickerScriptPromise;
}

export async function openGoogleDrivePicker(
  accessToken: string,
  options: { mode: 'folder' | 'file'; title?: string }
): Promise<PickedDriveItem | null> {
  await loadGooglePickerApi();
  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker API is unavailable.');
  }

  return new Promise<PickedDriveItem | null>((resolve) => {
    const view =
      options.mode === 'folder'
        ? new pickerApi.DocsView(pickerApi.ViewId.FOLDERS)
        : new pickerApi.DocsView(pickerApi.ViewId.DOCS);

    view.setIncludeFolders(true);
    view.setSelectFolderEnabled(true);
    if (options.mode === 'folder') {
      view.setMimeTypes(DRIVE_FOLDER_MIME);
    }

    const builder = new pickerApi.PickerBuilder();
    builder.addView(view);
    builder.setOAuthToken(accessToken);
    const appId = resolveGooglePickerAppId();
    if (appId) {
      builder.setAppId(appId);
    }
    builder.setOrigin(resolvePickerOrigin());
    if (options.title) {
      builder.setTitle(options.title);
    }
    builder.setCallback((data) => {
      if (data.action === pickerApi.Action.PICKED && data.docs && data.docs.length > 0) {
        const picked = data.docs[0];
        resolve({
          id: picked.id,
          name: picked.name,
          mimeType: picked.mimeType,
        });
      } else if (data.action === pickerApi.Action.CANCEL) {
        resolve(null);
      }
    });

    const picker = builder.build();
    picker.setVisible(true);
  });
}
