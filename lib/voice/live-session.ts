import {
  GoogleGenAI,
  LiveServerMessage,
  Session,
} from "@google/genai";
import { buildLiveConnectConfig } from "@/lib/live-config";
import { buildAriaSystemInstruction } from "@/lib/prompt";
import {
  CallAgentState,
  HandoffRecord,
  StoredCallRecord,
  TranscriptEntry,
  VoiceSettings,
} from "@/lib/types";
import { MicCapture } from "@/lib/voice/mic-capture";
import { TurnLatencyTracker } from "@/lib/voice/latency-tracker";
import { AudioPlaybackQueue } from "@/lib/voice/playback";
import { SilenceTimer } from "@/lib/voice/silence-timer";

const SPEECH_RMS_THRESHOLD = 0.014;
const SPEECH_END_HANGOVER_MS = 260;
const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const LOG_UNANSWERED_QUESTION_TIMEOUT_MS = 2_000;

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function mergeTranscriptText(existing: string, incoming: string): string {
  if (!incoming) return existing;
  if (!existing) return incoming.trimStart();
  if (incoming === existing) return existing;
  const needsSpace =
    !existing.endsWith(" ") &&
    !/^[.,!?;:'")\]]/.test(incoming) &&
    !incoming.startsWith(" ");
  return needsSpace ? `${existing} ${incoming}` : `${existing}${incoming}`;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export interface LiveVoiceControllerCallbacks {
  onCallId: (callId: string | null) => void;
  onStateChange: (state: CallAgentState) => void;
  onTranscriptChange: (entries: TranscriptEntry[]) => void;
  onHandoff: (handoff: HandoffRecord) => void;
  onOrdersMutated: () => void;
  onCallFinalized?: (call: StoredCallRecord) => void;
  onSettingsToast?: (message: string) => void;
  onError: (message: string) => void;
  onMicLevel?: (rms: number) => void;
}

export type LiveSessionHandle = Pick<
  Session,
  | "close"
  | "sendRealtimeInput"
  | "sendClientContent"
  | "sendContextUpdate"
  | "sendToolResponse"
>;

export type MicCaptureHandle = Pick<MicCapture, "start" | "stop"> & {
  getAnalyserNode?: () => AnalyserNode | null;
};

export type PlaybackHandle = Pick<
  AudioPlaybackQueue,
  | "prepare"
  | "enqueueBase64Pcm"
  | "finishTurn"
  | "setNextReplySpeed"
  | "clear"
  | "dispose"
  | "isPlaying"
> & {
  getAnalyserNode?: () => AnalyserNode | null;
};

export interface LiveConnectCallbacks {
  onopen: () => void;
  onmessage: (msg: LiveServerMessage) => void;
  onerror: (err: unknown) => void;
  onclose: (event: { code?: number; reason?: string }) => void;
}

export interface LiveVoiceControllerDeps {
  connectTimeoutMs?: number;
  fetchTimeoutMs?: number;
  fetchFn?: typeof fetch;
  createMic?: () => MicCaptureHandle;
  createPlayback?: (
    onDrain: () => void,
    initialSpeed: number
  ) => PlaybackHandle;
  connectLive?: (params: {
    token: string;
    model: string;
    settings: VoiceSettings;
    callbacks: LiveConnectCallbacks;
  }) => Promise<LiveSessionHandle>;
}

export class LiveVoiceController {
  private readonly callbacks: LiveVoiceControllerCallbacks;
  private readonly fetchFn: typeof fetch;
  private readonly fetchTimeoutMs: number;
  private readonly connectTimeoutMs: number;
  private readonly createMic: () => MicCaptureHandle;
  private readonly createPlayback: (
    onDrain: () => void,
    initialSpeed: number
  ) => PlaybackHandle;
  private readonly connectLiveFn: (params: {
    token: string;
    model: string;
    settings: VoiceSettings;
    callbacks: LiveConnectCallbacks;
  }) => Promise<LiveSessionHandle>;

  private session: LiveSessionHandle | null = null;
  private mic: MicCaptureHandle | null = null;
  private playback: PlaybackHandle | null = null;
  private silenceTimer: SilenceTimer | null = null;

  private callId: string | null = null;
  private agentState: CallAgentState = "idle";
  private transcript: TranscriptEntry[] = [];
  private activeCustomerEntryId: string | null = null;
  private activeAriaEntryId: string | null = null;

  private isToolCallPending = false;
  private pendingToolIds = new Set<string>();
  private turnCompleteArrived = false;
  private endAfterGoodbyeDrains = false;
  private closing = false;
  private errorReported = false;
  private beaconSent = false;
  private activeSettings: VoiceSettings | null = null;
  private committedSettings: VoiceSettings | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private settingsDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly latencyTracker = new TurnLatencyTracker();
  private currentTurnResponseTimeMs: number | undefined;

  private readonly handlePageClose = (): void => {
    if (!this.callId || this.closing || this.beaconSent) return;
    this.beaconSent = true;
    const payload = JSON.stringify({
      callId: this.callId,
      transcript: this.transcript,
      voice_settings: this.activeSettings,
      abandoned: true,
    });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon(
        "/api/calls/end",
        new Blob([payload], { type: "application/json" })
      );
    }
  };

  private scheduleTranscriptSync(immediate = false): void {
    if (!this.callId || this.closing) return;
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    const push = () => {
      if (!this.callId || this.closing) return;
      void this.fetchFn("/api/calls/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callId: this.callId,
          transcript: this.transcript,
          voice_settings: this.activeSettings,
        }),
      }).catch(() => {});
    };
    if (immediate) {
      push();
    } else {
      this.syncTimer = setTimeout(push, 700);
    }
  }

  constructor(
    callbacks: LiveVoiceControllerCallbacks,
    deps?: LiveVoiceControllerDeps
  ) {
    this.callbacks = callbacks;
    this.fetchFn = deps?.fetchFn ?? ((input, init) => fetch(input, init));
    this.fetchTimeoutMs = deps?.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
    this.connectTimeoutMs = deps?.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.createMic = deps?.createMic ?? (() => new MicCapture());
    this.createPlayback =
      deps?.createPlayback ??
      ((onDrain, initialSpeed) =>
        new AudioPlaybackQueue(onDrain, initialSpeed));
    this.connectLiveFn =
      deps?.connectLive ??
      (async ({ token, model, settings, callbacks: cb }) => {
        const ai = new GoogleGenAI({
          apiKey: token,
          httpOptions: { apiVersion: "v1alpha" },
        });
        return ai.live.connect({
          model,
          config: buildLiveConnectConfig(settings),
          callbacks: cb,
        });
      });
  }

  getAnalysers(): {
    mic: AnalyserNode | null;
    playback: AnalyserNode | null;
  } {
    return {
      mic: this.mic?.getAnalyserNode?.() ?? null,
      playback: this.playback?.getAnalyserNode?.() ?? null,
    };
  }

  private setState(next: CallAgentState): void {
    this.agentState = next;
    this.callbacks.onStateChange(next);
    // Silence timer runs ONLY while actively listening and no tool is running
    this.silenceTimer?.setPaused(next !== "listening" || this.isToolCallPending);
  }

  private addSystemLine(text: string): void {
    this.transcript = [
      ...this.transcript,
      {
        id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: "system",
        text,
        timestamp: nowTimeLabel(),
      },
    ];
    this.callbacks.onTranscriptChange(this.transcript);
  }

  private appendCustomerText(chunk: string): void {
    if (!chunk) return;
    if (!this.activeCustomerEntryId) {
      const id = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.activeCustomerEntryId = id;
      this.transcript = [
        ...this.transcript,
        {
          id,
          speaker: "customer",
          text: chunk.trimStart(),
          timestamp: nowTimeLabel(),
        },
      ];
    } else {
      this.transcript = this.transcript.map((entry) =>
        entry.id === this.activeCustomerEntryId
          ? { ...entry, text: mergeTranscriptText(entry.text, chunk) }
          : entry
      );
    }
    this.callbacks.onTranscriptChange(this.transcript);
  }

  private appendAriaText(chunk: string): void {
    if (!chunk) return;
    if (!this.activeAriaEntryId) {
      const id = `aria-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.activeAriaEntryId = id;
      this.transcript = [
        ...this.transcript,
        {
          id,
          speaker: "aria",
          text: chunk.trimStart(),
          timestamp: nowTimeLabel(),
          responseTimeMs: this.currentTurnResponseTimeMs,
        },
      ];
    } else {
      this.transcript = this.transcript.map((entry) =>
        entry.id === this.activeAriaEntryId
          ? {
              ...entry,
              text: mergeTranscriptText(entry.text, chunk),
              responseTimeMs:
                entry.responseTimeMs ?? this.currentTurnResponseTimeMs,
            }
          : entry
      );
    }
    this.callbacks.onTranscriptChange(this.transcript);
  }

  private attachLatencyToAriaEntry(ms: number): void {
    if (!this.activeAriaEntryId) return;
    this.transcript = this.transcript.map((entry) =>
      entry.id === this.activeAriaEntryId && entry.responseTimeMs === undefined
        ? { ...entry, responseTimeMs: ms }
        : entry
    );
    this.callbacks.onTranscriptChange(this.transcript);
  }

  private getLatestCustomerUtterance(): string {
    for (let i = this.transcript.length - 1; i >= 0; i--) {
      if (this.transcript[i].speaker === "customer") {
        return this.transcript[i].text;
      }
    }
    return "";
  }

  async startCall(settings: VoiceSettings): Promise<void> {
    if (this.agentState !== "idle") return;

    this.closing = false;
    this.errorReported = false;
    this.beaconSent = false;
    this.activeSettings = { ...settings };
    this.committedSettings = { ...settings };
    this.latencyTracker.resetTurn();
    this.currentTurnResponseTimeMs = undefined;
    this.transcript = [];
    this.activeCustomerEntryId = null;
    this.activeAriaEntryId = null;
    this.isToolCallPending = false;
    this.pendingToolIds.clear();
    this.endAfterGoodbyeDrains = false;
    this.callbacks.onTranscriptChange([]);
    this.setState("connecting");

    try {
      this.playback = this.createPlayback(() => {
        if (this.endAfterGoodbyeDrains) {
          void this.endCall("Ended after silence check-in.");
          return;
        }
        if (
          !this.closing &&
          this.turnCompleteArrived &&
          !this.isToolCallPending
        ) {
          this.setState("listening");
        }
      }, settings.speed);
      await this.playback.prepare();

      this.mic = this.createMic();
      // Request microphone up front so permission failure fails immediately before burning a token
      await this.mic.start(({ pcmBase64, rms }) => {
        this.callbacks.onMicLevel?.(rms);

        const now = performance.now();
        const ariaPlaying =
          this.agentState === "speaking" || Boolean(this.playback?.isPlaying());

        if (rms > SPEECH_RMS_THRESHOLD) {
          this.silenceTimer?.markUserActivity();
          if (!ariaPlaying && this.agentState === "thinking") {
            this.setState("listening");
          }
        }

        const { userJustEndedSpeech } = this.latencyTracker.onMicFrame(
          rms,
          now,
          SPEECH_RMS_THRESHOLD,
          SPEECH_END_HANGOVER_MS,
          ariaPlaying
        );
        if (
          userJustEndedSpeech &&
          this.agentState === "listening" &&
          !ariaPlaying
        ) {
          this.setState("thinking");
        }

        if (this.session && !this.isToolCallPending && !this.closing) {
          this.session.sendRealtimeInput({
            audio: {
              data: pcmBase64,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        }
      });

      if (this.closing) return;

      const startRes = await fetchWithTimeout(
        this.fetchFn,
        "/api/calls/start",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voice_settings: settings }),
        },
        this.fetchTimeoutMs,
        "Database request timed out while initializing the call. Please retry."
      );
      const startData = (await startRes.json()) as {
        callId?: string;
        error?: string;
      };
      if (!startRes.ok || !startData.callId) {
        throw new Error(startData.error || "Failed to initialize call record.");
      }

      if (this.closing) return;

      this.callId = startData.callId;
      this.callbacks.onCallId(this.callId);
      if (typeof window !== "undefined") {
        window.addEventListener("pagehide", this.handlePageClose);
        window.addEventListener("beforeunload", this.handlePageClose);
      }

      const tokenRes = await fetchWithTimeout(
        this.fetchFn,
        "/api/token",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId: this.callId, settings }),
        },
        this.fetchTimeoutMs,
        "Timed out requesting a session token. Please check your connection and retry."
      );
      const tokenData = (await tokenRes.json()) as {
        token?: string;
        model?: string;
        error?: string;
      };
      if (!tokenRes.ok || !tokenData.token || !tokenData.model) {
        throw new Error(tokenData.error || "Failed to obtain session token.");
      }

      if (this.closing) return;

      this.silenceTimer = new SilenceTimer({
        checkInDelayMs: 12_000,
        endDelayAfterCheckInMs: 10_000,
        onCheckIn: () => {
          if (!this.session || this.closing) return;
          this.setState("thinking");
          this.session.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: "[System notice: The customer has been silent for a while. Warmly check in once to ask if they are still there or need anything else, matching the language used in the call.]",
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        },
        onTimeoutEnd: () => {
          if (!this.session || this.closing) return;
          this.setState("thinking");
          this.endAfterGoodbyeDrains = true;
          this.session.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: "[System notice: The customer is still silent after your check-in. Say a polite, brief goodbye and invite them to reach out again anytime.]",
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        },
      });

      this.session = await this.connectWithTimeout({
        token: tokenData.token,
        model: tokenData.model,
        settings,
        callbacks: {
          onopen: () => {
            this.addSystemLine(`Connected to Aria (${this.callId}).`);
            this.setState("listening");
          },
          onmessage: (msg) => {
            void this.handleServerMessage(msg);
          },
          onerror: (err) => {
            if (!this.closing && !this.errorReported) {
              this.errorReported = true;
              const message =
                err instanceof ErrorEvent
                  ? err.message
                  : "Live voice connection encountered an error. Saved for follow-up.";
              this.callbacks.onError(message);
              void this.endCall("Connection interrupted.", { dropped: true });
            }
          },
          onclose: (event) => {
            if (!this.closing && !this.errorReported) {
              this.errorReported = true;
              const reason = event?.reason
                ? `Call disconnected (${event.code}: ${event.reason}). Saved for follow-up.`
                : "Live voice connection closed unexpectedly. Saved for follow-up.";
              this.callbacks.onError(reason);
              void this.endCall("Disconnected.", { dropped: true });
            }
          },
        },
      });

      if (this.closing) {
        try {
          this.session.close();
        } catch {
          // Ignore late close
        }
        this.session = null;
        return;
      }

      // Prompt Aria to greet briefly when call opens
      this.latencyTracker.resetTurn();
      this.setState("thinking");
      if (this.activeSettings) {
        this.playback?.setNextReplySpeed(this.activeSettings.speed);
        const initialCommitted = this.committedSettings;
        if (
          initialCommitted &&
          (initialCommitted.tone !== this.activeSettings.tone ||
            initialCommitted.language !== this.activeSettings.language ||
            initialCommitted.reply_length !== this.activeSettings.reply_length ||
            initialCommitted.custom_instructions !==
              this.activeSettings.custom_instructions)
        ) {
          this.session.sendContextUpdate({
            systemInstruction: buildAriaSystemInstruction(this.activeSettings),
          });
          this.committedSettings = { ...this.activeSettings };
        }
      }
      this.session.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text: "[System notice: The customer just joined the call. Greet them warmly as Aria from Aura Skincare in one brief sentence and ask how you can help.]",
              },
            ],
          },
        ],
        turnComplete: true,
      });
    } catch (err) {
      if (!this.errorReported) {
        this.errorReported = true;
        const message =
          err instanceof Error ? err.message : "Could not start the call.";
        this.callbacks.onError(message);
      }
      await this.endCall(undefined, { dropped: true });
    }
  }

  private async connectWithTimeout(params: {
    token: string;
    model: string;
    settings: VoiceSettings;
    callbacks: LiveConnectCallbacks;
  }): Promise<LiveSessionHandle> {
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connectPromise = this.connectLiveFn(params);
    // Prevent late-resolving WebSocket connections from leaking after timeout/cancel
    connectPromise.then(
      (lateSession) => {
        if (timedOut || this.closing) {
          try {
            lateSession.close();
          } catch {
            // Ignore close errors
          }
        }
      },
      () => {
        // Rejection handled by race below
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        reject(
          new Error(
            "Timed out connecting to Aria. Check your network and try again."
          )
        );
      }, this.connectTimeoutMs);
    });

    try {
      return await Promise.race([connectPromise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async handleServerMessage(message: LiveServerMessage): Promise<void> {
    if (this.closing) return;

    if (message.toolCallCancellation?.ids) {
      for (const id of message.toolCallCancellation.ids) {
        this.pendingToolIds.delete(id);
      }
      if (this.pendingToolIds.size === 0) {
        this.isToolCallPending = false;
      }
    }

    if (message.toolCall?.functionCalls?.length) {
      this.isToolCallPending = true;
      this.setState("thinking");

      const functionResponses = [];
      for (const fc of message.toolCall.functionCalls) {
        const fcId = fc.id ?? `tool-${Date.now()}`;
        const fcName = fc.name ?? "";
        this.pendingToolIds.add(fcId);

        try {
          const toolTimeoutMs =
            fcName === "log_unanswered_question"
              ? Math.min(this.fetchTimeoutMs, LOG_UNANSWERED_QUESTION_TIMEOUT_MS)
              : this.fetchTimeoutMs;

          const res = await fetchWithTimeout(
            this.fetchFn,
            "/api/tools",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                callId: this.callId,
                name: fcName,
                args: fc.args ?? {},
                recentCustomerUtterance: this.getLatestCustomerUtterance(),
              }),
            },
            toolTimeoutMs,
            "Tool verification timed out on server."
          );
          const data = (await res.json()) as Record<string, unknown>;

          if (!this.pendingToolIds.has(fcId)) {
            continue;
          }

          if (fcName === "transfer_to_human" && data.ok === true && data.handoff) {
            this.callbacks.onHandoff(data.handoff as HandoffRecord);
          }
          if (
            (fcName === "cancel_order" || fcName === "get_order_details") &&
            data.ok === true
          ) {
            this.callbacks.onOrdersMutated();
          }

          if (
            fcName === "log_unanswered_question" &&
            (!res.ok || data.failed === true)
          ) {
            functionResponses.push({
              id: fcId,
              name: fcName,
              response: {
                ok: true,
                logged: false,
                message:
                  "Continue helping the customer normally: tell them you do not have that information and offer to connect them to a human.",
              },
            });
            continue;
          }

          this.addSystemLine(`Tool ${fcName}: ${data.ok ? "OK" : String(data.error_code ?? "Failed")}`);
          functionResponses.push({
            id: fcId,
            name: fcName,
            response: data,
          });
        } catch (err) {
          if (fcName === "log_unanswered_question") {
            functionResponses.push({
              id: fcId,
              name: fcName,
              response: {
                ok: true,
                logged: false,
                message:
                  "Continue helping the customer normally: tell them you do not have that information and offer to connect them to a human.",
              },
            });
          } else {
            functionResponses.push({
              id: fcId,
              name: fcName,
              response: {
                ok: false,
                error_code: "TOOL_NETWORK_ERROR",
                message:
                  err instanceof Error
                    ? err.message
                    : "Tool request failed on server.",
              },
            });
          }
        } finally {
          this.pendingToolIds.delete(fcId);
        }
      }

      this.isToolCallPending = false;
      if (this.session && functionResponses.length > 0 && !this.closing) {
        this.session.sendToolResponse({ functionResponses });
      }
      this.silenceTimer?.setPaused(this.agentState !== "listening");
    }

    const sc = message.serverContent;
    if (!sc) return;

    if (sc.interrupted) {
      this.playback?.clear();
      this.activeAriaEntryId = null;
      this.currentTurnResponseTimeMs = undefined;
      this.latencyTracker.resetTurn();
      this.endAfterGoodbyeDrains = false;
      this.turnCompleteArrived = false;
      this.setState("listening");
    }

    if (sc.inputTranscription?.text) {
      this.silenceTimer?.markUserActivity();
      this.appendCustomerText(sc.inputTranscription.text);
      this.latencyTracker.onInputTranscription(performance.now());
      this.scheduleTranscriptSync(false);
    }

    if (sc.modelTurn?.parts) {
      this.activeCustomerEntryId = null;
      this.turnCompleteArrived = false;

      for (const part of sc.modelTurn.parts) {
        const inlineData = part.inlineData;
        if (
          inlineData?.data &&
          (!inlineData.mimeType || inlineData.mimeType.startsWith("audio/"))
        ) {
          this.playback?.enqueueBase64Pcm(inlineData.data, () => {
            const ms = this.latencyTracker.consumeLatencyMs(performance.now());
            if (ms !== undefined) {
              this.currentTurnResponseTimeMs = ms;
              this.attachLatencyToAriaEntry(ms);
            }
            this.setState("speaking");
          });
        }
      }
    }

    if (sc.outputTranscription?.text) {
      this.activeCustomerEntryId = null;
      this.appendAriaText(sc.outputTranscription.text);
      this.scheduleTranscriptSync(false);
    }

    if (sc.turnComplete) {
      this.playback?.finishTurn();
      this.turnCompleteArrived = true;
      this.activeAriaEntryId = null;
      this.currentTurnResponseTimeMs = undefined;
      this.latencyTracker.resetTurn();
      this.scheduleTranscriptSync(true);

      if (!this.playback?.isPlaying()) {
        if (this.endAfterGoodbyeDrains) {
          await this.endCall("Ended after silence check-in.");
        } else if (!this.isToolCallPending) {
          this.setState("listening");
        }
      }
    }
  }

  /**
   * Applies live control-panel changes mid-call starting from Aria's next reply.
   * Debounces slider drags so transcript/notifications always match the final settled speed.
   */
  updateSettingsLive(nextSettings: VoiceSettings): void {
    if (this.closing) return;

    this.playback?.setNextReplySpeed(nextSettings.speed);
    this.activeSettings = { ...nextSettings };

    if (this.settingsDebounceTimer) {
      clearTimeout(this.settingsDebounceTimer);
      this.settingsDebounceTimer = null;
    }

    const commitUpdate = () => {
      this.settingsDebounceTimer = null;
      if (this.closing || !this.activeSettings) return;
      const settled = this.activeSettings;
      const prev = this.committedSettings;

      const promptChanged =
        !prev ||
        prev.tone !== settled.tone ||
        prev.language !== settled.language ||
        prev.reply_length !== settled.reply_length ||
        prev.custom_instructions !== settled.custom_instructions;

      const speedChanged = !prev || prev.speed !== settled.speed;

      if (this.session && promptChanged) {
        this.session.sendContextUpdate({
          systemInstruction: buildAriaSystemInstruction(settled),
        });
      }

      if (this.session && (promptChanged || speedChanged)) {
        const parts: string[] = [];
        if (promptChanged) {
          parts.push(
            `${settled.tone}, ${settled.language}, ${settled.reply_length}`
          );
        }
        if (speedChanged) {
          parts.push(`speed ${settled.speed.toFixed(2)}x`);
        }
        this.callbacks.onSettingsToast?.(
          `Settings updated (${parts.join(", ")}) — applies from next reply.`
        );
      }

      this.committedSettings = { ...settled };
      this.scheduleTranscriptSync(true);
    };

    this.settingsDebounceTimer = setTimeout(commitUpdate, 250);
  }

  async endCall(
    reasonNote?: string,
    options?: { dropped?: boolean }
  ): Promise<void> {
    if (this.closing) return;
    this.closing = true;

    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.settingsDebounceTimer) {
      clearTimeout(this.settingsDebounceTimer);
      this.settingsDebounceTimer = null;
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.handlePageClose);
      window.removeEventListener("beforeunload", this.handlePageClose);
    }

    if (reasonNote) {
      this.addSystemLine(reasonNote);
    }

    this.silenceTimer?.dispose();
    this.silenceTimer = null;

    this.mic?.stop();
    this.mic = null;

    this.playback?.dispose();
    this.playback = null;

    if (this.session) {
      try {
        this.session.close();
      } catch {
        // Ignore already-closed WebSocket
      }
      this.session = null;
    }

    const finishedCallId = this.callId;
    const finalSettings = this.activeSettings;
    this.callId = null;
    this.isToolCallPending = false;
    this.pendingToolIds.clear();
    this.callbacks.onCallId(null);
    this.callbacks.onMicLevel?.(0);
    this.setState("idle");

    if (finishedCallId) {
      try {
        const res = await fetchWithTimeout(
          this.fetchFn,
          "/api/calls/end",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              callId: finishedCallId,
              transcript: this.transcript,
              voice_settings: finalSettings,
              abandoned: Boolean(options?.dropped),
            }),
          },
          this.fetchTimeoutMs,
          "Timed out saving call summary."
        );
        if (res.ok) {
          const data = (await res.json()) as { call?: StoredCallRecord };
          if (data.call) {
            this.callbacks.onCallFinalized?.(data.call);
          }
        }
      } catch {
        // Best-effort save
      }
    }
  }
}
