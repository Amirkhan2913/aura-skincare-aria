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

  it("debounces rapid slider drags so toast matches final settled speed (1.10x, not 1.30x) and keeps transcript clean", () => {
    let latestTranscript: TranscriptEntry[] = [];
    const toasts: string[] = [];
    const controller = new LiveVoiceController({
      onCallId: () => {},
      onStateChange: () => {},
      onTranscriptChange: (t) => {
        latestTranscript = t;
      },
      onHandoff: () => {},
      onOrdersMutated: () => {},
      onSettingsToast: (msg) => toasts.push(msg),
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

    expect(mockSetSpeed).toHaveBeenLastCalledWith(1.1);
    expect(toasts).toHaveLength(0);

    vi.advanceTimersByTime(260);

    expect(mockSendContextUpdate).toHaveBeenCalledTimes(1);
    // Toast shows settled settings; transcript remains free of settings-updated noise
    expect(latestTranscript).toHaveLength(0);
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toContain("1.10x");
    expect(toasts[0]).not.toContain("1.30x");
    expect(toasts[0]).toContain("Empathetic");
  });
});
