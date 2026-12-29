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
    stretch.setParameters(sampleRate, 0, 0, 8);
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
   * Flushes any trailing audio held inside SoundTouch's overlap window at turn end.
   */
  flush(): Float32Array {
    if (!this.stretch) return new Float32Array(0);

    const padFrames = 4096;
    const silence = new Float32Array(padFrames * 2);
    this.stretch.inputBuffer.putSamples(silence, 0, padFrames);
    this.stretch.process();

    return this.drainOutput();
  }

  private drainOutput(): Float32Array {
    if (!this.stretch) return new Float32Array(0);
    const availableFrames = this.stretch.outputBuffer.frameCount;
    if (availableFrames <= 0) return new Float32Array(0);

    const stereoOut = new Float32Array(availableFrames * 2);
    this.stretch.outputBuffer.receiveSamples(stereoOut, availableFrames);

    const monoOut = new Float32Array(availableFrames);
    for (let i = 0; i < availableFrames; i++) {
      monoOut[i] = stereoOut[i * 2];
    }
    return monoOut;
  }
}
