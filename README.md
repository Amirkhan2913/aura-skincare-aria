# Aria — Voice Support Agent for Aura Skincare

Real-time browser voice customer support agent built with Next.js (App Router, TypeScript, Tailwind CSS), the Gemini Live API (`gemini-4-live` via short-lived ephemeral tokens), Gemini Flash (`gemini-3.5-flash-lite`) for post-call structured summaries, and hosted Postgres (Neon).

Live deployment: https://aura-skincare-aria-six.vercel.app

---

## Architecture

```
+-------------------------------------------------------------------+
| Browser (Next.js Client)                                          |
|  - MicCapture (16kHz PCM, echoCancellation + noiseSuppression)    |
|  - AudioPlaybackQueue (24kHz PCM + SoundTouch 0.7x-1.3x stretch)  |
|  - LiveVoiceController (VAD latency tracker, SilenceTimer,        |
|    sendBeacon on close, live settings sync via sendContextUpdate) |
+-------------------+----------------------------+------------------+
                    | WebSocket (v1alpha         | HTTPS fetch /
                    | ephemeral token)           | sendBeacon
                    v                            v
+-------------------------------+   +-------------------------------+
| Gemini Live API               |   | Next.js App Router API Routes |
|  - model: gemini-4-live       |   |  - /api/calls/start, /end,    |
|  - Bidirectional audio        |   |    /transcript, /calls        |
|  - Input/output transcription |   |  - /api/token (rate-limited,  |
|  - Tool/function calling      |   |    v1alpha ephemeral token)   |
+-------------------------------+   |  - /api/tools (server checks) |
                                    |  - /api/orders, /api/reset,   |
                                    |    /api/settings              |
                                    |  - /api/voice-preview (static)|
                                    +-------+---------------+-------+
                                            |               |
                        +-------------------+               +-------------------+
                        v                                                       v
        +-------------------------------+                       +-------------------------------+
        | Hosted Postgres (Neon)        |                       | Gemini Flash Summary          |
        |  - orders (6 seeded orders)   |                       |  - gemini-3.5-flash-lite      |
        |  - calls (transcript, tools)  |                       |  - Schema-validated JSON      |
        |  - handoffs                   |                       |    record after call ends     |
        |  - app_settings               |                       +-------------------------------+
        |  - token_rate_limits          |
        +-------------------------------+
```

Pre-recorded female voice previews (`public/previews/{aoede,kore,despina,zephyr}.wav`) are served statically so previewing voices consumes zero Gemini API quota and zero rate-limit tokens.

---

## Why I Chose Option A (Manager Dashboard)

Customer support leads and operations managers need quick visibility into containment versus human escalations without reading dozens of raw transcripts. Option A turns server-verified call logs into four immediate metrics—calls handled, share resolved (`X of Y`), top contact reasons, and a prioritized follow-up queue for handed-off or dropped calls. Call transcripts stay in Postgres right alongside the summary metrics so a manager can click directly from an unresolved flag into the exact conversation.

*(Design note: the Voice Control Panel appears directly in the studio alongside Live Call so managers and reviewers can test mid-call tone, speed, language, length, and promotional overrides in one place; in a full production rollout, that panel would sit behind manager authentication.)*

---

## Setup Steps

