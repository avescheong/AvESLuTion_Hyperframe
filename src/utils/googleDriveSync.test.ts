import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createShowcaseMasterpieceProject } from './livingCatalog';
import {
  DRIVE_STUDIO_FOLDER_NAME,
  DRIVE_SUBFOLDERS,
  buildArchiveMoveUrl,
  buildDriveProjectFileName,
  buildMultipartUploadBody,
  buildResumableSessionRequest,
  classifyDriveFile,
  escapeDriveQueryValue,
  externalizeProjectAssets,
  extractDriveFolderId,
  isTrustedGoogleUploadUrl,
  rehydrateExternalizedProject,
  resolveGooglePickerAppId,
} from './googleDriveSync';
import { resolveDriveScopes } from './googleDriveAuth';

describe('Option B & Phase 2: Google Drive Sync, Picker, Resumable & Archive Helpers', () => {
  it('escapes quotes and backslashes cleanly for Drive v3 query strings', () => {
    assert.equal(escapeDriveQueryValue("O'Brien\\Studio"), "O\\'Brien\\\\Studio");
    assert.equal(escapeDriveQueryValue(DRIVE_STUDIO_FOLDER_NAME), 'AvEsLuTion_HyperFrame');
  });

  it('extracts pinned Google Drive folder IDs from raw IDs and full Drive URLs', () => {
    assert.equal(
      extractDriveFolderId('1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_'),
      '1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_'
    );
    assert.equal(
      extractDriveFolderId('https://drive.google.com/drive/folders/1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_?usp=sharing'),
      '1PZZQO3gZiZXd4MFNawkkJQYhS5cKncA_'
    );
    assert.equal(extractDriveFolderId('short'), null);
    assert.equal(extractDriveFolderId('   '), null);
  });

  it('builds sanitized .hfproj.json filenames and classifies synced Drive files accurately', () => {
    assert.equal(
      buildDriveProjectFileName('Celestial Sunken Observatory!'),
      'celestial-sunken-observatory.hfproj.json'
    );
    assert.equal(buildDriveProjectFileName('   '), 'hyperframe-project.hfproj.json');

    assert.equal(classifyDriveFile('my-scene.hfproj.json'), 'project');
    assert.equal(classifyDriveFile('composition.hfcomp.json'), 'composition');
    assert.equal(classifyDriveFile('vault-manifest.json'), 'vault-manifest');
    assert.equal(classifyDriveFile('studio-manifest.json'), 'studio-manifest');
    assert.equal(classifyDriveFile('site-netlify.zip'), 'archive-zip');
    assert.equal(classifyDriveFile('kf1.webp'), 'image');
    assert.equal(classifyDriveFile('readme.txt'), 'other');
  });

  it('constructs valid RFC-compliant multipart/related and resumable upload requests', () => {
    const { body, contentTypeHeader } = buildMultipartUploadBody(
      { name: 'vault-manifest.json', mimeType: 'application/json', parents: ['folder-123'] },
      '{"schemaVersion":"4.1-closed-loop"}',
      'application/json; charset=UTF-8',
      'test_boundary_99'
    );

    assert.equal(contentTypeHeader, 'multipart/related; boundary=test_boundary_99');
    assert.ok(body.includes('--test_boundary_99\r\nContent-Type: application/json; charset=UTF-8'));
    assert.ok(body.includes('"parents":["folder-123"]'));
    assert.ok(body.includes('{"schemaVersion":"4.1-closed-loop"}'));
    assert.ok(body.endsWith('--test_boundary_99--'));

    const resumable = buildResumableSessionRequest({
      metadata: { name: 'site-netlify.zip', parents: ['folder-pub'] },
      mimeType: 'application/zip',
      byteLength: 8_500_000,
    });
    assert.equal(resumable.method, 'POST');
    assert.ok(resumable.url.includes('uploadType=resumable'));
    assert.ok(resumable.url.includes('supportsAllDrives=true'));
    assert.equal(resumable.headers['X-Upload-Content-Type'], 'application/zip');
    assert.equal(resumable.headers['X-Upload-Content-Length'], '8500000');

    const resumablePatch = buildResumableSessionRequest({
      metadata: { name: 'site-netlify.zip' },
      mimeType: 'application/zip',
      byteLength: 8_500_000,
      existingFileId: 'file_999',
    });
    assert.equal(resumablePatch.method, 'PATCH');
    assert.ok(resumablePatch.url.includes('/file_999?uploadType=resumable&supportsAllDrives=true'));
  });

  it('validates Google resumable upload session URLs against trusted googleapis.com origins', () => {
    assert.equal(
      isTrustedGoogleUploadUrl('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=abc'),
      true
    );
    assert.equal(
      isTrustedGoogleUploadUrl('https://content.googleapis.com/upload/drive/v3/files?upload_id=xyz'),
      true
    );
    assert.equal(isTrustedGoogleUploadUrl('http://www.googleapis.com/upload/drive/v3/files'), false);
    assert.equal(isTrustedGoogleUploadUrl('https://evil.example.com/upload'), false);
    assert.equal(isTrustedGoogleUploadUrl('https://www.googleapis.com.evil.example/upload'), false);
    assert.equal(isTrustedGoogleUploadUrl('not-a-url'), false);
  });

  it('builds Archive-Never-Delete PATCH URLs targeting 99_Archive_Superseded', () => {
    assert.equal(DRIVE_SUBFOLDERS.archive, '99_Archive_Superseded');
    const url = buildArchiveMoveUrl('file_abc', 'archive_dir_99', 'old_parent_01');
    assert.ok(url.includes('/files/file_abc?'));
    assert.ok(url.includes('addParents=archive_dir_99'));
    assert.ok(url.includes('supportsAllDrives=true'));
    assert.ok(url.includes('removeParents=old_parent_01'));
  });

  it('externalizes inline base64 data URLs into binary assets and rehydrates them losslessly', () => {
    const project = createShowcaseMasterpieceProject();
    const tinyPng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    project.stages[0].imageSrc = tinyPng;
    if (project.aspectSets?.['16:9']?.stages[0]) {
      project.aspectSets['16:9'].stages[0].imageSrc = tinyPng;
    }
    project.mask.maskDataUrl = tinyPng;

    const { lightweightProject, assets } = externalizeProjectAssets(project);
    assert.ok(assets.length >= 2);
    assert.ok(lightweightProject.stages[0].imageSrc?.startsWith('./16x9/kf1_'));
    assert.equal(lightweightProject.mask.maskDataUrl, './motion_mask.png');

    const map: Record<string, string> = {};
    for (const a of assets) {
      map[a.relPath] = tinyPng;
    }
    const restored = rehydrateExternalizedProject(lightweightProject, map);
    assert.equal(restored.stages[0].imageSrc, tinyPng);
    assert.equal(restored.mask.maskDataUrl, tinyPng);
  });

  it('resolves Google Picker appId with Firebase messagingSenderId fallback and keeps default OAuth scopes CASA-safe', () => {
    assert.equal(resolveGooglePickerAppId('998877665544'), '998877665544');
    assert.equal(resolveGooglePickerAppId('', '721408858039'), '721408858039');
    assert.equal(resolveGooglePickerAppId(), '721408858039');

    const defaultScopes = resolveDriveScopes({});
    assert.deepEqual(defaultScopes, ['https://www.googleapis.com/auth/drive.file']);
    assert.equal(
      defaultScopes.includes('https://www.googleapis.com/auth/drive.metadata.readonly'),
      false
    );

    const optInScopes = resolveDriveScopes({ VITE_GOOGLE_DRIVE_METADATA_SCOPE: 'true' });
    assert.deepEqual(optInScopes, [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.metadata.readonly',
    ]);
  });
});
