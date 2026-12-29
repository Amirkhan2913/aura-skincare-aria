import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";
import { LIVE_MODEL, buildLiveConnectConfig } from "@/lib/live-config";
import { enforceTokenRateLimit, extractClientIp } from "@/lib/rate-limit";
import { normalizeVoiceSettings } from "@/lib/settings-schema";
import { VoiceSettings } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is missing on the server. Add it to .env.local or Vercel environment variables.",
          code: "MISSING_API_KEY",
        },
        { status: 503 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      callId?: unknown;
      settings?: Partial<VoiceSettings>;
    };

    const callId = typeof body.callId === "string" ? body.callId.trim() : "";
    if (!callId) {
      return NextResponse.json(
        { error: "callId is required to mint a session token.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const clientIp = extractClientIp(request.headers);
    const rateLimit = await enforceTokenRateLimit(clientIp);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Too many call starts (${rateLimit.limit} per ${rateLimit.window}). Please wait ${rateLimit.retryAfterSeconds}s and try again.`,
          code: "RATE_LIMIT",
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const pool = await ensureDbReady();
    const callRes = await pool.query<{ call_id: string; status: string }>(
      `SELECT call_id, status FROM calls WHERE call_id = $1`,
      [callId]
    );
    if (callRes.rowCount === 0) {
      return NextResponse.json(
        { error: "Call session not found.", code: "CALL_NOT_FOUND" },
        { status: 404 }
      );
    }

    const settings = normalizeVoiceSettings(body.settings);

    const liveConfig = buildLiveConnectConfig(settings);
    const { systemInstruction: _omitSys, ...lockedConfig } = liveConfig;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });

    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 20 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        liveConnectConstraints: {
          model: LIVE_MODEL,
          // Keep systemInstruction unlocked so Tone/Language/Length/Custom instructions
          // can update mid-session via sendContextUpdate without WebSocket 1008 errors.
          config: lockedConfig,
        },
        lockAdditionalFields: [],
      },
    });

    if (!token.name) {
      return NextResponse.json(
        {
          error: "Gemini returned an empty ephemeral token.",
          code: "TOKEN_ERROR",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      token: token.name,
      model: LIVE_MODEL,
      expireTime: token.expireTime,
    });
  } catch (err) {
    return apiErrorResponse(err, "Failed to mint ephemeral Gemini token.");
  }
}
