# VayuAI — Your Personal Air Intelligence Platform

**Breathe smarter. Live better.**

VayuAI is a full-stack web application built to help urban families, commuters, students, runners, and local communities understand live air quality and make safer everyday decisions across India and worldwide.

---

## Core Features

1. **Overview Dashboard**: Calibrated AQI gauge supporting **Indian CPCB NAQI**, **US EPA AQI**, and **European EAQI**, six live pollutant readouts, a 48-hour past & forecast trajectory chart, six contextual daily guidance cards, and a persistent daily action checklist.
2. **Live Air Quality Explorer**: Global Open-Meteo city search, explicit-permission GPS location lookup, saved favourites, India/World regional map, and side-by-side 3-city comparison on a unified AQI scale.
3. **Smart Daily Planner**: Personalised routine settings (wake-up, work/school hours, preferred exercise time, session duration, priority activity) mapped onto upcoming 24–48h hourly Open-Meteo forecasts across 10 everyday activities.
4. **Vayu Copilot (Gemini AI)**: Server-side Gemini assistant (`POST /api/copilot/chat`) strictly grounded in the active city's live Open-Meteo readings and forecasts, with English and Hindi support, structured recommendations, retry controls, and explicit opt-in privacy toggle for household context.
5. **Family Air Guardian**: Privacy-first, on-device household precaution profiles (add/edit/remove members by age group, activity preference, and general sensitivity — no medical records collected).
6. **Indoor Air Intelligence**: Forecast-timed room ventilation guidance, room-by-room checklist, HEPA/humidity education, and timestamped manual observation logs (no fabricated indoor sensor readings).
7. **Health & Activity Centre**: Proportionate non-diagnostic guidance for exercise, children's play, commuting, mask filtration comparisons, and an interactive PM2.5 session exposure awareness estimator.
8. **Green Lifestyle & Community Impact**: Explainable CO₂e habit checklist (citing published India grid and passenger-car assumptions), waste-burning prevention guidance, on-device clean-air challenges, and copyable city awareness cards.
9. **Reports & Insights**: Verified 7-day modelled historical averages, peak hours, pollutant comparisons, category distribution bars, shareable summary copy, and client-side PDF export (`jsPDF`).
10. **Settings & Profile**: Theme switching (Dark/Light), English/Hindi UI language toggle, AQI standard selection with automatic alert-threshold scaling, browser alert permission controls, JSON local data export, and full local data reset.

---

## Architecture & Data Sources

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Motion (`prefers-reduced-motion` aware), Lucide icons, and `jsPDF`, with route-level `React.lazy` code splitting and a top-level `ErrorBoundary`.
- **Backend**: Express (`server.ts`) providing validated, rate-limited, cached proxy endpoints with defensive security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `x-powered-by` disabled):
  - `GET /api/health` — liveness & Gemini configuration check
  - `GET /api/geocode?q=<query>&count=<1..10>` — Open-Meteo Geocoding proxy (15-min TTL cache)
  - `GET /api/air-quality?lat=<lat>&lon=<lon>[&refresh=1]` — Open-Meteo Air Quality (7-day history + 3-day hourly forecast) & Weather proxy (10-min TTL cache, bypassable on manual refresh)
  - `POST /api/copilot/chat` — server-side Gemini `@google/genai` (`gemini-4-hydrogen`) structured JSON endpoint with role-alternation sanitization and strict grounding prompt rules.
- **Privacy & Storage**: User preferences, favourites, family profiles, indoor notes, and checklists are stored strictly in browser `localStorage`. No external user database or tracking telemetry is used. `GEMINI_API_KEY` is read exclusively on the server and is never bundled into frontend JavaScript.

---

## Prerequisites & Environment Variables

- **Node.js** `>= 22.14` (supports `npm start` via `node server.ts` and `tsx` for dev/tests)
- Configure environment variables in `.env` (see `.env.example`):

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for Vayu Copilot) | Server-side Google Gemini API key. If omitted, air quality features continue working and Copilot returns an actionable 503 message. |
| `PORT` | No | Listening port (defaults to `3000`). |
| `NODE_ENV` | Production only | Set to `production` to serve the compiled `dist/` bundle. |

---

## Local Setup, Testing & Deployment

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env and set GEMINI_API_KEY

# 3. Run development server (Express + Vite middleware on http://localhost:3000)
npm run dev

# 4. Run type checks and automated tests
npm run lint
npm test          # Unit tests for AQI calculations, standards & forecast windows
npm run test:api  # Live HTTP integration tests (requires server running on port 3000)

# 5. Build and start in production mode
npm run build
NODE_ENV=production npm start
```

### Cloud / Container Deployment Notes
- Expose port `3000` (or bind to the platform-injected `PORT` env var — `server.ts` listens on `0.0.0.0:${PORT}`).
- Set `NODE_ENV=production` and inject `GEMINI_API_KEY` via your hosting provider's Secrets manager (e.g. Cloud Run Secrets or AI Studio Secrets).
- Run `npm run build` during the build step and `npm start` as the container entrypoint.

---

## Transparency & Known Limitations

- **Modelled Grid vs. Regulatory Ground Stations**: Open-Meteo provides atmospheric dispersion model estimates and forecasts (`CAMS / Global Model`), not certified CPCB/EPA regulatory station measurements. Roadside and indoor levels can differ significantly.
- **Historical Window**: Reports display verified 7-day Open-Meteo history rather than fabricating missing 30-day or annual archives.
- **Notifications**: Browser notifications fire while VayuAI is open (subject to browser permission); background Web Push when closed requires a dedicated push backend and service worker.
- **Community Preview**: Community challenges and participation counters are local to the user's device; no fabricated global user counts or mock social feeds are displayed.
- **Non-Medical Guidance**: All health tips and AI responses provide general public air-quality precautions and do not constitute medical diagnosis or treatment.
