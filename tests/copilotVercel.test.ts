import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import copilotHandler from '../api/copilot/chat.ts';
import healthHandler from '../api/health.ts';

function startTestServer() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    if (pathname === '/api/health') {
      healthHandler(req, res);
      return;
    }
    if (pathname === '/api/copilot/chat') {
      void copilotHandler(req, res);
      return;
    }
    res.statusCode = 404;
    res.end('Not Found');
  });

  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('Vercel serverless handlers validate methods, JSON, payload limits, missing API key, and live Gemini chat', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Health endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    const health = (await healthRes.json()) as { status: string; geminiConfigured: boolean };
    assert.equal(health.status, 'ok');

    // 2. OPTIONS preflight
    const optRes = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'OPTIONS',
      headers: { Origin: baseUrl },
    });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), baseUrl);

    // 3. Disallowed GET method
    const getRes = await fetch(`${baseUrl}/api/copilot/chat`);
    assert.equal(getRes.status, 405);
    assert.equal(getRes.headers.get('allow'), 'POST, OPTIONS');

    // 4. Malformed JSON
    const badJson = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = (await badJson.json()) as { code: string };
    assert.equal(badJsonBody.code, 'INVALID_JSON');

    // 5. Payload too large (>64KB)
    const hugeBody = JSON.stringify({ message: 'x'.repeat(70_000) });
    const tooLarge = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: hugeBody,
    });
    assert.equal(tooLarge.status, 413);
    const tooLargeBody = (await tooLarge.json()) as { code: string };
    assert.equal(tooLargeBody.code, 'PAYLOAD_TOO_LARGE');

    // 6. Empty message
    const emptyMsg = await fetch(`${baseUrl}/api/copilot/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    });
    assert.equal(emptyMsg.status, 400);

    // 7. Missing GEMINI_API_KEY returns honest 503
    const originalKey = process.env.GEMINI_API_KEY;
    try {
      process.env.GEMINI_API_KEY = '';
      const missingKeyRes = await fetch(`${baseUrl}/api/copilot/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'How is the air?' }),
      });
      assert.equal(missingKeyRes.status, 503);
      const missingKeyBody = (await missingKeyRes.json()) as { code: string; error: string };
      assert.equal(missingKeyBody.code, 'MISSING_API_KEY');
      assert.match(missingKeyBody.error, /GEMINI_API_KEY/);
    } finally {
      process.env.GEMINI_API_KEY = originalKey;
    }

    // 8. Live Gemini call with conversation history, airContext, and familyContext (when key configured)
    if (health.geminiConfigured) {
      const liveRes = await fetch(`${baseUrl}/api/copilot/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'Can my child play outside for 30 minutes?',
          language: 'en',
          history: [
            { role: 'user', text: 'What is PM2.5?' },
            { role: 'assistant', text: 'PM2.5 are fine airborne particles smaller than 2.5 micrometers.' },
          ],
          airContext: {
            locationName: 'New Delhi',
            region: 'Delhi',
            country: 'India',
            standardLabel: 'Indian NAQI (CPCB Scale)',
            aqiValue: 268,
            aqiCategory: 'Poor',
            primaryPollutant: 'PM2.5',
            pm25: 110.5,
            lastUpdated: '2026-11-29T18:00',
          },
          familyContext: {
            members: [
              {
                label: 'Child (6–12)',
                ageGroup: 'child',
                activityPreference: 'park play',
                sensitivity: 'elevated',
              },
            ],
          },
        }),
      });
      assert.equal(liveRes.status, 200);
      assert.equal(liveRes.headers.get('cache-control'), 'no-store');
      const liveBody = (await liveRes.json()) as {
        summary: string;
        explanation: string;
        recommendations: string[];
        dataBasis: string;
        uncertaintyNote: string;
        groundedLocation: string | null;
        includedFamilyContext: boolean;
      };
      assert.ok(liveBody.summary.length > 5);
      assert.ok(liveBody.explanation.length > 20);
      assert.ok(Array.isArray(liveBody.recommendations) && liveBody.recommendations.length >= 1);
      assert.ok(['live_modelled_data', 'general_education', 'mixed'].includes(liveBody.dataBasis));
      assert.ok(liveBody.uncertaintyNote.length > 10);
      assert.equal(liveBody.groundedLocation, 'New Delhi');
      assert.equal(liveBody.includedFamilyContext, true);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
