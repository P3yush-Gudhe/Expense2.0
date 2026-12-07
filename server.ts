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
const PRIMARY_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
const MODEL_CANDIDATES = Array.from(
  new Set([PRIMARY_MODEL, 'gemini-3.5-flash', 'gemini-3.5-flash-lite'])
);

function isTransientOrModelError(message: string): boolean {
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
    lower.includes('404')
  );
}

function extractGeminiError(err: unknown, fallbackMessage: string): { status: number; message: string } {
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

async function generateWithFallback(
  ai: GoogleGenAI,
  params: { contents: ContentListUnion; config?: GenerateContentConfig }
) {
  let lastError: unknown;
  for (const model of MODEL_CANDIDATES) {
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

const VALID_CATEGORIES = [
  'Food', 'Transport', 'Shopping', 'Entertainment', 'Health',
  'Education', 'Bills', 'Rent', 'Travel', 'Groceries', 'Personal',
  'Miscellaneous', 'Salary', 'Freelancing', 'Investments', 'Other',
] as const;

const VALID_PAYMENT_METHODS = [
  'Cash', 'UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet', 'Other',
] as const;

function resolveApiKey(overrideKey?: string): string {
  return (process.env.GEMINI_API_KEY || overrideKey || '').trim();
}

function getGeminiClient(overrideKey?: string): GoogleGenAI | null {
  const apiKey = resolveApiKey(overrideKey);
  if (!apiKey) return null;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health & AI configuration status
  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.json({ configured: Boolean(resolveApiKey()) });
  });

  // Server-side multi-turn Gemini chat route
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: Array<{ role?: string; content?: string }>;
      systemInstruction?: string;
      apiKey?: string;
    };

    const ai = getGeminiClient(body.apiKey);
    if (!ai) {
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

    // Gemini conversation history must begin with a user turn
    const firstUserIdx = sanitized.findIndex((m) => m.role === 'user');
    if (firstUserIdx === -1) {
      res.status(400).json({ error: 'At least one user message is required.' });
      return;
    }

    const conversation = sanitized.slice(firstUserIdx).slice(-20);
    const merged: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const msg of conversation) {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === msg.role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${msg.content}`;
      } else {
        merged.push({ role: msg.role, parts: [{ text: msg.content }] });
      }
    }

    if (merged.length === 0 || merged[merged.length - 1].role !== 'user') {
      res.status(400).json({ error: 'The latest message must be from the user.' });
      return;
    }

    try {
      const response = await generateWithFallback(ai, {
        contents: merged,
        ...(body.systemInstruction?.trim()
          ? { config: { systemInstruction: body.systemInstruction.trim() } }
          : {}),
      });
      res.json({ text: response.text ?? '' });
    } catch (err) {
      const { status, message } = extractGeminiError(err, 'Failed to generate AI chat response');
      console.error('[/api/ai/chat] Gemini error:', message);
      res.status(status).json({ error: message });
    }
  });

  // Server-side Gemini text/JSON proxy route
  app.post('/api/ai/generate', async (req: Request, res: Response) => {
    const body = req.body as {
      prompt?: string;
      systemInstruction?: string;
      jsonMode?: boolean;
      apiKey?: string;
    };

    const ai = getGeminiClient(body.apiKey);
    if (!ai) {
      res.status(400).json({ error: 'NO_API_KEY' });
      return;
    }

    if (!body.prompt || typeof body.prompt !== 'string') {
      res.status(400).json({ error: 'Prompt is required.' });
      return;
    }

    try {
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

      const response = await generateWithFallback(ai, {
        contents: body.prompt,
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });
      res.json({ text: response.text ?? '' });
    } catch (err) {
      const { status, message } = extractGeminiError(err, 'Failed to generate AI response');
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

    const ai = getGeminiClient(body.apiKey);
    if (!ai) {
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
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasImage && body.imageBase64 && body.mimeType) {
        parts.push({
          inlineData: {
            mimeType: body.mimeType,
            data: body.imageBase64,
          },
        });
      }
      parts.push({
        text: hasText
          ? `Parse this transaction: "${body.text!.trim()}"`
          : 'Extract the total transaction details from this receipt image.',
      });

      const response = await generateWithFallback(ai, {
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

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;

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
      const { status, message } = extractGeminiError(err, 'Failed to parse transaction');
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
