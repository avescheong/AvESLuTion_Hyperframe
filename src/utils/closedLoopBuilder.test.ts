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
      assert.equal(report.multiActQa?.passCount, 8);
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

  it('Phase 1: emits composition.hfcomp.json and hydrates summary studio-manifest.json via projectsDir', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-phase1-manifest-'));
    try {
      const comp = createDefaultThreeActComposition();
      const { generateCompositionJson, generateStudioManifestJson } = await import('./multiActExporter');
      const { loadCompositionManifestFromDisk } = await import('./closedLoopBuilder');
      const { serializeProjectBackup } = await import('./projectStorage');

      // 1. Canonical composition.hfcomp.json round-trip
      const compPath = path.join(tmpBase, 'composition.hfcomp.json');
      fs.writeFileSync(compPath, generateCompositionJson(comp), 'utf8');
      const loadedFull = loadCompositionManifestFromDisk({ manifestPath: compPath });
      assert.equal(loadedFull.acts.length, comp.acts.length);
      assert.equal(loadedFull.acts[0].project.title, comp.acts[0].project.title);

      // 2. Summary studio-manifest.json hydration via --projects-dir
      const projectsDir = path.join(tmpBase, 'projects');
      fs.mkdirSync(projectsDir, { recursive: true });
      for (const slot of comp.acts) {
        fs.writeFileSync(
          path.join(projectsDir, `${slot.project.slug}.hfproj.json`),
          serializeProjectBackup(slot.project),
          'utf8'
        );
      }
      const summaryPath = path.join(tmpBase, 'studio-manifest.json');
      fs.writeFileSync(summaryPath, generateStudioManifestJson(comp), 'utf8');
      const hydrated = loadCompositionManifestFromDisk({ manifestPath: summaryPath, projectsDir });
      assert.equal(hydrated.acts.length, comp.acts.length);
      assert.equal(hydrated.acts[1].project.slug, comp.acts[1].project.slug);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('Phase 1: runs single-act closed-loop build with --emit-zip, --emit-preview-html, and escaped </script>', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-phase1-single-'));
    const outDir = path.join(tmpBase, 'out');
    const publicDir = path.resolve(process.cwd(), 'public');
    try {
      const { createShowcaseMasterpieceProject } = await import('./livingCatalog');
      const { runClosedLoopSingleActBuild } = await import('./closedLoopBuilder');
      const project = createShowcaseMasterpieceProject();
      // Inject a </script> string in stage subline to verify escaping in single-file HTML preview
      project.stages[0].subline = 'Safe </script> check';

      const report = await runClosedLoopSingleActBuild({
        project,
        outputDir: outDir,
        allowedAssetRoots: [publicDir],
        emitZip: true,
        emitPreviewHtml: true,
      });

      assert.equal(report.mode, 'single');
      assert.equal(report.passed, true);
      assert.ok(report.indexHtmlBytes > 0 && report.indexHtmlBytes < 500_000);
      assert.ok(report.emittedZipPath && fs.existsSync(report.emittedZipPath));
      assert.ok(report.emittedPreviewHtmlPath && fs.existsSync(report.emittedPreviewHtmlPath));

      // Verify ZIP magic bytes (PK\x03\x04)
      const zipBuf = fs.readFileSync(report.emittedZipPath);
      assert.equal(zipBuf[0], 0x50);
      assert.equal(zipBuf[1], 0x4b);
      assert.equal(zipBuf[2], 0x03);
      assert.equal(zipBuf[3], 0x04);

      // Verify preview HTML has only ONE closing </script> tag (escaped inside JS payload)
      const previewHtml = fs.readFileSync(report.emittedPreviewHtmlPath, 'utf8');
      const closingMatches = previewHtml.match(/<\/script>/gi) ?? [];
      assert.equal(closingMatches.length, 1);
      assert.ok(previewHtml.includes('data:image/'));
      // Verify live pixel drift audit ran on real WebP plates
      assert.ok((report.perActQa[0].liveDriftAudit?.checkedPairs ?? 0) >= 6);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('Phase 4: live headless drift audit blocks unapproved geometry-shifted plates via sharp', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-phase4-drift-'));
    const outDir = path.join(tmpBase, 'out');
    const publicDir = path.resolve(process.cwd(), 'public');
    try {
      const { default: sharp } = await import('sharp');
      const { createShowcaseMasterpieceProject } = await import('./livingCatalog');
      const { runClosedLoopSingleActBuild } = await import('./closedLoopBuilder');

      // Generate two deliberately mismatched high-contrast synthetic PNG plates
      const w = 160;
      const h = 90;
      const bufA = Buffer.alloc(w * h * 4, 255);
      const bufB = Buffer.alloc(w * h * 4, 255);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          const darkA = x < 60 && y > 20 ? 15 : 235;
          const darkB = x > 100 && y < 65 ? 15 : 235;
          bufA[o] = bufA[o + 1] = bufA[o + 2] = darkA;
          bufB[o] = bufB[o + 1] = bufB[o + 2] = darkB;
        }
      }
      const pngA = await sharp(bufA, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
      const pngB = await sharp(bufB, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();

      const project = createShowcaseMasterpieceProject();
      const dataUrlA = `data:image/png;base64,${pngA.toString('base64')}`;
      const dataUrlB = `data:image/png;base64,${pngB.toString('base64')}`;

      // Replace KF1 and KF2 with shifted non-preset plates (source: computed, no driftOverride)
      if (project.aspectSets?.['16:9']?.stages) {
        project.aspectSets['16:9'].stages[0].imageSrc = dataUrlA;
        project.aspectSets['16:9'].stages[1].imageSrc = dataUrlB;
        project.aspectSets['16:9'].stages[1].drift = undefined;
        project.aspectSets['16:9'].stages[1].driftOverride = false;
      }
      project.stages[0].imageSrc = dataUrlA;
      project.stages[1].imageSrc = dataUrlB;
      project.stages[1].drift = undefined;
      project.stages[1].driftOverride = false;

      // Without --allow-warnings, shifted plate MUST block promotion
      await assert.rejects(
        () =>
          runClosedLoopSingleActBuild({
            project,
            outputDir: outDir,
            allowedAssetRoots: [publicDir],
          }),
        /unapproved drift warnings/i
      );

      // With allowWarnings: true, build succeeds and records the warning pair in qa-report.json
      const warnedReport = await runClosedLoopSingleActBuild({
        project,
        outputDir: outDir,
        allowedAssetRoots: [publicDir],
        allowWarnings: true,
      });
      assert.equal(warnedReport.passed, false);
      assert.ok((warnedReport.perActQa[0].liveDriftAudit?.unapprovedWarningCount ?? 0) >= 1);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('P0 Fix #3: rebases multi-act externalized ./ asset paths relative to each act 02_Projects/<slug>/ directory', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-p0-rebase-'));
    const outDir = path.join(tmpBase, 'out');
    const projectsDir = path.join(tmpBase, '02_Projects');
    const publicDir = path.resolve(process.cwd(), 'public');

    try {
      const { default: sharp } = await import('sharp');
      const { generateStudioManifestJson } = await import('./multiActExporter');
      const { loadCompositionManifestFromDisk } = await import('./closedLoopBuilder');
      const { serializeProjectBackup } = await import('./projectStorage');
      const { externalizeProjectAssets } = await import('./googleDriveSync');

      // Generate valid locked synthetic PNG plates & mask
      const w = 160;
      const h = 90;
      const rawBuf = Buffer.alloc(w * h * 4, 180);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const o = (y * w + x) * 4;
          const v = x < 80 ? 40 : 220;
          rawBuf[o] = v;
          rawBuf[o + 1] = v;
          rawBuf[o + 2] = 200;
          rawBuf[o + 3] = 255;
        }
      }
      const png16 = await sharp(rawBuf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
      const pngDataUrl = `data:image/png;base64,${png16.toString('base64')}`;

      const comp = createDefaultThreeActComposition();
      // Externalize every act's plates + mask into 02_Projects/<slug>/16x9/...
      for (const slot of comp.acts) {
        const proj = slot.project;
        proj.stages.forEach((st) => {
          st.imageSrc = pngDataUrl;
        });
        if (proj.aspectSets?.['16:9']?.stages) {
          proj.aspectSets['16:9'].stages.forEach((st) => {
            st.imageSrc = pngDataUrl;
          });
        }
        if (proj.aspectSets?.['9:16']?.stages) {
          proj.aspectSets['9:16'].stages.forEach((st) => {
            st.imageSrc = pngDataUrl;
          });
        }
        proj.mask.maskDataUrl = pngDataUrl;

        const { lightweightProject, assets } = externalizeProjectAssets(proj);
        const slugDir = path.join(projectsDir, proj.slug);
        fs.mkdirSync(slugDir, { recursive: true });
        for (const asset of assets) {
          const dest = path.join(slugDir, asset.relPath);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, asset.bytes);
        }
        fs.writeFileSync(
          path.join(slugDir, 'project.hfproj.json'),
          serializeProjectBackup(lightweightProject),
          'utf8'
        );
      }

      const manifestPath = path.join(tmpBase, 'studio-manifest.json');
      fs.writeFileSync(manifestPath, generateStudioManifestJson(comp), 'utf8');

      const hydrated = loadCompositionManifestFromDisk({ manifestPath, projectsDir });
      assert.ok(
        hydrated.acts[0].project.stages[0].imageSrc?.startsWith(`02_Projects/${comp.acts[0].project.slug}/16x9/`),
        `Expected rebased Act 1 imageSrc, got: ${hydrated.acts[0].project.stages[0].imageSrc}`
      );
      assert.equal(
        hydrated.acts[0].project.mask.maskDataUrl,
        `02_Projects/${comp.acts[0].project.slug}/motion_mask.png`
      );
      assert.ok(
        hydrated.acts[1].project.stages[0].imageSrc?.startsWith(`02_Projects/${comp.acts[1].project.slug}/16x9/`),
        `Expected rebased Act 2 imageSrc, got: ${hydrated.acts[1].project.stages[0].imageSrc}`
      );

      const report = await runClosedLoopVmBuild({
        composition: hydrated,
        outputDir: outDir,
        allowedAssetRoots: [tmpBase, publicDir],
      });
      assert.equal(report.passed, true);
      assert.equal(report.perActQa[0].liveDriftAudit?.decodeErrors.length, 0);
      assert.ok((report.perActQa[0].liveDriftAudit?.checkedPairs ?? 0) >= 6);
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });

  it('P1 Fix #6: blocks QA promotion on sharp decode errors or zero audited pairs for multi-stage projects', async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aveslution-p1-decode-'));
    const outDir = path.join(tmpBase, 'out');
    const publicDir = path.resolve(process.cwd(), 'public');
    try {
      const { createShowcaseMasterpieceProject } = await import('./livingCatalog');
      const { auditProjectPlatesHeadless, runClosedLoopSingleActBuild } = await import('./closedLoopBuilder');

      // 1. Corrupt PNG bytes cause sharp decode errors instead of silent false-pass
      const corruptProject = createShowcaseMasterpieceProject();
      const badPng = 'data:image/png;base64,bm90LWEtdmFsaWQtcG5nLWZpbGU=';
      corruptProject.stages.forEach((s) => {
        s.imageSrc = badPng;
      });
      if (corruptProject.aspectSets?.['16:9']?.stages) {
        corruptProject.aspectSets['16:9'].stages.forEach((s) => {
          s.imageSrc = badPng;
        });
      }
      if (corruptProject.aspectSets?.['9:16']?.stages) {
        corruptProject.aspectSets['9:16'].stages.forEach((s) => {
          s.imageSrc = badPng;
        });
      }

      const resolver = createConfinedDiskAssetResolver([publicDir]);
      const { summary } = await auditProjectPlatesHeadless(corruptProject, resolver);
      assert.ok(summary.decodeErrors.length > 0);
      assert.equal(summary.checkedPairs, 0);

      await assert.rejects(
        () =>
          runClosedLoopSingleActBuild({
            project: corruptProject,
            outputDir: outDir,
            allowedAssetRoots: [publicDir],
          }),
        /plate decode error|0 drift pairs/i
      );

      // 2. Multi-stage project with zero imageSrc plates (checkedPairs === 0) MUST block promotion
      const emptyPlatesProject = createShowcaseMasterpieceProject();
      emptyPlatesProject.stages.forEach((s) => {
        s.imageSrc = undefined;
      });
      if (emptyPlatesProject.aspectSets?.['16:9']?.stages) {
        emptyPlatesProject.aspectSets['16:9'].stages.forEach((s) => {
          s.imageSrc = undefined;
        });
      }
      if (emptyPlatesProject.aspectSets?.['9:16']?.stages) {
        emptyPlatesProject.aspectSets['9:16'].stages.forEach((s) => {
          s.imageSrc = undefined;
        });
      }

      await assert.rejects(
        () =>
          runClosedLoopSingleActBuild({
            project: emptyPlatesProject,
            outputDir: outDir,
            allowedAssetRoots: [publicDir],
          }),
        /0 drift pairs/i
      );
    } finally {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  });
});
