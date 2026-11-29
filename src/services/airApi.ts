import { computeIndianNAQI } from '../lib/aqi';
import type {
  AirQualityDataset,
  CityLocation,
  HourlyAirPoint,
  PollutantReadings,
  WeatherCurrent,
} from '../types/air';

const OPEN_METEO_AQ_ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const OPEN_METEO_WEATHER_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const OPEN_METEO_GEOCODE_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

const AIR_QUALITY_FIELDS =
  'us_aqi,european_aqi,pm2_5,pm10,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ozone';
const WEATHER_FIELDS = 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code';

interface CachedDataset {
  data: AirQualityDataset;
  expiresAt: number;
}

interface RawAirQualityPayload {
  timezone?: unknown;
  timezoneAbbreviation?: unknown;
  timezone_abbreviation?: unknown;
  fetchedAt?: unknown;
  current?: unknown;
  hourly?: unknown;
  weather?: unknown;
  source?: {
    provider?: string;
    type?: string;
    disclaimer?: string;
  };
}

interface OpenMeteoGeocodeItem {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  timezone?: string;
}

const datasetCache = new Map<string, CachedDataset>();
const inflightRequests = new Map<string, Promise<AirQualityDataset>>();
let weatherBackoffUntil = 0;

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(1)) : null;
}

function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function validateCoordinates(latitude: unknown, longitude: unknown): { lat: number; lon: number } {
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new Error('Invalid location coordinates. Latitude must be -90..90 and longitude -180..180.');
  }
  return { lat, lon };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs: number,
  init?: RequestInit
): Promise<{ status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.toLowerCase().includes('application/json');

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      if (isJson) {
        const errBody = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const msg =
          (typeof errBody?.reason === 'string' && errBody.reason) ||
          (typeof errBody?.error === 'string' && errBody.error);
        if (msg) detail = msg;
      }
      const err = new Error(detail) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }

    if (!isJson) {
      const err = new Error(
        `Expected JSON response from endpoint but received ${contentType || 'unknown content type'}.`
      ) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }

    const data = (await res.json()) as T;
    return { status: res.status, data };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function buildOpenMeteoAirQualityUrl(lat: number, lon: number): string {
  const url = new URL(OPEN_METEO_AQ_ENDPOINT);
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lon.toFixed(4));
  url.searchParams.set('current', AIR_QUALITY_FIELDS);
  url.searchParams.set('hourly', AIR_QUALITY_FIELDS);
  url.searchParams.set('past_days', '7');
  url.searchParams.set('forecast_days', '3');
  url.searchParams.set('timezone', 'auto');
  return url.toString();
}

export function buildOpenMeteoGeocodeUrl(query: string, count: number): string {
  const safeCount = Math.min(Math.max(Math.round(count), 1), 10);
  const url = new URL(OPEN_METEO_GEOCODE_ENDPOINT);
  url.searchParams.set('name', query);
  url.searchParams.set('count', String(safeCount));
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  return url.toString();
}

function buildOpenMeteoWeatherUrl(lat: number, lon: number): string {
  const url = new URL(OPEN_METEO_WEATHER_ENDPOINT);
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lon.toFixed(4));
  url.searchParams.set('current', WEATHER_FIELDS);
  url.searchParams.set('timezone', 'auto');
  return url.toString();
}

