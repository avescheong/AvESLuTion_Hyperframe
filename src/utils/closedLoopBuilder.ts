import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DriftMetrics, LivingProject, LivingQaReport } from '../types/livingHyperframe';
import { createDefaultOrbitalVaultConfig } from '../types/orbitalVault';
import { computeDriftMetricsFromRgba } from './driftAuditor';
import { sanitizeSlug } from './hyperframeMath';
import { createLivingProjectFromPreset, ensureDualAspectSets } from './livingCatalog';
import {
  buildSelfContainedOfflineHtml,
  buildSingleActFileMap,
  runLivingQaGate,
} from './livingExporter';
import {
  buildMultiActFileMap,
  buildMultiActOfflinePreviewHtml,
  createDefaultThreeActComposition,
  runMultiActQaCheck,
  type AssetResolver,
  type MultiActCompositionConfig,
  type MultiActQaResult,
  type SeamBridgePreset,
} from './multiActExporter';
import { parseProjectBackup } from './projectStorage';
import { createZipArchive, dataUrlToBytes } from './zipBuilder';

export interface LiveDriftPairResult {
  aspect: '16:9' | '9:16';
  stageId: string;
  label: string;
  mae: number;
  edgeCorrelation: number;
  status: DriftMetrics['status'];
  overridden: boolean;
}

export interface LiveDriftAuditSummary {
  checkedPairs: number;
  lockedCount: number;
  borderlineCount: number;
  warningCount: number;
  unapprovedWarningCount: number;
  maxMae: number;
  minEdgeCorrelation: number;
  pairs: LiveDriftPairResult[];
}

export interface ClosedLoopPerActQa {
  actIndex: number;
  title: string;
  slug: string;
  readyToShip: boolean;
  passCount: number;
  failCount: number;
  warnCount: number;
  liveDriftAudit?: LiveDriftAuditSummary;
  report: LivingQaReport;
}

export interface ClosedLoopBuildReport {
  schemaVersion: '4.1-closed-loop';
  mode: 'single' | 'multi';
  builtAt: string;
  buildHash: string;
  passed: boolean;
  outputDir: string;
  fileCount: number;
  totalBytes: number;
  indexHtmlBytes: number;
  deduplicatedSprites: number;
  savedBytes: number;
  emittedZipPath?: string;
  emittedPreviewHtmlPath?: string;
  multiActQa?: MultiActQaResult;
  perActQa: ClosedLoopPerActQa[];
  files: string[];
}

export interface ClosedLoopVmBuildOptions {
  composition?: MultiActCompositionConfig;
  outputDir: string;
  allowedAssetRoots: string[];
  extraManifestProducts?: unknown[];
  allowWarnings?: boolean;
  emitZip?: boolean;
  emitPreviewHtml?: boolean;
}

export interface ClosedLoopSingleActBuildOptions {
  project: LivingProject;
  outputDir: string;
  allowedAssetRoots: string[];
  allowWarnings?: boolean;
  emitZip?: boolean;
  emitPreviewHtml?: boolean;
}

interface SummaryManifestAct {
  slotId?: string;
  presetId?: string | null;
  title?: string;
  slug?: string;
  navLabel?: string;
  bridgeAfter?: SeamBridgePreset;
}

