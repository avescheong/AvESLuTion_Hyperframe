import { sanitizeSlug } from './hyperframeMath';

export const DRIVE_STUDIO_FOLDER_NAME = 'AvEsLuTion_HyperFrame';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export type DriveStudioFileKind = 'project' | 'vault-manifest' | 'studio-manifest' | 'other';

export interface DriveStudioFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  sizeBytes: number;
  kind: DriveStudioFileKind;
  webViewLink?: string;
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

export function buildDriveProjectFileName(titleOrSlug: string): string {
  const trimmed = titleOrSlug.trim();
  const slug = trimmed ? sanitizeSlug(trimmed) : 'hyperframe-project';
  return `${slug || 'hyperframe-project'}.hfproj.json`;
}

export function classifyDriveFile(fileName: string): DriveStudioFileKind {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.hfproj.json')) return 'project';
  if (lower === 'vault-manifest.json') return 'vault-manifest';
  if (lower === 'studio-manifest.json') return 'studio-manifest';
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

export async function ensureStudioFolder(accessToken: string): Promise<string> {
  const escaped = escapeDriveQueryValue(DRIVE_STUDIO_FOLDER_NAME);
  const query = `name='${escaped}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const listUrl = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=5&spaces=drive`;

  const listResp = await driveFetch(listUrl, accessToken);
  const listData = (await listResp.json()) as { files?: Array<{ id: string; name: string }> };
  const existing = listData.files?.[0];
  if (existing?.id) {
    return existing.id;
  }

  const createResp = await driveFetch(`${DRIVE_FILES_API}?fields=id,name`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: DRIVE_STUDIO_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  const created = (await createResp.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Failed to create AvEsLuTion_HyperFrame folder in Google Drive.');
  }
  return created.id;
}

export async function listDriveStudioFiles(
  accessToken: string,
  folderId?: string
): Promise<{ folderId: string; files: DriveStudioFile[] }> {
  const targetFolderId = folderId || (await ensureStudioFolder(accessToken));
  const escapedFolder = escapeDriveQueryValue(targetFolderId);
  const query = `'${escapedFolder}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`;
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`;

  const resp = await driveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
    }>;
  };

  const files: DriveStudioFile[] = (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType || 'application/json',
    modifiedTime: f.modifiedTime || '',
    sizeBytes: Number(f.size || 0),
    kind: classifyDriveFile(f.name),
    webViewLink: f.webViewLink,
  }));

  return { folderId: targetFolderId, files };
}

export async function findExistingDriveFile(
  accessToken: string,
  folderId: string,
  fileName: string
): Promise<DriveStudioFile | null> {
  const escapedFolder = escapeDriveQueryValue(folderId);
  const escapedName = escapeDriveQueryValue(fileName);
  const query = `'${escapedFolder}' in parents and name='${escapedName}' and trashed=false`;
  const url = `${DRIVE_FILES_API}?q=${encodeURIComponent(query)}&pageSize=1&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`;

  const resp = await driveFetch(url, accessToken);
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType?: string;
      modifiedTime?: string;
      size?: string;
      webViewLink?: string;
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
    kind: classifyDriveFile(match.name),
    webViewLink: match.webViewLink,
  };
}

export async function saveJsonToDrive(
  accessToken: string,
  folderId: string,
  fileName: string,
  jsonContent: string,
  existingFileId?: string
): Promise<DriveStudioFile> {
  const metadata: Record<string, unknown> = existingFileId
    ? { name: fileName, mimeType: 'application/json' }
    : { name: fileName, mimeType: 'application/json', parents: [folderId] };

  const { body, contentTypeHeader } = buildMultipartUploadBody(metadata, jsonContent);
  const endpoint = existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`;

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
  };

  return {
    id: saved.id,
    name: saved.name,
    mimeType: saved.mimeType || 'application/json',
    modifiedTime: saved.modifiedTime || new Date().toISOString(),
    sizeBytes: Number(saved.size || new Blob([jsonContent]).size),
    kind: classifyDriveFile(saved.name),
    webViewLink: saved.webViewLink,
  };
}

export async function downloadDriveJsonFile(
  accessToken: string,
  fileId: string
): Promise<string> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`;
  const resp = await driveFetch(url, accessToken);
  return resp.text();
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const url = `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`;
  await driveFetch(url, accessToken, { method: 'DELETE' });
}
