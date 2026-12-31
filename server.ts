import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers for accurate rate-limit keying
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

// --- Server-Side Gemini Client (Never exposed to browser) ---
const AI_MODEL = 'gemini-3.5-flash-lite';
const getAiClient = (): GoogleGenAI | null => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

// --- Simple In-Memory Rate Limiter & Cache (Free-Tier Quota Protection) ---
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateLimits = new Map<string, RateBucket>();
const responseCache = new Map<string, { expiresAt: number; data: unknown }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

function checkRateLimit(key: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  let bucket = rateLimits.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + HOUR_MS };
  }
  if (bucket.count >= MAX_REQUESTS_PER_HOUR) {
    rateLimits.set(key, bucket);
    return { allowed: false, remaining: 0, resetAt: bucket.resetAt };
  }
  bucket.count += 1;
  rateLimits.set(key, bucket);
  return { allowed: true, remaining: MAX_REQUESTS_PER_HOUR - bucket.count, resetAt: bucket.resetAt };
}

function getCacheKey(route: string, body: unknown): string {
  return `${route}:${JSON.stringify(body).slice(0, 1200)}`;
}

// Health check & AI availability status (returns no secrets)
app.get('/api/health', (_req: Request, res: Response) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const aiConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.trim() !== '');
  res.json({
    ok: true,
    aiConfigured,
    model: AI_MODEL,
  });
});

interface IncomingTaskSummary {
  title: string;
  category?: string;
  estimatedMinutes?: number;
  priority?: string;
  dueDate?: string;
  status?: string;
}

function sanitizeTasks(raw: unknown): IncomingTaskSummary[] {
  if (!Array.isArray(raw)) return [];
  const result: IncomingTaskSummary[] = [];
  for (const t of raw.slice(0, 25)) {
    if (!t || typeof t !== 'object') continue;
    const obj = t as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
    if (!title) continue;
    result.push({
      title,
      category: typeof obj.category === 'string' ? obj.category.slice(0, 40) : 'Personal',
      estimatedMinutes:
        typeof obj.estimatedMinutes === 'number' && Number.isFinite(obj.estimatedMinutes)
          ? Math.max(5, Math.min(480, Math.round(obj.estimatedMinutes)))
          : 30,
      priority: typeof obj.priority === 'string' ? obj.priority.slice(0, 16) : 'medium',
      dueDate: typeof obj.dueDate === 'string' ? obj.dueDate.slice(0, 20) : '',
      status: typeof obj.status === 'string' ? obj.status.slice(0, 20) : 'todo',
    });
  }
  return result;
}

