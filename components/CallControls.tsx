"use client";

import { AlertCircle, Mic, Phone, PhoneOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CallAgentState } from "@/lib/types";
import {
  computeFiveBarLevels,
  computeTimeDomainLevel,
} from "@/lib/voice/audio-level";

export interface CallAnalysers {
  mic: AnalyserNode | null;
  playback: AnalyserNode | null;
}

interface CallControlsProps {
  agentState: CallAgentState;
  callId: string | null;
  getAnalysers: () => CallAnalysers;
  error: string | null;
  onStartCall: () => void;
  onEndCall: () => void;
  onDismissError: () => void;
}

const STATE_STYLES: Record<
  CallAgentState,
  { label: string; subtitle: string; badgeClass: string; dotClass: string }
> = {
  idle: {
    label: "Ready",
    subtitle: "Click Start Call and speak naturally in English, Hindi, or Hinglish.",
    badgeClass: "bg-[#f3ece2] text-[#5e5248] border-[#e2d6c6]",
    dotClass: "bg-[#9d8e7e]",
  },
  connecting: {
    label: "Connecting",
    subtitle: "Opening secure real-time voice session with Aria...",
    badgeClass: "bg-amber-50 text-amber-900 border-amber-200",
    dotClass: "bg-amber-500 animate-pulse motion-reduce:animate-none",
  },
  listening: {
    label: "Listening",
    subtitle: "Aria is listening — interrupt anytime while she speaks.",
    badgeClass: "bg-emerald-50 text-[#265239] border-emerald-200",
    dotClass: "bg-emerald-600 animate-pulse motion-reduce:animate-none",
  },
  thinking: {
    label: "Thinking",
    subtitle: "Checking Aura policies or verifying order details...",
    badgeClass: "bg-[#f3eff8] text-[#553e75] border-[#ded2ee]",
    dotClass: "bg-[#7a5ca5] animate-pulse motion-reduce:animate-none",
  },
  speaking: {
    label: "Speaking",
    subtitle: "Aria is speaking — you can talk over her to interrupt.",
    badgeClass: "bg-[#fbf0ed] text-[#8f4435] border-[#ecc9c0]",
    dotClass: "bg-[#b86a5a] animate-pulse motion-reduce:animate-none",
  },
};

const MINI_METER_WEIGHTS = [0.45, 0.8, 1.0, 0.72, 0.5];
const THINKING_DOT_DELAYS = ["0ms", "160ms", "320ms"];

