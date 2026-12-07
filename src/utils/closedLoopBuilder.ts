import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LivingQaReport } from '../types/livingHyperframe';
import { runLivingQaGate } from './livingExporter';
import {
  buildMultiActFileMap,
  createDefaultThreeActComposition,
  runMultiActQaCheck,
  type AssetResolver,
  type MultiActCompositionConfig,
  type MultiActQaResult,
} from './multiActExporter';
import { dataUrlToBytes } from './zipBuilder';

export interface ClosedLoopPerActQa {
  actIndex: number;
  title: string;
  slug: string;
  readyToShip: boolean;
  passCount: number;
  failCount: number;
  warnCount: number;
  report: LivingQaReport;
}

export interface ClosedLoopBuildReport {
  schemaVersion: '4.1-closed-loop';
  builtAt: string;
  buildHash: string;
  passed: boolean;
  outputDir: string;
  fileCount: number;
  totalBytes: number;
  deduplicatedSprites: number;
  savedBytes: number;
  multiActQa: MultiActQaResult;
  perActQa: ClosedLoopPerActQa[];
  files: string[];
}

export interface ClosedLoopVmBuildOptions {
  composition?: MultiActCompositionConfig;
  outputDir: string;
  allowedAssetRoots: string[];
  extraManifestProducts?: unknown[];
  allowWarnings?: boolean;
}

function isConfinedPath(candidatePath: string, allowedRoot: string): boolean {
  const normalizedRoot = path.resolve(allowedRoot);
  const resolved = path.resolve(candidatePath);
  return resolved === normalizedRoot || resolved.startsWith(normalizedRoot + path.sep);
}

/**
 * Resolves data: URLs and local asset paths strictly confined within approved workspace directories.
 * Rejects path traversal (../), absolute host filesystem escapes, and arbitrary external HTTP URLs.
 */
export function createConfinedDiskAssetResolver(allowedRoots: string[]): AssetResolver {
  const normalizedRoots = allowedRoots
    .filter((r) => typeof r === 'string' && r.trim().length > 0)
    .map((r) => path.resolve(r));

  if (normalizedRoots.length === 0) {
    throw new Error('At least one allowed asset root directory is required.');
  }

  return async (src: string): Promise<Uint8Array> => {
    if (typeof src !== 'string' || !src.trim()) {
      throw new Error('Empty asset path encountered during closed-loop build.');
    }
    const trimmed = src.trim();

    if (trimmed.startsWith('data:')) {
      const parsed = dataUrlToBytes(trimmed);
      if (!parsed) {
        throw new Error('Invalid base64 data URL encountered during closed-loop build.');
      }
      return parsed.bytes;
    }

    if (/^(https?:|file:|ftp:|javascript:)/i.test(trimmed)) {
      throw new Error(`Disallowed remote or protocol asset URL in VM build: ${trimmed.slice(0, 80)}`);
    }

    // Reject null bytes and explicit parent traversal segments immediately
    if (trimmed.includes('\0')) {
      throw new Error('Invalid null byte in asset path.');
    }
    const rel = trimmed.replace(/^\/+/, '').replace(/^\.\//, '');
    const segments = rel.split(/[\\/]+/);
    if (segments.some((seg) => seg === '..')) {
      throw new Error(`Path traversal rejected in VM asset resolver: ${trimmed}`);
    }

    for (const root of normalizedRoots) {
      const candidate = path.resolve(root, rel);
      if (!isConfinedPath(candidate, root)) {
        continue;
      }
      if (fs.existsSync(candidate)) {
        const stat = fs.statSync(candidate);
        if (stat.isFile()) {
          return new Uint8Array(fs.readFileSync(candidate));
        }
      }
    }

    throw new Error(`Asset not found inside confined roots: ${trimmed}`);
  };
}

function toBuffer(data: string | Uint8Array): Buffer {
  return typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
}

function computeDeterministicBuildHash(
  files: Array<{ path: string; bytes: Buffer }>
): string {
  const hash = crypto.createHash('sha256');
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const item of sorted) {
    hash.update(item.path);
    hash.update('\0');
    hash.update(item.bytes);
    hash.update('\0');
  }
  return hash.digest('hex');
}

function sanitizeOutputRelativePath(relPath: string): string {
  const cleaned = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.split('/').some((s) => s === '..')) {
    throw new Error(`Unsafe relative output file path: ${relPath}`);
  }
  return cleaned;
}

