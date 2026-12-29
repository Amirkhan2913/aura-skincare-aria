# Aria — Voice Support Agent for Aura Skincare

Real-time browser voice customer support agent built for Aura Skincare using Next.js (App Router, TypeScript, Tailwind CSS), the Gemini Live API (`gemini-4-live` with ephemeral tokens), Gemini Flash (`gemini-3.5-flash-lite`) for structured post-call analysis, and hosted Postgres (Neon).

- **Live Application:** https://aura-skincare-aria-six.vercel.app/
- **Repository:** https://github.com/Amirkhan2913/aura-skincare-aria

---

## Features

- **Real-Time Browser Voice Call (`gemini-4-live`):** Low-latency bidirectional WebAudio (16 kHz mic PCM capture with echo cancellation/noise suppression -> 24 kHz playback), immediate barge-in interruption clearing queued audio, and a pause-aware silence timer (checks in once after 12 s of customer quiet while listening, closes politely after 10 s more).
- **Lightweight `AnalyserNode` Call Animations:** CSS `transform` and `opacity` indicators around the mic icon driven by parallel side-tap `AnalyserNode`s and `requestAnimationFrame` (zero React re-renders per frame, honors `prefers-reduced-motion`): slow rotating amber ring (`Connecting`), green expanding rings (`Listening`), three pulsing dots (`Thinking`), 5 responsive terracotta bars (`Speaking`), and completely still when `Ready`.
- **Policy-Enforced Server Tools (`/api/tools`):**
  - `get_order_details(order_id, phone_last4)`: Normalizes spoken inputs (e.g. `"order one zero three"`, `"double one double seven"`), returns one generic error on mismatch, and records verification per `callId`.
  - `cancel_order(order_id, customer_confirmed)`: Requires server verification, confirmation checks, and atomic SQL cancellation (`WHERE status = 'Processing'`) so orders cannot cancel twice or cancel once shipped.
  - `transfer_to_human(reason, summary, order_id?)`: Persists a handoff record in Postgres and renders a handoff card in the UI.
- **Voice Control Panel & Zero-Quota Previews:** Live mid-call updates (via `sendContextUpdate`) for **Tone** (`Friendly`, `Formal`, `Empathetic`), **Language** (`Auto`, `English`, `Hindi`, `Hinglish`), **Reply Length** (`Short`, `Detailed`), **Speed** (`0.7x–1.3x` pitch-preserving SoundTouchJS stretch), and **Custom Instructions** (`400`-char limit, strictly subordinate to brand policy). Four pre-recorded female voice previews (`Aoede`, `Kore`, `Despina`, `Zephyr`) play statically from `public/previews/*.wav` with zero API quota usage. Settings persist across reloads in Postgres + `localStorage`.
- **Call Persistence, History & Option A Manager Dashboard:** Debounced live transcript saves + `navigator.sendBeacon` on tab close, idempotent `/api/calls/end` finalization, structured JSON summary generation (`gemini-3.5-flash-lite` overridden by server facts), Call History detail inspector, and Manager Dashboard (`Calls Handled`, `Share Resolved`, `Top Reasons`, `Needs Follow-up`).
- **Hardening & Error Recovery:** Env-configurable per-IP Postgres token rate limits (`10/min`, `60/hour`) propagating DB `503` errors cleanly, connect/fetch timeouts that release the mic/socket and reset **Start Call** for immediate retries, and dropped-call flagging for follow-up.

---

## Technology Stack

- **Frontend / Full-Stack Framework:** Next.js 16 (`16.5.3`, App Router, React 19, TypeScript)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`), `lucide-react`
- **Voice & Audio:** `@google/genai` (`3.12.0` — Gemini Live `gemini-4-live` via `v1alpha` ephemeral tokens; `gemini-3.5-flash-lite` summaries), Web Audio `AudioWorklet` + `AnalyserNode`, `soundtouchjs` (`0.3.0`)
- **Database & Validation:** PostgreSQL via `pg` (Neon hosted Postgres), `zod` (`4.6.7`)
- **Testing & Deployment:** `vitest` (`5.1.2`), Vercel

---

## Architecture

```mermaid
flowchart LR
    B["Browser Client (Next.js)<br/>MicCapture 16kHz PCM + AudioPlaybackQueue 24kHz<br/>SoundTouch 0.7x-1.3x + AnalyserNode rAF"]
    G["Gemini Live API<br/>(gemini-4-live)<br/>Audio + VAD + Tool Calls"]
    API["Next.js App Router API<br/>/api/token, /api/tools, /api/calls/*<br/>/api/orders, /api/settings, /api/reset"]
    DB["Neon Postgres<br/>orders, calls, handoffs,<br/>app_settings, token_rate_limits"]
    FLASH["Gemini Flash<br/>(gemini-3.5-flash-lite)<br/>Structured Call Summary"]

    B <-->|"WebSocket (v1alpha ephemeral token)"| G
    B -->|"HTTPS JSON + sendBeacon"| API
    API <-->|"SQL / JSONB"| DB
    API -->|"Post-call transcript analysis"| FLASH
