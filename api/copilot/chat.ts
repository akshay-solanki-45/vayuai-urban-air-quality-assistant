import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface AirContextPayload {
  locationName?: string;
  region?: string;
  country?: string;
  standardLabel?: string;
  aqiValue?: number | null;
  aqiCategory?: string;
  primaryPollutant?: string | null;
  pm25?: number | null;
  pm10?: number | null;
  ozone?: number | null;
  no2?: number | null;
  so2?: number | null;
  co?: number | null;
  temperatureC?: number | null;
  humidityPct?: number | null;
  windKmh?: number | null;
  lastUpdated?: string | null;
  dataSourceNote?: string;
  next12hSummary?: string;
}

export interface FamilyContextPayload {
  members: Array<{
    label: string;
    ageGroup: string;
    activityPreference: string;
    sensitivity: string;
  }>;
}

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface CopilotServiceResult {
  status: number;
  body: Record<string, unknown>;
}

interface VercelNodeRequest extends IncomingMessage {
  body?: unknown;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const MAX_BODY_BYTES = 64 * 1024;
const GEMINI_TIMEOUT_MS = 25_000;
const RATE_LIMIT_MAX = 40;
const RATE_LIMIT_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, RateBucket>();

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  if (rateBuckets.size > 500) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (now > entry.resetAt) rateBuckets.delete(key);
    }
    if (rateBuckets.size > 1000) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  bucket.count += 1;
  return { allowed: true };
}

function isAllowedOrigin(origin: string, hostHeader?: string): boolean {
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).origin === parsed.origin) return true;
      } catch {
        // Ignore malformed APP_URL
      }
    }
    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (vercelUrl && parsed.host.toLowerCase() === vercelUrl.toLowerCase()) {
      return true;
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function applySecurityAndCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
  if (origin && isAllowedOrigin(origin, host)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(
  req: VercelNodeRequest
): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string; code: string }> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' };
      }
      try {
        return { ok: true, body: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'Invalid JSON request payload.', code: 'INVALID_JSON' };
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.byteLength > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' };
      }
      try {
        return { ok: true, body: JSON.parse(req.body.toString('utf8')) };
      } catch {
        return { ok: false, status: 400, error: 'Invalid JSON request payload.', code: 'INVALID_JSON' };
      }
    }
    return { ok: true, body: req.body };
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        settled = true;
        resolve({
          ok: false,
          status: 413,
          error: 'Request payload is too large.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        req.resume();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: true, body: {} });
        return;
      }
      try {
        resolve({ ok: true, body: JSON.parse(raw) });
      } catch {
        resolve({
          ok: false,
          status: 400,
          error: 'Invalid JSON request payload.',
          code: 'INVALID_JSON',
        });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        status: 400,
        error: 'Unable to read request payload.',
        code: 'READ_ERROR',
      });
    });
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /503|502|500|ECONNRESET|ETIMEDOUT|fetch failed|UNAVAILABLE/i.test(msg);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('Gemini request timed out.') as Error & { code?: string };
      err.code = 'UPSTREAM_TIMEOUT';
      reject(err);
    }, timeoutMs);

    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function cleanStr(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function cleanNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Number(n.toFixed(1)) : null;
}