// --- AI Assistant Plan & Chat Endpoint ---
app.post('/api/ai/assist', async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const mode = typeof body?.mode === 'string' ? body.mode.slice(0, 32) : 'chat';
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 1200) : '';
  const availabilityStart =
    typeof body?.availabilityStart === 'string' ? body.availabilityStart.slice(0, 10) : '08:00';
  const availabilityEnd =
    typeof body?.availabilityEnd === 'string' ? body.availabilityEnd.slice(0, 10) : '21:30';
  const todayDate = typeof body?.todayDate === 'string' ? body.todayDate.slice(0, 20) : new Date().toISOString().slice(0, 10);
  const tasks = sanitizeTasks(body?.tasks);

  if (!prompt && mode === 'chat') {
    res.status(400).json({ error: 'Please enter a message or pick a planning shortcut.' });
    return;
  }

  // Rate limit per client IP
  const clientKey = req.ip || 'unknown';
  const rate = checkRateLimit(clientKey);
  if (!rate.allowed) {
    res.status(429).json({
      error: 'Hourly AI request limit reached. Use the built-in rules-based planner or try again later.',
      code: 'RATE_LIMITED',
      resetAt: rate.resetAt,
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini AI is not configured on this server yet. Switch to the built-in rules-based planner to organize your schedule immediately.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  // Check cache
  const cacheKey = getCacheKey(mode, { prompt, availabilityStart, availabilityEnd, todayDate, tasks });
  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({
      ...(cached.data as object),
      cached: true,
      remainingHourly: rate.remaining,
    });
    return;
  }

  try {
    const taskContext =
      tasks.length > 0
        ? tasks
            .map(
              (t, i) =>
                `${i + 1}. "${t.title}" [${t.category}, ${t.priority}, ~${t.estimatedMinutes}m, due: ${t.dueDate || 'none'}, status: ${t.status}]`
            )
            .join('\n')
        : 'No existing tasks provided.';

    const systemInstruction = `You are DayQuest's friendly, practical, calm productivity assistant.
You help everyday people and families plan days, break down goals, avoid burnout, and keep realistic schedules with breaks and rest.
Rules:
- Respect available hours: ${availabilityStart} to ${availabilityEnd}.
- Always include short breaks between deep blocks and never double-book time slots.
- Never equate religious activities or Quran revision with competitive XP rankings; suggest respectful, realistic XP or 0 XP if personal/devotional.
- Use suggested XP scale: 0 trivial, 5 very easy, 10 easy, 25 moderate, 50 difficult, 100 major milestone.
- Today's date is ${todayDate}.
- Respond strictly in the requested JSON schema. Keep summary concise, warm, and actionable (2-4 sentences).`;

    const userInput = `Action mode: ${mode}
User request: ${prompt || `Help me with: ${mode}`}
Authorized non-sensitive task context:
${taskContext}`;

    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      input: userInput,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Short friendly reply explaining the plan or advice.' },
            conflicts: {
              type: 'array',
              items: { type: 'string' },
              description: 'Any scheduling conflicts or overload warnings detected.',
            },
            suggestedTasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  categoryId: {
                    type: 'string',
                    description: 'One of: study, quran, religion, personal, family, work, chores, groceries, health, reading, cooking, entertainment, rest, other',
                  },
                  priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                  dueDate: { type: 'string', description: 'YYYY-MM-DD' },
                  startTime: { type: 'string', description: 'HH:MM 24h or empty string' },
                  endTime: { type: 'string', description: 'HH:MM 24h or empty string' },
                  estimatedMinutes: { type: 'integer' },
                  xpValue: { type: 'integer' },
                  xpReason: { type: 'string' },
                  targetAmount: { type: 'number' },
                  unit: { type: 'string' },
                  subtasks: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                },
                required: ['title', 'categoryId', 'priority', 'dueDate', 'estimatedMinutes', 'xpValue'],
              },
            },
          },
          required: ['summary', 'conflicts', 'suggestedTasks'],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    let parsed: { summary?: string; conflicts?: string[]; suggestedTasks?: unknown[] };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { summary: rawText, conflicts: [], suggestedTasks: [] };
    }

    const validCategories = new Set([
      'study', 'quran', 'religion', 'personal', 'family', 'work',
      'chores', 'groceries', 'health', 'reading', 'cooking',
      'entertainment', 'rest', 'other',
    ]);
    const validPriorities = new Set(['low', 'medium', 'high', 'urgent']);

    const suggestedTasks = Array.isArray(parsed.suggestedTasks)
      ? parsed.suggestedTasks.slice(0, 12).map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const cat = typeof obj.categoryId === 'string' && validCategories.has(obj.categoryId) ? obj.categoryId : 'personal';
          const pri = typeof obj.priority === 'string' && validPriorities.has(obj.priority) ? obj.priority : 'medium';
          return {
            title: typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : 'Planned Task',
            categoryId: cat,
            priority: pri,
            dueDate: typeof obj.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dueDate) ? obj.dueDate : todayDate,
            startTime: typeof obj.startTime === 'string' && /^\d{2}:\d{2}$/.test(obj.startTime) ? obj.startTime : '',
            endTime: typeof obj.endTime === 'string' && /^\d{2}:\d{2}$/.test(obj.endTime) ? obj.endTime : '',
            estimatedMinutes:
              typeof obj.estimatedMinutes === 'number' && Number.isFinite(obj.estimatedMinutes)
                ? Math.max(5, Math.min(480, Math.round(obj.estimatedMinutes)))
                : 30,
            xpValue:
              typeof obj.xpValue === 'number' && Number.isFinite(obj.xpValue)
                ? Math.max(0, Math.min(200, Math.round(obj.xpValue)))
                : 10,
            xpReason: typeof obj.xpReason === 'string' ? obj.xpReason.slice(0, 140) : '',
            targetAmount:
              typeof obj.targetAmount === 'number' && obj.targetAmount > 1 ? Math.round(obj.targetAmount) : undefined,
            unit: typeof obj.unit === 'string' ? obj.unit.slice(0, 30) : undefined,
            subtasks: Array.isArray(obj.subtasks)
              ? obj.subtasks
                  .slice(0, 8)
                  .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                  .map((s) => s.trim().slice(0, 100))
              : [],
          };
        })
      : [];

    const payload = {
      summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 1200) : 'Here is a balanced plan.',
      conflicts: Array.isArray(parsed.conflicts)
        ? parsed.conflicts.slice(0, 6).filter((c): c is string => typeof c === 'string')
        : [],
      suggestedTasks,
      model: AI_MODEL,
      source: 'gemini',
    };

    responseCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: payload });
    res.json({
      ...payload,
      cached: false,
      remainingHourly: rate.remaining,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'AI request failed';
    const status = message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
      ? 429
      : message.includes('403') || message.includes('API_KEY')
        ? 403
        : 502;
    res.status(status).json({
      error:
        status === 429
          ? 'Free-tier Gemini quota is temporarily exhausted. Use the built-in rules-based planner for now.'
          : 'Could not reach Gemini AI right now. You can use the built-in rules-based planner anytime.',
      code: status === 429 ? 'QUOTA_EXHAUSTED' : 'AI_ERROR',
      details: message.slice(0, 200),
    });
  }
});

// Mount Vite in dev or static dist in production
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DayQuest server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DayQuest server:', err);
  process.exit(1);
});
