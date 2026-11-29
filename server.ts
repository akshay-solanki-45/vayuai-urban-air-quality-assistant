import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Simple TTL in-memory cache
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const geocodeCache = new Map<string, CacheEntry<unknown>>();
const airQualityCache = new Map<string, CacheEntry<unknown>>();
let weatherBackoffUntil = 0;

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  if (map.size > 300) {
    const firstKey = map.keys().next().value;
    if (firstKey) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

// Simple per-IP sliding window rate limiter
interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, RateBucket>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    if (buckets.size > 500) {
      for (const [key, entry] of buckets.entries()) {
        if (now > entry.resetAt) buckets.delete(key);
      }
      if (buckets.size > 1000) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
    }
    const bucket = buckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: 'Too many requests. Please pause briefly and try again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    clearTimeout(timer);
  }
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

interface AirContextPayload {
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

interface FamilyContextPayload {
  members: Array<{
    label: string;
    ageGroup: string;
    activityPreference: string;
    sensitivity: string;
  }>;
}

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

function cleanStr(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);
}

function cleanNum(value: unknown): number | null {
  if (value === null || value === undefined) return null;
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

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), payment=()');
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request payload.', code: 'INVALID_JSON' });
      return;
    }
    if (typeof err === 'object' && err !== null && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    next(err);
  });

  const dataLimiter = createRateLimiter(180, 60_000);
  const copilotLimiter = createRateLimiter(40, 60_000);

  app.get('/api/health', (_req: Request, res: Response) => {
    const key = process.env.GEMINI_API_KEY?.trim();
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(key && key !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
  });

  // Open-Meteo Geocoding proxy with validation and caching
  app.get('/api/geocode', dataLimiter, async (req: Request, res: Response) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const countRaw = typeof req.query.count === 'string' ? Number(req.query.count) : 6;
    const count = Number.isFinite(countRaw) ? Math.min(Math.max(Math.round(countRaw), 1), 10) : 6;

    if (rawQuery.length < 2 || rawQuery.length > 100) {
      res.status(400).json({ error: 'Search query must be between 2 and 100 characters.' });
      return;
    }

    const cacheKey = `${rawQuery.toLowerCase()}::${count}`;
    const cached = getCached(geocodeCache, cacheKey);
    if (cached) {
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json(cached);
      return;
    }

    try {
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.searchParams.set('name', rawQuery);
      url.searchParams.set('count', String(count));
      url.searchParams.set('language', 'en');
      url.searchParams.set('format', 'json');

      const upstream = await fetchWithTimeout(url.toString(), 9000);
      if (!upstream.ok) {
        res.status(upstream.status === 429 ? 429 : 502).json({
          error:
            upstream.status === 429
              ? 'Open-Meteo geocoding rate limit reached. Please try again shortly.'
              : 'Unable to reach Open-Meteo location search right now.',
        });
        return;
      }

      const data = (await upstream.json()) as {
        results?: Array<{
          id: number;
          name: string;
          latitude: number;
          longitude: number;
          country?: string;
          country_code?: string;
          admin1?: string;
          timezone?: string;
          population?: number;
        }>;
      };

      const results = (data.results || []).map((item) => ({
        id: `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`,
        name: item.name,
        region: item.admin1 || '',
        country: item.country || '',
        countryCode: item.country_code || '',
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone || 'auto',
      }));

      const payload = { results, fetchedAt: new Date().toISOString() };
      setCached(geocodeCache, cacheKey, payload, 15 * 60_000);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json(payload);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort
          ? 'Location search timed out. Please try again.'
          : 'Could not connect to Open-Meteo geocoding service.',
      });
    }
  });

  // Open-Meteo Air Quality + Weather proxy with caching and 7-day history + 3-day forecast
  app.get('/api/air-quality', dataLimiter, async (req: Request, res: Response) => {
    const rawLat = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
    const rawLon = typeof req.query.lon === 'string' ? req.query.lon.trim() : '';
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    if (!rawLat || !rawLon) {
      res.status(400).json({ error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.' });
      return;
    }

    const lat = Number(rawLat);
    const lon = Number(rawLon);

    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.' });
      return;
    }

    const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (!forceRefresh) {
      const cached = getCached(airQualityCache, cacheKey);
      if (cached) {
        res.setHeader('Cache-Control', 'private, max-age=180');
        res.json(cached);
        return;
      }
    }

    try {
      const aqUrl = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
      aqUrl.searchParams.set('latitude', lat.toFixed(4));
      aqUrl.searchParams.set('longitude', lon.toFixed(4));
      aqUrl.searchParams.set(
        'current',
        'us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone'
      );
      aqUrl.searchParams.set(
        'hourly',
        'us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone'
      );
      aqUrl.searchParams.set('past_days', '7');
      aqUrl.searchParams.set('forecast_days', '3');
      aqUrl.searchParams.set('timezone', 'auto');

      const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast');
      weatherUrl.searchParams.set('latitude', lat.toFixed(4));
      weatherUrl.searchParams.set('longitude', lon.toFixed(4));
      weatherUrl.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code');
      weatherUrl.searchParams.set('timezone', 'auto');

      let weatherBackoffActive = Date.now() < weatherBackoffUntil;
      const [aqResponse, weatherResponse] = await Promise.all([
        fetchWithTimeout(aqUrl.toString(), 11000),
        weatherBackoffActive
          ? Promise.resolve(null)
          : fetchWithTimeout(weatherUrl.toString(), 4500).catch(() => null),
      ]);

      if (weatherResponse && weatherResponse.status === 429) {
        weatherBackoffUntil = Date.now() + 10 * 60_000;
      }

      if (!aqResponse.ok) {
        res.status(aqResponse.status === 429 ? 429 : 502).json({
          error:
            aqResponse.status === 429
              ? 'Open-Meteo Air Quality rate limit reached. Please retry in a moment.'
              : 'Open-Meteo Air Quality service returned an error.',
        });
        return;
      }

      const aqJson = (await aqResponse.json()) as Record<string, unknown>;
      let weatherJson: Record<string, unknown> | null = null;
      if (weatherResponse && weatherResponse.ok) {
        try {
          weatherJson = (await weatherResponse.json()) as Record<string, unknown>;
        } catch {
          weatherJson = null;
        }
      }

      const payload = {
        latitude: aqJson.latitude,
        longitude: aqJson.longitude,
        timezone: aqJson.timezone,
        timezoneAbbreviation: aqJson.timezone_abbreviation,
        utcOffsetSeconds: aqJson.utc_offset_seconds,
        currentUnits: aqJson.current_units || {},
        current: aqJson.current || null,
        hourlyUnits: aqJson.hourly_units || {},
        hourly: aqJson.hourly || null,
        weather: weatherJson ? (weatherJson.current as Record<string, unknown> | null) : null,
        fetchedAt: new Date().toISOString(),
        source: {
          provider: 'Open-Meteo Air Quality API (CAMS / Global Model)',
          type: 'modelled_and_forecast',
          disclaimer:
            'Values come from Open-Meteo atmospheric dispersion models and forecasts, not certified ground regulatory monitoring stations.',
        },
      };

      setCached(airQualityCache, cacheKey, payload, 10 * 60_000);
      res.setHeader('Cache-Control', forceRefresh ? 'no-store' : 'private, max-age=180');
      res.json(payload);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      res.status(isAbort ? 504 : 502).json({
        error: isAbort
          ? 'Air quality request timed out. Please try again.'
          : 'Unable to reach Open-Meteo Air Quality API.',
      });
    }
  });

  // Reverse geocoding / nearest city lookup helper using Open-Meteo fallback list on client or BigDataCloud-free local match
  // Vayu Copilot — Server-side Gemini endpoint
  app.post('/api/copilot/chat', copilotLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      message?: unknown;
      history?: unknown;
      language?: unknown;
      airContext?: unknown;
      familyContext?: unknown;
    };

    if (typeof body?.message !== 'string' || body.message.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a question for Vayu Copilot.' });
      return;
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
      res.status(503).json({
        error:
          'Vayu Copilot requires a configured Gemini API key on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
        code: 'MISSING_API_KEY',
      });
      return;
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

    const callGemini = async () =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
      });

    try {
      let response;
      try {
        response = await callGemini();
      } catch (firstErr) {
        if (isTransientError(firstErr)) {
          await new Promise((r) => setTimeout(r, 900));
          response = await callGemini();
        } else {
          throw firstErr;
        }
      }

      const rawText = (response.text || '').trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Vayu Copilot returned an empty response. Please try asking again.',
          code: 'EMPTY_RESPONSE',
        });
        return;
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

      res.json({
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
      });
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[VayuCopilot] Gemini call failed:', { status, message: msg.slice(0, 260) });

      if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error:
            'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
          code: 'API_KEY_ERROR',
        });
        return;
      }
      if (status === 429 || /RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
        res.status(429).json({
          error:
            'Gemini API quota limit reached right now. Please retry shortly or check your API key billing quota in Settings > Secrets.',
          code: 'QUOTA_EXCEEDED',
        });
        return;
      }
      if (status === 404 || /NOT_FOUND|404/i.test(msg)) {
        res.status(502).json({
          error: 'The configured Gemini model could not be reached. Please try again later.',
          code: 'MODEL_NOT_FOUND',
        });
        return;
      }
      if (status === 400 || /INVALID_ARGUMENT|400/i.test(msg)) {
        res.status(400).json({
          error: 'The request could not be processed by Gemini. Please try rephrasing your question.',
          code: 'BAD_REQUEST',
        });
        return;
      }
      res.status(502).json({
        error: 'Vayu Copilot encountered a temporary connection error. Please try again.',
        code: 'UPSTREAM_ERROR',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VayuAI server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VayuAI server:', err);
  process.exit(1);
});
