import { base64Int16ToFloat32 } from "@/lib/voice/audio-utils";
import { StreamingTimeStretcher } from "@/lib/voice/time-stretch";

const GEMINI_OUTPUT_SAMPLE_RATE = 24000;

export class AudioPlaybackQueue {
  private context: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onDrainCallback?: () => void;

  private pendingSpeed = 1.0;
  private activeStretcher: StreamingTimeStretcher | null = null;
  private firstChunkCallbackPending: (() => void) | null = null;

  constructor(onDrain?: () => void, initialSpeed = 1.0) {
    this.onDrainCallback = onDrain;
    this.pendingSpeed = Math.min(1.3, Math.max(0.7, initialSpeed));
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext({
        sampleRate: GEMINI_OUTPUT_SAMPLE_RATE,
      });
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
    return this.context;
  }

  async prepare(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
  }

  /**
   * Updates the target speed for Aria's next reply turn without altering
   * audio that is currently streaming/playing mid-sentence.
   */
  setNextReplySpeed(speed: number): void {
    this.pendingSpeed = Math.min(1.3, Math.max(0.7, speed));
  }

  private scheduleSamples(samples: Float32Array): void {
    if (samples.length === 0) return;

    const ctx = this.ensureContext();
    const buffer = ctx.createBuffer(
      1,
      samples.length,
      GEMINI_OUTPUT_SAMPLE_RATE
    );
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextStartTime);
    const wasIdle = this.activeSources.size === 0;

    this.nextStartTime = startAt + buffer.duration;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.nextStartTime = 0;
        this.onDrainCallback?.();
      }
    };

    if (wasIdle && this.firstChunkCallbackPending) {
      const cb = this.firstChunkCallbackPending;
      this.firstChunkCallbackPending = null;
      cb();
    }

    source.start(startAt);
  }

  enqueueBase64Pcm(base64: string, onFirstChunkStart?: () => void): void {
    const rawSamples = base64Int16ToFloat32(base64);
    if (rawSamples.length === 0) return;

    if (onFirstChunkStart) {
      this.firstChunkCallbackPending = onFirstChunkStart;
    }

    // Latch pendingSpeed at the start of each Aria reply turn
    if (!this.activeStretcher) {
      this.activeStretcher = new StreamingTimeStretcher(
        this.pendingSpeed,
        GEMINI_OUTPUT_SAMPLE_RATE
      );
    }

    const stretched = this.activeStretcher.processChunk(rawSamples);
    this.scheduleSamples(stretched);
  }

  /**
   * Flushes any buffered time-stretch tail when a model turn finishes,
   * and resets the active stretcher so the next reply picks up pendingSpeed.
   */
  finishTurn(): void {
    if (this.activeStretcher) {
      const tail = this.activeStretcher.flush();
      this.activeStretcher = null;
      this.scheduleSamples(tail);
    }
    this.firstChunkCallbackPending = null;
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  /**
   * Immediately halts all playing and queued audio on user interruption (barge-in).
   */
  clear(): void {
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      source.disconnect();
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    this.activeStretcher = null;
    this.firstChunkCallbackPending = null;
  }

  dispose(): void {
    this.clear();
    if (this.context) {
      void this.context.close().catch(() => {});
      this.context = null;
    }
  }
}
