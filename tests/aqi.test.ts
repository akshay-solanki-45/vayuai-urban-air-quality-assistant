import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeIndianNAQI,
  findBestForecastWindow,
  getAqiCategory,
  getAqiValueForStandard,
  getPrimaryPollutant,
  normalizeThresholdForStandard,
} from '../src/lib/aqi.ts';
import type { HourlyAirPoint, PollutantReadings } from '../src/types/air.ts';

test('computeIndianNAQI computes CPCB breakpoints accurately across bands', () => {
  const good: PollutantReadings = {
    pm2_5: 15,
    pm10: 30,
    ozone: 20,
    nitrogen_dioxide: 15,
    sulphur_dioxide: 10,
    carbon_monoxide: 400,
  };
  const goodVal = computeIndianNAQI(good);
  // PM10=30 -> sub-index 30, PM2.5=15 -> sub-index 25; CPCB NAQI is max(sub-indices) = 30
  assert.equal(goodVal, 30);
  assert.equal(getAqiCategory(goodVal, 'in_naqi').label, 'Good');

  const poor: PollutantReadings = {
    pm2_5: 105,
    pm10: 120,
    ozone: 40,
    nitrogen_dioxide: 30,
    sulphur_dioxide: 15,
    carbon_monoxide: 600,
  };
  const poorVal = computeIndianNAQI(poor);
  assert.ok(poorVal !== null && poorVal >= 201 && poorVal <= 300, `Expected Poor band (201-300), got ${poorVal}`);
  assert.equal(getAqiCategory(poorVal, 'in_naqi').label, 'Poor');

  const severe: PollutantReadings = {
    pm2_5: 380,
    pm10: 500,
    ozone: null,
    nitrogen_dioxide: null,
    sulphur_dioxide: null,
    carbon_monoxide: null,
  };
  const severeVal = computeIndianNAQI(severe);
  assert.ok(severeVal !== null && severeVal >= 401 && severeVal <= 500, `Expected Severe band (401-500), got ${severeVal}`);
  assert.equal(getAqiCategory(severeVal, 'in_naqi').label, 'Severe');

  const extremeCap = computeIndianNAQI({ ...severe, pm2_5: 600, pm10: 700 });
  assert.equal(extremeCap, 500);
});

test('computeIndianNAQI returns null when all pollutant readings are null', () => {
  const empty: PollutantReadings = {
    pm2_5: null,
    pm10: null,
    ozone: null,
    nitrogen_dioxide: null,
    sulphur_dioxide: null,
    carbon_monoxide: null,
  };
  assert.equal(computeIndianNAQI(empty), null);
  assert.equal(getAqiCategory(null, 'in_naqi').label, 'Unavailable');
});

test('AQI category labels match US EPA and European EAQI scales', () => {
  assert.equal(getAqiCategory(42, 'us_aqi').label, 'Good');
  assert.equal(getAqiCategory(130, 'us_aqi').label, 'Unhealthy for Sensitive Groups');
  assert.equal(getAqiCategory(320, 'us_aqi').label, 'Hazardous');

  assert.equal(getAqiCategory(18, 'eu_aqi').label, 'Good');
  assert.equal(getAqiCategory(55, 'eu_aqi').label, 'Moderate');
  assert.equal(getAqiCategory(110, 'eu_aqi').label, 'Extremely Poor');
});

test('getPrimaryPollutant adapts ranking accurately to the selected AQI standard', () => {
  const pm25Heavy: PollutantReadings = {
    pm2_5: 85,
    pm10: 95,
    ozone: 45,
    nitrogen_dioxide: 25,
    sulphur_dioxide: 10,
    carbon_monoxide: 450,
  };
  assert.equal(getPrimaryPollutant(pm25Heavy, 'in_naqi')?.key, 'pm2_5');
  assert.equal(getPrimaryPollutant(pm25Heavy, 'us_aqi')?.key, 'pm2_5');
  assert.equal(getPrimaryPollutant(pm25Heavy, 'eu_aqi')?.key, 'pm2_5');

  const ozoneHeavy: PollutantReadings = {
    pm2_5: 8,
    pm10: 15,
    ozone: 195,
    nitrogen_dioxide: 20,
    sulphur_dioxide: 5,
    carbon_monoxide: 200,
  };
  assert.equal(getPrimaryPollutant(ozoneHeavy, 'in_naqi')?.key, 'ozone');
  assert.equal(getPrimaryPollutant(ozoneHeavy, 'us_aqi')?.key, 'ozone');
  assert.equal(getPrimaryPollutant(ozoneHeavy, 'eu_aqi')?.key, 'ozone');
});

