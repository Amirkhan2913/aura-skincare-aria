import { describe, expect, it, vi } from "vitest";
import { DEFAULT_VOICE_SETTINGS, CallAgentState } from "@/lib/types";
import {
  LiveConnectCallbacks,
  LiveSessionHandle,
  LiveVoiceController,
} from "@/lib/voice/live-session";

function createFakeAudioEnv() {
  const micStop = vi.fn();
  const playbackDispose = vi.fn();
  return {
    micStop,
    playbackDispose,
    createMic: () => ({
      start: vi.fn(async () => {}),
      stop: micStop,
    }),
    createPlayback: () => ({
      prepare: vi.fn(async () => {}),
      enqueueBase64Pcm: vi.fn(),
      finishTurn: vi.fn(),
      setNextReplySpeed: vi.fn(),
      clear: vi.fn(),
      dispose: playbackDispose,
      isPlaying: () => false,
    }),
  };
}

function makeFakeSession(): LiveSessionHandle {
  return {
    close: vi.fn(),
    sendRealtimeInput: vi.fn(),
    sendClientContent: vi.fn(),
    sendContextUpdate: vi.fn(),
    sendToolResponse: vi.fn(),
  };
}

describe("LiveVoiceController timeout and dropped-call hardening", () => {
  it("cleans up mic, late socket, state, and dropped record on connect timeout so retry works", async () => {
    const audio = createFakeAudioEnv();
    const lateSession = makeFakeSession();
    let resolveHungConnect!: (session: LiveSessionHandle) => void;
    let connectAttempt = 0;

    const states: CallAgentState[] = [];
    const errors: string[] = [];
    const callIds: Array<string | null> = [];
    const endedPayloads: Array<Record<string, unknown>> = [];

    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/calls/start") {
        return new Response(
          JSON.stringify({ callId: `CALL-TEST-${connectAttempt + 1}` }),
          { status: 200 }
        );
      }
      if (url === "/api/token") {
        return new Response(
          JSON.stringify({ token: "ephemeral-tok", model: "gemini-4-live" }),
          { status: 200 }
        );
      }
      if (url === "/api/calls/end") {
        endedPayloads.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const controller = new LiveVoiceController(
      {
        onCallId: (id) => callIds.push(id),
        onStateChange: (s) => states.push(s),
        onTranscriptChange: vi.fn(),
        onHandoff: vi.fn(),
        onOrdersMutated: vi.fn(),
        onError: (msg) => errors.push(msg),
      },
      {
        connectTimeoutMs: 40,
        fetchTimeoutMs: 200,
        fetchFn: fetchFn as unknown as typeof fetch,
        createMic: audio.createMic,
        createPlayback: audio.createPlayback,
        connectLive: async ({ callbacks }) => {
          connectAttempt += 1;
          if (connectAttempt === 1) {
            return new Promise<LiveSessionHandle>((resolve) => {
              resolveHungConnect = resolve;
            });
          }
          const session = makeFakeSession();
          callbacks.onopen();
          return session;
        },
      }
    );

    // 1. First call times out on connect
    await controller.startCall(DEFAULT_VOICE_SETTINGS);

    expect(audio.micStop).toHaveBeenCalledTimes(1);
    expect(audio.playbackDispose).toHaveBeenCalledTimes(1);
    expect(states[states.length - 1]).toBe("idle");
    expect(callIds[callIds.length - 1]).toBeNull();
    expect(errors[0]).toMatch(/Timed out connecting/i);
    expect(endedPayloads[0]).toMatchObject({
      callId: "CALL-TEST-1",
      abandoned: true,
    });

    // Late-resolving socket from attempt 1 must be closed automatically
    resolveHungConnect(lateSession);
    await new Promise((r) => setTimeout(r, 15));
    expect(lateSession.close).toHaveBeenCalledTimes(1);

    // 2. Retrying immediately works without stuck state
    await controller.startCall(DEFAULT_VOICE_SETTINGS);
    expect(states[states.length - 1]).toBe("thinking");
    expect(callIds[callIds.length - 1]).toBe("CALL-TEST-2");

    await controller.endCall("Manual stop.");
  });

  it("marks dropped calls (onclose/onerror) as abandoned for follow-up", async () => {
    const audio = createFakeAudioEnv();
    let capturedCallbacks: LiveConnectCallbacks | null = null;
    const endedPayloads: Array<Record<string, unknown>> = [];
    const errors: string[] = [];
    const states: CallAgentState[] = [];

    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/calls/start") {
        return new Response(JSON.stringify({ callId: "CALL-DROP-1" }), { status: 200 });
      }
      if (url === "/api/token") {
        return new Response(
          JSON.stringify({ token: "tok", model: "gemini-4-live" }),
          { status: 200 }
        );
      }
      if (url === "/api/calls/end") {
        endedPayloads.push(JSON.parse(String(init?.body ?? "{}")));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const controller = new LiveVoiceController(
      {
        onCallId: vi.fn(),
        onStateChange: (s) => states.push(s),
        onTranscriptChange: vi.fn(),
        onHandoff: vi.fn(),
        onOrdersMutated: vi.fn(),
        onError: (msg) => errors.push(msg),
      },
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        createMic: audio.createMic,
        createPlayback: audio.createPlayback,
        connectLive: async ({ callbacks }) => {
          capturedCallbacks = callbacks;
          callbacks.onopen();
          return makeFakeSession();
        },
      }
    );

    await controller.startCall(DEFAULT_VOICE_SETTINGS);
    capturedCallbacks!.onclose({ code: 1006, reason: "Network lost" });
    await new Promise((r) => setTimeout(r, 20));

    expect(audio.micStop).toHaveBeenCalledTimes(1);
    expect(states[states.length - 1]).toBe("idle");
    expect(errors[0]).toMatch(/Network lost/i);
    expect(endedPayloads[0]).toMatchObject({
      callId: "CALL-DROP-1",
      abandoned: true,
    });
  });

  it("keeps the call running if log_unanswered_question fails or times out", async () => {
    const audio = createFakeAudioEnv();
    let capturedCallbacks: LiveConnectCallbacks | null = null;
    const fakeSession = makeFakeSession();
    const errors: string[] = [];

    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "/api/calls/start") {
        return new Response(JSON.stringify({ callId: "CALL-LOG-FAIL" }), {
          status: 200,
        });
      }
      if (url === "/api/token") {
        return new Response(
          JSON.stringify({ token: "tok", model: "gemini-4-live" }),
          { status: 200 }
        );
      }
      if (url === "/api/tools") {
        return new Response(JSON.stringify({ error: "DB error" }), {
          status: 503,
        });
      }
      return new Response("{}", { status: 200 });
    });

    const controller = new LiveVoiceController(
      {
        onCallId: vi.fn(),
        onStateChange: vi.fn(),
        onTranscriptChange: vi.fn(),
        onHandoff: vi.fn(),
        onOrdersMutated: vi.fn(),
        onError: (msg) => errors.push(msg),
      },
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        createMic: audio.createMic,
        createPlayback: audio.createPlayback,
        connectLive: async ({ callbacks }) => {
          capturedCallbacks = callbacks;
          callbacks.onopen();
          return fakeSession;
        },
      }
    );

    await controller.startCall(DEFAULT_VOICE_SETTINGS);
    capturedCallbacks!.onmessage({
      toolCall: {
        functionCalls: [
          {
            id: "fc-log-1",
            name: "log_unanswered_question",
            args: { question: "Do you have a student discount?" },
          },
        ],
      },
    } as never);

    await new Promise((r) => setTimeout(r, 25));

    expect(errors).toEqual([]);
    expect(fakeSession.sendToolResponse).toHaveBeenCalledWith({
      functionResponses: [
        expect.objectContaining({
          id: "fc-log-1",
          name: "log_unanswered_question",
          response: expect.objectContaining({ ok: true, logged: false }),
        }),
      ],
    });

    await controller.endCall("Done");
  });
});
