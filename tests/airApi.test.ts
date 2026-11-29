import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenMeteoAirQualityUrl,
  buildOpenMeteoGeocodeUrl,
  fetchAirQualityForCity,
  searchCities,
} from '../src/services/airApi.ts';
import { PRESET_CITIES } from '../src/lib/aqi.ts';

test('buildOpenMeteoAirQualityUrl builds official Open-Meteo HTTPS URL with required fields', () => {
  const urlStr = buildOpenMeteoAirQualityUrl(28.613912, 77.209012);
  const url = new URL(urlStr);
  assert.equal(url.origin, 'https://air-quality-api.open-meteo.com');
  assert.equal(url.pathname, '/v1/air-quality');
  assert.equal(url.searchParams.get('latitude'), '28.6139');
  assert.equal(url.searchParams.get('longitude'), '77.2090');
  assert.equal(url.searchParams.get('timezone'), 'auto');
  assert.match(url.searchParams.get('current') || '', /us_aqi/);
  assert.match(url.searchParams.get('current') || '', /pm2_5/);
  assert.match(url.searchParams.get('hourly') || '', /european_aqi/);
});

test('buildOpenMeteoGeocodeUrl builds official Open-Meteo Geocoding URL safely', () => {
  const urlStr = buildOpenMeteoGeocodeUrl('New Delhi', 6);
  const url = new URL(urlStr);
  assert.equal(url.origin, 'https://geocoding-api.open-meteo.com');
  assert.equal(url.pathname, '/v1/search');
  assert.equal(url.searchParams.get('name'), 'New Delhi');
  assert.equal(url.searchParams.get('count'), '6');
  assert.equal(url.searchParams.get('format'), 'json');
});

test('fetchAirQualityForCity rejects invalid coordinates before issuing network calls', async () => {
  await assert.rejects(
    () =>
      fetchAirQualityForCity({
        ...PRESET_CITIES[0],
        latitude: 999,
        longitude: 77.2,
      }),
    /Invalid location coordinates/
  );
});

test('searchCities returns real live Open-Meteo geocoding results without backend proxy', async () => {
  const results = await searchCities('Mumbai', 3);
  assert.ok(Array.isArray(results) && results.length > 0);
  assert.match(results[0].name, /Mumbai/i);
  assert.ok(Number.isFinite(results[0].latitude));
  assert.ok(Number.isFinite(results[0].longitude));
});

test('fetchAirQualityForCity fetches live Open-Meteo air quality data and supports forceRefresh retry', async () => {
  const delhi = PRESET_CITIES[0];
  const dataset = await fetchAirQualityForCity(delhi, { forceRefresh: true });
  assert.equal(dataset.location.name, 'New Delhi');
  assert.ok(dataset.currentTime && dataset.currentTime.includes('T'));
  assert.ok(typeof dataset.current.us_aqi === 'number');
  assert.ok(typeof dataset.current.european_aqi === 'number');
  assert.ok(typeof dataset.current.in_naqi === 'number');
  assert.ok(typeof dataset.current.pollutants.pm2_5 === 'number');
  assert.ok(dataset.hourly.length >= 100);
  assert.ok(dataset.hourly.some((h) => h.isForecast), 'Expected future forecast hours');
  assert.ok(dataset.hourly.some((h) => !h.isForecast), 'Expected historical hours');
  assert.match(dataset.source.provider, /Open-Meteo/i);
});
