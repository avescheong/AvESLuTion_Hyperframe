import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const releaseRoot = path.join(rootDir, 'release');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version || '1.0.0';
const packageSlug = `aveslution-hyperframe-v${version}`;
const stageDir = path.join(releaseRoot, packageSlug);
const zipPath = path.join(releaseRoot, `${packageSlug}-web.zip`);

if (!fs.existsSync(distDir)) {
  console.error('Error: dist/ directory not found. Run "npm run build" first.');
  process.exit(1);
}

// Pure-JS PKZIP (STORE, UTF-8, IEEE CRC-32) so release packaging needs zero system binaries
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  const prepared = entries.map((e) => ({
    nameBuf: Buffer.from(e.zipPath.replace(/\\/g, '/'), 'utf8'),
    dataBuf: e.data,
    crc: crc32(e.data),
  }));

  let localSize = 0;
  let centralSize = 0;
  for (const item of prepared) {
    localSize += 30 + item.nameBuf.length + item.dataBuf.length;
    centralSize += 46 + item.nameBuf.length;
  }

  const out = Buffer.alloc(localSize + centralSize + 22);
  const offsets = [];
  let offset = 0;

  for (const item of prepared) {
    offsets.push(offset);
    out.writeUInt32LE(0x04034b50, offset);
    out.writeUInt16LE(20, offset + 4);
    out.writeUInt16LE(0x0800, offset + 6);
    out.writeUInt16LE(0, offset + 8);
    out.writeUInt16LE(dosTime, offset + 10);
    out.writeUInt16LE(dosDate, offset + 12);
    out.writeUInt32LE(item.crc, offset + 14);
    out.writeUInt32LE(item.dataBuf.length, offset + 18);
    out.writeUInt32LE(item.dataBuf.length, offset + 22);
    out.writeUInt16LE(item.nameBuf.length, offset + 26);
    out.writeUInt16LE(0, offset + 28);
    offset += 30;
    item.nameBuf.copy(out, offset);
    offset += item.nameBuf.length;
    item.dataBuf.copy(out, offset);
    offset += item.dataBuf.length;
  }

  const centralStart = offset;
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    out.writeUInt32LE(0x02014b50, offset);
    out.writeUInt16LE(20, offset + 4);
    out.writeUInt16LE(20, offset + 6);
    out.writeUInt16LE(0x0800, offset + 8);
    out.writeUInt16LE(0, offset + 10);
    out.writeUInt16LE(dosTime, offset + 12);
    out.writeUInt16LE(dosDate, offset + 14);
    out.writeUInt32LE(item.crc, offset + 16);
    out.writeUInt32LE(item.dataBuf.length, offset + 20);
    out.writeUInt32LE(item.dataBuf.length, offset + 24);
    out.writeUInt16LE(item.nameBuf.length, offset + 28);
    out.writeUInt16LE(0, offset + 30);
    out.writeUInt16LE(0, offset + 32);
    out.writeUInt16LE(0, offset + 34);
    out.writeUInt16LE(0, offset + 36);
    out.writeUInt32LE(0x20, offset + 38); // MS-DOS FILE_ATTRIBUTE_ARCHIVE for Windows Explorer
    out.writeUInt32LE(offsets[i], offset + 42);
    offset += 46;
    item.nameBuf.copy(out, offset);
    offset += item.nameBuf.length;
  }

  out.writeUInt32LE(0x06054b50, offset);
  out.writeUInt16LE(0, offset + 4);
  out.writeUInt16LE(0, offset + 6);
  out.writeUInt16LE(prepared.length, offset + 8);
  out.writeUInt16LE(prepared.length, offset + 10);
  out.writeUInt32LE(centralSize, offset + 12);
  out.writeUInt32LE(centralStart, offset + 16);
  out.writeUInt16LE(0, offset + 20);
  return out;
}

function collectFiles(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, baseDir));
    } else if (entry.isFile()) {
      results.push({
        fullPath: full,
        relPath: path.relative(baseDir, full).replace(/\\/g, '/'),
      });
    }
  }
  return results;
}

// Clean previous stage dir and create fresh release layout
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.cpSync(distDir, path.join(stageDir, 'web'), { recursive: true });

for (const docFile of ['README.md', 'CHANGELOG.md', 'LICENSE']) {
  const src = path.join(rootDir, docFile);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(stageDir, docFile));
  }
}

const stagedFiles = collectFiles(stageDir);
const checksumEntries = stagedFiles.map((f) => {
  const buf = fs.readFileSync(f.fullPath);
  return {
    path: f.relPath,
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  };
});

const manifest = {
  product: 'AvESLuTion Hyperframe',
  packageName: pkg.name,
  version,
  builtAt: new Date().toISOString(),
  entryPoint: 'web/index.html',
  fileCount: checksumEntries.length,
  totalBytes: checksumEntries.reduce((sum, item) => sum + item.bytes, 0),
  files: checksumEntries,
};

const manifestPath = path.join(stageDir, 'release-manifest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

const allFinalFiles = collectFiles(stageDir);
const zipEntries = allFinalFiles.map((f) => ({
  zipPath: `${packageSlug}/${f.relPath}`,
  data: fs.readFileSync(f.fullPath),
}));

const zipBuffer = buildZip(zipEntries);
fs.writeFileSync(zipPath, zipBuffer);

const kb = (zipBuffer.length / 1024).toFixed(1);
console.log(`Release package built successfully:`);
console.log(`  Folder:  release/${packageSlug}/`);
console.log(`  Archive: release/${packageSlug}-web.zip (${kb} KB, ${zipEntries.length} files)`);
