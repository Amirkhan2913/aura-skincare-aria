import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";
import { TranscriptEntry } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      callId?: string;
      transcript?: TranscriptEntry[];
    };

    const callId = typeof body.callId === "string" ? body.callId.trim() : "";
    if (!callId) {
      return NextResponse.json(
        { error: "callId is required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const transcript = Array.isArray(body.transcript) ? body.transcript : [];
    const pool = await ensureDbReady();

    const res = await pool.query(
      `UPDATE calls
       SET ended_at = NOW(),
           status = 'completed',
           transcript = $2::jsonb
       WHERE call_id = $1
       RETURNING call_id, started_at, ended_at, verified_orders, tools_used, tool_logs, last_order_id, handed_off_to_human, voice_settings, transcript`,
      [callId, JSON.stringify(transcript)]
    );

    if (res.rowCount === 0) {
      return NextResponse.json(
        { error: "Call not found.", code: "CALL_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json({ call: res.rows[0] });
  } catch (err) {
    return apiErrorResponse(err, "Failed to end call session.");
  }
}
