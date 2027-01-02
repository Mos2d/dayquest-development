import express from 'express';
import type { Request, Response } from 'express';
import dotenv from 'dotenv';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { assistantCapabilities, assistantEntities, assistantOperations } from './src/lib/assistantIntent.ts';
import { draftClarification } from './src/lib/assistantBatch.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers for accurate client IP detection
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.json({ limit: '64kb' }));

// Load public Firebase projectId for server-side ID token verification (no secret needed)
function loadFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) return process.env.FIREBASE_PROJECT_ID.trim();
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}
const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { keys: Record<string, string>; expiresAt: number } = {
  keys: {},
  expiresAt: 0,
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < cachedCerts.expiresAt && Object.keys(cachedCerts.keys).length > 0) {
    return cachedCerts.keys;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Could not fetch Google signing certificates.');
  }
  const keys = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = { keys, expiresAt: now + maxAgeSec * 1000 };
  return keys;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(
  authHeader: string | undefined
): Promise<{ uid: string; emailVerified: boolean } | null> {
  if (!FIREBASE_PROJECT_ID || !authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);
  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = payload.exp;
  const iat = payload.iat;
  const sub = payload.sub;
  const iss = payload.iss;
  const aud = payload.aud;
  if (
    typeof exp !== 'number' || exp <= nowSec ||
    typeof iat !== 'number' || iat > nowSec + 300 ||
    typeof sub !== 'string' || sub.length === 0 || sub.length > 128 ||
    aud !== FIREBASE_PROJECT_ID ||
    iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`
  ) {
    return null;
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    return null;
  }

  // Untrusted key IDs must not invalidate Google's cache or select inherited keys.
  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (typeof cert !== 'string') return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = Buffer.from(sigB64, 'base64url');
  if (!verifier.verify(cert, signature)) return null;

  return {
    uid: sub,
    emailVerified: payload.email_verified === true,
  };
}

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
const MAX_CACHE_ENTRIES = 200;
const MAX_RATE_BUCKETS = 5000;
const MAX_REQUESTS_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

function checkRateLimit(key: string): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  if (rateLimits.size > MAX_RATE_BUCKETS) {
    for (const [k, b] of rateLimits) {
      if (now >= b.resetAt) rateLimits.delete(k);
    }
  }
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

function getCacheKey(uid: string, route: string, body: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([uid, route, body]))
    .digest('hex');
}

function setCachedResponse(key: string, data: unknown): void {
  const now = Date.now();
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, entry] of responseCache) {
      if (entry.expiresAt <= now) responseCache.delete(k);
    }
    if (responseCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
  }
  responseCache.set(key, { expiresAt: now + CACHE_TTL_MS, data });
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
  // Require a valid Firebase Auth ID token so unauthenticated callers cannot consume Gemini quota
  let verifiedUser: { uid: string; emailVerified: boolean } | null = null;
  try {
    verifiedUser = await verifyFirebaseIdToken(req.headers.authorization);
  } catch (authErr) {
    console.error('Firebase token verification error:', authErr);
    res.status(503).json({
      error: 'Authentication verification is temporarily unavailable. Try the built-in rules-based planner.',
      code: 'AUTH_UNAVAILABLE',
    });
    return;
  }
  if (!verifiedUser?.emailVerified) {
    res.status(401).json({
      error: 'Sign in with Google to use Gemini AI, or use the built-in rules-based planner below.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const mode = typeof body?.mode === 'string' ? body.mode.slice(0, 32) : 'chat';
  const submittedPrompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
  if (mode === 'draft_tasks' && submittedPrompt.length > 4200) {
    res.status(400).json({ error: 'That request is too long. Please shorten it and try again.' });
    return;
  }
  const prompt = mode === 'draft_tasks' ? submittedPrompt : submittedPrompt.slice(0, 1200);
  const availabilityStart =
    typeof body?.availabilityStart === 'string' ? body.availabilityStart.slice(0, 10) : '08:00';
  const availabilityEnd =
    typeof body?.availabilityEnd === 'string' ? body.availabilityEnd.slice(0, 10) : '21:30';
  const todayDate = typeof body?.todayDate === 'string' ? body.todayDate.slice(0, 20) : new Date().toISOString().slice(0, 10);
  const tasks = sanitizeTasks(body?.tasks);

  if (!prompt && (mode === 'chat' || mode === 'draft_tasks')) {
    res.status(400).json({ error: 'Please enter a message or pick a planning shortcut.' });
    return;
  }

  if (mode === 'draft_tasks') {
    let question: string | undefined;
    // Clarification envelopes contain the original request plus the user's corrections.
    // Check the latest answer, not a date the user has already corrected.
    try {
      const envelope = JSON.parse(prompt);
      const answer = Array.isArray(envelope?.clarifications) ? envelope.clarifications.at(-1)?.answer : undefined;
      question = draftClarification(typeof answer === 'string' ? answer : prompt);
    } catch {
      question = draftClarification(prompt);
    }
    if (question) {
      res.json({ question, actions: [] });
      return;
    }
  }

  // Rate limit per authenticated user
  const clientKey = `user:${verifiedUser.uid}`;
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

  // Check cache (scoped per authenticated user)
  const cacheKey = getCacheKey(verifiedUser.uid, mode, {
    prompt,
    availabilityStart,
    availabilityEnd,
    todayDate,
    tasks,
  });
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
    if (mode === 'draft_tasks') {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        store: false,
        input: prompt,
        system_instruction: [
          'Classify the request before extracting fields. DayQuest capabilities: ' + JSON.stringify(assistantCapabilities) + '.',
          'For each requested change, return its real entity and operation, even when unsupported. Rescheduling, completing, or changing an existing item is modify; never reinterpret it as create. Populate task only for a newly requested task.',
          'For a task edit or deletion, put the referenced title in target, and its current date in targetDate only if specified. For a rename use title; for a move use dueDate and/or startTime. Do not guess task titles or IDs. For new empty personal lists use title. Shared lists must use entity family. Adding or changing list entries and changing task status are unsupported; use operation other.',
          'Only one edit, deletion, or list creation can be reviewed at a time, separately from new tasks. If a request mixes these changes, set question to ask which to do first and return an empty actions array.',
          'When the user answers a clarification, prefer their latest correction or selected change and ignore superseded choices. Put any follow-up in question, not message. Use message only for read-only conversation that does not need a follow-up.',
          'For a read-only question or conversation, return an empty actions array and a short message. You have no workspace data in this request; never invent it. If a change is ambiguous between creating and modifying, ask rather than guessing.',
          'Today in the user calendar is ' + todayDate + '. Return one task per occurrence and preserve explicitly requested times.',
          'Use concise action titles, ISO dates, 24-hour times, and explicit family visibility only when requested.',
          'Omit unspecified optional fields. Never substitute today for an unclear date. If any detail is ambiguous, misspelled, impossible, or contradictory, ask one targeted question and return no drafts.',
          'Do not silently truncate. If more than 10 tasks are needed, ask the user to narrow the request. Report any unsupported part separately.',
        ].join(' '),
        response_format: {
          type: 'text', mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              message: { type: 'string' },
              actions: {
                type: 'array', items: {
                  type: 'object',
                  properties: {
                    entity: { type: 'string', enum: [...assistantEntities, 'other'] },
                    operation: { type: 'string', enum: [...assistantOperations, 'other'] },
                    target: { type: 'string' },
                    targetDate: { type: 'string' },
                    title: { type: 'string' },
                    dueDate: { type: 'string' },
                    startTime: { type: 'string' },
                    task: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' }, dueDate: { type: 'string' },
                        startTime: { type: 'string' }, endTime: { type: 'string' },
                        estimatedMinutes: { type: 'integer' },
                        visibility: { type: 'string', enum: ['private', 'family'] },
                      },
                      required: ['title'],
                    },
                  },
                  required: ['entity', 'operation'],
                },
              },
            },
            required: ['actions'],
          },
        },
      });
      res.json(JSON.parse(interaction.output_text || '{}'));
      return;
    }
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
- Never equate religious activities or Quran revision with competitive Points rankings; suggest respectful, realistic Points or 0 Points if personal/devotional.
- Use suggested Points scale: 0 trivial, 5 very easy, 10 easy, 25 moderate, 50 difficult, 100 major milestone.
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

    setCachedResponse(cacheKey, payload);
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