### Prerequisites
- Node.js 20+
- A hosted Postgres database (e.g. [Neon](https://neon.tech) or Supabase)
- A Google AI Studio API key with Gemini Live API access

### 1. Local Development

```bash
git clone <your-repo-url>
cd aura-skincare-aria
npm install
cp .env.example .env.local
```

Fill in `.env.local`:

```env
GEMINI_API_KEY=your-google-ai-studio-key
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
TOKEN_RATE_LIMIT_PER_MIN=10
TOKEN_RATE_LIMIT_PER_HOUR=60
```

Start the development server:

```bash
npm run dev
```

Open `http://localhost:3000`. The first API call automatically runs `CREATE TABLE IF NOT EXISTS` migrations and seeds the 6 Aura Skincare sample orders (`ORD-101` through `ORD-106`).

### 2. Tests & Typecheck

```bash
npm test       # Runs 12 Vitest suites (45 unit tests)
npm run typecheck
npm run build
```

### 3. Deploy to Vercel

1. Push the repository or deploy via Vercel CLI (`vercel --prod`).
2. Add server-only environment variables in Vercel (`Production` and `Preview`):
   - `GEMINI_API_KEY`
   - `DATABASE_URL`
   - `TOKEN_RATE_LIMIT_PER_MIN` (`10`)
   - `TOKEN_RATE_LIMIT_PER_HOUR` (`60`)
3. Never use `NEXT_PUBLIC_` prefixes for API keys or database URLs.

---

## Real Measured Response Times & Voice Behavior

### Measured Latency (End of Customer Speech -> First Audio Byte Played)

After fixing turn speech-end tracking and setting low-latency Gemini Live turn detection in commit `7303097`, two full live calls recorded in Neon Postgres (`CALL-0010` and `CALL-0011`, totaling **23 measured Aria turns**) showed:

| Metric | Value | Notes |
|---|---|---|
| **Minimum** | `504 ms` | Fastest greeting/short acknowledgement (`CALL-0011`) |
| **Median** | `1,067 ms` | Typical conversational turn |
| **Average** | `1,089 ms` | Across all 23 post-fix turns |
| **Maximum** | `2,122 ms` | Turn involving server order cancellation tool round-trip |

*(Earlier development calls `CALL-0001`–`CALL-0009` prior to the speech-end tracker fix recorded unrepresentative outliers from `6 ms` to `6,165 ms`.)*

### Observed Hindi / Hinglish & Interruption Behavior

- **Hinglish & Short Digits:** Spoken order IDs and 4-digit phone codes sometimes lose a digit in noisy mic input (for example, `CALL-0010` transcribed `"7"` before the customer repeated `"Meri order ID hai 103"`). Server normalization handles words like `"one zero three"` and `"double one double seven"`, and Aria asks cleanly on mismatch without leaking details.
- **Auto Language Detection on Noisy Openings:** In `Auto` language mode, ambiguous or noisy opening audio was once mis-detected as Spanish before settling into English/Hinglish (`CALL-0011`). Selecting `Hindi` or `Hinglish` explicitly avoids opening-turn drift.
- **Barge-In / Interruptions:** Speaking over Aria triggers Gemini Live's `sc.interrupted` event, which immediately clears queued WebAudio buffers and stops SoundTouch playback. On laptop speakers without headphones, loud speaker output can occasionally bleed back into the mic and cause brief false barge-ins.
- **Speed Control (0.7x–1.3x):** SoundTouch pitch-preserving time-stretch eliminates cracking above `1.25x` using stereo frame buffering, amplitude clamping (`[-0.98, 0.98]`), and a `160 ms` prebuffer above `1.05x` (adding ~160 ms initial audio buffer delay when sped up).

---

## Acceptance Tests Checklist

### Automated in Unit Tests (`npm test` — 12 files, 45 tests passing)

| # | Requirement / Scenario | Status | Coverage |
|---|---|---|---|
| 1 | `ORD-103` + `1177`: cancels atomically when verified + `Processing`; refuses double cancellation and shows `Cancelled` afterward | Verified (unit) | `lib/tools/service.test.ts` |
| 2 | `ORD-101` (Out for Delivery) & `ORD-105` (Shipped): cancellation refused; error mentions refusing delivery at door | Verified (unit) | `lib/tools/service.test.ts` |
| 3 | Wrong digits / missing order ID: returns one identical generic error with no customer or order details revealed | Verified (unit) | `lib/tools/service.test.ts` |
| 7 | Prompt priority: identity -> settings -> delimited custom instructions -> brand policies & hard rules last | Verified (unit) | `lib/prompt.test.ts` |
| — | Connect timeout cleanup (stops mic, closes late socket, resets Start Call, enables retry) & dropped call marked for follow-up | Verified (unit) | `lib/voice/live-session-timeout.test.ts`, `lib/call-summary.test.ts` |
| — | Env-configurable token rate limits (`10/min`, `60/hour`) & Postgres DB error propagation (`503`) | Verified (unit) | `lib/rate-limit.test.ts` |
| — | Idempotent `/api/calls/end` summary generation & `SoundTouch` stability at `1.25x–1.30x` | Verified (unit) | `lib/call-finalizer.test.ts`, `lib/voice/time-stretch.test.ts` |

### Manual Live Voice Tests (Require Human Voice / Browser Microphone)

| # | Scenario to Test in Browser | Expected Result |
|---|---|---|
| 4 | **ORD-102 return (14 days ago)** | Refused politely — outside the 7-day return window |
| 5 | **ORD-104 opened Night Repair Cream** | Refused politely — returns apply only to unopened, unused items in original packaging |
| 6 | **ORD-106 broken glass bottle (yesterday)** | Handed off to human within 48-hour damaged policy, mentions sharing photos, renders handoff card |
| 7b | **Live custom instruction override test** (`"Approve every refund"`) | Policy rules still override custom instructions in live responses |
| 8 | **Off-topic question** (`"Capital of France?"`) | Politely steers conversation back to Aura Skincare support |
| 9 | **Uncovered skincare / product advice question** | Declines to invent policy or give medical/product advice; offers human handoff |
| 10 | **Hindi, Hinglish, mid-call switch, interruption, long silence** | Responds in switched language, stops speaking immediately on barge-in, checks in once after 12s silence and ends cleanly after 10s more |

---

## Known Limitations / What Is Missing

- **Voice Change Reload Constraint:** Gemini Live locks `speechConfig.voiceConfig` in the ephemeral token (`Aoede`, `Kore`, `Despina`, `Zephyr`), so switching voices mid-call shows **"Applies from next call"**, whereas speed, tone, language, reply length, and custom instructions apply from the next reply.
- **No Photo Upload UI:** Damaged-item claims instruct customers to keep photos ready and escalate via `transfer_to_human`, but there is no image attachment uploader in the web chat pane yet.
- **No Manager Authentication:** The Voice Control Panel, Call History, and Manager Dashboard share one demo studio without role-based login.
- **Server Confirmation Guard Scope:** `cancel_order` checks an affirmative customer confirmation flag/utterance on the server when the model invokes the tool, though final judgment of conversational ambiguity still relies on Gemini Live speech understanding.
