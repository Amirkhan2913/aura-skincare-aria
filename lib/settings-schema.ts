import { z } from "zod";
import { FEMALE_VOICES } from "@/lib/live-config";
import { DEFAULT_VOICE_SETTINGS, VoiceSettings } from "@/lib/types";

export const CUSTOM_INSTRUCTIONS_MAX_LENGTH = 400;

const voiceIds = FEMALE_VOICES.map((v) => v.id);

export const VoiceSettingsSchema = z.object({
  speed: z.number().min(0.7).max(1.3).default(DEFAULT_VOICE_SETTINGS.speed),
  tone: z
    .enum(["Friendly", "Formal", "Empathetic"])
    .default(DEFAULT_VOICE_SETTINGS.tone),
  voice: z
    .string()
    .refine((v) => voiceIds.includes(v as (typeof voiceIds)[number]), {
      message: "Unsupported voice selection",
    })
    .default(DEFAULT_VOICE_SETTINGS.voice),
  language: z
    .enum(["Auto", "English", "Hindi", "Hinglish"])
    .default(DEFAULT_VOICE_SETTINGS.language),
  reply_length: z
    .enum(["Short", "Detailed"])
    .default(DEFAULT_VOICE_SETTINGS.reply_length),
  custom_instructions: z
    .string()
    .max(CUSTOM_INSTRUCTIONS_MAX_LENGTH)
    .default(DEFAULT_VOICE_SETTINGS.custom_instructions),
});

export function normalizeVoiceSettings(raw: unknown): VoiceSettings {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merged = {
    ...DEFAULT_VOICE_SETTINGS,
    ...input,
    speed:
      typeof input.speed === "number" && Number.isFinite(input.speed)
        ? Math.min(1.3, Math.max(0.7, Math.round(input.speed * 100) / 100))
        : DEFAULT_VOICE_SETTINGS.speed,
    custom_instructions:
      typeof input.custom_instructions === "string"
        ? input.custom_instructions.slice(0, CUSTOM_INSTRUCTIONS_MAX_LENGTH)
        : DEFAULT_VOICE_SETTINGS.custom_instructions,
  };

  const parsed = VoiceSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_VOICE_SETTINGS;
}