/**
 * Headless Closed-Loop Agent VM Site Builder:
 * 1. Runs per-act Living QA + 8-gate Multi-Act QA
 * 2. Builds modular file tree via shared buildMultiActFileMap()
 * 3. Computes SHA-256 build fingerprint and embeds data/qa-report.json
 * 4. Writes atomically into sibling staging directory and swaps on QA pass (rollback-safe)
 */
export async function runClosedLoopVmBuild(
  options: ClosedLoopVmBuildOptions
): Promise<ClosedLoopBuildReport> {
  const composition = options.composition ?? createDefaultThreeActComposition();
  const resolvedOutDir = path.resolve(options.outputDir);
  const resolver = createConfinedDiskAssetResolver(options.allowedAssetRoots);

  const multiActQa = runMultiActQaCheck(composition);
  const perActQa: ClosedLoopPerActQa[] = composition.acts.map((slot, idx) => {
    const report = runLivingQaGate(slot.project);
    const passCount = report.checks.filter((c) => c.status === 'pass').length;
    const failCount = report.checks.filter((c) => c.status === 'fail').length;
    const warnCount = report.checks.filter((c) => c.status === 'warn').length;
    return {
      actIndex: idx + 1,
      title: slot.project.title,
      slug: slot.project.slug,
      readyToShip: report.readyToShip,
      passCount,
      failCount,
      warnCount,
      report,
    };
  });

  const allPerActOk = perActQa.every((a) => a.readyToShip && a.failCount === 0);
  const passed = multiActQa.allPassed && allPerActOk;

  const built = await buildMultiActFileMap(composition, {
    resolveAsset: resolver,
    extraManifestProducts: options.extraManifestProducts,
  });

  const materialized: Array<{ path: string; bytes: Buffer }> = built.entries.map((entry) => ({
    path: sanitizeOutputRelativePath(entry.path),
    bytes: toBuffer(entry.data),
  }));

  const buildHash = computeDeterministicBuildHash(materialized);
  const builtAt = new Date().toISOString();

  const tempTotalBytes = materialized.reduce((sum, item) => sum + item.bytes.byteLength, 0);
  const reportPayload: ClosedLoopBuildReport = {
    schemaVersion: '4.1-closed-loop',
    builtAt,
    buildHash,
    passed,
    outputDir: resolvedOutDir,
    fileCount: materialized.length + 1, // includes data/qa-report.json
    totalBytes: tempTotalBytes,
    deduplicatedSprites: built.deduplicatedSprites,
    savedBytes: built.savedBytes,
    multiActQa,
    perActQa,
    files: [...materialized.map((m) => m.path), 'data/qa-report.json'],
  };

  const qaReportBytes = Buffer.from(JSON.stringify(reportPayload, null, 2), 'utf8');
  reportPayload.totalBytes = tempTotalBytes + qaReportBytes.byteLength;
  materialized.push({ path: 'data/qa-report.json', bytes: qaReportBytes });

  if (!passed && !options.allowWarnings) {
    throw new Error(
      `Closed-loop QA gate blocked promotion (${multiActQa.passCount}/${multiActQa.totalCount} multi-act checks passed). Existing site untouched.`
    );
  }

  // Atomic staging directory write + rollback-safe swap
  const parentDir = path.dirname(resolvedOutDir);
  fs.mkdirSync(parentDir, { recursive: true });
  const suffix = `${Date.now()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  const stagingDir = `${resolvedOutDir}.staging-${suffix}`;
  const backupDir = `${resolvedOutDir}.backup-${suffix}`;

  try {
    fs.mkdirSync(stagingDir, { recursive: true });
    for (const file of materialized) {
      const dest = path.resolve(stagingDir, file.path);
      if (!isConfinedPath(dest, stagingDir)) {
        throw new Error(`Staging confinement error for ${file.path}`);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, file.bytes);
    }

    const hadExisting = fs.existsSync(resolvedOutDir);
    if (hadExisting) {
      fs.renameSync(resolvedOutDir, backupDir);
    }
    try {
      fs.renameSync(stagingDir, resolvedOutDir);
    } catch (swapErr) {
      if (hadExisting && fs.existsSync(backupDir) && !fs.existsSync(resolvedOutDir)) {
        fs.renameSync(backupDir, resolvedOutDir);
      }
      throw swapErr;
    }

    if (hadExisting && fs.existsSync(backupDir)) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }
  } catch (err) {
    if (fs.existsSync(stagingDir)) {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    throw err;
  }

  return reportPayload;
}
