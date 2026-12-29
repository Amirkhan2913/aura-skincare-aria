import {
  ActivityHandling,
  EndSensitivity,
  LiveConnectConfig,
  Modality,
  StartSensitivity,
  ThinkingLevel,
} from "@google/genai";
import { buildAriaSystemInstruction } from "@/lib/prompt";
import { ARIA_TOOL_DECLARATIONS } from "@/lib/tools/declarations";
import { DEFAULT_VOICE_SETTINGS, VoiceSettings } from "@/lib/types";

export const LIVE_MODEL = "gemini-4-live";

export const FEMALE_VOICES = [
  { id: "Aoede", label: "Aoede — Warm & Conversational" },
  { id: "Kore", label: "Kore — Clear & Confident" },
  { id: "Despina", label: "Despina — Smooth & Calm" },
  { id: "Zephyr", label: "Zephyr — Bright & Friendly" },
] as const;

export function buildLiveConnectConfig(
  settings: VoiceSettings = DEFAULT_VOICE_SETTINGS
): LiveConnectConfig {
  return {
    responseModalities: [Modality.AUDIO],
    systemInstruction: buildAriaSystemInstruction(settings),
    tools: [{ functionDeclarations: ARIA_TOOL_DECLARATIONS }],
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: settings.voice || DEFAULT_VOICE_SETTINGS.voice,
        },
      },
    },
    thinkingConfig: {
      thinkingLevel: ThinkingLevel.MINIMAL,
    },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    realtimeInputConfig: {
      activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
      automaticActivityDetection: {
        disabled: false,
        startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
        prefixPaddingMs: 100,
        silenceDurationMs: 350,
      },
    },
  };
}
