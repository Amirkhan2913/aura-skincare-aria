import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";
import { DEFAULT_VOICE_SETTINGS, VoiceSettings } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      voice_settings?: Partial<VoiceSettings>;
    };

    const settings: VoiceSettings = {
      ...DEFAULT_VOICE_SETTINGS,
      ...(body.voice_settings ?? {}),
    };

    const pool = await ensureDbReady();
    const seqRes = await pool.query<{ next_id: string }>(
      `SELECT nextval('call_number_seq')::text AS next_id`
    );
    const num = Number(seqRes.rows[0]?.next_id ?? "1");
    const callId = `CALL-${String(num).padStart(4, "0")}`;

    await pool.query(
      `INSERT INTO calls (call_id, voice_settings, status)
       VALUES ($1, $2::jsonb, 'active')`,
      [callId, JSON.stringify(settings)]
    );

    return NextResponse.json({ callId, voice_settings: settings });
  } catch (err) {
    return apiErrorResponse(err, "Failed to start call session.");
  }
}
