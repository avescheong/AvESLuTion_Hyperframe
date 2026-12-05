import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-4-hydrogen';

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/gemini/status', (_req, res) => {
    const available = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      available,
      model: GEMINI_MODEL,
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

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Design a locked-camera Living Hyperframe Blueprint for: "${concept}".
Placement: ${placement}. Aspect ratio: ${aspectRatio}. Exactly ${keyframeCount} ordered scroll stages from 0% to 100%.
Rules:
- Camera angle, horizon, shoreline, and foreground framing stay 100% locked across every stage.
- Reserve an open upper-center sky/copy pocket for website typography.
- Never include text, watermarks, static birds, or frozen floating leaves in the keyframe art.`,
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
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
