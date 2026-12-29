/**
 * Tracks end-of-customer-speech -> first-Aria-audio latency accurately without:
 * 1) Overwriting real speech-end timestamps when late inputTranscription arrives (~0.03s bug)
 * 2) Carrying stale timestamps across turns or speaker output (~5.36s bug)
 */
export class TurnLatencyTracker {
  private userSpeaking = false;
  private lastVoiceAtMs: number | null = null;
  private speechEndedAtMs: number | null = null;
  private awaitingResponse = false;

  onMicFrame(
    rms: number,
    nowMs: number,
    threshold: number,
    hangoverMs: number,
    isAriaSpeaking: boolean
  ): { userJustEndedSpeech: boolean } {
    if (isAriaSpeaking) {
      return { userJustEndedSpeech: false };
    }

    if (rms > threshold) {
      this.userSpeaking = true;
      this.lastVoiceAtMs = nowMs;
      return { userJustEndedSpeech: false };
    }

    if (
      this.userSpeaking &&
      this.lastVoiceAtMs !== null &&
      nowMs - this.lastVoiceAtMs > hangoverMs
    ) {
      this.userSpeaking = false;
      this.speechEndedAtMs = this.lastVoiceAtMs;
      this.awaitingResponse = true;
      return { userJustEndedSpeech: true };
    }

    return { userJustEndedSpeech: false };
  }

  /**
   * Used only as a fallback if quiet speech triggered Gemini's STT without
   * crossing the local RMS threshold. Never overwrites a real speech-end timestamp.
   */
  onInputTranscription(nowMs: number): void {
    if (
      !this.userSpeaking &&
      this.speechEndedAtMs === null &&
      !this.awaitingResponse
    ) {
      this.speechEndedAtMs = nowMs;
      this.awaitingResponse = true;
    }
  }

  consumeLatencyMs(firstAudioAtMs: number): number | undefined {
    if (!this.awaitingResponse || this.speechEndedAtMs === null) {
      return undefined;
    }
    const elapsed = Math.max(0, Math.round(firstAudioAtMs - this.speechEndedAtMs));
    this.awaitingResponse = false;
    this.speechEndedAtMs = null;
    this.userSpeaking = false;
    return elapsed;
  }

  resetTurn(): void {
    this.userSpeaking = false;
    this.lastVoiceAtMs = null;
    this.speechEndedAtMs = null;
    this.awaitingResponse = false;
  }
}
