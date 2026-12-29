import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";

export async function GET() {
  try {
    const pool = await ensureDbReady();
    const res = await pool.query(
      `SELECT call_id, started_at, ended_at, status, verified_orders, tools_used, tool_logs, last_order_id, handed_off_to_human, voice_settings, transcript, summary_record
       FROM calls
       ORDER BY started_at DESC
       LIMIT 50`
    );
    return NextResponse.json({ calls: res.rows });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load calls.");
  }
}
