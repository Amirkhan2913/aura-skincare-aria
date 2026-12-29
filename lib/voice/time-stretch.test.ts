import { describe, expect, it } from "vitest";
import { StreamingTimeStretcher } from "@/lib/voice/time-stretch";

function generateSineWave(frames: number, sampleRate = 24000): Float32Array {
  const buf = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    buf[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.5;
  }
  return buf;
}

describe("StreamingTimeStretcher", () => {
  it("passes audio untouched at 1.0x", () => {
    const stretcher = new StreamingTimeStretcher(1.0);
    const input = generateSineWave(4800);
    const out = stretcher.processChunk(input);
    expect(out.length).toBe(input.length);
    expect(stretcher.flush().length).toBe(0);
  });

  it("stretches duration longer at 0.7x and shorter at 1.3x", () => {
    const input = generateSineWave(24000); // 1 second

    const slow = new StreamingTimeStretcher(0.7);
    const slowMain = slow.processChunk(input);
    const slowTail = slow.flush();
    const slowTotal = slowMain.length + slowTail.length;

    const fast = new StreamingTimeStretcher(1.3);
    const fastMain = fast.processChunk(input);
    const fastTail = fast.flush();
    const fastTotal = fastMain.length + fastTail.length;

    expect(slowTotal).toBeGreaterThan(input.length * 1.25);
    expect(fastTotal).toBeLessThan(input.length * 0.95);
    expect(slowTotal).toBeGreaterThan(fastTotal * 1.5);
  });

  it("stays bounded and finite at 1.25x and 1.3x across streamed chunks", () => {
    for (const speed of [1.25, 1.3]) {
      const stretcher = new StreamingTimeStretcher(speed);
      const all: number[] = [];
      for (let c = 0; c < 15; c++) {
        const chunk = generateSineWave(1024);
        const out = stretcher.processChunk(chunk);
        for (let i = 0; i < out.length; i++) all.push(out[i]);
      }
      const tail = stretcher.flush();
      for (let i = 0; i < tail.length; i++) all.push(tail[i]);

      expect(all.length).toBeGreaterThan(5000);
      for (const s of all) {
        expect(Number.isFinite(s)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(0.98);
      }
    }
  });
});
