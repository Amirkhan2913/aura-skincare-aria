# Technical Decisions — Aria (Aura Skincare Voice Support Agent)

## 1. Users and Problem Solved

- **Aura Skincare Customers (English, Hindi, Hinglish):** Call Aria directly from the browser to verify and check existing orders (`get_order_details`), cancel `Processing` orders (`cancel_order`), ask store policy questions (shipping, returns, COD, damaged replacements), or escalate broken items and uncovered skincare queries to a person (`transfer_to_human`), without phone queues or leaked data prior to verification.
- **Support Managers:** Configure voice speed, tone, voice, language, reply length, and promotional offers live in the studio, audit transcripts and server tool logs in **Call History**, and monitor containment (`Share Resolved`), `Calls Handled`, `Top Reasons`, and `Needs Follow-up` on the **Dashboard**.

---

## 2. Three Key Technical Decisions

1. **Direct Browser-to-Gemini WebSocket via Ephemeral Tokens vs. Server Proxy or Client Key**
   - *Chosen:* `/api/token` keeps `GEMINI_API_KEY` on the server, rate-limits per IP in Postgres, and mints a single-use `v1alpha` token (`20 min` expiry, `2 min` session window) so WebAudio streams directly to `gemini-4-live`, while `/api/tools` enforces database checks server-side.
   - *Rejected:* Shipping `NEXT_PUBLIC_GEMINI_API_KEY` exposes the key to browsers; proxying live PCM audio through Next.js API routes hits Vercel serverless stateless/timeout constraints and doubles hop latency.

2. **Unlocked `systemInstruction` + In-Browser SoundTouch vs. Session Reconnect**
   - *Chosen:* Ephemeral token constraints lock audio/tools while leaving `systemInstruction` unlocked (`lockAdditionalFields: []`) so Tone, Language, Reply Length, and Custom Instructions update mid-call via `session.sendContextUpdate`, and `StreamingTimeStretcher` (`SoundTouchJS`) scales `0.7x–1.3x` playback client-side with pitch preserved. (`speechConfig` is locked per session, so Voice changes apply from the next call.)
   - *Rejected:* Reconnecting the Live WebSocket on every slider tweak breaks active call memory; prompt-only speech-speed hints give inconsistent pacing.

3. **Server-Truth Order Verification & Atomic Call Finalization vs. LLM Self-Reporting**
   - *Chosen:* `PostgresToolRepository` tracks `verified_orders` per `callId`, gates `cancel_order` with prior verification and an atomic `UPDATE orders ... WHERE status = 'Processing'`, syncs transcripts on a `700 ms` debounce plus `navigator.sendBeacon`, and merges server facts with `gemini-3.5-flash-lite` JSON in `finalizeCallSession` so handed-off or dropped calls never count as `RESOLVED`.
   - *Rejected:* Saving only on graceful hangup loses closed tabs; letting Flash report `tools_used`, `customer_verified`, or `RESOLVED` after handoffs skews dashboard metrics.

---

## 3. Actual AI Mistake, Detection, and Fix

- **Mistake:** In Phase 3 (`lib/db.ts`), adding `ALTER TABLE calls ADD COLUMN IF NOT EXISTS updated_at` to `runSchemaAndSeed()` failed to invalidate `globalForDb.dbInitialized` cached across warm Next.js runtimes. Separately, initial `StreamingTimeStretcher` (`overlapMs = 8`, default `quickSeek = true`, unbuffered chunks in `AudioPlaybackQueue`) caused crackling above `1.25x`.
- **Detection:** Opening Call History triggered Postgres `column "updated_at" does not exist` in UI testing, while browser tests above `1.25x` produced audible speech cracks and turn-end pops.
- **Fix:** Added `SCHEMA_VERSION` tracking on `globalThis` (`56e7ba4`) so schema bumps re-run migrations automatically. For `1.25x+` audio (`14272f8`), disabled `quickSeek`, set `12 ms` overlap, added `[-0.98, 0.98]` clamping plus trailing-silence trimming and a 64-sample fade-out in `flush()`, and added a `160 ms` (`3,840`-sample) prebuffer when `speed > 1.05x`.

---

## 4. What Breaks First at 50 Simultaneous Calls

1. **Postgres Pool & `finalizeAbandonedCalls()` Contention:** `lib/db.ts` limits each serverless pool to `max: 10`, yet 50 active calls sending `/api/calls/transcript` every `700 ms` (~70 writes/s) plus tool lookups across concurrent Vercel instances can exhaust Neon connections and trigger HTTP `503`. Meanwhile `GET /api/calls` runs sequential Flash + DB updates for up to `25` stale calls inline.
2. **Shared-IP Rate Limiting (`10/min`, `60/hour`):** Calls originating behind one office NAT/Wi-Fi IP share one key in `token_rate_limits` and hit HTTP `429` at the 11th start within a minute.
3. **Gemini API Concurrent Sessions & RPM Limits:** 50 parallel `gemini-4-live` WebSockets and burst `gemini-3.5-flash-lite` summaries exceed free-tier Google AI Studio concurrency/RPM caps, causing `/api/token` `429` rejections and `summary_failed: true` fallbacks.
4. **Full JSONB Transcript Rewrites:** Each `700 ms` heartbeat rewrites the entire `transcript JSONB` column rather than appending turn rows, increasing lock contention as calls grow longer.
