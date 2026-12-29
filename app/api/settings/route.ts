import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";
import { normalizeVoiceSettings } from "@/lib/settings-schema";
import { DEFAULT_VOICE_SETTINGS } from "@/lib/types";

export async function GET() {
  try {
    const pool = await ensureDbReady();
    const res = await pool.query<{ data: unknown }>(
      `SELECT data FROM app_settings WHERE id = 'default'`
    );
    const settings = normalizeVoiceSettings(res.rows[0]?.data);
    return NextResponse.json({ settings });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load manager settings.");
  }
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      settings?: unknown;
    };
    const settings = normalizeVoiceSettings(body.settings ?? body);

    const pool = await ensureDbReady();
    await pool.query(
      `INSERT INTO app_settings (id, data, updated_at)
       VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         data = EXCLUDED.data,
         updated_at = NOW()`,
      [JSON.stringify(settings)]
    );

    return NextResponse.json({ settings });
  } catch (err) {
    return apiErrorResponse(err, "Failed to save manager settings.");
  }
}

export async function DELETE() {
  try {
    const pool = await ensureDbReady();
    await pool.query(
      `INSERT INTO app_settings (id, data, updated_at)
       VALUES ('default', $1::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         data = EXCLUDED.data,
         updated_at = NOW()`,
      [JSON.stringify(DEFAULT_VOICE_SETTINGS)]
    );

    return NextResponse.json({ settings: DEFAULT_VOICE_SETTINGS });
  } catch (err) {
    return apiErrorResponse(err, "Failed to reset manager settings.");
  }
}