async function fetchDirectOpenMeteoAirQuality(lat: number, lon: number): Promise<RawAirQualityPayload> {
  const aqUrl = buildOpenMeteoAirQualityUrl(lat, lon);
  const weatherUrl = buildOpenMeteoWeatherUrl(lat, lon);
  const skipWeather = Date.now() < weatherBackoffUntil;

  const [aqResult, weatherResult] = await Promise.all([
    fetchJsonWithTimeout<Record<string, unknown>>(aqUrl, 12_000),
    skipWeather
      ? Promise.resolve(null)
      : fetchJsonWithTimeout<Record<string, unknown>>(weatherUrl, 4500).catch((weatherErr) => {
          const status = (weatherErr as { status?: number })?.status;
          if (status === 429) {
            weatherBackoffUntil = Date.now() + 10 * 60_000;
          }
          console.warn('[VayuAI airApi] Optional weather fetch skipped:', {
            url: weatherUrl,
            error: weatherErr instanceof Error ? weatherErr.message : String(weatherErr),
          });
          return null;
        }),
  ]);

  const aqJson = aqResult.data;
  if (!aqJson || typeof aqJson !== 'object' || (!aqJson.current && !aqJson.hourly)) {
    throw new Error('Open-Meteo Air Quality API returned an incomplete payload.');
  }

  return {
    timezone: aqJson.timezone,
    timezoneAbbreviation: aqJson.timezone_abbreviation,
    current: aqJson.current || null,
    hourly: aqJson.hourly || null,
    weather: weatherResult?.data ? (weatherResult.data.current as Record<string, unknown> | null) : null,
    fetchedAt: new Date().toISOString(),
    source: {
      provider: 'Open-Meteo Air Quality API (CAMS / Global Model)',
      type: 'modelled_and_forecast',
      disclaimer:
        'Values come from Open-Meteo atmospheric dispersion models and forecasts, not certified ground regulatory monitoring stations.',
    },
  };
}

async function fetchProxyAirQuality(
  lat: number,
  lon: number,
  forceRefresh?: boolean
): Promise<RawAirQualityPayload> {
  const refreshParam = forceRefresh ? '&refresh=1' : '';
  const proxyUrl = `/api/air-quality?lat=${encodeURIComponent(lat.toFixed(4))}&lon=${encodeURIComponent(lon.toFixed(4))}${refreshParam}`;
  const { data } = await fetchJsonWithTimeout<RawAirQualityPayload>(proxyUrl, 12_000);
  if (!data || typeof data !== 'object' || (!data.current && !data.hourly)) {
    throw new Error('Backend air quality proxy returned an incomplete payload.');
  }
  return data;
}