export function CallControls({
  agentState,
  callId,
  getAnalysers,
  error,
  onStartCall,
  onEndCall,
  onDismissError,
}: CallControlsProps) {
  const isIdle = agentState === "idle";
  const style = STATE_STYLES[agentState];

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const innerRingRef = useRef<HTMLSpanElement | null>(null);
  const outerRingRef = useRef<HTMLSpanElement | null>(null);
  const speakingBarRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const miniMeterBarRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const resetDomVisuals = () => {
      if (innerRingRef.current) {
        innerRingRef.current.style.transform = "scale(1)";
        innerRingRef.current.style.opacity = "0.22";
      }
      if (outerRingRef.current) {
        outerRingRef.current.style.transform = "scale(1)";
        outerRingRef.current.style.opacity = "0.1";
      }
      for (const bar of speakingBarRefs.current) {
        if (bar) {
          bar.style.transform = "scaleY(0.25)";
          bar.style.opacity = "0.55";
        }
      }
      for (const bar of miniMeterBarRefs.current) {
        if (bar) {
          bar.style.transform = "scaleY(0.25)";
          bar.style.opacity = "0.5";
        }
      }
    };

    resetDomVisuals();

    // Only run requestAnimationFrame while audio-reactive states are active and motion is allowed
    const needsRaf =
      !prefersReducedMotion &&
      (agentState === "listening" || agentState === "speaking");
    if (!needsRaf || typeof window === "undefined") {
      return;
    }

    let cancelled = false;
    let rafId: number | null = null;
    let smoothedMic = 0;
    let smoothedOut = 0;
    let micBuf: Uint8Array<ArrayBuffer> | null = null;
    let outTimeBuf: Uint8Array<ArrayBuffer> | null = null;
    let outFreqBuf: Uint8Array<ArrayBuffer> | null = null;

    const tick = () => {
      if (cancelled) return;

      const { mic, playback } = getAnalysers();

      if (agentState === "listening") {
        let rawMic = 0;
        if (mic) {
          if (!micBuf || micBuf.length !== mic.fftSize) {
            micBuf = new Uint8Array(mic.fftSize);
          }
          mic.getByteTimeDomainData(micBuf);
          rawMic = computeTimeDomainLevel(micBuf, 4.2);
        }
        smoothedMic += (rawMic - smoothedMic) * 0.35;

        if (innerRingRef.current) {
          const scale = 1 + smoothedMic * 0.24;
          const opacity = 0.24 + smoothedMic * 0.56;
          innerRingRef.current.style.transform = `scale(${scale.toFixed(3)})`;
          innerRingRef.current.style.opacity = opacity.toFixed(3);
        }
        if (outerRingRef.current) {
          const scale = 1.04 + smoothedMic * 0.48;
          const opacity = 0.1 + smoothedMic * 0.44;
          outerRingRef.current.style.transform = `scale(${scale.toFixed(3)})`;
          outerRingRef.current.style.opacity = opacity.toFixed(3);
        }
        for (let i = 0; i < MINI_METER_WEIGHTS.length; i++) {
          const bar = miniMeterBarRefs.current[i];
          if (bar) {
            const level = Math.min(1, 0.2 + smoothedMic * MINI_METER_WEIGHTS[i] * 0.9);
            bar.style.transform = `scaleY(${level.toFixed(3)})`;
            bar.style.opacity = (0.45 + level * 0.55).toFixed(3);
          }
        }
      } else if (agentState === "speaking") {
        let rawOut = 0;
        if (playback) {
          if (!outTimeBuf || outTimeBuf.length !== playback.fftSize) {
            outTimeBuf = new Uint8Array(playback.fftSize);
          }
          if (!outFreqBuf || outFreqBuf.length !== playback.frequencyBinCount) {
            outFreqBuf = new Uint8Array(playback.frequencyBinCount);
          }
          playback.getByteTimeDomainData(outTimeBuf);
          playback.getByteFrequencyData(outFreqBuf);
          rawOut = computeTimeDomainLevel(outTimeBuf, 3.6);
        }
        smoothedOut += (rawOut - smoothedOut) * 0.4;

        const barLevels = computeFiveBarLevels(
          outFreqBuf ?? [],
          smoothedOut
        );
        for (let i = 0; i < 5; i++) {
          const bar = speakingBarRefs.current[i];
          if (bar) {
            const s = barLevels[i];
            bar.style.transform = `scaleY(${s.toFixed(3)})`;
            bar.style.opacity = (0.5 + s * 0.5).toFixed(3);
          }
        }

        // Keep right-side mic indicator gently reactive if customer barges in
        let rawMic = 0;
        if (mic) {
          if (!micBuf || micBuf.length !== mic.fftSize) {
            micBuf = new Uint8Array(mic.fftSize);
          }
          mic.getByteTimeDomainData(micBuf);
          rawMic = computeTimeDomainLevel(micBuf, 4.2);
        }
        smoothedMic += (rawMic - smoothedMic) * 0.35;
        for (let i = 0; i < MINI_METER_WEIGHTS.length; i++) {
          const bar = miniMeterBarRefs.current[i];
          if (bar) {
            const level = Math.min(1, 0.2 + smoothedMic * MINI_METER_WEIGHTS[i] * 0.9);
            bar.style.transform = `scaleY(${level.toFixed(3)})`;
            bar.style.opacity = (0.45 + level * 0.55).toFixed(3);
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      resetDomVisuals();
    };
  }, [agentState, getAnalysers, prefersReducedMotion]);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-[#e6dccf] bg-white/90 p-4 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.18)] backdrop-blur">
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            aria-hidden="true"
            className="relative flex h-12 w-12 shrink-0 items-center justify-center"
          >
            {agentState === "connecting" && (
              <>
                <span className="aura-connecting-ring pointer-events-none absolute inset-0 rounded-full border-2 border-amber-200 border-t-amber-600" />
                <div className="flex h-9 w-9 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-700">
                  <Mic className="h-4 w-4" />
                </div>
              </>
            )}

            {agentState === "listening" && (
              <>
                <span
                  ref={outerRingRef}
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-400/75 will-change-transform"
                  style={{ transform: "scale(1)", opacity: 0.1 }}
                />
                <span
                  ref={innerRingRef}
                  className="pointer-events-none absolute inset-1 rounded-full border-2 border-[#355240]/75 will-change-transform"
                  style={{ transform: "scale(1)", opacity: 0.22 }}
                />
                <div className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full border border-emerald-300 bg-emerald-50 text-[#355240]">
                  <Mic className="h-4 w-4" />
                </div>
              </>
            )}

            {agentState === "thinking" && (
              <div className="flex h-11 w-11 flex-col items-center justify-center gap-1 rounded-2xl border border-[#d5c5eb] bg-[#f5f0fa] text-[#553e75]">
                <Mic className="h-3 w-3 opacity-60" />
                <div className="flex items-center gap-1">
                  {THINKING_DOT_DELAYS.map((delay, idx) => (
                    <span
                      key={idx}
                      className="aura-thinking-dot h-1.5 w-1.5 rounded-full bg-[#7a5ca5]"
                      style={{ animationDelay: delay }}
                    />
                  ))}
                </div>
              </div>
            )}

            {agentState === "speaking" && (
              <div className="flex h-11 w-11 flex-col items-center justify-center gap-0.5 rounded-2xl border border-[#e3b5aa] bg-[#fcf2ef] text-[#a25242]">
                <Mic className="h-2.5 w-2.5 opacity-60" />
                <div className="flex h-[18px] items-center gap-[2.5px]">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      ref={(el) => {
                        speakingBarRefs.current[idx] = el;
                      }}
                      className="h-full w-[3px] origin-center rounded-full bg-[#b86a5a] will-change-transform"
                      style={{ transform: "scaleY(0.25)", opacity: 0.55 }}
                    />
                  ))}
                </div>
              </div>
            )}

            {isIdle && (
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#e6dccf] bg-[#f6efe6] text-[#355240]">
                <Mic className="h-5 w-5" />
              </div>
            )}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif-display text-xl font-semibold tracking-tight text-[#1f1b18]">
                Speak with Aria
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dotClass}`} />
                {style.label}
              </span>
              {callId && (
                <span className="rounded-full border border-[#e6dccf] bg-[#faf6f0] px-2 py-0.5 font-mono text-[11px] font-medium text-[#6f6154]">
                  {callId}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#6e6156]">{style.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {!isIdle && (
            <div
              className="hidden h-8 items-center gap-1 rounded-xl border border-[#e8dfd2] bg-[#faf6f0] px-2 py-1.5 sm:flex"
              title="Live microphone input level"
            >
              {MINI_METER_WEIGHTS.map((_, i) => (
                <span
                  key={i}
                  ref={(el) => {
                    miniMeterBarRefs.current[i] = el;
                  }}
                  className="h-4 w-1 origin-center rounded-full bg-[#355240] will-change-transform"
                  style={{ transform: "scaleY(0.25)", opacity: 0.5 }}
                />
              ))}
            </div>
          )}

          {isIdle ? (
            <button
              type="button"
              onClick={onStartCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#355240] px-4 py-2.5 text-sm font-semibold text-[#faf6f0] shadow-[0_8px_20px_-8px_rgba(53,82,64,0.65)] transition hover:-translate-y-0.5 hover:bg-[#284031] active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <Phone className="h-4 w-4" />
              Start Call
            </button>
          ) : (
            <button
              type="button"
              onClick={onEndCall}
              className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#9e4c3d] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_-8px_rgba(158,76,61,0.55)] transition hover:-translate-y-0.5 hover:bg-[#873e31] active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <PhoneOff className="h-4 w-4" />
              End Call
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border border-[#ebc2b9] bg-[#fdf2f0] px-3.5 py-2.5 text-xs text-[#7d2e22]">
          <div className="flex items-start gap-2">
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