function buildCopilotSystemInstruction(
  language: string,
  airContext: AirContextPayload | null,
  familyContext: FamilyContextPayload | null
): string {
  const langRule =
    language === 'hi'
      ? 'Respond in clear, natural, everyday Hindi (Devanagari script) using simple terms that families and students easily understand. Keep chemical symbols like PM2.5, PM10, AQI clear.'
      : language === 'en'
        ? 'Respond in clear, warm, practical English suitable for everyday urban citizens.'
        : 'Respond in the same language the user writes in (English or Hindi in Devanagari). If the user asks for Hindi, respond in clear everyday Hindi.';

  const locName = cleanStr(airContext?.locationName, 80);
  const region = cleanStr(airContext?.region, 80);
  const country = cleanStr(airContext?.country, 80);
  const stdLabel = cleanStr(airContext?.standardLabel, 60) || 'Selected standard';
  const aqiVal = cleanNum(airContext?.aqiValue);
  const aqiCat = cleanStr(airContext?.aqiCategory, 60) || 'Unavailable';
  const primaryPol = cleanStr(airContext?.primaryPollutant, 30) || 'Unavailable';
  const pm25 = cleanNum(airContext?.pm25);
  const pm10 = cleanNum(airContext?.pm10);
  const ozone = cleanNum(airContext?.ozone);
  const no2 = cleanNum(airContext?.no2);
  const so2 = cleanNum(airContext?.so2);
  const co = cleanNum(airContext?.co);
  const tempC = cleanNum(airContext?.temperatureC);
  const humPct = cleanNum(airContext?.humidityPct);
  const windKmh = cleanNum(airContext?.windKmh);
  const updated = cleanStr(airContext?.lastUpdated, 60) || 'Unknown';
  const next12 = cleanStr(airContext?.next12hSummary, 240) || 'Unavailable';
  const sourceNote =
    cleanStr(airContext?.dataSourceNote, 240) ||
    'Open-Meteo gridded modelled atmospheric data, not a certified regulatory station measurement.';

  const dataBlock = locName
    ? [
        `SUPPLIED LIVE MODELLED AIR QUALITY CONTEXT (Open-Meteo):`,
        `- Location: ${locName}${region ? `, ${region}` : ''}${country ? `, ${country}` : ''}`,
        `- Active AQI Standard: ${stdLabel}`,
        `- Current AQI: ${aqiVal !== null ? aqiVal : 'Unavailable'} (${aqiCat})`,
        `- Primary pollutant: ${primaryPol}`,
        `- PM2.5: ${pm25 !== null ? `${pm25} µg/m³` : 'Unavailable'}`,
        `- PM10: ${pm10 !== null ? `${pm10} µg/m³` : 'Unavailable'}`,
        `- Ozone (O3): ${ozone !== null ? `${ozone} µg/m³` : 'Unavailable'}`,
        `- Nitrogen Dioxide (NO2): ${no2 !== null ? `${no2} µg/m³` : 'Unavailable'}`,
        `- Sulphur Dioxide (SO2): ${so2 !== null ? `${so2} µg/m³` : 'Unavailable'}`,
        `- Carbon Monoxide (CO): ${co !== null ? `${co} µg/m³` : 'Unavailable'}`,
        `- Weather: Temp ${tempC ?? 'N/A'}°C, Humidity ${humPct ?? 'N/A'}%, Wind ${windKmh ?? 'N/A'} km/h`,
        `- Timestamp: ${updated}`,
        `- Next 12-hour forecast summary: ${next12}`,
        `- Data note: ${sourceNote}`,
      ].join('\n')
    : 'NO LIVE AIR QUALITY DATA IS CURRENTLY AVAILABLE. Explicitly tell the user you do not have current measurements for their location and provide only general educational guidance.';

  const familyBlock =
    familyContext && Array.isArray(familyContext.members) && familyContext.members.length > 0
      ? `\nUSER-SHARED HOUSEHOLD CONTEXT (voluntarily included by user for this question):\n${familyContext.members
          .slice(0, 8)
          .map(
            (m) =>
              `- ${cleanStr(m?.label, 40) || 'Member'}: age group ${cleanStr(m?.ageGroup, 30)}, activity ${cleanStr(m?.activityPreference, 40)}, general sensitivity ${cleanStr(m?.sensitivity, 30)}`
          )
          .join('\n')}`
      : '';

  return [
    'You are Vayu Copilot, the personal environmental intelligence assistant inside VayuAI.',
    langRule,
    '',
    'MANDATORY GROUNDING & SAFETY RULES:',
    '1. Use ONLY the actual air quality data supplied below. NEVER invent, guess, or extrapolate AQI readings or pollutant concentrations.',
    '2. Never pretend you fetched live station readings if data is missing or unavailable.',
    '3. Distinguish clearly between location-specific modelled data (Open-Meteo atmospheric grid) and general environmental education.',
    '4. Explain uncertainty candidly (modelled gridded estimates can differ from hyperlocal roadside or indoor levels, and forecasts are not guarantees).',
    '5. NEVER provide medical diagnoses, prescribe medications, or claim an activity is guaranteed safe. Always frame health guidance as general public air-quality precautions and note that healthcare professionals should be consulted for medical concerns.',
    '6. Give proportionate, practical, everyday advice (exercise timing, ventilation windows, mask fit like N95/KN95 when PM2.5 is elevated, commute adjustments) and clearly explain WHY each recommendation fits the numbers.',
    '7. Keep tone calm, clear, human, and free of technical jargon unless explaining a pollutant the user asked about.',
    '8. Keep summary concise (1 sentence), explanation clear (2-4 short paragraphs), and recommendations actionable (3-5 concrete items).',
    '',
    dataBlock,
    familyBlock,
  ].join('\n');
}

