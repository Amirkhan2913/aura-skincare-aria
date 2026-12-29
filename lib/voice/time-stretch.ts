import { Stretch } from "soundtouchjs";

const SAMPLE_RATE = 24000;

/**
 * Wraps SoundTouchJS Stretch (WSOLA) to perform pitch-preserving time-stretching
 * on streaming 24 kHz mono Float32 PCM chunks.
 */
export class StreamingTimeStretcher {
  private readonly speed: number;
  private readonly stretch: Stretch | null;

  constructor(speed: number, sampleRate = SAMPLE_RATE) {
    const clamped = Math.min(1.3, Math.max(0.7, speed));
    this.speed = clamped;

    if (Math.abs(clamped - 1.0) < 0.01) {
      this.stretch = null;
      return;
    }

    const stretch = new Stretch(true);
    // Full correlation search + 12ms overlap avoids choppy joins at 1.25x-1.3x
    (stretch as unknown as { quickSeek: boolean }).quickSeek = false;
    stretch.setParameters(sampleRate, 0, 0, 12);
    stretch.tempo = clamped;
    this.stretch = stretch;
  }

  getSpeed(): number {
    return this.speed;
  }

  processChunk(monoSamples: Float32Array): Float32Array {
    if (!this.stretch || monoSamples.length === 0) {
      return monoSamples;
    }

    // SoundTouchJS operates on stereo-interleaved [L, R, L, R...] buffers
    const stereo = new Float32Array(monoSamples.length * 2);
    for (let i = 0; i < monoSamples.length; i++) {
      stereo[i * 2] = monoSamples[i];
      stereo[i * 2 + 1] = monoSamples[i];
    }

    this.stretch.inputBuffer.putSamples(stereo, 0, monoSamples.length);
    this.stretch.process();

    return this.drainOutput();
  }

  /**
   * Flushes any trailing audio held inside SoundTouch's overlap window at turn end,
   * trims appended zero silence, and applies a smooth micro fade-out.
   */
  flush(): Float32Array {
    if (!this.stretch) return new Float32Array(0);

    const padFrames = 4096;
    const silence = new Float32Array(padFrames * 2);
    this.stretch.inputBuffer.putSamples(silence, 0, padFrames);
    this.stretch.process();

    const drained = this.drainOutput();
    if (drained.length === 0) return drained;

    let lastNonSilent = drained.length - 1;
    while (lastNonSilent > 0 && Math.abs(drained[lastNonSilent]) < 1e-4) {
      lastNonSilent--;
    }

    const trimmed = drained.subarray(0, Math.min(drained.length, lastNonSilent + 64));
    const fadeLen = Math.min(64, trimmed.length);
    const out = new Float32Array(trimmed.length);
    out.set(trimmed);
    for (let i = 0; i < fadeLen; i++) {
      const idx = out.length - fadeLen + i;
      out[idx] *= 1 - (i + 1) / fadeLen;
    }
    return out;
  }

  private drainOutput(): Float32Array {
    if (!this.stretch) return new Float32Array(0);
    const availableFrames = this.stretch.outputBuffer.frameCount;
    if (availableFrames <= 0) return new Float32Array(0);

    const stereoOut = new Float32Array(availableFrames * 2);
    this.stretch.outputBuffer.receiveSamples(stereoOut, availableFrames);

    const monoOut = new Float32Array(availableFrames);
    for (let i = 0; i < availableFrames; i++) {
      const s = stereoOut[i * 2];
      monoOut[i] = Number.isFinite(s) ? Math.max(-0.98, Math.min(0.98, s)) : 0;
    }
    return monoOut;
  }
}
