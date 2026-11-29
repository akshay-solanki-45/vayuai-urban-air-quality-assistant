import { computeIndianNAQI } from '../lib/aqi';
import type {
  AirQualityDataset,
  CityLocation,
  HourlyAirPoint,
  PollutantReadings,
  WeatherCurrent,
} from '../types/air';

interface CachedDataset {
  data: AirQualityDataset;
  expiresAt: number;
}

const datasetCache = new Map<string, CachedDataset>();
const inflightRequests = new Map<string, Promise<AirQualityDataset>>();

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(1)) : null;
}

function intOrNull(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export async function searchCities(query: string, count = 6): Promise<CityLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const res = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}&count=${count}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : 'Unable to search cities.');
  }
  return Array.isArray(payload.results) ? (payload.results as CityLocation[]) : [];
}

export async function fetchAirQualityForCity(
  location: CityLocation,
  options?: { forceRefresh?: boolean }
): Promise<AirQualityDataset> {
  const key = `${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}`;

  if (!options?.forceRefresh) {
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
    const refreshParam = options?.forceRefresh ? '&refresh=1' : '';
    const res = await fetch(
      `/api/air-quality?lat=${encodeURIComponent(location.latitude)}&lon=${encodeURIComponent(location.longitude)}${refreshParam}`
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof json.error === 'string' ? json.error : 'Failed to fetch air quality data.');
    }

    const currentRaw = (json.current || {}) as Record<string, unknown>;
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

    const hourlyRaw = (json.hourly || {}) as Record<string, unknown[]>;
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

    const weatherRaw = json.weather as Record<string, unknown> | null;
    const weather: WeatherCurrent | null = weatherRaw
      ? {
          temperature_2m: numOrNull(weatherRaw.temperature_2m),
          relative_humidity_2m: intOrNull(weatherRaw.relative_humidity_2m),
          wind_speed_10m: numOrNull(weatherRaw.wind_speed_10m),
          weather_code: intOrNull(weatherRaw.weather_code),
        }
      : null;

    const dataset: AirQualityDataset = {
      location,
      timezone: typeof json.timezone === 'string' ? json.timezone : location.timezone || 'UTC',
      timezoneAbbreviation: typeof json.timezoneAbbreviation === 'string' ? json.timezoneAbbreviation : '',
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
        provider: json.source?.provider || 'Open-Meteo Air Quality API',
        type: json.source?.type || 'modelled_and_forecast',
        disclaimer:
          json.source?.disclaimer ||
          'Modelled and forecast air quality data from Open-Meteo, not certified ground regulatory monitoring station readings.',
      },
    };

    datasetCache.set(key, { data: dataset, expiresAt: Date.now() + 5 * 60_000 });
    return dataset;
  })();

  inflightRequests.set(key, promise);
  try {
    return await promise;
  } finally {
    inflightRequests.delete(key);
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
  const res = await fetch('/api/copilot/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'Unable to reach Vayu Copilot right now.');
  }
  return data as CopilotApiResponse;
}
