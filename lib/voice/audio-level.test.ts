import { describe, expect, it } from "vitest";
import {
  computeFiveBarLevels,
  computeTimeDomainLevel,
} from "@/lib/voice/audio-level";

describe("audio-level AnalyserNode helpers", () => {
  it("returns 0 for silence (128 centered bytes) and bounded positive levels for speech", () => {
    const silence = new Uint8Array(64).fill(128);
    expect(computeTimeDomainLevel(silence)).toBe(0);
    expect(computeTimeDomainLevel([])).toBe(0);

    const speech = new Uint8Array(64);
    for (let i = 0; i < speech.length; i++) {
      speech[i] = i % 2 === 0 ? 180 : 76;
    }
    const level = computeTimeDomainLevel(speech);
    expect(level).toBeGreaterThan(0.5);
    expect(level).toBeLessThanOrEqual(1);
  });

  it("produces 5 bounded scale levels between 0.18 and 1.0", () => {
    const emptyFreq = new Uint8Array(32).fill(0);
    const idleBars = computeFiveBarLevels(emptyFreq, 0);
    expect(idleBars).toEqual([0.18, 0.18, 0.18, 0.18, 0.18]);

    const activeFreq = new Uint8Array(32).fill(210);
    const activeBars = computeFiveBarLevels(activeFreq, 0.85);
    expect(activeBars).toHaveLength(5);
    for (const v of activeBars) {
      expect(v).toBeGreaterThan(0.4);
      expect(v).toBeLessThanOrEqual(1);
    }
    // Center bar carries higher weight than outer bars for natural speech shape
    expect(activeBars[2]).toBeGreaterThan(activeBars[0]);
  });
});
