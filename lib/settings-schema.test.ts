import { describe, expect, it } from "vitest";
import {
  CUSTOM_INSTRUCTIONS_MAX_LENGTH,
  normalizeVoiceSettings,
} from "@/lib/settings-schema";
import { DEFAULT_VOICE_SETTINGS } from "@/lib/types";

describe("normalizeVoiceSettings", () => {
  it("clamps speed between 0.7 and 1.3 and limits custom instructions", () => {
    const tooSlow = normalizeVoiceSettings({ speed: 0.2 });
    const tooFast = normalizeVoiceSettings({ speed: 2.5 });
    const longCustom = normalizeVoiceSettings({
      custom_instructions: "x".repeat(550),
    });

    expect(tooSlow.speed).toBe(0.7);
    expect(tooFast.speed).toBe(1.3);
    expect(longCustom.custom_instructions.length).toBe(
      CUSTOM_INSTRUCTIONS_MAX_LENGTH
    );
  });

  it("falls back safely on invalid enums or non-object inputs", () => {
    expect(normalizeVoiceSettings(null)).toEqual(DEFAULT_VOICE_SETTINGS);
    expect(
      normalizeVoiceSettings({
        tone: "Angry",
        voice: "UnknownVoice",
        language: "Spanish",
      })
    ).toEqual(DEFAULT_VOICE_SETTINGS);
  });
});
