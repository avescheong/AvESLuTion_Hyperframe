import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runClosedLoopVmBuild } from '../src/utils/closedLoopBuilder';
import {
  createDefaultThreeActComposition,
  type MultiActCompositionConfig,
} from '../src/utils/multiActExporter';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

async function main() {
  const args = process.argv.slice(2);
  const outArg = getArgValue(args, '--out') || 'dist-closed-loop';
  const manifestArg = getArgValue(args, '--manifest');
  const productsArg = getArgValue(args, '--products');
  const allowWarnings = args.includes('--allow-warnings');

  const outputDir = path.resolve(WORKSPACE_ROOT, outArg);
  const publicDir = path.resolve(WORKSPACE_ROOT, 'public');

  let composition: MultiActCompositionConfig = createDefaultThreeActComposition();
  if (manifestArg) {
    const manifestPath = path.resolve(WORKSPACE_ROOT, manifestArg);
    const raw = fs.readFileSync(manifestPath, 'utf8');
    composition = JSON.parse(raw) as MultiActCompositionConfig;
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
    allowedAssetRoots: [publicDir],
    extraManifestProducts,
    allowWarnings,
  });

  console.log(
    JSON.stringify(
      {
        ok: report.passed,
        schemaVersion: report.schemaVersion,
        builtAt: report.builtAt,
        buildHash: report.buildHash,
        outputDir: report.outputDir,
        fileCount: report.fileCount,
        totalBytes: report.totalBytes,
        deduplicatedSprites: report.deduplicatedSprites,
        savedBytes: report.savedBytes,
        multiActQa: `${report.multiActQa.passCount}/${report.multiActQa.totalCount} PASS`,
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
