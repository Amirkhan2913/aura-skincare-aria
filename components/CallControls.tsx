"use client";

import { AlertCircle, Mic, Phone, PhoneOff, Sparkles, Volume2 } from "lucide-react";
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
  { label: string; subtitle: string; badgeClass: string; dotClass: string; ringClass: string }
> = {
  idle: {
    label: "Ready",
    subtitle: "Tap Start Call and speak naturally in English, Hindi, or Hinglish.",
    badgeClass: "bg-[#f3ece2] text-[#5e5248] border-[#e2d6c6]",
    dotClass: "bg-[#9d8e7e]",
    ringClass: "border-[#e6dccf] bg-[#f6efe6] text-[#355240]",
  },
  connecting: {
    label: "Connecting",
    subtitle: "Opening a secure real-time voice channel with Aria...",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
    dotClass: "bg-amber-500 animate-pulse",
    ringClass: "border-amber-300 bg-amber-50 text-amber-700 animate-pulse",
  },
  listening: {
    label: "Listening",
    subtitle: "Aria is listening — interrupt anytime while she speaks.",
    badgeClass: "bg-emerald-50 text-[#265239] border-emerald-200",
    dotClass: "bg-emerald-600 animate-pulse",
    ringClass:
      "border-emerald-300 bg-emerald-50 text-[#355240] ring-4 ring-emerald-100/80",
  },
  thinking: {
    label: "Thinking",
    subtitle: "Checking Aura policies or verifying order details...",
    badgeClass: "bg-[#f3eff8] text-[#553e75] border-[#ded2ee]",
    dotClass: "bg-[#7a5ca5] animate-pulse",
    ringClass:
      "border-[#d5c5eb] bg-[#f5f0fa] text-[#553e75] ring-4 ring-[#eee6f7]",
  },
  speaking: {
    label: "Speaking",
    subtitle: "Aria is speaking — you can talk over her to interrupt.",
    badgeClass: "bg-[#fbf0ed] text-[#8f4435] border-[#ecc9c0]",
    dotClass: "bg-[#b86a5a] animate-pulse",
    ringClass:
      "border-[#e3b5aa] bg-[#fcf2ef] text-[#a25242] ring-4 ring-[#f6dfd9]",
  },
};

const BAR_WEIGHTS = [0.45, 0.8, 1.0, 0.72, 0.5];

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
  const levelNorm = Math.min(1, micLevel * 6.5);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-[#e6dccf] bg-white/90 p-6 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.18)] backdrop-blur">
      <div className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-[#e9dfd2]/45 blur-2xl" />

      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border transition-all duration-300 ${style.ringClass}`}
          >
            {agentState === "speaking" ? (
              <Volume2 className="h-6 w-6" />
            ) : agentState === "thinking" ? (
              <Sparkles className="h-6 w-6" />
            ) : (
              <Mic className="h-6 w-6" />
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif-display text-2xl font-semibold tracking-tight text-[#1f1b18]">
                Speak with Aria
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-semibold ${style.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
                {style.label}
              </span>
              {callId && (
                <span className="rounded-full border border-[#e6dccf] bg-[#faf6f0] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#6f6154]">
                  {callId}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#6e6156]">{style.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {!isIdle && (
            <div
              className="hidden items-end gap-1 rounded-xl border border-[#e8dfd2] bg-[#faf6f0] px-2.5 py-2 sm:flex"
              title="Live microphone input level"
            >
              {BAR_WEIGHTS.map((weight, i) => {
                const heightPx = Math.max(
                  5,
                  Math.round(5 + levelNorm * weight * 16)
                );
                return (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-[#355240] transition-all duration-75"
                    style={{ height: `${heightPx}px` }}
                  />
                );
              })}
            </div>
          )}

          {isIdle ? (
            <button
              type="button"
              onClick={onStartCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#355240] px-5 py-3 text-sm font-semibold text-[#faf6f0] shadow-[0_8px_20px_-8px_rgba(53,82,64,0.65)] transition hover:-translate-y-0.5 hover:bg-[#284031] active:translate-y-0"
            >
              <Phone className="h-4 w-4" />
              Start Call
            </button>
          ) : (
            <button
              type="button"
              onClick={onEndCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#9e4c3d] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(158,76,61,0.55)] transition hover:-translate-y-0.5 hover:bg-[#873e31] active:translate-y-0"
            >
              <PhoneOff className="h-4 w-4" />
              End Call
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-2xl border border-[#ebc2b9] bg-[#fdf2f0] px-4 py-3 text-xs text-[#7d2e22]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#b44939]" />
            <span className="leading-relaxed">{error}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="cursor-pointer font-semibold text-[#8f382a] underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  );
}