export async function handleCopilotChat(rawBody: unknown): Promise<CopilotServiceResult> {
  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as {
    message?: unknown;
    history?: unknown;
    language?: unknown;
    airContext?: unknown;
    familyContext?: unknown;
  };

  if (typeof body.message !== 'string' || body.message.trim().length === 0) {
    return {
      status: 400,
      body: { error: 'Please enter a question for Vayu Copilot.', code: 'EMPTY_MESSAGE' },
    };
  }

  const userMessage = body.message.trim().slice(0, 1500);
  const language = body.language === 'hi' || body.language === 'en' ? body.language : 'auto';

  const sanitizedHistory: ChatHistoryItem[] = Array.isArray(body.history)
    ? body.history
        .slice(-10)
        .filter(
          (item): item is ChatHistoryItem =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatHistoryItem).role === 'user' || (item as ChatHistoryItem).role === 'assistant') &&
            typeof (item as ChatHistoryItem).text === 'string' &&
            (item as ChatHistoryItem).text.trim().length > 0
        )
        .map((item) => ({
          role: item.role,
          text: item.text.trim().slice(0, 1200),
        }))
    : [];

  const airContext =
    body.airContext && typeof body.airContext === 'object' ? (body.airContext as AirContextPayload) : null;

  const familyContext =
    body.familyContext && typeof body.familyContext === 'object'
      ? (body.familyContext as FamilyContextPayload)
      : null;

  const ai = getGeminiClient();
  if (!ai) {
    return {
      status: 503,
      body: {
        error:
          'Vayu Copilot requires GEMINI_API_KEY configured on the server. Add GEMINI_API_KEY in your Vercel Project Settings > Environment Variables (or local .env) and redeploy.',
        code: 'MISSING_API_KEY',
      },
    };
  }

  const systemInstruction = buildCopilotSystemInstruction(language, airContext, familyContext);

  const rawContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
    ...sanitizedHistory.map((item) => ({
      role: (item.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: item.text }],
    })),
    {
      role: 'user',
      parts: [{ text: userMessage }],
    },
  ];

  // Ensure history starts with 'user' and merges consecutive identical roles
  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of rawContents) {
    if (contents.length === 0 && turn.role === 'model') {
      continue;
    }
    const prev = contents[contents.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts[0].text = `${prev.parts[0].text}\n\n${turn.parts[0].text}`;
    } else {
      contents.push({ role: turn.role, parts: [{ text: turn.parts[0].text }] });
    }
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
  const fallbackModel = 'gemini-3.1-flash-lite';

  const callGemini = async (modelName: string, includeThinking: boolean) =>
    withTimeout(
      ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          ...(includeThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'One concise takeaway sentence directly answering the user question.',
              },
              explanation: {
                type: Type.STRING,
                description:
                  'Clear, conversational explanation grounded strictly in supplied data or general environmental science.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 practical, proportionate everyday actions with brief reasons.',
              },
              dataBasis: {
                type: Type.STRING,
                description:
                  'One of: live_modelled_data, general_education, or mixed. Indicates whether response relies on supplied location data, general knowledge, or both.',
              },
              uncertaintyNote: {
                type: Type.STRING,
                description:
                  'Brief note on forecast/model limitations and that this is environmental guidance, not medical advice.',
              },
            },
            required: ['summary', 'explanation', 'recommendations', 'dataBasis', 'uncertaintyNote'],
          },
        },
      }),
      GEMINI_TIMEOUT_MS
    );

  try {
    let response;
    try {
      response = await callGemini(primaryModel, true);
    } catch (firstErr) {
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      const isNotFound = /404|NOT_FOUND/i.test(firstMsg);
      if (isTransientError(firstErr) || isNotFound) {
        console.warn('[VayuCopilot] Primary model call failed, retrying / falling back:', {
          primaryModel,
          reason: firstMsg.slice(0, 180),
        });
        if (!isNotFound) {
          await new Promise((r) => setTimeout(r, 700));
          try {
            response = await callGemini(primaryModel, true);
          } catch (retryErr) {
            if (primaryModel !== fallbackModel) {
              response = await callGemini(fallbackModel, false);
            } else {
              throw retryErr;
            }
          }
        } else if (primaryModel !== fallbackModel) {
          response = await callGemini(fallbackModel, false);
        } else {
          throw firstErr;
        }
      } else {
        throw firstErr;
      }
    }

    const rawText = (response.text || '').trim();
    if (!rawText) {
      return {
        status: 502,
        body: {
          error: 'Vayu Copilot returned an empty response. Please try asking again.',
          code: 'EMPTY_RESPONSE',
        },
      };
    }

    let parsed: {
      summary?: string;
      explanation?: string;
      recommendations?: string[];
      dataBasis?: string;
      uncertaintyNote?: string;
    };

    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = {
        summary: 'Air quality guidance',
        explanation: rawText,
        recommendations: [],
        dataBasis: airContext ? 'mixed' : 'general_education',
        uncertaintyNote:
          'Environmental guidance is based on modelled data and general public advisories, not medical advice.',
      };
    }

    const normalizedBasis =
      parsed.dataBasis === 'live_modelled_data' ||
      parsed.dataBasis === 'general_education' ||
      parsed.dataBasis === 'mixed'
        ? parsed.dataBasis
        : airContext
          ? 'mixed'
          : 'general_education';

    return {
      status: 200,
      body: {
        summary: typeof parsed.summary === 'string' ? parsed.summary : '',
        explanation: typeof parsed.explanation === 'string' ? parsed.explanation : rawText,
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations.filter((r): r is string => typeof r === 'string').slice(0, 6)
          : [],
        dataBasis: normalizedBasis,
        uncertaintyNote:
          typeof parsed.uncertaintyNote === 'string' && parsed.uncertaintyNote.trim().length > 0
            ? parsed.uncertaintyNote
            : 'Modelled air quality estimates and forecasts may vary locally and do not replace medical advice.',
        groundedLocation: airContext?.locationName || null,
        groundedTimestamp: airContext?.lastUpdated || null,
        includedFamilyContext: Boolean(familyContext && familyContext.members?.length),
        respondedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : undefined;
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : undefined;
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[VayuCopilot] Gemini call failed:', { status, code, message: msg.slice(0, 260) });

    if (code === 'UPSTREAM_TIMEOUT') {
      return {
        status: 504,
        body: {
          error: 'Vayu Copilot timed out waiting for Gemini. Please try again in a moment.',
          code: 'UPSTREAM_TIMEOUT',
        },
      };
    }
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
      return {
        status: 403,
        body: {
          error:
            'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in your server environment variables.',
          code: 'API_KEY_ERROR',
        },
      };
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
      return {
        status: 429,
        body: {
          error:
            'Gemini API quota limit reached right now. Please retry shortly or check your API key billing quota.',
          code: 'QUOTA_EXCEEDED',
        },
      };
    }
    if (status === 404 || /NOT_FOUND|404/i.test(msg)) {
      return {
        status: 502,
        body: {
          error: 'The configured Gemini model could not be reached. Please try again later.',
          code: 'MODEL_NOT_FOUND',
        },
      };
    }
    if (status === 400 || /INVALID_ARGUMENT|400/i.test(msg)) {
      return {
        status: 400,
        body: {
          error: 'The request could not be processed by Gemini. Please try rephrasing your question.',
          code: 'BAD_REQUEST',
        },
      };
    }
    return {
      status: 502,
      body: {
        error: 'Vayu Copilot encountered a temporary connection error. Please try again.',
        code: 'UPSTREAM_ERROR',
      },
    };
  }
}

export default async function handler(req: VercelNodeRequest, res: ServerResponse): Promise<void> {
  applySecurityAndCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, {
      error: 'Method not allowed. Use POST /api/copilot/chat.',
      code: 'METHOD_NOT_ALLOWED',
    });
    return;
  }

  const rate = checkRateLimit(getClientIp(req));
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec || 60));
    sendJson(res, 429, {
      error: 'Too many requests. Please pause briefly and try again.',
      code: 'RATE_LIMITED',
    });
    return;
  }

  const parsedBody = await readJsonBody(req);
  if (!parsedBody.ok) {
    sendJson(res, parsedBody.status, {
      error: parsedBody.error,
      code: parsedBody.code,
    });
    return;
  }

  const result = await handleCopilotChat(parsedBody.body);
  sendJson(res, result.status, result.body);
}
