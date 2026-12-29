import { base64Int16ToFloat32 } from "@/lib/voice/audio-utils";

const GEMINI_OUTPUT_SAMPLE_RATE = 24000;

export class AudioPlaybackQueue {
  private context: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onDrainCallback?: () => void;

  constructor(onDrain?: () => void) {
    this.onDrainCallback = onDrain;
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

  enqueueBase64Pcm(base64: string, onFirstChunkStart?: () => void): void {
    const ctx = this.ensureContext();
    const samples = base64Int16ToFloat32(base64);
    if (samples.length === 0) return;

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

    if (wasIdle) {
      onFirstChunkStart?.();
    }

    source.start(startAt);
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
  }

  dispose(): void {
    this.clear();
    if (this.context) {
      void this.context.close().catch(() => {});
      this.context = null;
    }
  }
}
