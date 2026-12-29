"use client";

import { UserCheck } from "lucide-react";
import { HandoffRecord } from "@/lib/types";

interface HandoffCardProps {
  handoff: HandoffRecord;
}

export function HandoffCard({ handoff }: HandoffCardProps) {
  return (
    <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-amber-800" />
          <h3 className="text-sm font-semibold text-amber-950">
            Human Handoff Created (Simulated)
          </h3>
        </div>
        <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
          {handoff.call_id}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs font-medium text-amber-800">Customer</dt>
          <dd className="text-stone-900">
            {handoff.customer_name || "Unverified customer"}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-amber-800">Order</dt>
          <dd className="text-stone-900">{handoff.order_id || "None"}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-amber-800">Reason</dt>
          <dd className="text-stone-900">{handoff.reason}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs font-medium text-amber-800">Summary</dt>
          <dd className="text-stone-900">{handoff.summary}</dd>
        </div>
      </dl>
    </section>
  );
}
