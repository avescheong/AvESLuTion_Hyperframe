import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DRIVE_STUDIO_FOLDER_NAME,
  buildDriveProjectFileName,
  buildMultipartUploadBody,
  classifyDriveFile,
  escapeDriveQueryValue,
} from './googleDriveSync';

describe('Option B: Google Drive Sync Helpers', () => {
  it('escapes quotes and backslashes cleanly for Drive v3 query strings', () => {
    assert.equal(escapeDriveQueryValue("O'Brien\\Studio"), "O\\'Brien\\\\Studio");
    assert.equal(escapeDriveQueryValue(DRIVE_STUDIO_FOLDER_NAME), 'AvEsLuTion_HyperFrame');
  });

  it('builds sanitized .hfproj.json filenames and classifies synced Drive files accurately', () => {
    assert.equal(
      buildDriveProjectFileName('Celestial Sunken Observatory!'),
      'celestial-sunken-observatory.hfproj.json'
    );
    assert.equal(buildDriveProjectFileName('   '), 'hyperframe-project.hfproj.json');

    assert.equal(classifyDriveFile('my-scene.hfproj.json'), 'project');
    assert.equal(classifyDriveFile('vault-manifest.json'), 'vault-manifest');
    assert.equal(classifyDriveFile('studio-manifest.json'), 'studio-manifest');
    assert.equal(classifyDriveFile('readme.txt'), 'other');
  });

  it('constructs valid RFC-compliant multipart/related upload bodies for Drive v3', () => {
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
  });
});
