import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  loadCompositionManifestFromDisk,
  loadProjectFromDisk,
  runClosedLoopSingleActBuild,
  runClosedLoopVmBuild,
} from './src/utils/closedLoopBuilder';
import { sanitizeSlug } from './src/utils/hyperframeMath';
import type { LivingProject } from './src/types/livingHyperframe';
import type { MultiActCompositionConfig } from './src/utils/multiActExporter';
import { resolveServerPaths } from './src/server/appPaths';
import {
  isOAuthRefreshConfigured,
  isServiceAccountConfigured,
  publishBuildArtifactsToDrive,
  pullDriveWorkspaceToCache,
  resolveServerDriveAccessToken,
} from './src/server/driveBridge';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_PATHS = resolveServerPaths(__dirname, process.env.APP_ROOT);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-3.1-flash-lite-image';
const CLOSED_LOOP_DIR = SERVER_PATHS.closedLoopDir;
const CLOSED_LOOP_CACHE_DIR = SERVER_PATHS.closedLoopCacheDir;
const PUBLIC_DIR = SERVER_PATHS.publicDir;
const DIST_DIR = SERVER_PATHS.distDir;

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyClosedLoopApiToken(req: express.Request, res: express.Response): boolean {
  const expected = process.env.CLOSED_LOOP_API_TOKEN?.trim();
  if (!expected) return true;
  const headerToken =
    (typeof req.headers['x-closed-loop-token'] === 'string'
      ? req.headers['x-closed-loop-token'].trim()
      : '') || '';
  if (!headerToken || !timingSafeEquals(headerToken, expected)) {
    res.status(401).json({
      ok: false,
      error: 'Unauthorized: missing or invalid x-closed-loop-token header.',
    });
    return false;
  }
  return true;
}

function extractCallerBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match ? match[1].trim() : null;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function clampKeyframeCount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 4;
  return Math.max(4, Math.min(10, Math.round(n)));
}

