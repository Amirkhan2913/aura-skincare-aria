import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { finalizeCallSession } from "@/lib/call-finalizer";
import { TranscriptEntry, VoiceSettings } from "@/lib/types";

export async function POST(request: Request) {
  try {
    // Parse raw text so navigator.sendBeacon (application/json or text/plain) always works
    const rawText = await request.text().catch(() => "");
    let body: {
      callId?: unknown;
      transcript?: unknown;
      voice_settings?: Partial<VoiceSettings>;
      abandoned?: unknown;
    } = {};
    try {
      body = rawText ? (JSON.parse(rawText) as typeof body) : {};
    } catch {
      body = {};
    }

    const callId = typeof body.callId === "string" ? body.callId.trim() : "";
    if (!callId) {
      return NextResponse.json(
        { error: "callId is required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const transcript = Array.isArray(body.transcript)
      ? (body.transcript as TranscriptEntry[])
      : undefined;

    const { call, alreadyFinalized } = await finalizeCallSession({
      callId,
      transcript,
      voiceSettings: body.voice_settings,
      abandoned: body.abandoned === true,
    });

    if (!call) {
      return NextResponse.json(
        { error: "Call not found.", code: "CALL_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json({ call, alreadyFinalized });
  } catch (err) {
    return apiErrorResponse(err, "Failed to end call session.");
  }
}