test('findBestForecastWindow selects lowest-AQI contiguous window and formats end hour cleanly', () => {
  const hourly: HourlyAirPoint[] = [
    {
      time: '2026-11-29T18:00',
      timestampMs: Date.parse('2026-11-29T18:00:00Z'),
      us_aqi: 190,
      european_aqi: 85,
      in_naqi: 240,
      pm2_5: 102,
      pm10: 160,
      ozone: 45,
      nitrogen_dioxide: 35,
      sulphur_dioxide: 12,
      carbon_monoxide: 800,
      isForecast: false,
    },
    {
      time: '2026-11-30T06:00',
      timestampMs: Date.parse('2026-11-30T06:00:00Z'),
      us_aqi: 160,
      european_aqi: 70,
      in_naqi: 210,
      pm2_5: 90,
      pm10: 140,
      ozone: 30,
      nitrogen_dioxide: 40,
      sulphur_dioxide: 10,
      carbon_monoxide: 700,
      isForecast: true,
    },
    {
      time: '2026-11-30T13:00',
      timestampMs: Date.parse('2026-11-30T13:00:00Z'),
      us_aqi: 85,
      european_aqi: 38,
      in_naqi: 105,
      pm2_5: 62,
      pm10: 98,
      ozone: 72,
      nitrogen_dioxide: 18,
      sulphur_dioxide: 8,
      carbon_monoxide: 450,
      isForecast: true,
    },
    {
      time: '2026-11-30T14:00',
      timestampMs: Date.parse('2026-11-30T14:00:00Z'),
      us_aqi: 80,
      european_aqi: 35,
      in_naqi: 98,
      pm2_5: 58,
      pm10: 90,
      ozone: 76,
      nitrogen_dioxide: 16,
      sulphur_dioxide: 8,
      carbon_monoxide: 420,
      isForecast: true,
    },
  ];

  const best = findBestForecastWindow(hourly, 'in_naqi', 5, 21, 2);
  assert.ok(best, 'Expected a forecast window');
  assert.equal(best.avgAqi, 102);
  assert.equal(best.startIso, '2026-11-30T13:00');
  assert.match(best.label, /1 PM\s*–\s*3 PM/);
});

test('normalizeThresholdForStandard scales thresholds proportionally across standards', () => {
  // signature: (threshold, targetStandard, previousStandard)
  const euFromIn = normalizeThresholdForStandard(200, 'eu_aqi', 'in_naqi');
  assert.ok(euFromIn >= 20 && euFromIn <= 100, `Expected EU threshold within 20-100, got ${euFromIn}`);

  const inFromEu = normalizeThresholdForStandard(50, 'in_naqi', 'eu_aqi');
  assert.ok(inFromEu >= 50 && inFromEu <= 350, `Expected IN threshold within 50-350, got ${inFromEu}`);
});

test('getAqiValueForStandard extracts rounded standard-specific AQI safely', () => {
  const sample = { us_aqi: 142.4, european_aqi: 64.7, in_naqi: 215 };
  assert.equal(getAqiValueForStandard(sample, 'in_naqi'), 215);
  assert.equal(getAqiValueForStandard(sample, 'us_aqi'), 142);
  assert.equal(getAqiValueForStandard(sample, 'eu_aqi'), 65);
  assert.equal(getAqiValueForStandard({ us_aqi: null, european_aqi: null, in_naqi: null }, 'us_aqi'), null);
});
