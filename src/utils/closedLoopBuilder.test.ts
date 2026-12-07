import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { transformSync } from 'esbuild';
import {
  createConfinedDiskAssetResolver,
  runClosedLoopVmBuild,
} from './closedLoopBuilder';
import { generateLivingJs } from './livingExporter';
import {
  buildMultiActFileMap,
  createDefaultThreeActComposition,
  runMultiActQaCheck,
} from './multiActExporter';
import {
  generateGithubSyncAdapterJs,
  generateOrbitalVaultRuntimeJs,
  generateVaultManifestJson,
} from './orbitalVaultExporter';

describe('Option A: Closed-Loop Runtime Hardening & Headless VM Builder', () => {
  it('emits lazy hydration, aspect-only loading, qaMode, and SwiftShader throttle in generated JS', () => {
    const comp = createDefaultThreeActComposition();
    const act1Js = generateLivingJs(comp.acts[0].project, undefined, {
      instanceId: 'act-1-portal',
      moduleMode: true,
      assetPrefix: './assets/act-1/',
      deferHydration: false,
    });
    const act2Js = generateLivingJs(comp.acts[1].project, undefined, {
      instanceId: 'act-2-observatory',
      moduleMode: true,
      assetPrefix: './assets/act-2/',
      deferHydration: true,
    });

    assert.ok(act1Js.includes('const DEFER_HYDRATION = false;'));
    assert.ok(act2Js.includes('const DEFER_HYDRATION = true;'));
    for (const js of [act1Js, act2Js]) {
      assert.ok(js.includes('ensureAspectLoaded'));
      assert.ok(js.includes('ensureHydrated'));
      assert.ok(js.includes('qaMode'));
      assert.ok(js.includes('isSoftwareGl'));
      assert.ok(js.includes('isHydrated:'));
      // Verify valid ES module syntax
      const parsed = transformSync(js, { loader: 'js', format: 'esm' });
      assert.ok(parsed.code.length > 500);
    }
  });

  it('generates timeout-safe vault manifest sync adapter and idle-safe orbital vault runtime', () => {
    const comp = createDefaultThreeActComposition();
    const adapterJs = generateGithubSyncAdapterJs(comp.orbitalVault);
    const vaultJs = generateOrbitalVaultRuntimeJs(comp.orbitalVault, {
      inlineGithubAdapter: false,
    });
    const manifestRaw = generateVaultManifestJson(comp.orbitalVault, [
      {
        id: 'dyn-solar-01',
        serial: 'M-12',
        name: 'Solar Forge',
        category: 'Dynamic VM Product',
        tagline: 'Synced by Agent VM',
      },
    ]);
    const manifest = JSON.parse(manifestRaw);

    assert.equal(manifest.schemaVersion, '4.1-closed-loop');
    assert.equal(manifest.dynamicProducts.length, 1);
    assert.equal(manifest.dynamicProducts[0].serial, 'M-12');

    assert.ok(adapterJs.includes("MANIFEST_URL = './data/vault-manifest.json'"));
    assert.ok(adapterJs.includes('FETCH_TIMEOUT_MS = 3500'));
    assert.ok(adapterJs.includes('AbortController'));
    assert.ok(adapterJs.includes('sanitizeManifestMeteor'));
    assert.ok(vaultJs.includes('ensureGlideLoop()'));

    const parsedAdapter = transformSync(adapterJs, { loader: 'js', format: 'esm' });
    const parsedVault = transformSync(vaultJs, { loader: 'js', format: 'esm' });
    assert.ok(parsedAdapter.code.length > 300);
    assert.ok(parsedVault.code.length > 500);
  });

  it('passes all 8/8 multi-act QA gates on the 3-Act Space Showcase', () => {
    const comp = createDefaultThreeActComposition();
    const qa = runMultiActQaCheck(comp);
    assert.equal(qa.totalCount, 8);
    assert.equal(qa.passCount, 8);
    assert.equal(qa.allPassed, true);
    assert.ok(qa.items.some((i) => i.id === 'lazy-act-hydration' && i.passed));
    assert.ok(qa.items.some((i) => i.id === 'timeout-safe-sync-qa' && i.passed));
  });

  it('rejects path traversal and remote URLs in createConfinedDiskAssetResolver', async () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    const resolver = createConfinedDiskAssetResolver([publicDir]);

    await assert.rejects(
      () => resolver('../../etc/passwd'),
      /Path traversal rejected/
    );
    await assert.rejects(
      () => resolver('https://evil.example/payload.png'),
      /Disallowed remote or protocol asset URL/
    );
    const tinyPngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const pngBytes = await resolver(tinyPngDataUrl);
    assert.equal(pngBytes[0], 0x89);
    assert.equal(pngBytes[1], 0x50);
  });

  it('runs a full atomic headless VM build with manifests, SHA-256 fingerprint, and QA report', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-closed-loop-'));
    const outDir = path.join(tmpBase, 'site');
    const publicDir = path.resolve(process.cwd(), 'public');

    try {
      const comp = createDefaultThreeActComposition();
      const fileMap = await buildMultiActFileMap(comp, {
        resolveAsset: createConfinedDiskAssetResolver([publicDir]),
      });
      assert.ok(fileMap.entries.some((e) => e.path === 'data/vault-manifest.json'));
      assert.ok(fileMap.entries.some((e) => e.path === 'data/studio-manifest.json'));

      const report = await runClosedLoopVmBuild({
        composition: comp,
        outputDir: outDir,
        allowedAssetRoots: [publicDir],
        extraManifestProducts: [
          {
            id: 'vm-synced-quantum-01',
            serial: 'M-12',
            name: 'Quantum Relay',
            category: 'Closed-Loop Sync',
            tagline: 'Published autonomously by Agent VM',
            accentColor: '#38e8ff',
          },
        ],
      });

      assert.equal(report.passed, true);
      assert.equal(report.multiActQa.passCount, 8);
      assert.match(report.buildHash, /^[a-f0-9]{64}$/);
      assert.ok(fs.existsSync(path.join(outDir, 'index.html')));
      assert.ok(fs.existsSync(path.join(outDir, 'data', 'vault-manifest.json')));
      assert.ok(fs.existsSync(path.join(outDir, 'data', 'studio-manifest.json')));
      assert.ok(fs.existsSync(path.join(outDir, 'data', 'qa-report.json')));

      const vaultManifest = JSON.parse(
        fs.readFileSync(path.join(outDir, 'data', 'vault-manifest.json'), 'utf8')
      );
      assert.equal(vaultManifest.dynamicProducts.length, 1);
      assert.equal(vaultManifest.dynamicProducts[0].name, 'Quantum Relay');

      const qaReportOnDisk = JSON.parse(
        fs.readFileSync(path.join(outDir, 'data', 'qa-report.json'), 'utf8')
      );
      assert.equal(qaReportOnDisk.buildHash, report.buildHash);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
