import { base64Int16ToFloat32 } from "@/lib/voice/audio-utils";
import { StreamingTimeStretcher } from "@/lib/voice/time-stretch";

const GEMINI_OUTPUT_SAMPLE_RATE = 24000;

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function applyEdgeFadeIn(samples: Float32Array, fadeSamples = 64): void {
  const len = Math.min(fadeSamples, samples.length);
  for (let i = 0; i < len; i++) {
    samples[i] *= (i + 1) / len;
  }
}

export class AudioPlaybackQueue {
  private context: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserSink: GainNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private onDrainCallback?: () => void;

  private pendingSpeed = 1.0;
  private activeStretcher: StreamingTimeStretcher | null = null;
  private firstChunkCallbackPending: (() => void) | null = null;

  // Holds a small initial cushion on fast playback (>1.05x) so playback doesn't
  // outrun incoming WebSocket audio chunks and crackle mid-sentence.
  private prebufferChunks: Float32Array[] = [];
  private prebufferSamples = 0;
  private prebufferReleased = false;

  constructor(onDrain?: () => void, initialSpeed = 1.0) {
    this.onDrainCallback = onDrain;
    this.pendingSpeed = Math.min(1.3, Math.max(0.7, initialSpeed));
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      const ctx = new AudioContext({
        sampleRate: GEMINI_OUTPUT_SAMPLE_RATE,
      });
      this.context = ctx;

      // Parallel silent side-tap so source -> destination scheduling/timing is completely unchanged
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      const sink = ctx.createGain();
      sink.gain.value = 0;
      analyser.connect(sink);
      sink.connect(ctx.destination);
      this.analyserNode = analyser;
      this.analyserSink = sink;
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
    return this.context;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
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

  private requiredPrebufferSamples(): number {
    const speed = this.activeStretcher?.getSpeed() ?? this.pendingSpeed;
    // Keep a 160ms cushion only when sped up (>1.05x) to prevent WSOLA underruns;
    // at <=1.05x stream immediately with zero prebuffer delay.
    return speed > 1.05 ? 3840 : 0;
  }

  private scheduleSamples(rawSamples: Float32Array): void {
    if (rawSamples.length === 0) return;

    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const isFreshStart =
      this.activeSources.size === 0 || this.nextStartTime <= now + 0.002;

    const samples = new Float32Array(rawSamples.length);
    samples.set(rawSamples);
    if (isFreshStart) {
      applyEdgeFadeIn(samples, 64);
    }

    const buffer = ctx.createBuffer(
      1,
      samples.length,
      GEMINI_OUTPUT_SAMPLE_RATE
    );
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    if (this.analyserNode) {
      source.connect(this.analyserNode);
    }

    const speed = this.activeStretcher?.getSpeed() ?? this.pendingSpeed;
    const leadSec = speed > 1.05 ? 0.08 : 0.015;
    const startAt = isFreshStart ? now + leadSec : this.nextStartTime;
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
      this.prebufferChunks = [];
      this.prebufferSamples = 0;
      this.prebufferReleased = false;
    }

    const stretched = this.activeStretcher.processChunk(rawSamples);
    if (stretched.length === 0) return;

    if (!this.prebufferReleased) {
      this.prebufferChunks.push(stretched);
      this.prebufferSamples += stretched.length;

      if (this.prebufferSamples < this.requiredPrebufferSamples()) {
        return;
      }

      this.prebufferReleased = true;
      const merged = concatFloat32(this.prebufferChunks);
      this.prebufferChunks = [];
      this.prebufferSamples = 0;
      this.scheduleSamples(merged);
      return;
    }

    this.scheduleSamples(stretched);
  }

  /**
   * Flushes any buffered prebuffer + time-stretch tail when a model turn finishes,
   * and resets the active stretcher so the next reply picks up pendingSpeed.
   */
  finishTurn(): void {
    const tail = this.activeStretcher?.flush() ?? new Float32Array(0);

    if (this.prebufferChunks.length > 0) {
      const chunks =
        tail.length > 0
          ? [...this.prebufferChunks, tail]
          : this.prebufferChunks;
      this.prebufferChunks = [];
      this.prebufferSamples = 0;
      this.prebufferReleased = true;
      this.scheduleSamples(concatFloat32(chunks));
    } else if (tail.length > 0) {
      this.scheduleSamples(tail);
    }

    this.activeStretcher = null;
    this.prebufferReleased = false;
    this.firstChunkCallbackPending = null;
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0 || this.prebufferSamples > 0;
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
    this.prebufferChunks = [];
    this.prebufferSamples = 0;
    this.prebufferReleased = false;
    this.firstChunkCallbackPending = null;
  }

  dispose(): void {
    this.clear();
    this.analyserNode?.disconnect();
    this.analyserNode = null;
    this.analyserSink?.disconnect();
    this.analyserSink = null;
    if (this.context) {
      void this.context.close().catch(() => {});
      this.context = null;
    }
  }
}
