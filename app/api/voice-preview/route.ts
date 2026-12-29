import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { FEMALE_VOICES } from "@/lib/live-config";

/**
 * Serves pre-recorded static voice previews from public/previews/*.wav.
 * Uses zero Gemini API quota and never counts against ephemeral call tokens.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      voice?: unknown;
    };
    const voiceId = typeof body.voice === "string" ? body.voice.trim() : "";
    const valid = FEMALE_VOICES.find((v) => v.id === voiceId);
    if (!valid) {
      return NextResponse.json(
        { error: "Unsupported voice requested.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const fileName = `${valid.id.toLowerCase()}.wav`;
    const filePath = path.join(process.cwd(), "public", "previews", fileName);
    const buffer = await readFile(filePath);

    return NextResponse.json({
      audioUrl: `/previews/${fileName}`,
      audioBase64: buffer.toString("base64"),
      mimeType: "audio/wav",
    });
  } catch {
    return NextResponse.json(
      { error: "Pre-recorded voice preview file not found.", code: "PREVIEW_NOT_FOUND" },
      { status: 404 }
    );
  }
}
