"use client";

import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  HelpCircle,
  Phone,
  PhoneCall,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import {
  formatDisplayDateTime,
  formatIntentLabel,
  formatResolutionLabel,
} from "@/lib/format";
import { DashboardStats } from "@/lib/types";

interface ManagerDashboardProps {
  stats: DashboardStats;
  loading: boolean;
  onRefresh: () => void;
  onOpenCall: (callId: string) => void;
  onMakeTestCall: () => void;
}

export function ManagerDashboard({
  stats,
  loading,
  onRefresh,
  onOpenCall,
  onMakeTestCall,
}: ManagerDashboardProps) {
  const isEmpty = stats.totalCalls === 0;
  const unansweredCount = stats.unansweredQuestionsCount ?? 0;
  const unansweredItems = stats.unansweredQuestions ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-2xl font-semibold text-[#1f1b18]">
            Support Manager Dashboard
          </h2>
          <p className="text-xs text-[#75675a]">
            Live operational view computed from server-verified call records.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dfd3c3] bg-white px-3 py-1.5 text-xs font-medium text-[#3e342c] transition hover:bg-[#f2eadf] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh metrics
        </button>
      </div>

      {isEmpty && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-dashed border-[#d8cbb8] bg-[#fcf9f4] p-5">
          <div>
            <h3 className="text-sm font-semibold text-[#1f1b18]">
              No completed calls recorded yet
            </h3>
            <p className="mt-0.5 text-xs text-[#75675a]">
              Start a short test call with Aria to populate resolution rate, top reasons, and follow-ups.
            </p>
          </div>
          <button
            type="button"
            onClick={onMakeTestCall}
            className="inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#355240] px-4 py-2.5 text-xs font-semibold text-[#faf6f0] shadow-xs transition hover:bg-[#284031]"
          >
            <Phone className="h-3.5 w-3.5" />
            Make a test call
          </button>
        </section>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#75675a]">
            <span>Calls Handled</span>
            <PhoneCall className="h-4 w-4 text-[#355240]" />
          </div>
          <div className="mt-2 font-serif-display text-3xl font-bold text-[#1f1b18]">
            {stats.totalCalls}
          </div>
          <p className="mt-1 text-[11px] text-[#8a7a6c]">
            Finalized support calls
          </p>
        </div>

        <div className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#75675a]">
            <span>Share Resolved</span>
            <CheckCircle2 className="h-4 w-4 text-[#26573b]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-serif-display text-3xl font-bold text-[#26573b]">
              {isEmpty ? "—" : `${stats.shareResolvedPct}%`}
            </span>
            {!isEmpty && (
              <span className="rounded-full bg-[#edf6f0] px-2 py-0.5 font-mono text-xs font-semibold text-[#26573b]">
                {stats.shareResolvedLabel}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-[#8a7a6c]">
            {isEmpty ? "No calls yet" : "Excludes handed-off & failed calls"}
          </p>
        </div>

        <div className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#75675a]">
            <span>Human Handoffs</span>
            <UserCheck className="h-4 w-4 text-[#8a5818]" />
          </div>
          <div className="mt-2 font-serif-display text-3xl font-bold text-[#8a5818]">
            {isEmpty ? "—" : stats.handedOffCount}
          </div>
          <p className="mt-1 text-[11px] text-[#8a7a6c]">
            Escalated with ticket summary
          </p>
        </div>

        <div className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-[#75675a]">
            <span>Needs Follow-Up</span>
            <AlertTriangle className="h-4 w-4 text-[#8a5818]" />
          </div>
          <div className="mt-2 font-serif-display text-3xl font-bold text-[#8a5818]">
            {isEmpty ? "—" : stats.followupCalls.length}
          </div>
          <p className="mt-1 text-[11px] text-[#8a7a6c]">
            {isEmpty
              ? "Nothing pending"
              : `Handed off or unresolved (${stats.unresolvedCount} unresolved)`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Top Reasons */}
        <section className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-[#efe7dc] pb-3">
            <BarChart3 className="h-4 w-4 text-[#b86a5a]" />
            <h3 className="text-sm font-semibold text-[#1f1b18]">
              Top Contact Reasons
            </h3>
          </div>

          {stats.topReasons.length === 0 ? (
            <p className="mt-6 text-center text-xs text-[#8f8072]">
              No completed calls yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {stats.topReasons.map((reason) => (
                <div key={reason.intent}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#2b221c]">
                      {formatIntentLabel(reason.intent)}
                    </span>
                    <span className="font-mono text-[11px] text-[#6f6154]">
                      {reason.count} ({reason.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f3ece2]">
                    <div
                      className="h-full rounded-full bg-[#355240]"
                      style={{ width: `${reason.sharePct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Calls Needing Follow-Up */}
        <section className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#efe7dc] pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#8a5818]" />
              <h3 className="text-sm font-semibold text-[#1f1b18]">
                Calls Needing Follow-Up
              </h3>
            </div>
            <span className="text-[11px] text-[#75675a]">
              {stats.followupCalls.length} open item
              {stats.followupCalls.length === 1 ? "" : "s"}
            </span>
          </div>

          {stats.followupCalls.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-[#dfd3c3] bg-[#fcf9f4] p-6 text-center text-xs text-[#75675a]">
              {isEmpty
                ? "No calls recorded yet."
                : "All recorded calls were resolved without pending follow-up."}
            </div>
          ) : (
            <div className="mt-3.5 space-y-2.5">
              {stats.followupCalls.map((call) => {
                const rec = call.summary_record!;
                return (
                  <div
                    key={call.call_id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] p-3.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#355240]">
                          {call.call_id}
                        </span>
                        <span className="rounded-full border border-[#e3d7c6] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5e5043]">
                          {formatResolutionLabel(rec.resolution_status)}
                        </span>
                        {rec.order_id && (
                          <span className="font-mono text-[11px] text-[#7c461c]">
                            {rec.order_id}
                          </span>
                        )}
                        <span className="text-[11px] text-[#75675a]">
                          • {formatIntentLabel(rec.customer_intent)}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-[#3a2f26]">
                        {call.handoff?.summary || rec.call_summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenCall(call.call_id)}
                      className="shrink-0 cursor-pointer rounded-xl border border-[#dfd3c3] bg-white px-3 py-1.5 text-xs font-medium text-[#355240] transition hover:bg-[#f2f7f4]"
                    >
                      Inspect call
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Unanswered Questions */}
      <section className="rounded-3xl border border-[#e6dccf] bg-white/95 p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe7dc] pb-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#b86a5a]" />
            <div>
              <h3 className="text-sm font-semibold text-[#1f1b18]">
                Unanswered Questions
              </h3>
              <p className="text-[11px] text-[#75675a]">
                Skincare support questions not covered by current store policies.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-[#e3d7c6] bg-[#faf6f0] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#5e5043]">
            {unansweredCount} total
          </span>
        </div>

        {unansweredItems.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#dfd3c3] bg-[#fcf9f4] p-6 text-center text-xs text-[#75675a]">
            No unanswered support questions logged yet.
          </div>
        ) : (
          <div className="mt-3.5 space-y-2.5">
            {unansweredItems.map((item, idx) => (
              <div
                key={item.id ?? `${item.call_id}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] p-3.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-relaxed text-[#2b221c]">
                    {item.question}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#75675a]">
                    <span className="font-mono font-semibold text-[#355240]">
                      {item.call_id}
                    </span>
                    <span>•</span>
                    <span>{formatDisplayDateTime(item.created_at)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCall(item.call_id)}
                  className="shrink-0 cursor-pointer rounded-xl border border-[#dfd3c3] bg-white px-3 py-1.5 text-xs font-medium text-[#355240] transition hover:bg-[#f2f7f4]"
                >
                  View call
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
