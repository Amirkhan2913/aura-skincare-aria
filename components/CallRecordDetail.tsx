"use client";

import { AlertTriangle, CheckCircle2, Code2, UserCheck, Wrench } from "lucide-react";
import { useState } from "react";
import { HandoffCard } from "@/components/HandoffCard";
import {
  formatDisplayDateTime,
  formatIntentLabel,
  formatResolutionLabel,
  formatSentimentLabel,
} from "@/lib/format";
import { StoredCallRecord } from "@/lib/types";

interface CallRecordDetailProps {
  call: StoredCallRecord;
  title?: string;
}

function detailStatusBadge(call: StoredCallRecord): {
  label: string;
  className: string;
} {
  if (call.status === "active" || call.status === "finalizing") {
    return {
      label: "Active",
      className: "bg-[#fdf6ea] text-[#8a5818] border-[#eed6b0]",
    };
  }
  if (call.summary_record?.summary_failed || call.status === "failed") {
    return {
      label: "Failed",
      className: "bg-[#fdf0ee] text-[#9e3f32] border-[#efc7c0]",
    };
  }
  return {
    label: "Completed",
    className: "bg-[#edf6f0] text-[#26573b] border-[#c8e3d2]",
  };
}

export function CallRecordDetail({
  call,
  title = "Call Record & Summary",
}: CallRecordDetailProps) {
  const [showRawJson, setShowRawJson] = useState(false);
  const summary = call.summary_record;
  const statusBadge = detailStatusBadge(call);

  return (
    <section className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#efe7dc] pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[#1f1b18]">{title}</h3>
            <span className="rounded-full border border-[#e3d7c6] bg-[#faf6f0] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#5e5043]">
              {call.call_id}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
            {summary?.needs_followup && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#eed6b0] bg-[#fdf6ea] px-2 py-0.5 text-[10px] font-semibold text-[#8a5818]">
                <AlertTriangle className="h-3 w-3" />
                Needs Follow-Up
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#75675a]">
            Started {formatDisplayDateTime(call.started_at)}
            {call.ended_at
              ? ` • Ended ${formatDisplayDateTime(call.ended_at)}`
              : " • Active / Finalizing"}
          </p>
        </div>

        {summary && (
          <button
            type="button"
            onClick={() => setShowRawJson((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dfd3c3] bg-[#faf6f0] px-3 py-1.5 text-xs font-medium text-[#3e342c] transition hover:bg-[#f2eadf]"
          >
            <Code2 className="h-3.5 w-3.5" />
            {showRawJson ? "Hide JSON" : "View Record JSON"}
          </button>
        )}
      </div>

      {summary ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#7c6e60]">
              Call Summary
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#1f1b18]">
              {summary.call_summary}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Intent
              </dt>
              <dd className="mt-0.5 font-semibold text-[#1f1b18]">
                {formatIntentLabel(summary.customer_intent)}
              </dd>
            </div>

            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Outcome
              </dt>
              <dd className="mt-0.5 font-semibold text-[#1f1b18]">
                {formatResolutionLabel(summary.resolution_status)}
              </dd>
            </div>

            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Order ID
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#355240]">
                {summary.order_id || "None"}
                {summary.order_ids && summary.order_ids.length > 1
                  ? ` (+${summary.order_ids.length - 1})`
                  : ""}
              </dd>
            </div>

            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Verified
              </dt>
              <dd className="mt-0.5 flex items-center gap-1 font-semibold text-[#1f1b18]">
                {summary.customer_verified ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#26573b]" />
                    Yes
                  </>
                ) : (
                  "No"
                )}
              </dd>
            </div>

            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Language
              </dt>
              <dd className="mt-0.5 font-semibold text-[#1f1b18]">
                {summary.language === "OTHER" ? "Other" : summary.language}
              </dd>
            </div>

            <div className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3 py-2">
              <dt className="text-[10px] font-medium uppercase text-[#8a7a6c]">
                Sentiment
              </dt>
              <dd className="mt-0.5 flex items-center gap-1 font-semibold text-[#1f1b18]">
                {formatSentimentLabel(summary.customer_sentiment)}
                {summary.handed_off_to_human && (
                  <UserCheck
                    className="ml-1 h-3.5 w-3.5 text-[#8a5818]"
                    aria-label="Handed off to human"
                  />
                )}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5 text-[#355240]" />
              <span className="font-medium text-[#5e5043]">Tools used:</span>
              {summary.tools_used.length === 0 ? (
                <span className="text-[#8f8072]">None</span>
              ) : (
                summary.tools_used.map((tool) => (
                  <code
                    key={tool}
                    className="rounded-lg border border-[#dfd3c3] bg-white px-2 py-0.5 font-mono text-[11px] text-[#355240]"
                  >
                    {tool}
                  </code>
                ))
              )}
            </div>
            <div className="text-[11px] text-[#75675a]">
              Settings: {summary.voice_settings.speed.toFixed(2)}x •{" "}
              {summary.voice_settings.tone} •{" "}
              {summary.voice_settings.reply_length}
            </div>
          </div>

          {showRawJson && (
            <pre className="max-h-64 overflow-auto rounded-2xl bg-[#1f1b18] p-3.5 font-mono text-[11px] leading-relaxed text-[#f5efe6]">
              {JSON.stringify(
                {
                  call_id: summary.call_id,
                  customer_intent: summary.customer_intent,
                  order_id: summary.order_id,
                  customer_verified: summary.customer_verified,
                  resolution_status: summary.resolution_status,
                  tools_used: summary.tools_used,
                  handed_off_to_human: summary.handed_off_to_human,
                  language: summary.language,
                  customer_sentiment: summary.customer_sentiment,
                  voice_settings: {
                    speed: summary.voice_settings.speed,
                    tone: summary.voice_settings.tone,
                    reply_length: summary.voice_settings.reply_length,
                  },
                  call_summary: summary.call_summary,
                },
                null,
                2
              )}
            </pre>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] p-3 text-xs text-[#75675a]">
          Call summary is not finalized yet.
        </div>
      )}

      {call.handoff && (
        <div className="mt-4">
          <HandoffCard handoff={call.handoff} />
        </div>
      )}

      {call.transcript && call.transcript.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs font-semibold text-[#2d2620]">
            Saved Transcript ({call.transcript.length} entries)
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-2xl border border-[#ede4d8] bg-[#fffdf9] p-3.5 text-xs">
            {call.transcript.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 border-b border-[#f3ece2] pb-2 last:border-b-0 last:pb-0"
              >
                <div>
                  <span className="font-semibold text-[#355240]">
                    {entry.speaker === "aria"
                      ? "Aria"
                      : entry.speaker === "customer"
                        ? "Customer"
                        : "System"}
                    :
                  </span>{" "}
                  <span className="text-[#2b221c]">{entry.text}</span>
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] text-[#8f8072]">
                  <div>{entry.timestamp}</div>
                  {entry.responseTimeMs !== undefined && (
                    <div>{(entry.responseTimeMs / 1000).toFixed(2)}s</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
