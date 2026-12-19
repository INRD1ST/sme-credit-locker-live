import { ANALYZE_PROXY_URL, FIREWORKS_MODEL, FIREWORKS_URL } from '../data/catalog';

export interface FireworksMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface FireworksResult {
  content: string;
  model: string;
  via?: 'direct' | 'proxy';
}

export class FireworksError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'FireworksError';
    this.status = status;
  }
}

export function buildCreditSystemPrompt(snapshot: Record<string, unknown>): string {
  return `You are the AI Credit Analyst inside SME Credit Locker, a senior Indian SME credit underwriter and chartered accountant with deep experience in GST-linked lending, Account Aggregator cashflow analysis, MSME term loans, working-capital limits, stock statements and drawing power.

Answer the borrower's question using ONLY the live snapshot below. Rules:
- Ground every number in the snapshot. Never invent figures, documents, lenders, policies or approvals.
- All monetary values in the snapshot are in ₹ Lakhs unless explicitly stated. Show ₹ Lakhs for values under 100 and ₹ Crore for 100+ where helpful.
- Be direct, practical and structured: use short headings, bullet points and bold labels. Do not use markdown tables.
- Prioritise actions by impact. Clearly separate facts from model estimates.
- Readiness scores, eligible exposure, drawing power and approval probabilities are deterministic model estimates, not sanction letters or guarantees.
- For tax, GST or legal positions, add a one-line reminder to confirm with the borrower's CA.
- Keep the response under 380 words unless the user explicitly asks for a detailed deep-dive.

LIVE SNAPSHOT (JSON):
${JSON.stringify(snapshot)}`;
}

function extractContent(data: {
  model?: string;
  choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
}): { content: string; model: string } {
  const rawContent = data.choices?.[0]?.message?.content;
  const content = Array.isArray(rawContent)
    ? rawContent.map((part) => part.text ?? '').join('')
    : (rawContent ?? '');
  if (!content.trim()) throw new FireworksError('Fireworks returned an empty response.');
  return { content: content.trim(), model: data.model || FIREWORKS_MODEL };
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof payload.error === 'string') return payload.error;
    if (payload.error?.message) return payload.error.message;
    if (payload.message) return payload.message;
    return '';
  } catch {
    try {
      return (await response.text()).slice(0, 240);
    } catch {
      return '';
    }
  }
}