function normalizeAirQualityPayload(json: RawAirQualityPayload, location: CityLocation): AirQualityDataset {
  const currentRaw = (json.current && typeof json.current === 'object' ? json.current : {}) as Record<
    string,
    unknown
  >;
  const currentPollutants: PollutantReadings = {
    pm2_5: numOrNull(currentRaw.pm2_5),
    pm10: numOrNull(currentRaw.pm10),
    ozone: numOrNull(currentRaw.ozone),
    nitrogen_dioxide: numOrNull(currentRaw.nitrogen_dioxide),
    sulphur_dioxide: numOrNull(currentRaw.sulphur_dioxide),
    carbon_monoxide: numOrNull(currentRaw.carbon_monoxide),
  };

  const currentTimeStr = typeof currentRaw.time === 'string' ? currentRaw.time : null;
  const currentTimeKey = currentTimeStr ? currentTimeStr.slice(0, 13) : '';

  const hourlyRaw = (json.hourly && typeof json.hourly === 'object' ? json.hourly : {}) as Record<
    string,
    unknown[]
  >;
  const times = Array.isArray(hourlyRaw.time) ? (hourlyRaw.time as string[]) : [];
  const usAqis = Array.isArray(hourlyRaw.us_aqi) ? hourlyRaw.us_aqi : [];
  const euAqis = Array.isArray(hourlyRaw.european_aqi) ? hourlyRaw.european_aqi : [];
  const pm25s = Array.isArray(hourlyRaw.pm2_5) ? hourlyRaw.pm2_5 : [];
  const pm10s = Array.isArray(hourlyRaw.pm10) ? hourlyRaw.pm10 : [];
  const ozones = Array.isArray(hourlyRaw.ozone) ? hourlyRaw.ozone : [];
  const no2s = Array.isArray(hourlyRaw.nitrogen_dioxide) ? hourlyRaw.nitrogen_dioxide : [];
  const so2s = Array.isArray(hourlyRaw.sulphur_dioxide) ? hourlyRaw.sulphur_dioxide : [];
  const cos = Array.isArray(hourlyRaw.carbon_monoxide) ? hourlyRaw.carbon_monoxide : [];

  const hourly: HourlyAirPoint[] = times.map((time, idx) => {
    const hourPollutants: PollutantReadings = {
      pm2_5: numOrNull(pm25s[idx]),
      pm10: numOrNull(pm10s[idx]),
      ozone: numOrNull(ozones[idx]),
      nitrogen_dioxide: numOrNull(no2s[idx]),
      sulphur_dioxide: numOrNull(so2s[idx]),
      carbon_monoxide: numOrNull(cos[idx]),
    };
    const isForecast = currentTimeKey
      ? time.slice(0, 13) > currentTimeKey
      : Date.parse(time) > Date.now();

    return {
      time,
      timestampMs: Date.parse(time) || idx,
      isForecast,
      us_aqi: intOrNull(usAqis[idx]),
      european_aqi: intOrNull(euAqis[idx]),
      in_naqi: computeIndianNAQI(hourPollutants),
      pm2_5: hourPollutants.pm2_5,
      pm10: hourPollutants.pm10,
      ozone: hourPollutants.ozone,
      nitrogen_dioxide: hourPollutants.nitrogen_dioxide,
      sulphur_dioxide: hourPollutants.sulphur_dioxide,
      carbon_monoxide: hourPollutants.carbon_monoxide,
    };
  });

  const weatherRaw =
    json.weather && typeof json.weather === 'object' ? (json.weather as Record<string, unknown>) : null;
  const weather: WeatherCurrent | null = weatherRaw
    ? {
        temperature_2m: numOrNull(weatherRaw.temperature_2m),
        relative_humidity_2m: intOrNull(weatherRaw.relative_humidity_2m),
        wind_speed_10m: numOrNull(weatherRaw.wind_speed_10m),
        weather_code: intOrNull(weatherRaw.weather_code),
      }
    : null;

  const tzAbbr =
    typeof json.timezoneAbbreviation === 'string'
      ? json.timezoneAbbreviation
      : typeof json.timezone_abbreviation === 'string'
        ? json.timezone_abbreviation
        : '';

  return {
    location,
    timezone: typeof json.timezone === 'string' ? json.timezone : location.timezone || 'UTC',
    timezoneAbbreviation: tzAbbr,
    fetchedAt: typeof json.fetchedAt === 'string' ? json.fetchedAt : new Date().toISOString(),
    currentTime: currentTimeStr,
    current: {
      us_aqi: intOrNull(currentRaw.us_aqi),
      european_aqi: intOrNull(currentRaw.european_aqi),
      in_naqi: computeIndianNAQI(currentPollutants),
      pollutants: currentPollutants,
    },
    weather,
    hourly,
    source: {
      provider: json.source?.provider || 'Open-Meteo Air Quality API (CAMS / Global Model)',
      type: json.source?.type || 'modelled_and_forecast',
      disclaimer:
        json.source?.disclaimer ||
        'Values come from Open-Meteo atmospheric dispersion models and forecasts, not certified ground regulatory monitoring stations.',
    },
  };
}

export async function searchCities(query: string, count = 6): Promise<CityLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const directUrl = buildOpenMeteoGeocodeUrl(trimmed, count);
  try {
    const { data } = await fetchJsonWithTimeout<{ results?: OpenMeteoGeocodeItem[] }>(directUrl, 9000);
    return (data.results || []).map((item) => ({
      id: `${item.latitude.toFixed(4)},${item.longitude.toFixed(4)}`,
      name: item.name,
      region: item.admin1 || '',
      country: item.country || '',
      countryCode: item.country_code || '',
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone || 'auto',
    }));
  } catch (directErr) {
    console.warn('[VayuAI airApi] Direct Open-Meteo geocoding failed, trying /api/geocode fallback:', {
      query: trimmed,
      url: directUrl,
      error: directErr instanceof Error ? directErr.message : String(directErr),
    });

    try {
      const proxyUrl = `/api/geocode?q=${encodeURIComponent(trimmed)}&count=${count}`;
      const { data } = await fetchJsonWithTimeout<{ results?: CityLocation[] }>(proxyUrl, 9000);
      return Array.isArray(data.results) ? data.results : [];
    } catch (proxyErr) {
      const message =
        directErr instanceof Error ? directErr.message : 'Unable to reach Open-Meteo location search.';
      console.error('[VayuAI airApi] City search failed on both direct and proxy endpoints:', {
        query: trimmed,
        directError: message,
        proxyError: proxyErr instanceof Error ? proxyErr.message : String(proxyErr),
      });
      throw new Error(`Unable to search cities (${message}). Please try again.`);
    }
  }
}

