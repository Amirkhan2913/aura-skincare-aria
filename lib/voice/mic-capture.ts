import {
  computeRms,
  downsampleFloat32,
  float32ToInt16Base64,
} from "@/lib/voice/audio-utils";

const TARGET_SAMPLE_RATE = 16000;

const WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = [];
    this.targetFrames = 640;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this.buffer.push(channel[i]);
    }
    if (this.buffer.length >= this.targetFrames) {
      const chunk = new Float32Array(this.buffer.splice(0, this.targetFrames));
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
`;

export interface MicChunk {
  pcmBase64: string;
  rms: number;
}

export class MicCapture {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserSilentGain: GainNode | null = null;
  private workletUrl: string | null = null;

  getAnalyserNode(): AnalyserNode | null {
    return this.analyserNode;
  }

  async start(onChunk: (chunk: MicChunk) => void): Promise<void> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error(
        "Microphone capture is unavailable in this browser. Use Chrome over HTTPS or localhost."
      );
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        throw new Error(
          "Microphone access was blocked. Allow microphone permission in Chrome and click Start Call again."
        );
      }
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        throw new Error(
          "No microphone was found. Connect a microphone and try again."
        );
      }
      throw new Error(
        `Could not access microphone: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    }

    const context = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    this.context = context;
    if (context.state === "suspended") {
      await context.resume();
    }

    const blob = new Blob([WORKLET_CODE], { type: "application/javascript" });
    this.workletUrl = URL.createObjectURL(blob);
    await context.audioWorklet.addModule(this.workletUrl);

    this.sourceNode = context.createMediaStreamSource(this.stream);
    this.workletNode = new AudioWorkletNode(context, "pcm-capture-processor");

    this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
      const raw = event.data;
      const resampled = downsampleFloat32(
        raw,
        context.sampleRate,
        TARGET_SAMPLE_RATE
      );
      const rms = computeRms(resampled);
      const pcmBase64 = float32ToInt16Base64(resampled);
      onChunk({ pcmBase64, rms });
    };

    // Route through a silent gain node so Chrome keeps the worklet active without echoing mic to speakers
    const silentGain = context.createGain();
    silentGain.gain.value = 0;
    this.sourceNode.connect(this.workletNode);
    this.workletNode.connect(silentGain);
    silentGain.connect(context.destination);

    // Parallel side-tap AnalyserNode so mic capture -> worklet timing is untouched
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    const analyserGain = context.createGain();
    analyserGain.gain.value = 0;
    this.sourceNode.connect(analyser);
    analyser.connect(analyserGain);
    analyserGain.connect(context.destination);
    this.analyserNode = analyser;
    this.analyserSilentGain = analyserGain;
  }

  stop(): void {
    this.analyserNode?.disconnect();
    this.analyserNode = null;

    this.analyserSilentGain?.disconnect();
    this.analyserSilentGain = null;

    this.workletNode?.disconnect();
    this.workletNode = null;

    this.sourceNode?.disconnect();
    this.sourceNode = null;

    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.context) {
      void this.context.close().catch(() => {});
      this.context = null;
    }
  }
}
