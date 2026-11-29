import test from 'node:test';
import assert from 'node:assert/strict';

const BASE_URL = process.env.VAYU_TEST_URL || 'http://127.0.0.1:3000';

test('GET /api/health responds with status ok and defensive security headers', async () => {
  const res = await fetch(`${BASE_URL}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
  const body = (await res.json()) as { status: string; geminiConfigured: boolean };
  assert.equal(body.status, 'ok');
  assert.equal(typeof body.geminiConfigured, 'boolean');
});

test('GET /api/geocode validates input length and returns real Open-Meteo results', async () => {
  const bad = await fetch(`${BASE_URL}/api/geocode?q=a`);
  assert.equal(bad.status, 400);

  const ok = await fetch(`${BASE_URL}/api/geocode?q=New%20Delhi&count=3`);
  assert.equal(ok.status, 200);
  const data = (await ok.json()) as { results: Array<{ name: string; latitude: number; longitude: number }> };
  assert.ok(Array.isArray(data.results) && data.results.length > 0);
  assert.ok(Number.isFinite(data.results[0].latitude));
  assert.ok(Number.isFinite(data.results[0].longitude));
});

test('GET /api/air-quality rejects empty/invalid coordinates and fetches real Open-Meteo data', async () => {
  const emptyRes = await fetch(`${BASE_URL}/api/air-quality?lat=&lon=`);
  assert.equal(emptyRes.status, 400);

  const outOfRange = await fetch(`${BASE_URL}/api/air-quality?lat=999&lon=77`);
  assert.equal(outOfRange.status, 400);

  const liveRes = await fetch(`${BASE_URL}/api/air-quality?lat=28.6139&lon=77.2090`);
  assert.equal(liveRes.status, 200);
  const data = (await liveRes.json()) as {
    current: { pm2_5?: number; us_aqi?: number };
    hourly: { time?: string[] };
    source: { provider: string; disclaimer: string };
  };
  assert.ok(data.current && typeof data.current.pm2_5 === 'number');
  assert.ok(Array.isArray(data.hourly?.time) && data.hourly.time.length >= 24);
  assert.match(data.source.provider, /Open-Meteo/i);
});

test('POST /api/copilot/chat rejects malformed JSON and empty messages cleanly', async () => {
  const badJson = await fetch(`${BASE_URL}/api/copilot/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{invalid-json',
  });
  assert.equal(badJson.status, 400);

  const emptyMsg = await fetch(`${BASE_URL}/api/copilot/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' }),
  });
  assert.equal(emptyMsg.status, 400);
});

test('POST /api/copilot/chat returns grounded structured response when Gemini is configured', async () => {
  const health = (await (await fetch(`${BASE_URL}/api/health`)).json()) as { geminiConfigured: boolean };

  const res = await fetch(`${BASE_URL}/api/copilot/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Should I run outdoors right now?',
      language: 'en',
      history: [
        { role: 'assistant', text: 'Welcome' },
        { role: 'user', text: 'Hello' },
        { role: 'user', text: 'Checking air quality' },
      ],
      airContext: {
        locationName: 'New Delhi',
        country: 'India',
        standardLabel: 'Indian NAQI (CPCB)',
        aqiValue: 265,
        aqiCategory: 'Poor',
        primaryPollutant: 'PM2.5',
        pm25: 112.4,
      },
    }),
  });

  assert.equal(res.headers.get('cache-control'), 'no-store');

  if (!health.geminiConfigured) {
    assert.equal(res.status, 503);
    return;
  }

  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    summary: string;
    explanation: string;
    recommendations: string[];
    uncertaintyNote: string;
    groundedLocation: string | null;
  };
  assert.ok(body.summary.length > 5);
  assert.ok(body.explanation.length > 20);
  assert.ok(Array.isArray(body.recommendations) && body.recommendations.length >= 1);
  assert.ok(body.uncertaintyNote.length > 10);
  assert.equal(body.groundedLocation, 'New Delhi');
});
