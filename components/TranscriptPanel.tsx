"use client";

import { useEffect, useRef } from "react";
import { TranscriptEntry } from "@/lib/types";

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
}

function formatLatencyBadge(ms: number): { text: string; className: string } {
  const seconds = (ms / 1000).toFixed(2);
  if (ms < 1500) {
    return {
      text: `${seconds}s`,
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (ms <= 2000) {
    return {
      text: `${seconds}s`,
      className: "bg-amber-50 text-amber-700 border-amber-200",
    };
  }
  return {
    text: `${seconds}s`,
    className: "bg-rose-50 text-rose-700 border-rose-200",
  };
}

export function TranscriptPanel({ entries }: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries]);

  return (
    <section className="flex h-[420px] flex-col rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
        <h3 className="text-sm font-semibold text-stone-900">Live Transcript</h3>
        <span className="text-xs text-stone-500">
          Timestamps &amp; response latency (speech end → first audio)
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {entries.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-sm text-stone-400">
            Start a call to see live transcripts from you and Aria.
          </div>
        ) : (
          entries.map((entry) => {
            if (entry.speaker === "system") {
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-center gap-2 text-xs text-stone-400"
                >
                  <span>{entry.timestamp}</span>
                  <span>•</span>
                  <span>{entry.text}</span>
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
                <div className="mb-1 flex items-center gap-2 text-[11px] text-stone-500">
                  <span className="font-medium text-stone-700">
                    {isAria ? "Aria" : "Customer"}
                  </span>
                  <span>{entry.timestamp}</span>
                  {latency && (
                    <span
                      className={`rounded-full border px-1.5 py-0.2 font-medium ${latency.className}`}
                      title="Time from end of customer speech to first Aria audio"
                    >
                      {latency.text}
                    </span>
                  )}
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                    isAria
                      ? "bg-stone-100 text-stone-900"
                      : "bg-rose-700 text-white"
                  }`}
                >
                  {entry.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}