/** Direct browser -> Fireworks call using the user's own key saved in Settings. */
export async function callFireworks(
  apiKey: string,
  messages: FireworksMessage[],
  options?: { maxTokens?: number; temperature?: number; timeoutMs?: number },
): Promise<FireworksResult> {
  const key = apiKey.trim();
  if (!key) throw new FireworksError('No Fireworks API key configured.');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options?.timeoutMs ?? 45_000);

  try {
    const response = await fetch(FIREWORKS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: FIREWORKS_MODEL,
        messages,
        temperature: options?.temperature ?? 0.2,
        max_tokens: options?.maxTokens ?? 1100,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await readErrorDetail(response);
      if (response.status === 401 || response.status === 403) {
        throw new FireworksError(
          `Fireworks rejected the API key (${response.status}). Check or replace the key in Settings.`,
          response.status,
        );
      }
      if (response.status === 429) {
        throw new FireworksError(
          'Fireworks rate limit or quota reached (429). Try again shortly or use the Local Underwriting Engine.',
          response.status,
        );
      }
      throw new FireworksError(
        `Fireworks API error (${response.status})${detail ? `: ${detail}` : ''}`,
        response.status,
      );
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    };
    return { ...extractContent(data), via: 'direct' };
  } catch (error) {
    if (error instanceof FireworksError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new FireworksError('Fireworks request timed out after 45 seconds.');
    }
    throw new FireworksError(
      'Could not reach Fireworks Nexus from the browser (network or CORS restriction). Falling back to the Local Underwriting Engine.',
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Call the same-origin Vercel serverless proxy (api/analyze.ts). When deployed at
 * sme.bom.ae with FIREWORKS_API_KEY configured, judges get live Fireworks Nexus
 * responses without entering a key. On plain local Vite dev this endpoint does not
 * exist and the caller falls back to the Local Underwriting Engine.
 */
export async function callAnalyzeProxy(
  messages: FireworksMessage[],
  options?: { maxTokens?: number; temperature?: number; timeoutMs?: number },
): Promise<FireworksResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options?.timeoutMs ?? 45_000);
  try {
    const response = await fetch(ANALYZE_PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        model: FIREWORKS_MODEL,
        messages,
        temperature: options?.temperature ?? 0.2,
        max_tokens: options?.maxTokens ?? 1100,
        stream: false,
      }),
      signal: controller.signal,
    });
    const contentType = response.headers.get('content-type') ?? '';
    type ProxyData = {
      model?: string;
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
      error?: { message?: string } | string;
      message?: string;
    };
    const data: ProxyData | null = contentType.includes('application/json')
      ? ((await response.json().catch(() => null)) as ProxyData | null)
      : null;
    if (!response.ok) {
      const detail =
        data && typeof data === 'object'
          ? typeof data.error === 'string'
            ? data.error
            : data.error?.message ?? data.message ?? ''
          : '';
      if (response.status === 404) {
        throw new FireworksError(
          'No server proxy is available at /api/analyze (this is expected on plain local dev). Add a Fireworks API key in Settings for live inference.',
          404,
        );
      }
      throw new FireworksError(
        detail || `The sme.bom.ae Fireworks proxy returned an error (${response.status}).`,
        response.status,
      );
    }
    if (!data || !Array.isArray(data.choices)) {
      throw new FireworksError(
        'No live Fireworks proxy is available at /api/analyze. Add a Fireworks API key in Settings, or deploy on Vercel with FIREWORKS_API_KEY configured.',
      );
    }
    return { ...extractContent(data), via: 'proxy' };
  } catch (error) {
    if (error instanceof FireworksError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new FireworksError('The Fireworks proxy request timed out after 45 seconds.');
    }
    throw new FireworksError(
      'No live Fireworks proxy is reachable at /api/analyze. Add a Fireworks API key in Settings, or deploy on Vercel with FIREWORKS_API_KEY configured.',
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

/**
 * Preferred auto transport:
 *  1. Browser Settings key (direct Fireworks call) when present.
 *  2. Same-origin /api/analyze proxy (Vercel env key) when no browser key is set.
 * Throws FireworksError when neither is available so callers can fall back locally.
 */
export async function callFireworksAuto(
  apiKey: string,
  messages: FireworksMessage[],
  options?: { maxTokens?: number; temperature?: number; timeoutMs?: number },
): Promise<FireworksResult> {
  if (apiKey.trim()) return callFireworks(apiKey, messages, options);
  return callAnalyzeProxy(messages, options);
}

/** Lightweight probe for the serverless proxy; returns configured=false when absent. */
export async function checkAnalyzeProxy(): Promise<{ available: boolean; configured: boolean }> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(ANALYZE_PROXY_URL, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('application/json')) {
        return { available: false, configured: false };
      }
      const data = (await response.json()) as { ok?: boolean; configured?: boolean };
      const configured = data.configured === true;
      return { available: data.ok === true && configured, configured };
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return { available: false, configured: false };
  }
}

export async function testFireworksConnection(apiKey: string): Promise<{ model: string }> {
  const result = await callFireworks(
    apiKey,
    [
      {
        role: 'user',
        content: 'Reply with exactly: OK',
      },
    ],
    { maxTokens: 8, temperature: 0, timeoutMs: 25_000 },
  );
  return { model: result.model };
}

export function formatFireworksModelLabel(model: string): string {
  return `Fireworks Nexus Live (${model})`;
}
