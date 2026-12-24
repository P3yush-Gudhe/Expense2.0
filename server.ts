import express from 'express';
import type { Request, Response } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type { ContentListUnion, GenerateContentConfig } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

for (const envFile of ['.env.local', '.env']) {
  const envPath = path.join(__dirname, envFile);
  if (existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch (err) {
      console.warn(`Warning: could not load ${envFile}:`, err instanceof Error ? err.message : err);
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST?.trim();
const DISPLAY_HOST = !HOST || HOST === '0.0.0.0' || HOST === '::' ? 'localhost' : HOST;

const PRIMARY_GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
const GEMINI_MODEL_CANDIDATES = Array.from(
  new Set([PRIMARY_GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-3.5-flash-lite'])
);

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const PREFERRED_GROQ_TEXT_MODELS = [
  'llama-3.3-70b-versatile',
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3-32b',
  'llama-3.1-8b-instant',
];
const PREFERRED_GROQ_VISION_MODELS = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
];

const VALID_CATEGORIES = [
  'Food', 'Transport', 'Shopping', 'Entertainment', 'Health',
  'Education', 'Bills', 'Rent', 'Travel', 'Groceries', 'Personal',
  'Miscellaneous', 'Salary', 'Freelancing', 'Investments', 'Other',
] as const;

const VALID_PAYMENT_METHODS = [
  'Cash', 'UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet', 'Other',
] as const;

type AIProvider = 'groq' | 'gemini';

interface ResolvedProvider {
  provider: AIProvider;
  apiKey: string;
}

class HttpApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type GroqMessageContent =
  | string
  | Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string } }
    >;

interface GroqChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: GroqMessageContent;
}

const groqModelCache = new Map<string, { models: string[]; expiresAt: number }>();

function resolveAIProvider(overrideKey?: string): ResolvedProvider | null {
  const override = overrideKey?.trim();
  if (override) {
    return {
      provider: override.startsWith('gsk_') ? 'groq' : 'gemini',
      apiKey: override,
    };
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    return { provider: 'groq', apiKey: groqKey };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      provider: geminiKey.startsWith('gsk_') ? 'groq' : 'gemini',
      apiKey: geminiKey,
    };
  }

  return null;
}

function isTransientOrModelError(message: string, status?: number): boolean {
  if (status === 404 || status === 429 || status === 503 || status === 504) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('deadline') ||
    lower.includes('timed out') ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('not found') ||
    lower.includes('model_not_found') ||
    lower.includes('decommissioned') ||
    lower.includes('404')
  );
}

function extractAIError(err: unknown, fallbackMessage: string): { status: number; message: string } {
  if (err instanceof HttpApiError) {
    return { status: err.status, message: err.message };
  }
  const raw = err instanceof Error ? err.message : fallbackMessage;
  try {
    const parsed = JSON.parse(raw) as { error?: { code?: number; message?: string } };
    if (parsed?.error?.message) {
      const code = Number(parsed.error.code);
      const status = Number.isInteger(code) && code >= 400 && code < 600 ? code : 500;
      return { status, message: parsed.error.message };
    }
  } catch {
    /* raw error is plain text */
  }
  return { status: 500, message: raw };
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 25000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateGeminiWithFallback(
  apiKey: string,
  params: { contents: ContentListUnion; config?: GenerateContentConfig }
) {
  const ai = createGeminiClient(apiKey);
  let lastError: unknown;
  for (const model of GEMINI_MODEL_CANDIDATES) {
    try {
      return await ai.models.generateContent({ model, ...params });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!isTransientOrModelError(msg)) {
        throw err;
      }
      console.warn(`[Gemini] Model "${model}" unavailable, trying fallback...`);
    }
  }
  throw lastError;
}

async function parseGroqErrorResponse(res: globalThis.Response): Promise<HttpApiError> {
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return new HttpApiError(res.status, parsed.error.message);
    }
  } catch {
    /* non-JSON body */
  }
  return new HttpApiError(res.status, text || `Groq API request failed (${res.status})`);
}

