import { describe, expect, it } from "vitest";
import { TurnLatencyTracker } from "@/lib/voice/latency-tracker";

describe("TurnLatencyTracker", () => {
  it("does not overwrite speech-end timestamp when late inputTranscription arrives", () => {
    const tracker = new TurnLatencyTracker();

    // User speaks from 1000ms to 1500ms
    tracker.onMicFrame(0.05, 1000, 0.014, 260, false);
    tracker.onMicFrame(0.05, 1500, 0.014, 260, false);
    // Silence past 260ms hangover at 1800ms -> speech ended at 1500ms
    const ended = tracker.onMicFrame(0.002, 1800, 0.014, 260, false);
    expect(ended.userJustEndedSpeech).toBe(true);

    // Late Gemini inputTranscription arrives at 2350ms right before audio at 2380ms
    tracker.onInputTranscription(2350);

    // Real latency is 2380 - 1500 = 880ms (NOT 2380 - 2350 = 30ms)
    expect(tracker.consumeLatencyMs(2380)).toBe(880);
  });

  it("ignores speaker playback noise and resets cleanly between turns", () => {
    const tracker = new TurnLatencyTracker();

    // Mic hears Aria's own speaker output -> ignored
    tracker.onMicFrame(0.08, 1000, 0.014, 260, true);
    tracker.onMicFrame(0.001, 1400, 0.014, 260, true);
    expect(tracker.consumeLatencyMs(6000)).toBeUndefined();

    // Real turn, then reset before another reply
    tracker.onMicFrame(0.05, 7000, 0.014, 260, false);
    tracker.onMicFrame(0.001, 7300, 0.014, 260, false);
    tracker.resetTurn();
    expect(tracker.consumeLatencyMs(12000)).toBeUndefined();
  });
});
