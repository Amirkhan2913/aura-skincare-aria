import { GoogleGenAI, Modality } from "@google/genai";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { FEMALE_VOICES } from "@/lib/live-config";

const TTS_MODEL = "gemini-3.8-flash-lite-tts";
const VOICE_PREVIEW_LINES: Record<string, string> = {
  Aoede:
    "Hi there, I am Aria from Aura Skincare. How can I help with your order today?",
  Kore:
    "Namaste, I am Aria from Aura Skincare. I would be happy to check your order status.",
  Despina:
    "Hello, I am Aria from Aura Skincare. Main aapke order mein zaroor help karungi.",
  Zephyr:
    "Hi! I am Aria from Aura Skincare. Let me quickly check your order details for you.",
};

const previewCache = new Map<string, { audioBase64: string; mimeType: string }>();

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
      voice?: unknown;
    };
    const voiceId = typeof body.voice === "string" ? body.voice.trim() : "";
    const valid = FEMALE_VOICES.some((v) => v.id === voiceId);
    if (!valid) {
      return NextResponse.json(
        { error: "Unsupported voice requested.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const cached = previewCache.get(voiceId);
    if (cached) {
      return NextResponse.json(cached);
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });

    const line =
      VOICE_PREVIEW_LINES[voiceId] ??
      "Hello, I am Aria from Aura Skincare. How can I help you today?";

    const response = await ai.models.generateContent({
      model: TTS_MODEL,
      contents: `Say naturally and warmly: ${line}`,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voiceId,
            },
          },
        },
      },
    });

    const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inlineData?.data) {
      return NextResponse.json(
        { error: "Voice preview returned no audio data.", code: "TTS_EMPTY" },
        { status: 502 }
      );
    }

    const payload = {
      audioBase64: inlineData.data,
      mimeType: inlineData.mimeType || "audio/wav",
    };
    previewCache.set(voiceId, payload);

    return NextResponse.json(payload);
  } catch (err) {
    return apiErrorResponse(err, "Failed to generate voice preview.");
  }
}