interface SummaryStudioManifest {
  title?: string;
  brandTitle?: string;
  pureScrollMode?: boolean;
  includeOrbitalVault?: boolean;
  acts?: SummaryManifestAct[];
  orbitalVault?: {
    instanceId?: string;
    title?: string;
    githubOwner?: string;
    cutoffDate?: string;
  } | null;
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

/**
 * Loads a single LivingProject from either a `.hfproj.json` backup envelope or raw LivingProject JSON.
 */
export function loadProjectFromDisk(projectFilePath: string): LivingProject {
  const resolved = path.resolve(projectFilePath);
  const raw = fs.readFileSync(resolved, 'utf8');
  const parsed = parseProjectBackup(raw);
  if (parsed.ok) {
    return parsed.project;
  }
  const direct = JSON.parse(raw) as Partial<LivingProject>;
  if (direct && typeof direct.title === 'string' && Array.isArray(direct.stages)) {
    return direct as LivingProject;
  }
  throw new Error(`Invalid Hyperframe project JSON at ${projectFilePath}: ${parsed.error}`);
}

/**
 * Loads either a full canonical `composition.hfcomp.json` (or raw MultiActCompositionConfig)
 * OR hydrates a lightweight `studio-manifest.json` using `--projects-dir` (and optional `vault-manifest.json`).
 */
export function loadCompositionManifestFromDisk(options: {
  manifestPath: string;
  projectsDir?: string;
}): MultiActCompositionConfig {
  const manifestAbs = path.resolve(options.manifestPath);
  const raw = JSON.parse(fs.readFileSync(manifestAbs, 'utf8')) as Record<string, unknown>;

  // 1. Canonical composition.hfcomp.json wrapper
  if (raw.composition && typeof raw.composition === 'object') {
    const comp = raw.composition as Partial<MultiActCompositionConfig>;
    if (Array.isArray(comp.acts) && comp.acts.every((a) => Boolean(a?.project?.stages))) {
      return comp as MultiActCompositionConfig;
    }
  }

  // 2. Direct MultiActCompositionConfig object
  if (
    Array.isArray(raw.acts) &&
    raw.acts.length > 0 &&
    raw.acts.every((a) => Boolean((a as { project?: { stages?: unknown[] } })?.project?.stages))
  ) {
    return raw as unknown as MultiActCompositionConfig;
  }

  // 3. Summary studio-manifest.json hydration
  const summary = raw as unknown as SummaryStudioManifest;
  if (!Array.isArray(summary.acts) || summary.acts.length === 0) {
    throw new Error('Manifest file does not contain any valid acts.');
  }

  const projectsDir = options.projectsDir
    ? path.resolve(options.projectsDir)
    : path.dirname(manifestAbs);

  const hydratedActs = summary.acts.map((actMeta, idx) => {
    const slug = sanitizeSlug(actMeta.slug || actMeta.title || `act-${idx + 1}`);
    const candidates = [
      path.join(projectsDir, `${slug}.hfproj.json`),
      path.join(projectsDir, slug, 'project.hfproj.json'),
      path.join(projectsDir, slug, `${slug}.hfproj.json`),
    ];

    let project: LivingProject | null = null;
    for (const candidate of candidates) {
      if (isConfinedPath(candidate, projectsDir) && fs.existsSync(candidate)) {
        project = loadProjectFromDisk(candidate);
        break;
      }
    }

    if (!project && actMeta.presetId) {
      project = createLivingProjectFromPreset(actMeta.presetId);
    }

    if (!project) {
      throw new Error(
        `Summary manifest act "${actMeta.title || slug}" could not be hydrated: no matching .hfproj.json found in ${projectsDir} and no presetId fallback.`
      );
    }

    return {
      slotId: actMeta.slotId || `slot-act-${idx + 1}`,
      project,
      navLabel: actMeta.navLabel || `Act ${idx + 1} · ${project.title}`,
      bridgeAfter: actMeta.bridgeAfter || 'cobalt-to-amber',
    };
  });

  const vaultConfig = createDefaultOrbitalVaultConfig();
  if (summary.orbitalVault) {
    if (summary.orbitalVault.instanceId) vaultConfig.instanceId = summary.orbitalVault.instanceId;
    if (summary.orbitalVault.title) vaultConfig.title = summary.orbitalVault.title;
    if (summary.orbitalVault.githubOwner) {
      vaultConfig.githubExpansion.owner = summary.orbitalVault.githubOwner;
    }
    if (summary.orbitalVault.cutoffDate) {
      vaultConfig.githubExpansion.cutoffDate = summary.orbitalVault.cutoffDate;
    }
  }

  // Hydrate optional sibling vault-manifest.json if present next to manifest
  const siblingVaultPath = path.join(path.dirname(manifestAbs), 'vault-manifest.json');
  if (fs.existsSync(siblingVaultPath)) {
    try {
      const vaultJson = JSON.parse(fs.readFileSync(siblingVaultPath, 'utf8')) as {
        meteors?: typeof vaultConfig.meteors;
      };
      if (Array.isArray(vaultJson.meteors) && vaultJson.meteors.length > 0) {
        vaultConfig.meteors = vaultJson.meteors;
      }
    } catch {
      // keep default meteors if sibling vault-manifest is malformed
    }
  }

  return {
    title: summary.title || 'AvEsLuTion Closed-Loop Showcase',
    brandTitle: summary.brandTitle || 'AvEsLuTion',
    pureScrollMode: summary.pureScrollMode ?? true,
    acts: hydratedActs,
    includeOrbitalVault: summary.includeOrbitalVault ?? true,
    orbitalVault: vaultConfig,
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

function atomicWriteDirectory(
  resolvedOutDir: string,
  materialized: Array<{ path: string; bytes: Buffer }>
): void {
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
}

async function decodePlateToRgba(
  bytes: Uint8Array,
  width: number,
  height: number
): Promise<Uint8Array> {
  const { default: sharp } = await import('sharp');
  const raw = await sharp(Buffer.from(bytes))
    .ensureAlpha()
    .resize(width, height, { fit: 'fill' })
    .raw()
    .toBuffer();
  return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
}

/**
 * Decodes real 16:9 and 9:16 plates from disk/data URLs via sharp and runs the exact
 * pixel-level Camera-Lock Drift Auditor (`computeDriftMetricsFromRgba`) headlessly in Node.
 */
export async function auditProjectPlatesHeadless(
  project: LivingProject,
  resolver: AssetResolver
): Promise<{ auditedProject: LivingProject; summary: LiveDriftAuditSummary }> {
  const auditedProject: LivingProject = JSON.parse(JSON.stringify(project)) as LivingProject;
  const aspectSets = ensureDualAspectSets(auditedProject);
  auditedProject.aspectSets = aspectSets;

  const pairs: LiveDriftPairResult[] = [];
  let lockedCount = 0;
  let borderlineCount = 0;
  let warningCount = 0;
  let unapprovedWarningCount = 0;
  let maxMae = 0;
  let minEdgeCorrelation = 1;

  let rawMaskBytes: Uint8Array | null = null;
  if (auditedProject.mask?.maskDataUrl) {
    try {
      rawMaskBytes = await resolver(auditedProject.mask.maskDataUrl);
    } catch {
      rawMaskBytes = null;
    }
  }

  const aspectSpecs: Array<{ aspect: '16:9' | '9:16'; width: number; height: number }> = [
    { aspect: '16:9', width: 320, height: 180 },
    { aspect: '9:16', width: 180, height: 320 },
  ];

  for (const spec of aspectSpecs) {
    const stages = aspectSets[spec.aspect]?.stages ?? [];
    const kf1Src = stages[0]?.imageSrc;
    if (!kf1Src || stages.length < 2) continue;

    let baseRgba: Uint8Array;
    try {
      const kf1Bytes = await resolver(kf1Src);
      baseRgba = await decodePlateToRgba(kf1Bytes, spec.width, spec.height);
    } catch {
      continue;
    }

    let maskRgba: Uint8Array | null = null;
    if (rawMaskBytes) {
      try {
        maskRgba = await decodePlateToRgba(rawMaskBytes, spec.width, spec.height);
      } catch {
        maskRgba = null;
      }
    }

    for (let i = 1; i < stages.length; i++) {
      const st = stages[i];
      if (!st.imageSrc) continue;
      let targetRgba: Uint8Array;
      try {
        const stBytes = await resolver(st.imageSrc);
        targetRgba = await decodePlateToRgba(stBytes, spec.width, spec.height);
      } catch {
        continue;
      }

      const metrics = computeDriftMetricsFromRgba(
        baseRgba,
        targetRgba,
        spec.width,
        spec.height,
        maskRgba
      );

      const isPresetCurated = st.drift?.source === 'verified-baseline';
      const overridden = Boolean(st.driftOverride || isPresetCurated);
      if (!isPresetCurated) {
        st.drift = metrics;
        if (spec.aspect === '16:9' && auditedProject.stages[i]) {
          auditedProject.stages[i].drift = metrics;
        }
      }

      pairs.push({
        aspect: spec.aspect,
        stageId: st.stageId,
        label: st.label,
        mae: metrics.mae,
        edgeCorrelation: metrics.edgeCorrelation,
        status: metrics.status,
        overridden,
      });

      if (metrics.status === 'locked') lockedCount++;
      else if (metrics.status === 'borderline') borderlineCount++;
      else {
        warningCount++;
        if (!overridden) unapprovedWarningCount++;
      }

      if (metrics.mae > maxMae) maxMae = metrics.mae;
      if (metrics.edgeCorrelation < minEdgeCorrelation) {
        minEdgeCorrelation = metrics.edgeCorrelation;
      }
    }
  }

  return {
    auditedProject,
    summary: {
      checkedPairs: pairs.length,
      lockedCount,
      borderlineCount,
      warningCount,
      unapprovedWarningCount,
      maxMae: Number(maxMae.toFixed(2)),
      minEdgeCorrelation: Number(minEdgeCorrelation.toFixed(4)),
      pairs,
    },
  };
}

/**
 * Headless Closed-Loop Single-Act Builder:
 * Compiles one Dual-Aspect LivingProject (.hfproj.json) into a split-asset directory,
 * optional `<slug>-netlify.zip`, optional self-contained `<slug>-preview.html`, and `data/qa-report.json`.
 */
export async function runClosedLoopSingleActBuild(
  options: ClosedLoopSingleActBuildOptions
): Promise<ClosedLoopBuildReport> {
  const resolvedOutDir = path.resolve(options.outputDir);
  const resolver = createConfinedDiskAssetResolver(options.allowedAssetRoots);
  const { auditedProject: project, summary: liveDriftAudit } = await auditProjectPlatesHeadless(
    options.project,
    resolver
  );
  const slug = sanitizeSlug(project.slug || project.title) || 'hyperframe';

  const report = runLivingQaGate(project);
  const passCount = report.checks.filter((c) => c.status === 'pass').length;
  const failCount = report.checks.filter((c) => c.status === 'fail').length;
  const warnCount = report.checks.filter((c) => c.status === 'warn').length;

  const perActQa: ClosedLoopPerActQa[] = [
    {
      actIndex: 1,
      title: project.title,
      slug,
      readyToShip: report.readyToShip,
      passCount,
      failCount,
      warnCount,
      liveDriftAudit,
      report,
    },
  ];

  const entries = await buildSingleActFileMap(project, { resolveAsset: resolver });
  const materialized: Array<{ path: string; bytes: Buffer }> = entries.map((entry) => ({
    path: sanitizeOutputRelativePath(entry.path),
    bytes: toBuffer(entry.data),
  }));

  const indexEntry = materialized.find((m) => m.path === 'index.html');
  const indexHtmlBytes = indexEntry ? indexEntry.bytes.byteLength : 0;
  const indexUnderBudget = indexHtmlBytes > 0 && indexHtmlBytes < 500_000;
  const driftBlocked = liveDriftAudit.unapprovedWarningCount > 0;
  const passed = report.readyToShip && failCount === 0 && !driftBlocked && indexUnderBudget;

  let emittedZipPath: string | undefined;
  let emittedPreviewHtmlPath: string | undefined;

  if (options.emitZip) {
    const zipBytes = createZipArchive(entries);
    const zipRel = `${slug}-netlify.zip`;
    materialized.push({ path: zipRel, bytes: Buffer.from(zipBytes) });
    emittedZipPath = path.join(resolvedOutDir, zipRel);
  }

  if (options.emitPreviewHtml) {
    const previewHtml = await buildSelfContainedOfflineHtml(project, { resolveAsset: resolver });
    const previewRel = `${slug}-preview.html`;
    materialized.push({ path: previewRel, bytes: Buffer.from(previewHtml, 'utf8') });
    emittedPreviewHtmlPath = path.join(resolvedOutDir, previewRel);
  }

  const buildHash = computeDeterministicBuildHash(materialized);
  const builtAt = new Date().toISOString();
  const baseTotalBytes = materialized.reduce((sum, item) => sum + item.bytes.byteLength, 0);

  const reportPayload: ClosedLoopBuildReport = {
    schemaVersion: '4.1-closed-loop',
    mode: 'single',
    builtAt,
    buildHash,
    passed,
    outputDir: resolvedOutDir,
    fileCount: materialized.length + 1,
    totalBytes: baseTotalBytes,
    indexHtmlBytes,
    deduplicatedSprites: 0,
    savedBytes: 0,
    emittedZipPath,
    emittedPreviewHtmlPath,
    perActQa,
    files: [...materialized.map((m) => m.path), 'data/qa-report.json'],
  };

  const qaReportBytes = Buffer.from(JSON.stringify(reportPayload, null, 2), 'utf8');
  reportPayload.totalBytes = baseTotalBytes + qaReportBytes.byteLength;
  materialized.push({ path: 'data/qa-report.json', bytes: qaReportBytes });

  if (!passed && !options.allowWarnings) {
    throw new Error(
      `Closed-loop single-act QA gate blocked promotion (${passCount}/${report.totalCount} checks passed, ${failCount} failed, ${liveDriftAudit.unapprovedWarningCount} unapproved drift warnings, index.html ${indexHtmlBytes} bytes). Existing site untouched.`
    );
  }

  atomicWriteDirectory(resolvedOutDir, materialized);
  return reportPayload;
}

/**
 * Headless Closed-Loop Multi-Act Agent VM Site Builder:
 * 1. Decodes actual 16:9 & 9:16 plates via sharp and runs live pixel Drift Audit
 * 2. Runs per-act Living QA + 8-gate Multi-Act QA
 * 3. Builds modular file tree via shared buildMultiActFileMap()
 * 4. Optionally emits `<slug>-netlify.zip` and self-contained `<slug>-preview.html`
 * 5. Computes SHA-256 build fingerprint and embeds data/qa-report.json
 * 6. Writes atomically into sibling staging directory and swaps on QA pass (rollback-safe)
 */
export async function runClosedLoopVmBuild(
  options: ClosedLoopVmBuildOptions
): Promise<ClosedLoopBuildReport> {
  const baseComposition = options.composition ?? createDefaultThreeActComposition();
  const resolvedOutDir = path.resolve(options.outputDir);
  const resolver = createConfinedDiskAssetResolver(options.allowedAssetRoots);
  const slug = sanitizeSlug(baseComposition.title) || 'aveslution-multi-act';

  const auditedActs = [];
  const perActQa: ClosedLoopPerActQa[] = [];

  for (let idx = 0; idx < baseComposition.acts.length; idx++) {
    const slot = baseComposition.acts[idx];
    const { auditedProject, summary: liveDriftAudit } = await auditProjectPlatesHeadless(
      slot.project,
      resolver
    );
    auditedActs.push({ ...slot, project: auditedProject });
    const report = runLivingQaGate(auditedProject);
    const passCount = report.checks.filter((c) => c.status === 'pass').length;
    const failCount = report.checks.filter((c) => c.status === 'fail').length;
    const warnCount = report.checks.filter((c) => c.status === 'warn').length;
    perActQa.push({
      actIndex: idx + 1,
      title: auditedProject.title,
      slug: auditedProject.slug,
      readyToShip: report.readyToShip,
      passCount,
      failCount,
      warnCount,
      liveDriftAudit,
      report,
    });
  }

  const composition: MultiActCompositionConfig = {
    ...baseComposition,
    acts: auditedActs,
  };

  const multiActQa = runMultiActQaCheck(composition);

  const built = await buildMultiActFileMap(composition, {
    resolveAsset: resolver,
    extraManifestProducts: options.extraManifestProducts,
  });

  const materialized: Array<{ path: string; bytes: Buffer }> = built.entries.map((entry) => ({
    path: sanitizeOutputRelativePath(entry.path),
    bytes: toBuffer(entry.data),
  }));

  const indexEntry = materialized.find((m) => m.path === 'index.html');
  const indexHtmlBytes = indexEntry ? indexEntry.bytes.byteLength : 0;
  const allPerActOk = perActQa.every(
    (a) => a.readyToShip && a.failCount === 0 && (a.liveDriftAudit?.unapprovedWarningCount ?? 0) === 0
  );
  const passed = multiActQa.allPassed && allPerActOk && indexHtmlBytes > 0 && indexHtmlBytes < 500_000;

  let emittedZipPath: string | undefined;
  let emittedPreviewHtmlPath: string | undefined;

  if (options.emitZip) {
    const zipBytes = createZipArchive(built.entries);
    const zipRel = `${slug}-netlify.zip`;
    materialized.push({ path: zipRel, bytes: Buffer.from(zipBytes) });
    emittedZipPath = path.join(resolvedOutDir, zipRel);
  }

  if (options.emitPreviewHtml) {
    const previewHtml = await buildMultiActOfflinePreviewHtml(composition, resolver);
    const previewRel = `${slug}-preview.html`;
    materialized.push({ path: previewRel, bytes: Buffer.from(previewHtml, 'utf8') });
    emittedPreviewHtmlPath = path.join(resolvedOutDir, previewRel);
  }

  const buildHash = computeDeterministicBuildHash(materialized);
  const builtAt = new Date().toISOString();
  const baseTotalBytes = materialized.reduce((sum, item) => sum + item.bytes.byteLength, 0);

  const reportPayload: ClosedLoopBuildReport = {
    schemaVersion: '4.1-closed-loop',
    mode: 'multi',
    builtAt,
    buildHash,
    passed,
    outputDir: resolvedOutDir,
    fileCount: materialized.length + 1,
    totalBytes: baseTotalBytes,
    indexHtmlBytes,
    deduplicatedSprites: built.deduplicatedSprites,
    savedBytes: built.savedBytes,
    emittedZipPath,
    emittedPreviewHtmlPath,
    multiActQa,
    perActQa,
    files: [...materialized.map((m) => m.path), 'data/qa-report.json'],
  };

  const qaReportBytes = Buffer.from(JSON.stringify(reportPayload, null, 2), 'utf8');
  reportPayload.totalBytes = baseTotalBytes + qaReportBytes.byteLength;
  materialized.push({ path: 'data/qa-report.json', bytes: qaReportBytes });

  if (!passed && !options.allowWarnings) {
    const reasons: string[] = [];
    if (!multiActQa.allPassed) {
      reasons.push(`multi-act QA ${multiActQa.passCount}/${multiActQa.totalCount}`);
    }
    for (const act of perActQa) {
      const unapproved = act.liveDriftAudit?.unapprovedWarningCount ?? 0;
      if (unapproved > 0) {
        reasons.push(`Act ${act.actIndex} "${act.title}" has ${unapproved} unapproved drift warning(s)`);
      } else if (!act.readyToShip || act.failCount > 0) {
        reasons.push(`Act ${act.actIndex} "${act.title}" failed ${act.failCount} QA check(s)`);
      }
    }
    if (indexHtmlBytes === 0 || indexHtmlBytes >= 500_000) {
      reasons.push(`index.html size (${indexHtmlBytes} bytes) out of budget`);
    }
    const reasonDetail = reasons.length > 0 ? `: ${reasons.join('; ')}` : '';
    throw new Error(
      `Closed-loop QA gate blocked promotion (${multiActQa.passCount}/${multiActQa.totalCount} multi-act checks passed${reasonDetail}). Existing site untouched.`
    );
  }

  atomicWriteDirectory(resolvedOutDir, materialized);
  return reportPayload;
}
