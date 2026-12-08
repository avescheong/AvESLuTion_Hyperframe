import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadCompositionManifestFromDisk,
  loadProjectFromDisk,
  runClosedLoopSingleActBuild,
  runClosedLoopVmBuild,
} from '../src/utils/closedLoopBuilder';
import { createDefaultThreeActComposition } from '../src/utils/multiActExporter';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function validateDirectoryArg(dirPath: string, label: string): string {
  const resolved = path.resolve(WORKSPACE_ROOT, dirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`${label} directory does not exist: ${resolved}`);
  }
  return resolved;
}

async function main() {
  const args = process.argv.slice(2);
  const modeArg = getArgValue(args, '--mode');
  const projectArg = getArgValue(args, '--project');
  const manifestArg = getArgValue(args, '--manifest');
  const projectsDirArg = getArgValue(args, '--projects-dir');
  const assetsDirArg = getArgValue(args, '--assets-dir');
  const productsArg = getArgValue(args, '--products');
  const outArg = getArgValue(args, '--out') || 'dist-closed-loop';
  const emitZip = args.includes('--emit-zip');
  const emitPreviewHtml = args.includes('--emit-preview-html');
  const allowWarnings = args.includes('--allow-warnings');

  const mode: 'single' | 'multi' =
    modeArg === 'single' || (!modeArg && Boolean(projectArg)) ? 'single' : 'multi';

  const outputDir = path.resolve(WORKSPACE_ROOT, outArg);
  const publicDir = path.resolve(WORKSPACE_ROOT, 'public');
  const allowedAssetRoots: string[] = [publicDir];

  if (assetsDirArg) {
    allowedAssetRoots.unshift(validateDirectoryArg(assetsDirArg, '--assets-dir'));
  }

  if (mode === 'single') {
    if (!projectArg) {
      throw new Error('Single-act mode requires --project <path/to/project.hfproj.json>.');
    }
    const projectPath = path.resolve(WORKSPACE_ROOT, projectArg);
    const projectDir = path.dirname(projectPath);
    if (!allowedAssetRoots.includes(projectDir)) {
      allowedAssetRoots.push(projectDir);
    }
    const project = loadProjectFromDisk(projectPath);

    const report = await runClosedLoopSingleActBuild({
      project,
      outputDir,
      allowedAssetRoots,
      allowWarnings,
      emitZip,
      emitPreviewHtml,
    });

    console.log(
      JSON.stringify(
        {
          ok: report.passed,
          mode: report.mode,
          schemaVersion: report.schemaVersion,
          builtAt: report.builtAt,
          buildHash: report.buildHash,
          outputDir: report.outputDir,
          fileCount: report.fileCount,
          totalBytes: report.totalBytes,
          indexHtmlBytes: report.indexHtmlBytes,
          emittedZipPath: report.emittedZipPath,
          emittedPreviewHtmlPath: report.emittedPreviewHtmlPath,
          perActQa: report.perActQa.map((a) => ({
            title: a.title,
            readyToShip: a.readyToShip,
            passCount: a.passCount,
            failCount: a.failCount,
            warnCount: a.warnCount,
          })),
        },
        null,
        2
      )
    );

    if (!report.passed) {
      process.exit(1);
    }
    return;
  }

  // Multi-act mode
  let composition = createDefaultThreeActComposition();
  if (manifestArg) {
    const manifestPath = path.resolve(WORKSPACE_ROOT, manifestArg);
    const projectsDir = projectsDirArg
      ? validateDirectoryArg(projectsDirArg, '--projects-dir')
      : undefined;
    if (projectsDir && !allowedAssetRoots.includes(projectsDir)) {
      allowedAssetRoots.push(projectsDir);
    }
    const manifestDir = path.dirname(manifestPath);
    if (!allowedAssetRoots.includes(manifestDir)) {
      allowedAssetRoots.push(manifestDir);
    }
    composition = loadCompositionManifestFromDisk({ manifestPath, projectsDir });
  }

  let extraManifestProducts: unknown[] = [];
  if (productsArg) {
    const productsPath = path.resolve(WORKSPACE_ROOT, productsArg);
    const raw = JSON.parse(fs.readFileSync(productsPath, 'utf8')) as unknown;
    if (Array.isArray(raw)) {
      extraManifestProducts = raw;
    } else if (
      raw &&
      typeof raw === 'object' &&
      Array.isArray((raw as { dynamicProducts?: unknown[] }).dynamicProducts)
    ) {
      extraManifestProducts = (raw as { dynamicProducts: unknown[] }).dynamicProducts;
    }
  }

  const report = await runClosedLoopVmBuild({
    composition,
    outputDir,
    allowedAssetRoots,
    extraManifestProducts,
    allowWarnings,
    emitZip,
    emitPreviewHtml,
  });

  console.log(
    JSON.stringify(
      {
        ok: report.passed,
        mode: report.mode,
        schemaVersion: report.schemaVersion,
        builtAt: report.builtAt,
        buildHash: report.buildHash,
        outputDir: report.outputDir,
        fileCount: report.fileCount,
        totalBytes: report.totalBytes,
        indexHtmlBytes: report.indexHtmlBytes,
        deduplicatedSprites: report.deduplicatedSprites,
        savedBytes: report.savedBytes,
        emittedZipPath: report.emittedZipPath,
        emittedPreviewHtmlPath: report.emittedPreviewHtmlPath,
        multiActQa: report.multiActQa
          ? `${report.multiActQa.passCount}/${report.multiActQa.totalCount} PASS`
          : undefined,
      },
      null,
      2
    )
  );

  if (!report.passed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Closed-loop VM build failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
