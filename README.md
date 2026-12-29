# Aria: voice support agent for Aura Skincare

Aria answers customer calls in the browser, in English, Hindi and Hinglish. Customers can check an order, cancel it, ask about store policies or ask for a human. A manager can change how Aria speaks and review every call.

- **Live app:** https://aura-skincare-aria-six.vercel.app/
- **Code:** https://github.com/Amirkhan2913/aura-skincare-aria

## What it does

- **Voice calls:** you can interrupt Aria. If you go quiet for 12 seconds she checks in once, and ends the call 10 seconds later.
- **Tools:** order lookup needs the order ID and the last 4 digits of the phone number. Only `Processing` orders can be cancelled. These rules are checked on the server, not just in the prompt.
- **Control panel:** speed (0.7x to 1.3x), tone, voice with previews, language, reply length and custom instructions. Custom instructions cannot override policy.
- **Records:** each call saves its transcript, tools used and a summary.

## Why I chose the manager dashboard (Option A)

It is for the support manager at Aura. Reading every transcript takes time, so the dashboard shows calls handled, share resolved, top reasons and calls that need follow-up. I chose it because it uses the call records the app already saves, and helps the manager decide what to look at first.

## Architecture

```mermaid
flowchart LR
    B[Browser: mic, playback, UI] <-->|WebSocket, temporary token| G[Gemini Live: gemini-4-live]
    B -->|HTTPS| A[Next.js API routes]
    A <--> D[(Neon Postgres)]
    A -->|after each call| F[Gemini Flash: call summary]
```

Audio goes straight from the browser to Gemini. Tool calls go through the server, which checks them against the database. The API key stays on the server.

**Built with:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, `@google/genai`, SoundTouchJS, Postgres (`pg`), Zod, Vitest and Vercel.

## Run it locally

You need Node.js 20 or later, a Postgres database (Neon or Supabase) and a Google AI Studio API key.

```bash
git clone https://github.com/Amirkhan2913/aura-skincare-aria.git
cd aura-skincare-aria
npm install
cp .env.example .env.local   # then add your own values
npm run dev
```

Open http://localhost:3000. The tables and six demo orders are created on the first request.

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Yes | Creates temporary call tokens and call summaries |
| `DATABASE_URL` | Yes | Postgres connection string |
| `TOKEN_RATE_LIMIT_PER_MIN` | No (10) | Call tokens per IP per minute |
| `TOKEN_RATE_LIMIT_PER_HOUR` | No (60) | Call tokens per IP per hour |

To deploy, import the repo into Vercel and add the same variables.

## Tests

```bash
npm test
npm run typecheck
npm run build
```

The 47 unit tests cover tool rules, prompt order, call finalising, rate limits and the audio helpers. They do not replace testing with a real microphone.

**Response time:** over 23 replies in two live test calls, the median was 1.07 s, the fastest 0.50 s and the slowest 2.12 s.

## What is missing

- A new voice applies only from the next call. Other settings apply from the next reply.
- There is no manager login.
- Customers cannot upload photos of damaged items.
- Short spoken digits sometimes need repeating in noisy rooms.
- In Auto mode, a noisy start can briefly pick the wrong language.
- Loud speakers without headphones can cause false interruptions.
- Not every scenario has been tested by voice on the latest deployment.
