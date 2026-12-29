import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";
import { normalizeVoiceSettings } from "@/lib/settings-schema";
import { TranscriptEntry, VoiceSettings } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      callId?: unknown;
      transcript?: unknown;
      voice_settings?: Partial<VoiceSettings>;
    };

    const callId = typeof body.callId === "string" ? body.callId.trim() : "";
    if (!callId) {
      return NextResponse.json(
        { error: "callId is required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const transcript = Array.isArray(body.transcript)
      ? (body.transcript as TranscriptEntry[])
      : [];
    const settingsJson = body.voice_settings
      ? JSON.stringify(normalizeVoiceSettings(body.voice_settings))
      : null;

    const pool = await ensureDbReady();
    const res = await pool.query(
      `UPDATE calls
       SET transcript = CASE
             WHEN jsonb_array_length($2::jsonb) >= jsonb_array_length(transcript)
               THEN $2::jsonb
             ELSE transcript
           END,
           voice_settings = COALESCE($3::jsonb, voice_settings),
           updated_at = NOW()
       WHERE call_id = $1 AND status = 'active'
       RETURNING call_id`,
      [callId, JSON.stringify(transcript), settingsJson]
    );

    if (res.rowCount === 0) {
      return NextResponse.json(
        { ok: false, skipped: true },
        { status: 200 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "Failed to persist live transcript.");
  }
}
