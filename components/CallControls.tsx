"use client";

import { AlertCircle, Mic, Phone, PhoneOff, Volume2 } from "lucide-react";
import { CallAgentState } from "@/lib/types";

interface CallControlsProps {
  agentState: CallAgentState;
  callId: string | null;
  micLevel: number;
  error: string | null;
  onStartCall: () => void;
  onEndCall: () => void;
  onDismissError: () => void;
}

const STATE_STYLES: Record<
  CallAgentState,
  { label: string; badgeClass: string; dotClass: string }
> = {
  idle: {
    label: "Ready",
    badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
    dotClass: "bg-stone-400",
  },
  connecting: {
    label: "Connecting...",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500 animate-pulse",
  },
  listening: {
    label: "Listening",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-500 animate-pulse",
  },
  thinking: {
    label: "Thinking",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    dotClass: "bg-violet-500 animate-pulse",
  },
  speaking: {
    label: "Speaking",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    dotClass: "bg-rose-500 animate-pulse",
  },
};

export function CallControls({
  agentState,
  callId,
  micLevel,
  error,
  onStartCall,
  onEndCall,
  onDismissError,
}: CallControlsProps) {
  const isIdle = agentState === "idle";
  const style = STATE_STYLES[agentState];
  const micBarWidth = Math.min(100, Math.round(micLevel * 450));

  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-100 text-rose-700">
            {agentState === "speaking" ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-stone-900">
                Voice Call with Aria
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
                {style.label}
              </span>
            </div>
            <p className="text-xs text-stone-500">
              {callId
                ? `Active session: ${callId}`
                : "Click Start Call and speak naturally in English, Hindi, or Hinglish."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!isIdle && (
            <div
              className="hidden items-center gap-2 sm:flex"
              title="Microphone input level"
            >
              <span className="text-xs text-stone-400">Mic</span>
              <div className="h-2 w-20 overflow-hidden rounded-full bg-stone-100">
                <div
                  className="h-full bg-emerald-500 transition-all duration-75"
                  style={{ width: `${micBarWidth}%` }}
                />
              </div>
            </div>
          )}

          {isIdle ? (
            <button
              type="button"
              onClick={onStartCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-rose-800"
            >
              <Phone className="h-4 w-4" />
              Start Call
            </button>
          ) : (
            <button
              type="button"
              onClick={onEndCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-stone-800"
            >
              <PhoneOff className="h-4 w-4" />
              End Call
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="cursor-pointer text-xs font-medium text-red-700 underline"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
