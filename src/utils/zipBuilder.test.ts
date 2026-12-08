import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCrc32, createZipArchive, dataUrlToBytes } from './zipBuilder';

test('computeCrc32 matches standard IEEE 802.3 test vector', () => {
  const bytes = new TextEncoder().encode('123456789');
  assert.equal(computeCrc32(bytes), 0xcbf43926);
});

test('dataUrlToBytes decodes base64 data URLs and resolves file extension', () => {
  const decoded = dataUrlToBytes('data:image/webp;base64,SGVsbG8=');
  assert.ok(decoded);
  assert.equal(decoded.ext, 'webp');
  assert.equal(decoded.mime, 'image/webp');
  assert.equal(new TextDecoder().decode(decoded.bytes), 'Hello');
  assert.equal(dataUrlToBytes('https://example.com/a.webp'), null);
});

test('createZipArchive writes valid PKZIP local headers, central directory, and EOCD', () => {
  const zip = createZipArchive([
    { path: 'README.md', data: '# AvESLuTion Hyperframe\n' },
    { path: 'frames/frame-0001.webp', data: new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]) },
  ]);

  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // Local file header signature at byte 0
  assert.equal(view.getUint32(0, true), 0x04034b50);
  // EOCD signature at last 22 bytes
  const eocdOffset = zip.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50);
  assert.equal(view.getUint16(eocdOffset + 8, true), 2);
  assert.equal(view.getUint16(eocdOffset + 10, true), 2);

  // Central directory signature at recorded start offset
  const centralStart = view.getUint32(eocdOffset + 16, true);
  assert.equal(view.getUint32(centralStart, true), 0x02014b50);
  // MS-DOS FILE_ATTRIBUTE_ARCHIVE (0x20) for Windows Explorer compatibility
  assert.equal(view.getUint32(centralStart + 38, true), 0x20);
});