export async function fetchAirQualityForCity(
  location: CityLocation,
  options?: { forceRefresh?: boolean }
): Promise<AirQualityDataset> {
  const { lat, lon } = validateCoordinates(location.latitude, location.longitude);
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;

  if (options?.forceRefresh) {
    datasetCache.delete(key);
  } else {
    const cached = datasetCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.data, location };
    }
    const inflight = inflightRequests.get(key);
    if (inflight) {
      const result = await inflight;
      return { ...result, location };
    }
  }

  const promise = (async (): Promise<AirQualityDataset> => {
    let rawPayload: RawAirQualityPayload;

    try {
      rawPayload = await fetchDirectOpenMeteoAirQuality(lat, lon);
    } catch (directErr) {
      const directMsg = directErr instanceof Error ? directErr.message : String(directErr);
      console.warn(
        '[VayuAI airApi] Direct Open-Meteo Air Quality fetch failed, trying /api/air-quality fallback:',
        {
          city: location.name,
          lat,
          lon,
          url: buildOpenMeteoAirQualityUrl(lat, lon),
          error: directMsg,
        }
      );

      try {
        rawPayload = await fetchProxyAirQuality(lat, lon, options?.forceRefresh);
      } catch (proxyErr) {
        const proxyMsg = proxyErr instanceof Error ? proxyErr.message : String(proxyErr);
        console.error('[VayuAI airApi] Air quality fetch failed on both Open-Meteo and /api proxy:', {
          city: location.name,
          lat,
          lon,
          directError: directMsg,
          proxyError: proxyMsg,
        });
        throw new Error(
          `Could not load live air quality data for ${location.name} (${directMsg}). Please check your connection and retry.`
        );
      }
    }

    const dataset = normalizeAirQualityPayload(rawPayload, {
      ...location,
      latitude: lat,
      longitude: lon,
    });

    datasetCache.set(key, { data: dataset, expiresAt: Date.now() + 5 * 60_000 });
    return dataset;
  })();

  inflightRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    if (inflightRequests.get(key) === promise) {
      inflightRequests.delete(key);
    }
  }
}

export interface CopilotApiRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  language: 'auto' | 'en' | 'hi';
  airContext: Record<string, unknown> | null;
  familyContext: {
    members: Array<{
      label: string;
      ageGroup: string;
      activityPreference: string;
      sensitivity: string;
    }>;
  } | null;
}

export interface CopilotApiResponse {
  summary: string;
  explanation: string;
  recommendations: string[];
  dataBasis: 'live_modelled_data' | 'general_education' | 'mixed';
  uncertaintyNote: string;
  groundedLocation: string | null;
  groundedTimestamp: string | null;
  includedFamilyContext: boolean;
  respondedAt: string;
}

export async function askVayuCopilot(payload: CopilotApiRequest): Promise<CopilotApiResponse> {
  try {
    const { data } = await fetchJsonWithTimeout<CopilotApiResponse>('/api/copilot/chat', 30_000, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return data;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[VayuAI airApi] Vayu Copilot request failed:', { status, error: msg });
    if (status === 404 || msg.includes('Expected JSON response')) {
      throw new Error(
        'Vayu Copilot requires the backend API server (/api/copilot/chat) with GEMINI_API_KEY configured.'
      );
    }
    throw new Error(msg || 'Unable to reach Vayu Copilot right now.');
  }
}
