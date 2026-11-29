import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleCopilotChat } from './api/copilot/chat.ts';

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
  // Vayu Copilot — Server-side Gemini endpoint (shared with Vercel serverless handler)
  app.post('/api/copilot/chat', copilotLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await handleCopilotChat(req.body);
    res.status(result.status).json(result.body);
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
