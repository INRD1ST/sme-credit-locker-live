/**
 * Vercel Serverless Function — Fireworks Nexus Auto proxy for sme.bom.ae
 *
 * Keeps FIREWORKS_API_KEY on the server so judges visiting the deployed app get
 * live Fireworks Nexus responses (model: "auto") without entering a key.
 * The key is never hardcoded and never returned to the browser.
 *
 * Local development with `vite` does not serve /api/analyze; the client detects
 * that and falls back to the Local Underwriting Engine or a browser Settings key.
 */

declare const process: { env: Record<string, string | undefined> };

const FIREWORKS_URL = 'https://api.fireworks.ai/inference/v1/chat/completions';
const FIREWORKS_MODEL = 'auto';
const MAX_MESSAGES = 24;
const MAX_TOTAL_CHARS = 70_000;
const MAX_SINGLE_CHARS = 20_000;

type ChatRole = 'system' | 'user' | 'assistant';

interface ChatMessage {
  role: ChatRole;
  content: string;
}

interface AnalyzeBody {
  messages?: unknown;
  temperature?: unknown;
  max_tokens?: unknown;
  maxTokens?: unknown;
}

interface ProxyRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ProxyResponse {
  status(code: number): ProxyResponse;
  setHeader(name: string, value: string): void;
  json(body: unknown): void;
  end(body?: string): void;
}

function sendJson(res: ProxyResponse, status: number, body: unknown): void {
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.json(body);
}

function parseBody(req: ProxyRequest): AnalyzeBody | null {
  let body: unknown = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return null;
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body as AnalyzeBody;
}

function normalizeMessages(raw: unknown): { messages?: ChatMessage[]; error?: string } {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'messages must be a non-empty array.' };
  if (raw.length > MAX_MESSAGES) return { error: `Too many messages (max ${MAX_MESSAGES}).` };
  const messages: ChatMessage[] = [];
  let totalChars = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') return { error: 'Each message must be an object.' };
    const record = item as Record<string, unknown>;
    const role = record.role;
    const content = record.content;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') {
      return { error: 'Message role must be system, user or assistant.' };
    }
    if (typeof content !== 'string' || content.trim() === '') {
      return { error: 'Each message needs non-empty string content.' };
    }
    if (content.length > MAX_SINGLE_CHARS) return { error: 'A message is too long.' };
    totalChars += content.length;
    if (totalChars > MAX_TOTAL_CHARS) return { error: 'Conversation payload is too large.' };
    messages.push({ role, content });
  }
  return { messages };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, num));
}

export default async function handler(req: ProxyRequest, res: ProxyResponse): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: 'sme-credit-locker-fireworks-proxy',
      model: FIREWORKS_MODEL,
      configured: Boolean(process.env.FIREWORKS_API_KEY),
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: { message: 'Method not allowed. Use POST.' } });
    return;
  }

  const apiKey = process.env.FIREWORKS_API_KEY;
  if (!apiKey) {
    sendJson(res, 503, {
      error: {
        code: 'PROXY_KEY_MISSING',
        message:
          'The sme.bom.ae Fireworks proxy is deployed without FIREWORKS_API_KEY. Falling back to the Local Underwriting Engine.',
      },
    });
    return;
  }

  const body = parseBody(req);
  if (!body) {
    sendJson(res, 400, { error: { message: 'Request body must be a JSON object.' } });
    return;
  }

  const { messages, error } = normalizeMessages(body.messages);
  if (error || !messages) {
    sendJson(res, 400, { error: { message: error ?? 'Invalid messages.' } });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 42_000);

  try {
    const upstream = await fetch(FIREWORKS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: FIREWORKS_MODEL,
        messages,
        temperature: clampNumber(body.temperature, 0.2, 0, 1),
        max_tokens: Math.round(clampNumber(body.max_tokens ?? body.maxTokens, 1100, 32, 1600)),
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      let detail = '';
      try {
        const payload = (await upstream.json()) as {
          error?: { message?: string } | string;
          message?: string;
        };
        if (typeof payload.error === 'string') detail = payload.error;
        else if (payload.error?.message) detail = payload.error.message;
        else if (payload.message) detail = payload.message;
      } catch {
        // ignore unreadable upstream error bodies
      }
      const status = upstream.status === 429 ? 429 : 502;
      sendJson(res, status, {
        error: {
          code: upstream.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR',
          message:
            upstream.status === 429
              ? 'Fireworks rate limit reached. Please try again shortly or use the Local Underwriting Engine.'
              : `Fireworks Nexus upstream error (${upstream.status})${detail ? `: ${detail.slice(0, 240)}` : ''}.`,
        },
      });
      return;
    }

    const data = (await upstream.json()) as {
      model?: string;
      choices?: unknown;
      usage?: unknown;
      id?: string;
    };
    if (!Array.isArray(data.choices) || data.choices.length === 0) {
      sendJson(res, 502, { error: { message: 'Fireworks Nexus returned an empty response.' } });
      return;
    }

    sendJson(res, 200, {
      id: data.id,
      model: data.model || FIREWORKS_MODEL,
      choices: data.choices,
      usage: data.usage,
      proxy: { via: 'sme.bom.ae', model: FIREWORKS_MODEL },
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    sendJson(res, aborted ? 504 : 502, {
      error: {
        code: aborted ? 'UPSTREAM_TIMEOUT' : 'PROXY_ERROR',
        message: aborted
          ? 'Fireworks Nexus took too long to respond. Falling back to the Local Underwriting Engine.'
          : 'The sme.bom.ae Fireworks proxy could not reach Fireworks Nexus. Falling back to the Local Underwriting Engine.',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}