function parseSafeImageDataUrl(
  value: unknown
): { mimeType: string; data: string } | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return null;
  // Cap inline reference payload (~12 MB raw base64)
  if (match[2].length > 16_000_000) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[2] };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '24mb' }));

  app.get('/api/gemini/status', (_req, res) => {
    const available = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      available,
      model: GEMINI_MODEL,
      imageModel: GEMINI_IMAGE_MODEL,
    });
  });

  app.post('/api/gemini/scout-ideas', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Direct API is not configured on this server. Set GEMINI_API_KEY in environment secrets or switch to Gemini Bridge mode.',
      });
      return;
    }

    const niche = clampString(req.body?.niche, 240, 'editorial nature & wellness brand');
    const placement = clampString(req.body?.placement, 60, 'Top Hero Scroll Backdrop');
    const aspectRatio = clampString(req.body?.aspectRatio, 40, '16:9 Desktop');
    const keyframeCount = clampKeyframeCount(req.body?.keyframeCount);

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Generate 15 distinct, visually memorable locked-camera Living Hyperframe website backdrop concepts for a "${niche}" website.
Placement: ${placement}. Aspect ratio: ${aspectRatio}. Keyframe tier: ${keyframeCount} stages.
Each concept MUST keep the camera 100% locked across stages (changing lighting, atmosphere, reflections, or weather rather than camera movement) and leave a clean open upper-center sky/copy pocket for hero typography. Never suggest static frozen birds or floating leaves in the artwork.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    tagline: { type: Type.STRING },
                    arcSummary: { type: Type.STRING },
                    lightingProgression: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    recommendedMotionZones: { type: Type.STRING },
                    ambientFxPreset: { type: Type.STRING },
                  },
                  required: [
                    'title',
                    'tagline',
                    'arcSummary',
                    'lightingProgression',
                    'recommendedMotionZones',
                    'ambientFxPreset',
                  ],
                },
              },
            },
            required: ['ideas'],
          },
        },
      });

      const rawText = response.text?.trim() || '{}';
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed.ideas)) {
        res.status(502).json({ error: 'Model returned an unexpected schema.' });
        return;
      }
      res.json({ ideas: parsed.ideas.slice(0, 15) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini request failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/gemini/blueprint', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Direct API is not configured on this server. Set GEMINI_API_KEY in environment secrets or switch to Gemini Bridge mode.',
      });
      return;
    }

    const concept = clampString(req.body?.concept, 500);
    if (!concept) {
      res.status(400).json({ error: 'Concept description is required.' });
      return;
    }
    const placement = clampString(req.body?.placement, 60, 'Top Hero Scroll Backdrop');
    const aspectRatio = clampString(req.body?.aspectRatio, 40, '16:9 Desktop');
    const keyframeCount = clampKeyframeCount(req.body?.keyframeCount);
    const progressionMode = clampString(req.body?.progressionMode, 32, 'lighting-only');

    try {
      const modeDirective =
        progressionMode === 'lighting-only'
          ? '- Change ONLY lighting, sky atmosphere, and reflections; never include people, text, static birds, or frozen falling leaves.'
          : '- Foreground character or product subjects stay 100% locked across stages while pure geometric/VFX layers progressively ignite step by step. Strictly text-free pure sacred geometry (zero letters, zero rune alphabets, zero frozen flying debris).';

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Design a locked-camera Living Hyperframe v3.0 Blueprint for: "${concept}".
Progression mode: ${progressionMode}. Placement: ${placement}. Aspect ratio: ${aspectRatio}. Exactly ${keyframeCount} ordered scroll stages from 0% to 100%.
Rules:
- Camera angle, horizon, subject silhouette, and framing stay 100% locked across every stage.
- Reserve an open negative-space copy pocket for website typography.
${modeDirective}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              safeZoneRule: { type: Type.STRING },
              compositionLockNotes: { type: Type.STRING },
              stages: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    stageId: { type: Type.STRING },
                    label: { type: Type.STRING },
                    scrollPercent: { type: Type.NUMBER },
                    lightingMood: { type: Type.STRING },
                    skyPalette: { type: Type.STRING },
                    focalAnchor: { type: Type.STRING },
                    fxIntensityCurve: { type: Type.NUMBER },
                  },
                  required: [
                    'stageId',
                    'label',
                    'scrollPercent',
                    'lightingMood',
                    'skyPalette',
                    'focalAnchor',
                    'fxIntensityCurve',
                  ],
                },
              },
            },
            required: ['title', 'safeZoneRule', 'compositionLockNotes', 'stages'],
          },
        },
      });

      const rawText = response.text?.trim() || '{}';
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed.stages) || parsed.stages.length < 2) {
        res.status(502).json({ error: 'Model returned an incomplete blueprint.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini blueprint request failed.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/gemini/generate-keyframe', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Direct API keyframe generation requires a paid GEMINI_API_KEY configured in server Settings > Secrets. Use Gemini Bridge mode to copy sequential KF(n-1) → KF(n) prompts and upload plates directly.',
      });
      return;
    }

    const rawMode = clampString(req.body?.mode, 32, 'additive-layer');
    const allowedModes = new Set(['outpaint-anchor', 'additive-layer', 'reroll-fix']);
    if (!allowedModes.has(rawMode)) {
      res.status(400).json({
        error: 'Invalid mode. Expected outpaint-anchor, additive-layer, or reroll-fix.',
      });
      return;
    }

    const prompt = clampString(req.body?.prompt, 4000);
    if (!prompt) {
      res.status(400).json({ error: 'Keyframe prompt is required.' });
      return;
    }

    const rawAspect = clampString(req.body?.aspectRatio, 16, '16:9');
    const aspectRatio = rawAspect === '9:16' ? '9:16' : '16:9';

    const refImage = parseSafeImageDataUrl(req.body?.referenceImageDataUrl);
    if (req.body?.referenceImageDataUrl && !refImage) {
      res.status(400).json({
        error: 'Invalid referenceImageDataUrl. Must be a base64 PNG, JPEG, or WebP data URL.',
      });
      return;
    }

    const modePrefix =
      rawMode === 'outpaint-anchor'
        ? `OUTPAINT ANCHOR (${aspectRatio}): Preserve the uploaded subject reference's exact angle, face, posture, and edge crop while extending the scene cleanly to ${aspectRatio}.`
        : rawMode === 'reroll-fix'
          ? `DRIFT CORRECTION RE-ROLL (${aspectRatio}): Lock every static silhouette, horizon, and existing geometric layer to the reference image with pixel-strict alignment (MAE < 10/255).`
          : `SEQUENTIAL ADDITIVE CHAIN (${aspectRatio}): Preserve 100% of the reference frame's locked subject, framing, and already-lit layers while adding only this stage's new pure-geometry layer.`;

    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [];
    if (refImage) {
      parts.push({
        inlineData: {
          data: refImage.data,
          mimeType: refImage.mimeType,
        },
      });
    }
    parts.push({ text: `${modePrefix}\n\n${prompt}` });

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_IMAGE_MODEL,
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio,
          },
        },
      });

      let imageDataUrl = '';
      let mimeType = 'image/png';
      let textNote = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data && !imageDataUrl) {
          mimeType = part.inlineData.mimeType || 'image/png';
          imageDataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textNote += (textNote ? '\n' : '') + part.text;
        }
      }

      if (!imageDataUrl) {
        res.status(502).json({
          error:
            textNote ||
            'Gemini image model did not return an image part. Ensure a billing-enabled API key is selected in Settings > Secrets or use Gemini Bridge mode.',
        });
        return;
      }

      res.json({
        imageDataUrl,
        mimeType,
        aspectRatio,
        mode: rawMode,
        model: GEMINI_IMAGE_MODEL,
        textNote: textNote || undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Keyframe generation failed.';
      res.status(502).json({ error: msg });
    }
  });

  // Closed-Loop Self-Hosted Agent VM endpoints (strictly confined to server-controlled .closed-loop-dist & .closed-loop-cache)
  app.get('/api/closed-loop/status', (_req, res) => {
    const oauthRefreshConfigured = isOAuthRefreshConfigured();
    const serviceAccountConfigured = isServiceAccountConfigured();
    const driveBridgeConfigured =
      (oauthRefreshConfigured || serviceAccountConfigured) &&
      Boolean(process.env.DRIVE_ROOT_FOLDER_ID?.trim());
    const reportPath = path.join(CLOSED_LOOP_DIR, 'data', 'qa-report.json');
    if (!fs.existsSync(reportPath)) {
      res.json({
        built: false,
        report: null,
        liveUrl: '/closed-loop-live/',
        driveBridgeConfigured,
        oauthRefreshConfigured,
        serviceAccountConfigured,
      });
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as Record<string, unknown>;
      const safeReport = { ...parsed, outputDir: '.closed-loop-dist' };
      res.json({
        built: true,
        report: safeReport,
        liveUrl: '/closed-loop-live/',
        driveBridgeConfigured,
        oauthRefreshConfigured,
        serviceAccountConfigured,
      });
    } catch {
      res.json({
        built: false,
        report: null,
        liveUrl: '/closed-loop-live/',
        driveBridgeConfigured,
        oauthRefreshConfigured,
        serviceAccountConfigured,
      });
    }
  });

  app.post('/api/closed-loop/build', async (req, res) => {
    if (!verifyClosedLoopApiToken(req, res)) return;

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const inferredDefaultMode =
      body.project !== undefined && body.composition === undefined ? 'single' : 'multi';
    const rawMode = clampString(body.mode, 16, inferredDefaultMode);
    if (rawMode !== 'single' && rawMode !== 'multi') {
      res.status(400).json({
        ok: false,
        error: 'Invalid mode. Expected "single" or "multi".',
      });
      return;
    }

    const allowWarnings = Boolean(body.allowWarnings);
    const emitZip = Boolean(body.emitZip);
    const emitPreviewHtml = Boolean(body.emitPreviewHtml);

    if (rawMode === 'single') {
      const candidateProject = body.project as Partial<LivingProject> | null | undefined;
      if (
        !candidateProject ||
        typeof candidateProject !== 'object' ||
        typeof candidateProject.title !== 'string' ||
        !Array.isArray(candidateProject.stages) ||
        candidateProject.stages.length < 1
      ) {
        res.status(400).json({
          ok: false,
          error: 'Invalid single-act project payload. Expected a LivingProject with at least 1 stage.',
        });
        return;
      }

      try {
        const report = await runClosedLoopSingleActBuild({
          project: candidateProject as LivingProject,
          outputDir: CLOSED_LOOP_DIR,
          allowedAssetRoots: [PUBLIC_DIR],
          allowWarnings,
          emitZip,
          emitPreviewHtml,
        });
        res.json({
          ok: true,
          liveUrl: '/closed-loop-live/',
          report: {
            ...report,
            outputDir: '.closed-loop-dist',
            emittedZipPath: report.emittedZipPath ? path.basename(report.emittedZipPath) : undefined,
            emittedPreviewHtmlPath: report.emittedPreviewHtmlPath
              ? path.basename(report.emittedPreviewHtmlPath)
              : undefined,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Closed-loop single-act build failed.';
        const status = /Path traversal|Disallowed|Invalid|blocked/i.test(msg) ? 400 : 500;
        res.status(status).json({ ok: false, error: msg });
      }
      return;
    }

    let composition: MultiActCompositionConfig | undefined;

    if (body.composition !== undefined) {
      const candidate = body.composition as Partial<MultiActCompositionConfig> | null;
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        !Array.isArray(candidate.acts) ||
        candidate.acts.length < 1 ||
        candidate.acts.length > 4
      ) {
        res.status(400).json({
          ok: false,
          error: 'Invalid composition payload. Expected 1 to 4 Hyperframe acts.',
        });
        return;
      }
      composition = candidate as MultiActCompositionConfig;
    }

    const extraManifestProducts = Array.isArray(body.extraManifestProducts)
      ? body.extraManifestProducts.slice(0, 64)
      : [];

    try {
      const report = await runClosedLoopVmBuild({
        composition,
        outputDir: CLOSED_LOOP_DIR,
        allowedAssetRoots: [PUBLIC_DIR],
        extraManifestProducts,
        allowWarnings,
        emitZip,
        emitPreviewHtml,
      });
      res.json({
        ok: true,
        liveUrl: '/closed-loop-live/',
        report: {
          ...report,
          outputDir: '.closed-loop-dist',
          emittedZipPath: report.emittedZipPath ? path.basename(report.emittedZipPath) : undefined,
          emittedPreviewHtmlPath: report.emittedPreviewHtmlPath
            ? path.basename(report.emittedPreviewHtmlPath)
            : undefined,
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Closed-loop VM build failed.';
      const status = /Path traversal|Disallowed|Invalid|blocked/i.test(msg) ? 400 : 500;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  app.post('/api/closed-loop/pull-drive', async (req, res) => {
    if (!verifyClosedLoopApiToken(req, res)) return;

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rootFolderId =
      clampString(body.folderId, 256) || process.env.DRIVE_ROOT_FOLDER_ID?.trim() || '';
    const projectSlug = clampString(body.projectSlug, 120) || undefined;

    if (!rootFolderId) {
      res.status(400).json({
        ok: false,
        error: 'folderId is required (or configure DRIVE_ROOT_FOLDER_ID on the server).',
      });
      return;
    }

    try {
      const { accessToken, authMode } = await resolveServerDriveAccessToken(
        extractCallerBearerToken(req)
      );
      const pulled = await pullDriveWorkspaceToCache({
        accessToken,
        rootFolderId,
        cacheRootDir: CLOSED_LOOP_CACHE_DIR,
        projectSlug,
      });

      res.json({
        ok: true,
        authMode,
        downloadedCount: pulled.downloadedFiles.length,
        totalBytes: pulled.totalBytes,
        files: pulled.downloadedFiles,
        hasManifest: Boolean(pulled.detectedManifestPath),
        hasProject: Boolean(pulled.detectedProjectPath),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pull workspace from Google Drive.';
      const status = /credentials missing|Unauthorized/i.test(msg)
        ? 401
        : /Invalid|not found/i.test(msg)
          ? 400
          : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  app.post('/api/closed-loop/build-and-publish-drive', async (req, res) => {
    if (!verifyClosedLoopApiToken(req, res)) return;

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rootFolderId =
      clampString(body.folderId, 256) || process.env.DRIVE_ROOT_FOLDER_ID?.trim() || '';
    const projectSlug = clampString(body.projectSlug, 120) || undefined;
    const requestedMode = clampString(body.mode, 16, projectSlug ? 'single' : 'multi');
    const mode = requestedMode === 'single' ? 'single' : 'multi';
    const allowWarnings = Boolean(body.allowWarnings);

    if (!rootFolderId) {
      res.status(400).json({
        ok: false,
        error: 'folderId is required (or configure DRIVE_ROOT_FOLDER_ID on the server).',
      });
      return;
    }

    try {
      const { accessToken, authMode } = await resolveServerDriveAccessToken(
        extractCallerBearerToken(req)
      );
      const pulled = await pullDriveWorkspaceToCache({
        accessToken,
        rootFolderId,
        cacheRootDir: CLOSED_LOOP_CACHE_DIR,
        projectSlug,
      });

      if (mode === 'single' && !pulled.detectedProjectPath) {
        res.status(404).json({
          ok: false,
          error: `Single-act build requested${projectSlug ? ` for "${projectSlug}"` : ''}, but no .hfproj.json project file was found in the pulled Drive workspace.`,
        });
        return;
      }

      const allowedRoots =
        mode === 'single' && pulled.detectedProjectPath
          ? [path.dirname(pulled.detectedProjectPath), pulled.workspaceDir, PUBLIC_DIR]
          : [pulled.workspaceDir, PUBLIC_DIR];

      const report =
        mode === 'single'
          ? await runClosedLoopSingleActBuild({
              project: loadProjectFromDisk(pulled.detectedProjectPath!),
              outputDir: CLOSED_LOOP_DIR,
              allowedAssetRoots: allowedRoots,
              allowWarnings,
              emitZip: true,
              emitPreviewHtml: true,
            })
          : await runClosedLoopVmBuild({
              composition: pulled.detectedManifestPath
                ? loadCompositionManifestFromDisk({
                    manifestPath: pulled.detectedManifestPath,
                    projectsDir: path.join(pulled.workspaceDir, '02_Projects'),
                  })
                : undefined,
              outputDir: CLOSED_LOOP_DIR,
              allowedAssetRoots: allowedRoots,
              allowWarnings,
              emitZip: true,
              emitPreviewHtml: true,
            });

      const artifactPaths: string[] = [];
      if (report.emittedZipPath) artifactPaths.push(report.emittedZipPath);
      if (report.emittedPreviewHtmlPath) artifactPaths.push(report.emittedPreviewHtmlPath);
      artifactPaths.push(path.join(CLOSED_LOOP_DIR, 'data', 'qa-report.json'));

      const publishSlug =
        projectSlug ||
        sanitizeSlug(report.perActQa[0]?.slug || 'aveslution-showcase') ||
        'aveslution-showcase';

      const qaParts: string[] = [];
      if (report.multiActQa) {
        qaParts.push(`Multi-Act QA ${report.multiActQa.passCount}/${report.multiActQa.totalCount}`);
      }
      for (const act of report.perActQa) {
        const driftPairs = act.liveDriftAudit?.checkedPairs ?? 0;
        const driftWarns = act.liveDriftAudit?.unapprovedWarningCount ?? 0;
        qaParts.push(
          `Act ${act.actIndex} (${act.title}): ${act.passCount} pass / ${act.failCount} fail / ${driftPairs} drift pairs (${driftWarns} unapproved warnings)`
        );
      }

      const published = await publishBuildArtifactsToDrive({
        accessToken,
        rootFolderId,
        slug: publishSlug,
        artifactPaths,
        handover: {
          buildHash: report.buildHash,
          builtAt: report.builtAt,
          mode: report.mode,
          passed: report.passed,
          qaSummary: qaParts.join(' | ') || (report.passed ? 'QA Passed' : 'QA Warnings'),
          liveUrl: '/closed-loop-live/',
        },
      });

      res.json({
        ok: true,
        authMode,
        liveUrl: '/closed-loop-live/',
        report: {
          ...report,
          outputDir: '.closed-loop-dist',
          emittedZipPath: report.emittedZipPath ? path.basename(report.emittedZipPath) : undefined,
          emittedPreviewHtmlPath: report.emittedPreviewHtmlPath
            ? path.basename(report.emittedPreviewHtmlPath)
            : undefined,
        },
        drivePublish: published,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Closed-loop Drive build and publish failed.';
      const status = /credentials missing|Unauthorized/i.test(msg)
        ? 401
        : /Path traversal|Disallowed|Invalid|blocked/i.test(msg)
          ? 400
          : 500;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  app.use('/closed-loop-live', express.static(CLOSED_LOOP_DIR, { fallthrough: true }));
  app.use('/closed-loop-live', (_req, res) => {
    res
      .status(404)
      .send('No closed-loop build published yet. Run a VM Closed-Loop Build from Page Composer or CLI.');
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      const indexFile = path.join(DIST_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AvESLuTion Hyperframe server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
