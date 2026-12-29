"use client";

import { useEffect, useRef } from "react";
import { MessageCircle } from "lucide-react";
import { TranscriptEntry } from "@/lib/types";

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
}

function formatLatencyBadge(ms: number): { text: string; className: string } {
  const seconds = (ms / 1000).toFixed(2);
  if (ms < 1500) {
    return {
      text: `${seconds}s`,
      className: "bg-emerald-50 text-[#265239] border-emerald-200",
    };
  }
  if (ms <= 2000) {
    return {
      text: `${seconds}s`,
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    text: `${seconds}s`,
    className: "bg-[#fdf2f0] text-[#9e4c3d] border-[#ebc2b9]",
  };
}

export function TranscriptPanel({ entries }: TranscriptPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = scrollRef.current;
    if (!container || entries.length === 0) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [entries]);

  return (
    <section className="flex h-[370px] flex-col overflow-hidden rounded-3xl border border-[#e6dccf] bg-white/90 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe7dc] bg-[#fcf9f4] px-5 py-3">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-[#b86a5a]" />
          <h3 className="text-sm font-semibold text-[#1f1b18]">
            Live Call Transcript
          </h3>
        </div>
        <span className="rounded-full border border-[#e8dfd2] bg-white px-2.5 py-0.5 text-[11px] text-[#75675a]">
          Response time: speech end → first audio
        </span>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 space-y-3.5 overflow-y-auto bg-[#fffdf9] px-5 py-4"
      >
        {entries.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f3ece2] text-[#8d7967]">
              <MessageCircle className="h-4 w-4" />
            </div>
            <p className="text-sm font-medium text-[#5f5348]">
              Ready for your call
            </p>
            <p className="max-w-xs text-xs text-[#8f8072]">
              Try asking: &ldquo;Where is my order ORD-101?&rdquo; or &ldquo;Mujhe ORD-103 cancel karna hai.&rdquo;
            </p>
          </div>
        ) : (
          entries.map((entry) => {
            if (entry.speaker === "system") {
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-center gap-2 py-0.5 text-[11px] text-[#9b8c7d]"
                >
                  <span className="h-px w-6 bg-[#ebe2d6]" />
                  <span>{entry.timestamp}</span>
                  <span>•</span>
                  <span>{entry.text}</span>
                  <span className="h-px w-6 bg-[#ebe2d6]" />
                </div>
              );
            }

            const isAria = entry.speaker === "aria";
            const latency =
              isAria && entry.responseTimeMs !== undefined
                ? formatLatencyBadge(entry.responseTimeMs)
                : null;

            return (
              <div
                key={entry.id}
                className={`flex flex-col ${isAria ? "items-start" : "items-end"}`}
              >
                <div className="mb-1 flex items-center gap-2 text-[11px] text-[#7c6e60]">
                  {isAria && (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#b86a5a] text-[10px] font-bold text-white">
                      A
                    </span>
                  )}
                  <span className="font-semibold text-[#3f362e]">
                    {isAria ? "Aria • Aura Care" : "You"}
                  </span>
                  <span>{entry.timestamp}</span>
                  {latency && (
                    <span
                      className={`rounded-full border px-2 py-0.2 font-mono text-[10px] font-semibold ${latency.className}`}
                      title="Latency from end of customer speech to first Aria audio"
                    >
                      {latency.text}
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[84%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed shadow-xs ${
                    isAria
                      ? "rounded-tl-sm border border-[#eadfd1] bg-[#f5efe6] text-[#1f1b18]"
                      : "rounded-tr-sm bg-[#355240] text-[#faf6f0]"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
