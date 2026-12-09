import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { resolveAppRoot, resolveServerPaths } from '../server/appPaths';
import {
  HANDOVER_FILE_NAME,
  buildArchivedFileName,
  buildHandoverMarkdown,
  clearServerDriveTokenCaches,
  formatUtcArchiveTimestamp,
  isNativeGoogleWorkspaceMime,
  isOAuthRefreshConfigured,
  publishBuildArtifactsToDrive,
  pullDriveWorkspaceToCache,
  resolveServerDriveAccessToken,
} from '../server/driveBridge';
import { DRIVE_FOLDER_MIME } from './googleDriveSync';

const originalFetch = globalThis.fetch;
const originalEnv = {
  GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID,
  GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  GOOGLE_OAUTH_REFRESH_TOKEN: process.env.GOOGLE_OAUTH_REFRESH_TOKEN,
  GOOGLE_SERVICE_ACCOUNT_JSON: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
  GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS,
};

function restoreEnv(): void {
  for (const [k, v] of Object.entries(originalEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  restoreEnv();
  clearServerDriveTokenCaches();
});

describe('Server App Root & Drive Bridge Hardening (P0/P1/P2)', () => {
  it('resolves APP_ROOT correctly for source execution, compiled dist/server.mjs, and APP_ROOT override', () => {
    assert.equal(resolveAppRoot('/app'), path.resolve('/app'));
    assert.equal(resolveAppRoot('/app/dist'), path.resolve('/app'));
    assert.equal(resolveAppRoot('/app/dist', '/srv/custom-hyperframe'), path.resolve('/srv/custom-hyperframe'));

    const fromDist = resolveServerPaths('/app/dist');
    assert.equal(fromDist.appRoot, path.resolve('/app'));
    assert.equal(fromDist.distDir, path.resolve('/app/dist'));
    assert.equal(fromDist.publicDir, path.resolve('/app/public'));
    assert.equal(fromDist.closedLoopDir, path.resolve('/app/.closed-loop-dist'));
    assert.equal(fromDist.closedLoopCacheDir, path.resolve('/app/.closed-loop-cache'));
  });

  it('supports personal-Gmail OAuth2 Refresh Token auth with in-memory caching', async () => {
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_REFRESH_TOKEN;
    assert.equal(isOAuthRefreshConfigured(), false);

    // Bearer token always takes top priority
    const bearerResult = await resolveServerDriveAccessToken('caller-bearer-xyz');
    assert.deepEqual(bearerResult, { accessToken: 'caller-bearer-xyz', authMode: 'bearer' });

    process.env.GOOGLE_OAUTH_CLIENT_ID = 'client-id-123';
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'client-secret-456';
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN = 'refresh-token-789';
    assert.equal(isOAuthRefreshConfigured(), true);

    let fetchCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCount++;
      assert.equal(String(input), 'https://oauth2.googleapis.com/token');
      assert.equal(init?.method, 'POST');
      const bodyStr = String(init?.body ?? '');
      assert.ok(bodyStr.includes('grant_type=refresh_token'));
      assert.ok(bodyStr.includes('client_id=client-id-123'));
      assert.ok(bodyStr.includes('client_secret=client-secret-456'));
      assert.ok(bodyStr.includes('refresh_token=refresh-token-789'));
      return new Response(JSON.stringify({ access_token: 'fresh-oauth-token', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const first = await resolveServerDriveAccessToken();
    assert.deepEqual(first, { accessToken: 'fresh-oauth-token', authMode: 'oauth-refresh' });
    assert.equal(fetchCount, 1);

    // Second call must hit the in-memory cache without another HTTP request
    const second = await resolveServerDriveAccessToken();
    assert.deepEqual(second, { accessToken: 'fresh-oauth-token', authMode: 'oauth-refresh' });
    assert.equal(fetchCount, 1);
  });

  it('paginates Drive children, skips native Workspace docs, and restricts multi-act pull to 02_Projects/ + root manifests', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-drive-pull-'));
    const downloadedIds: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('alt=media')) {
        const idMatch = /\/files\/([^/?]+)/.exec(url);
        const fileId = idMatch ? idMatch[1] : 'unknown';
        downloadedIds.push(fileId);
        return new Response(JSON.stringify({ ok: true, id: fileId }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const parsedUrl = new URL(url);
      const q = parsedUrl.searchParams.get('q') || '';
      const pageToken = parsedUrl.searchParams.get('pageToken') || '';

      // Root listing (2 pages via nextPageToken)
      if (q.includes("'rootFolder12345' in parents")) {
        if (pageToken !== 'page2') {
          return new Response(
            JSON.stringify({
              nextPageToken: 'page2',
              files: [
                { id: 'dir_src', name: 'src', mimeType: DRIVE_FOLDER_MIME },
                { id: 'dir_public', name: 'public', mimeType: DRIVE_FOLDER_MIME },
                { id: 'dir_release', name: 'release', mimeType: DRIVE_FOLDER_MIME },
                { id: 'dir_dist', name: '.closed-loop-dist', mimeType: DRIVE_FOLDER_MIME },
                { id: 'doc_brief', name: 'Brief', mimeType: 'application/vnd.google-apps.document' },
                { id: 'file_comp', name: 'composition.hfcomp.json', mimeType: 'application/json' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            files: [
              { id: 'dir_projects', name: '02_Projects', mimeType: DRIVE_FOLDER_MIME },
              { id: 'file_vault', name: 'vault-manifest.json', mimeType: 'application/json' },
              { id: 'file_random', name: 'notes.txt', mimeType: 'text/plain' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Inside 02_Projects/
      if (q.includes("'dir_projects' in parents")) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'dir_act1', name: 'coastal-dawn', mimeType: DRIVE_FOLDER_MIME },
              { id: 'gdoc_inside', name: 'ShotList', mimeType: 'application/vnd.google-apps.spreadsheet' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Inside 02_Projects/coastal-dawn/
      if (q.includes("'dir_act1' in parents")) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'file_proj1', name: 'project.hfproj.json', mimeType: 'application/json' },
              { id: 'gslides_ref', name: 'Deck', mimeType: 'application/vnd.google-apps.presentation' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      throw new Error(`Unexpected Drive fetch URL in test: ${url}`);
    }) as typeof fetch;

    try {
      const pulled = await pullDriveWorkspaceToCache({
        accessToken: 'test-token',
        rootFolderId: 'rootFolder12345',
        cacheRootDir: tmpBase,
      });

      assert.deepEqual(pulled.downloadedFiles.sort(), [
        '02_Projects/coastal-dawn/project.hfproj.json',
        'composition.hfcomp.json',
        'vault-manifest.json',
      ]);
      assert.deepEqual(downloadedIds.sort(), ['file_comp', 'file_proj1', 'file_vault']);
      assert.ok(pulled.detectedManifestPath?.endsWith('composition.hfcomp.json'));
      assert.equal(isNativeGoogleWorkspaceMime('application/vnd.google-apps.document'), true);
      assert.equal(isNativeGoogleWorkspaceMime(DRIVE_FOLDER_MIME), false);
      assert.equal(isNativeGoogleWorkspaceMime('image/webp'), false);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('timestamps archived files and auto-updates HANDOVER_CURRENT.md on Drive publish', async () => {
    const fixedDate = new Date('2026-12-09T14:05:09Z');
    assert.equal(formatUtcArchiveTimestamp(fixedDate), '20261209-140509');
    assert.equal(
      buildArchivedFileName('Coastal Dawn!', 'coastal-dawn-netlify.zip', fixedDate),
      'coastal-dawn_20261209-140509_coastal-dawn-netlify.zip'
    );

    const previewMd = buildHandoverMarkdown({
      slug: 'coastal-dawn',
      publishedFolderId: 'pubSlugFolder99',
      archivedCount: 1,
      uploaded: [
        {
          id: 'zipFileId1',
          name: 'coastal-dawn-netlify.zip',
          sizeBytes: 204800,
          webViewLink: 'https://drive.google.com/file/d/zipFileId1/view',
        },
      ],
      handover: {
        buildHash: 'abc123def456',
        builtAt: '2026-12-09T14:05:09.000Z',
        mode: 'single',
        passed: true,
        qaSummary: 'Act 1: 7 pass / 0 fail',
        liveUrl: '/closed-loop-live/',
      },
    });
    assert.ok(previewMd.includes('abc123def456'));
    assert.ok(previewMd.includes('2026-12-09T14:05:09.000Z'));
    assert.ok(previewMd.includes('Act 1: 7 pass / 0 fail'));
    assert.ok(previewMd.includes('https://drive.google.com/file/d/zipFileId1/view'));

    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-drive-pub-'));
    const zipPath = path.join(tmpBase, 'coastal-dawn-netlify.zip');
    fs.writeFileSync(zipPath, Buffer.from('PK\x03\x04dummy-zip'));

    let archivedPatchName = '';
    let handoverUploadedText = '';
    let handoverInitMethod = '';

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method || 'GET';

      // Subfolder / file lookups
      if (method === 'GET' && url.includes('/drive/v3/files?q=')) {
        const decoded = decodeURIComponent(url);
        if (decoded.includes("name='03_Published_Builds'")) {
          return new Response(
            JSON.stringify({ files: [{ id: 'pub_root', name: '03_Published_Builds', mimeType: DRIVE_FOLDER_MIME }] }),
            { status: 200 }
          );
        }
        if (decoded.includes("name='coastal-dawn'")) {
          return new Response(
            JSON.stringify({ files: [{ id: 'pub_slug', name: 'coastal-dawn', mimeType: DRIVE_FOLDER_MIME }] }),
            { status: 200 }
          );
        }
        if (decoded.includes("name='99_Archive_Superseded'")) {
          return new Response(
            JSON.stringify({ files: [{ id: 'arch_root', name: '99_Archive_Superseded', mimeType: DRIVE_FOLDER_MIME }] }),
            { status: 200 }
          );
        }
        if (decoded.includes("name='coastal-dawn-netlify.zip'")) {
          return new Response(
            JSON.stringify({ files: [{ id: 'old_zip_01', name: 'coastal-dawn-netlify.zip', mimeType: 'application/zip' }] }),
            { status: 200 }
          );
        }
        if (decoded.includes(`name='${HANDOVER_FILE_NAME}'`)) {
          return new Response(
            JSON.stringify({ files: [{ id: 'existing_handover_01', name: HANDOVER_FILE_NAME, mimeType: 'text/markdown' }] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }

      // Archive PATCH rename + move
      if (method === 'PATCH' && url.includes('/drive/v3/files/old_zip_01')) {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { name?: string };
        archivedPatchName = parsed.name || '';
        return new Response(JSON.stringify({ id: 'old_zip_01', name: archivedPatchName }), {
          status: 200,
        });
      }

      // Resumable upload session init
      if (url.includes('uploadType=resumable')) {
        const meta = JSON.parse(String(init?.body ?? '{}')) as { name?: string };
        if (meta.name === HANDOVER_FILE_NAME) {
          handoverInitMethod = method;
          return new Response(null, {
            status: 200,
            headers: {
              Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=handover_session',
            },
          });
        }
        return new Response(null, {
          status: 200,
          headers: {
            Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=zip_session',
          },
        });
      }

      // Resumable PUT upload body
      if (method === 'PUT' && url.includes('upload_id=zip_session')) {
        return new Response(
          JSON.stringify({
            id: 'new_zip_02',
            name: 'coastal-dawn-netlify.zip',
            size: '13',
            webViewLink: 'https://drive.google.com/file/d/new_zip_02/view',
          }),
          { status: 200 }
        );
      }

      if (method === 'PUT' && url.includes('upload_id=handover_session')) {
        handoverUploadedText = Buffer.from(init?.body as Uint8Array).toString('utf8');
        return new Response(
          JSON.stringify({
            id: 'existing_handover_01',
            name: HANDOVER_FILE_NAME,
            size: String(handoverUploadedText.length),
            webViewLink: 'https://drive.google.com/file/d/existing_handover_01/view',
          }),
          { status: 200 }
        );
      }

      throw new Error(`Unexpected publish fetch: ${method} ${url}`);
    }) as typeof fetch;

    try {
      const published = await publishBuildArtifactsToDrive({
        accessToken: 'test-token',
        rootFolderId: 'rootFolder12345',
        slug: 'coastal-dawn',
        artifactPaths: [zipPath],
        handover: {
          buildHash: 'deadbeef12345678',
          builtAt: '2026-12-09T14:05:09.000Z',
          mode: 'single',
          passed: true,
          qaSummary: 'Single-Act QA 7/7 PASS',
          liveUrl: '/closed-loop-live/',
        },
      });

      assert.equal(published.archivedCount, 1);
      assert.match(
        archivedPatchName,
        /^coastal-dawn_\d{8}-\d{6}_coastal-dawn-netlify\.zip$/
      );
      assert.equal(handoverInitMethod, 'PATCH');
      assert.equal(published.handoverFile?.name, HANDOVER_FILE_NAME);
      assert.ok(handoverUploadedText.includes('deadbeef12345678'));
      assert.ok(handoverUploadedText.includes('Single-Act QA 7/7 PASS'));
      assert.ok(handoverUploadedText.includes('https://drive.google.com/file/d/new_zip_02/view'));
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