```

---

## Installation & Setup

### Prerequisites
- Node.js 20+
- A hosted PostgreSQL database (Neon or Supabase connection URI)
- A Google AI Studio API key (`GEMINI_API_KEY`)

### Setup Steps

```bash
git clone https://github.com/Amirkhan2913/aura-skincare-aria.git
cd aura-skincare-aria
npm install
cp .env.example .env.local
```

Update `.env.local` with real server credentials, then start the app. Tables (`orders`, `calls`, `handoffs`, `app_settings`, `token_rate_limits`) and the 6 Aura Skincare demo orders (`ORD-101`–`ORD-106`) auto-initialize on the first API request (`ensureDbReady`).

---

## Environment Variables

All secrets are server-only (zero `NEXT_PUBLIC_` API keys or database URLs):

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | Yes | — | Server-side key used in `/api/token` (ephemeral Live token minting) and `lib/call-summary.ts` (`gemini-3.5-flash-lite`). |
| `DATABASE_URL` | Yes | — | Postgres connection string used by `lib/db.ts` (`pg` pool with SSL for Neon/Supabase). |
| `TOKEN_RATE_LIMIT_PER_MIN` | No | `10` | Per-IP `/api/token` requests allowed per rolling 60-second window. |
| `TOKEN_RATE_LIMIT_PER_HOUR` | No | `60` | Per-IP `/api/token` requests allowed per rolling 60-minute window. |

See [`.env.example`](.env.example).

---

## Local Development

```bash
npm run dev
```

Open `http://localhost:3000`. Use the **Test Orders** panel on the right to inspect seeded statuses or click **Reset demo data** (restores sample orders only, preserving call history).

---

## Testing

```bash
npm test       # Runs 13 Vitest suites (47 unit tests)
npm run typecheck
npm run build
```

Automated unit tests cover:
- Tool verification, spoken order/phone normalization, atomic cancellation, door-refusal rules, and handoff records (`lib/tools/service.test.ts`).
- Prompt section priority ordering and policy override defense (`lib/prompt.test.ts`).
- Idempotent call finalization, server-truth overrides (`HANDED_OFF` / failed / dropped `UNRESOLVED`), dashboard metrics, and custom formatting (`lib/call-finalizer.test.ts`, `lib/call-summary.test.ts`, `lib/format.test.ts`).
- Env-configurable token rate limits and Postgres DB error propagation (`lib/rate-limit.test.ts`).
- Voice engine helpers: SoundTouch `1.25x–1.3x` stability, speech-end latency tracking, silence timers, live speed sync, connect timeout/retry cleanup, and `AnalyserNode` level calculations (`lib/voice/*.test.ts`).

### Measured Live Call Latency (Observed in Neon)

Across two post-fix live test calls stored in Neon (`CALL-0010` and `CALL-0011`, `23` measured Aria turns), measured end-of-customer-speech to first-played-audio latency was:
- **Minimum:** `504 ms` | **Median:** `1,067 ms` | **Average:** `1,089 ms` | **Maximum:** `2,122 ms`

---

## Deployment (Vercel)

1. Push the repository to GitHub or run `npx vercel deploy --prod`.
2. Set `GEMINI_API_KEY`, `DATABASE_URL`, `TOKEN_RATE_LIMIT_PER_MIN` (`10`), and `TOKEN_RATE_LIMIT_PER_HOUR` (`60`) under Vercel **Environment Variables** (`Production` and `Preview`).
3. Ensure `.env.local` is never committed (excluded by `.gitignore`).

---

## Known Limitations

- **Voice Switching Requires a New Call:** Because Gemini Live locks `speechConfig.voiceConfig` when minting the ephemeral token, changing between `Aoede`, `Kore`, `Despina`, and `Zephyr` takes effect on the next call (other panel controls update from the next reply).
- **No Manager Authentication:** The Voice Control Panel, Call History, and Manager Dashboard sit on the demo workspace rather than behind role-based auth.
- **No Photo Attachment Upload:** Damaged-item claims instruct customers to prepare photos and escalate via `transfer_to_human`, without an in-browser file upload control.
- **Hindi/Hinglish STT & Speaker Bleed:** Short spoken digits (e.g. phone last-4) occasionally require repetition in noisy rooms, noisy openings in `Auto` language mode can briefly mis-detect language before stabilizing, and loud laptop speakers without headphones can trigger brief false barge-in interruptions.
- **End-to-End Live Voice Verification Scope:** Deterministic tool rules, prompts, rate limiting, timeouts, and audio DSP are covered by `47` unit tests and live calls `CALL-0001`–`CALL-0011`, while exhaustive manual live-mic walkthroughs of every scenario (such as every policy edge case on the latest deployment) require a human speaker in the browser.
