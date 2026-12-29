import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_VOICE_SETTINGS, TranscriptEntry } from "@/lib/types";
import { LiveVoiceController } from "@/lib/voice/live-session";

describe("LiveVoiceController.updateSettingsLive", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("debounces rapid slider drags so transcript matches final settled speed (1.10x, not intermediate 1.30x) even when tone also changes", () => {
    let latestTranscript: TranscriptEntry[] = [];
    const controller = new LiveVoiceController({
      onCallId: () => {},
      onStateChange: () => {},
      onTranscriptChange: (t) => {
        latestTranscript = t;
      },
      onHandoff: () => {},
      onOrdersMutated: () => {},
      onError: () => {},
    });

    const mockSetSpeed = vi.fn();
    const mockSendContextUpdate = vi.fn();
    const internal = controller as unknown as {
      callId: string;
      committedSettings: typeof DEFAULT_VOICE_SETTINGS;
      activeSettings: typeof DEFAULT_VOICE_SETTINGS;
      playback: { setNextReplySpeed: (s: number) => void };
      session: { sendContextUpdate: (p: unknown) => void };
    };
    internal.callId = "CALL-0010";
    internal.committedSettings = { ...DEFAULT_VOICE_SETTINGS };
    internal.activeSettings = { ...DEFAULT_VOICE_SETTINGS };
    internal.playback = { setNextReplySpeed: mockSetSpeed };
    internal.session = { sendContextUpdate: mockSendContextUpdate };

    // User drags slider quickly: 1.00 -> 1.25 -> 1.30 -> settles on 1.10 while changing tone
    controller.updateSettingsLive({ ...DEFAULT_VOICE_SETTINGS, speed: 1.25 });
    controller.updateSettingsLive({ ...DEFAULT_VOICE_SETTINGS, speed: 1.3 });
    controller.updateSettingsLive({
      ...DEFAULT_VOICE_SETTINGS,
      speed: 1.1,
      tone: "Empathetic",
    });

    // Playback speed updated immediately to final 1.10
    expect(mockSetSpeed).toHaveBeenLastCalledWith(1.1);
    // Nothing logged mid-drag
    expect(latestTranscript).toHaveLength(0);

    vi.advanceTimersByTime(260);

    expect(mockSendContextUpdate).toHaveBeenCalledTimes(1);
    expect(latestTranscript).toHaveLength(1);
    expect(latestTranscript[0].text).toContain("1.10x");
    expect(latestTranscript[0].text).not.toContain("1.30x");
    expect(latestTranscript[0].text).toContain("Empathetic");
  });
});
