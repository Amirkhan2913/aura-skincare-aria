"use client";

import { AlertTriangle, Clock, RefreshCw } from "lucide-react";
import { CallRecordDetail } from "@/components/CallRecordDetail";
import { formatDisplayDateTime, formatIntentLabel } from "@/lib/format";
import { StoredCallRecord } from "@/lib/types";

interface CallHistoryProps {
  calls: StoredCallRecord[];
  selectedCallId: string | null;
  loading: boolean;
  error: string | null;
  onSelectCall: (callId: string) => void;
  onRefresh: () => void;
}

function historyLifecycleBadge(call: StoredCallRecord): {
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

export function CallHistory({
  calls,
  selectedCallId,
  loading,
  error,
  onSelectCall,
  onRefresh,
}: CallHistoryProps) {
  const selectedCall =
    calls.find((c) => c.call_id === selectedCallId) ?? calls[0] ?? null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-5 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] lg:col-span-5">
        <div className="flex items-center justify-between gap-2 border-b border-[#efe7dc] pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#1f1b18]">
              Past Call History
            </h2>
            <p className="text-[11px] text-[#75675a]">
              Saved in Postgres — persists across refresh &amp; dropped tabs.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dfd3c3] bg-[#faf6f0] px-2.5 py-1.5 text-xs font-medium text-[#3e342c] transition hover:bg-[#f2eadf] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-2xl border border-[#ebc2b9] bg-[#fdf2f0] p-3 text-xs text-[#7d2e22]">
            {error}
          </div>
        )}

        {loading && calls.length === 0 ? (
          <p className="mt-6 text-center text-xs text-[#8f8072]">
            Loading call history...
          </p>
        ) : calls.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#dfd3c3] bg-[#fcf9f4] p-6 text-center text-xs text-[#75675a]">
            No recorded calls yet. Start a voice call in Voice Studio to record your first call.
          </div>
        ) : (
          <div className="mt-3.5 max-h-[600px] space-y-2.5 overflow-y-auto pr-1">
            {calls.map((call) => {
              const selected = selectedCall?.call_id === call.call_id;
              const rec = call.summary_record;
              const badge = historyLifecycleBadge(call);
              return (
                <button
                  key={call.call_id}
                  type="button"
                  onClick={() => onSelectCall(call.call_id)}
                  className={`w-full cursor-pointer rounded-2xl border p-3.5 text-left transition ${
                    selected
                      ? "border-[#355240] bg-[#f2f7f4] shadow-2xs"
                      : "border-[#ede4d8] bg-[#fcf9f4] hover:border-[#d5c6b3]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#355240]">
                        {call.call_id}
                      </span>
                      {rec?.needs_followup && (
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-[#8a5818]"
                          aria-label="Needs follow-up"
                        />
                      )}
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#2b221c]">
                    <span className="font-medium">
                      {formatIntentLabel(rec?.customer_intent)}
                    </span>
                    {rec?.order_id && (
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#5e5043]">
                        {rec.order_id}
                      </span>
                    )}
                    {rec?.language && (
                      <span className="text-[11px] text-[#7c6e60]">
                        • {rec.language === "OTHER" ? "Other" : rec.language}
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-[#8f8072]">
                    <Clock className="h-3 w-3" />
                    <span>{formatDisplayDateTime(call.started_at)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <div className="lg:col-span-7">
        {selectedCall ? (
          <CallRecordDetail call={selectedCall} />
        ) : (
          <div className="flex h-64 items-center justify-center rounded-3xl border border-[#e6dccf] bg-white/80 p-6 text-xs text-[#8f8072]">
            Select a call from the list to inspect its structured record and transcript.
          </div>
        )}
      </div>
    </div>
  );
}