async function getGroqModels(apiKey: string, requireVision: boolean): Promise<string[]> {
  const cached = groqModelCache.get(apiKey);
  let availableIds: string[];

  if (cached && cached.expiresAt > Date.now()) {
    availableIds = cached.models;
  } else {
    const res = await fetch(`${GROQ_BASE_URL}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw await parseGroqErrorResponse(res);
    }
    const payload = (await res.json()) as { data?: Array<{ id?: string }> };
    availableIds = (payload.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);
    groqModelCache.set(apiKey, {
      models: availableIds,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
  }

  const chatCapable = availableIds.filter((id) => {
    const lower = id.toLowerCase();
    return (
      !lower.includes('whisper') &&
      !lower.includes('guard') &&
      !lower.includes('tts') &&
      !lower.includes('orpheus')
    );
  });

  const preferred = requireVision ? PREFERRED_GROQ_VISION_MODELS : PREFERRED_GROQ_TEXT_MODELS;
  const customModel = process.env.GROQ_MODEL?.trim();
  const ordered: string[] = [];

  if (customModel && chatCapable.includes(customModel)) {
    ordered.push(customModel);
  }
  for (const model of preferred) {
    if (chatCapable.includes(model) && !ordered.includes(model)) {
      ordered.push(model);
    }
  }
  if (requireVision) {
    for (const model of chatCapable) {
      if ((model.toLowerCase().includes('llama-4') || model.toLowerCase().includes('vision')) && !ordered.includes(model)) {
        ordered.push(model);
      }
    }
    if (ordered.length === 0) {
      throw new HttpApiError(422, 'No vision-capable Groq model is available on this API key for receipt scanning.');
    }
    return ordered;
  }

  for (const model of chatCapable) {
    if (!ordered.includes(model)) {
      ordered.push(model);
    }
  }

  return ordered.length > 0 ? ordered : PREFERRED_GROQ_TEXT_MODELS;
}

async function callGroqChat(
  apiKey: string,
  messages: GroqChatMessage[],
  options: { jsonObjectOnly?: boolean; requireVision?: boolean } = {}
): Promise<string> {
  const candidates = await getGroqModels(apiKey, Boolean(options.requireVision));
  let lastError: unknown;

  for (const model of candidates.slice(0, 4)) {
    const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        ...(options.jsonObjectOnly ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      return data.choices?.[0]?.message?.content ?? '';
    }

    const err = await parseGroqErrorResponse(res);
    lastError = err;
    if (!isTransientOrModelError(err.message, err.status)) {
      throw err;
    }
    console.warn(`[Groq] Model "${model}" unavailable (${err.status}), trying fallback...`);
  }

  throw lastError;
}

function extractJSONObjectText(rawText: string): string {
  const cleaned = rawText.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return cleaned.slice(start, end + 1);
  }
  return cleaned || '{}';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health & AI configuration status
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const resolved = resolveAIProvider();
    res.json({
      configured: Boolean(resolved),
      provider: resolved?.provider ?? null,
    });
  });

  // Server-side multi-turn AI chat route
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: Array<{ role?: string; content?: string }>;
      systemInstruction?: string;
      apiKey?: string;
    };

    const resolved = resolveAIProvider(body.apiKey);
    if (!resolved) {
      res.status(400).json({ error: 'NO_API_KEY' });
      return;
    }

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const sanitized = body.messages
      .filter(
        (m): m is { role: 'user' | 'model'; content: string } =>
          Boolean(
            m &&
              (m.role === 'user' || m.role === 'model') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
      )
      .map((m) => ({ role: m.role, content: m.content.trim() }));

    const firstUserIdx = sanitized.findIndex((m) => m.role === 'user');
    if (firstUserIdx === -1) {
      res.status(400).json({ error: 'At least one user message is required.' });
      return;
    }

    const conversation = sanitized.slice(firstUserIdx).slice(-20);
    const merged: Array<{ role: 'user' | 'model'; content: string }> = [];
    for (const msg of conversation) {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === msg.role) {
        prev.content = `${prev.content}\n\n${msg.content}`;
      } else {
        merged.push({ role: msg.role, content: msg.content });
      }
    }

    if (merged.length === 0 || merged[merged.length - 1].role !== 'user') {
      res.status(400).json({ error: 'The latest message must be from the user.' });
      return;
    }

    try {
      let text = '';
      if (resolved.provider === 'groq') {
        const groqMessages: GroqChatMessage[] = [
          ...(body.systemInstruction?.trim()
            ? [{ role: 'system' as const, content: body.systemInstruction.trim() }]
            : []),
          ...merged.map((m) => ({
            role: (m.role === 'model' ? 'assistant' : 'user') as 'assistant' | 'user',
            content: m.content,
          })),
        ];
        text = await callGroqChat(resolved.apiKey, groqMessages);
      } else {
        const response = await generateGeminiWithFallback(resolved.apiKey, {
          contents: merged.map((m) => ({ role: m.role, parts: [{ text: m.content }] })),
          ...(body.systemInstruction?.trim()
            ? { config: { systemInstruction: body.systemInstruction.trim() } }
            : {}),
        });
        text = response.text ?? '';
      }

      res.json({ text });
    } catch (err) {
      const { status, message } = extractAIError(err, 'Failed to generate AI chat response');
      console.error(`[/api/ai/chat] ${resolved.provider} error:`, message);
      res.status(status).json({ error: message });
    }
  });

  // Server-side AI text/JSON proxy route
  app.post('/api/ai/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      systemInstruction?: string;
      jsonMode?: boolean;
      apiKey?: string;
    };

    const resolved = resolveAIProvider(body.apiKey);
    if (!resolved) {
      res.status(400).json({ error: 'NO_API_KEY' });
      return;
    }

    if (!body.prompt || typeof body.prompt !== 'string') {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    try {
      let text = '';
      if (resolved.provider === 'groq') {
        const sysParts = [body.systemInstruction?.trim() || ''];
        if (body.jsonMode) {
          sysParts.push('Return ONLY valid JSON with no markdown code fences or extra explanation.');
        }
        const systemText = sysParts.filter(Boolean).join('\n');
        const groqMessages: GroqChatMessage[] = [
          ...(systemText ? [{ role: 'system' as const, content: systemText }] : []),
          { role: 'user', content: body.prompt },
        ];
        text = await callGroqChat(resolved.apiKey, groqMessages);
      } else {
        const config: {
          systemInstruction?: string;
          responseMimeType?: string;
        } = {};
        if (body.systemInstruction) {
          config.systemInstruction = body.systemInstruction;
        }
        if (body.jsonMode) {
          config.responseMimeType = 'application/json';
        }

        const response = await generateGeminiWithFallback(resolved.apiKey, {
          contents: body.prompt,
          ...(Object.keys(config).length > 0 ? { config } : {}),
        });
        text = response.text ?? '';
      }

      res.json({ text });
    } catch (err) {
      const { status, message } = extractAIError(err, 'Failed to generate AI response');
      console.error(`[/api/ai/generate] ${resolved.provider} error:`, message);
      res.status(status).json({ error: message });
    }
  });

  // Server-side natural-language & receipt transaction parser
  app.post('/api/ai/parse-transaction', async (req: Request, res: Response) => {
    const body = req.body as {
      text?: string;
      imageBase64?: string;
      mimeType?: string;
      currency?: string;
      todayISO?: string;
      apiKey?: string;
    };

    const resolved = resolveAIProvider(body.apiKey);
    if (!resolved) {
      res.status(400).json({ error: 'NO_API_KEY' });
      return;
    }

    const hasText = Boolean(body.text && body.text.trim().length > 0);
    const hasImage = Boolean(body.imageBase64 && body.mimeType);
    if (!hasText && !hasImage) {
      res.status(400).json({ error: 'Provide a description or receipt image to parse.' });
      return;
    }

    const todayStr = (body.todayISO || new Date().toISOString()).slice(0, 10);
    const currency = body.currency || 'INR';

    const instruction = [
      `You extract structured financial transaction details from user text or receipt images.`,
      `Today's date is ${todayStr}. Default currency is ${currency}.`,
      `Resolve relative dates like "today", "yesterday", or weekday names to YYYY-MM-DD format.`,
      `If no date is mentioned or visible, use ${todayStr}.`,
      `Choose type strictly from: "income" or "expense".`,
      `Choose category strictly from: ${VALID_CATEGORIES.join(', ')}.`,
      `Choose paymentMethod strictly from: ${VALID_PAYMENT_METHODS.join(', ')}. Default to "UPI" if unclear for digital/India context or "Other" if unknown.`,
      `Keep note concise (merchant or short description, max 80 chars).`,
      `Set confidence between 0 and 1 based on how clear the amount and intent are.`,
    ].join(' ');

    try {
      let rawText = '{}';
      const userPrompt = hasText
        ? `Parse this transaction: "${body.text!.trim()}"`
        : 'Extract the total transaction details from this receipt image.';

      if (resolved.provider === 'groq') {
        const schemaNote =
          'Return ONLY a JSON object with keys: "type" ("income"|"expense"), "amount" (number), "category" (string), "date" ("YYYY-MM-DD"), "paymentMethod" (string), "note" (string), "tags" (string[]), "confidence" (number 0..1).';
        const userContent: GroqMessageContent =
          hasImage && body.imageBase64 && body.mimeType
            ? [
                {
                  type: 'image_url',
                  image_url: { url: `data:${body.mimeType};base64,${body.imageBase64}` },
                },
                { type: 'text', text: userPrompt },
              ]
            : userPrompt;

        rawText = await callGroqChat(
          resolved.apiKey,
          [
            { role: 'system', content: `${instruction} ${schemaNote}` },
            { role: 'user', content: userContent },
          ],
          { jsonObjectOnly: true, requireVision: hasImage }
        );
      } else {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
        if (hasImage && body.imageBase64 && body.mimeType) {
          parts.push({
            inlineData: {
              mimeType: body.mimeType,
              data: body.imageBase64,
            },
          });
        }
        parts.push({ text: userPrompt });

        const response = await generateGeminiWithFallback(resolved.apiKey, {
          contents: { parts },
          config: {
            systemInstruction: instruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                type: { type: Type.STRING, description: 'Either "income" or "expense".' },
                amount: { type: Type.NUMBER, description: 'Positive numeric transaction amount.' },
                category: { type: Type.STRING, description: 'One of the allowed Category values.' },
                date: { type: Type.STRING, description: 'Date in YYYY-MM-DD format.' },
                paymentMethod: { type: Type.STRING, description: 'One of the allowed PaymentMethod values.' },
                note: { type: Type.STRING, description: 'Short merchant or description note.' },
                tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Up to 3 short lowercase tags.',
                },
                confidence: { type: Type.NUMBER, description: 'Confidence score between 0 and 1.' },
              },
              required: ['type', 'amount', 'category', 'date', 'paymentMethod', 'note', 'tags', 'confidence'],
            },
          },
        });
        rawText = response.text ?? '{}';
      }

      const parsed = JSON.parse(extractJSONObjectText(rawText)) as Record<string, unknown>;

      const txType = parsed.type === 'income' ? 'income' : 'expense';
      const rawAmount = Number(parsed.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        res.status(422).json({ error: 'Could not detect a valid transaction amount. Please include an amount or clearer receipt.' });
        return;
      }

      const rawCategory = String(parsed.category ?? '');
      const category = (VALID_CATEGORIES as readonly string[]).includes(rawCategory)
        ? rawCategory
        : txType === 'income'
          ? 'Salary'
          : 'Other';

      const rawMethod = String(parsed.paymentMethod ?? '');
      const paymentMethod = (VALID_PAYMENT_METHODS as readonly string[]).includes(rawMethod)
        ? rawMethod
        : 'UPI';

      const rawDate = String(parsed.date ?? todayStr).slice(0, 10);
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !Number.isNaN(Date.parse(rawDate))
        ? rawDate
        : todayStr;

      const note = typeof parsed.note === 'string' ? parsed.note.trim().slice(0, 200) : '';
      const tags = Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 3)
        : [];
      const confidenceNum = Number(parsed.confidence);
      const confidence = Number.isFinite(confidenceNum)
        ? Math.min(1, Math.max(0, confidenceNum))
        : 0.85;

      res.json({
        transaction: {
          type: txType,
          amount: Math.round(rawAmount * 100) / 100,
          category,
          date: validDate,
          paymentMethod,
          note,
          tags,
          confidence,
        },
      });
    } catch (err) {
      const { status, message } = extractAIError(err, 'Failed to parse transaction');
      console.error(`[/api/ai/parse-transaction] ${resolved.provider} error:`, message);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const onListening = () => {
    console.log(`Server running at http://${DISPLAY_HOST}:${PORT}`);
  };

  const server = HOST
    ? app.listen(PORT, HOST, onListening)
    : app.listen(PORT, onListening);

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the existing process or set PORT to another port.`);
    } else {
      console.error('Server error:', err);
    }
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
