"use client";

import { UserCheck } from "lucide-react";
import { HandoffRecord } from "@/lib/types";

interface HandoffCardProps {
  handoff: HandoffRecord;
}

export function HandoffCard({ handoff }: HandoffCardProps) {
  return (
    <section className="rounded-3xl border border-[#e8c6a8] bg-gradient-to-br from-[#fff8f0] to-[#fdf0e3] p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f3d9bf] text-[#8a4d1e]">
            <UserCheck className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#5a3011]">
              Human Specialist Handoff
            </h3>
            <p className="text-[11px] text-[#8d5932]">
              Simulated ticket created so customer never repeats themselves
            </p>
          </div>
        </div>
        <span className="rounded-full border border-[#e4be9c] bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#7c461c]">
          {handoff.call_id}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
        <div className="rounded-2xl border border-[#eed7c1] bg-white/75 px-3.5 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-[#94623c]">
            Customer
          </dt>
          <dd className="mt-0.5 font-medium text-[#2b221c]">
            {handoff.customer_name || "Unverified customer"}
          </dd>
        </div>
        <div className="rounded-2xl border border-[#eed7c1] bg-white/75 px-3.5 py-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-[#94623c]">
            Order ID
          </dt>
          <dd className="mt-0.5 font-mono text-xs font-semibold text-[#2b221c]">
            {handoff.order_id || "None"}
          </dd>
        </div>
        <div className="rounded-2xl border border-[#eed7c1] bg-white/75 px-3.5 py-2 sm:col-span-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-[#94623c]">
            Reason
          </dt>
          <dd className="mt-0.5 text-xs font-medium text-[#2b221c]">
            {handoff.reason}
          </dd>
        </div>
        <div className="rounded-2xl border border-[#eed7c1] bg-white/75 px-3.5 py-2 sm:col-span-2">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-[#94623c]">
            Context Summary
          </dt>
          <dd className="mt-0.5 text-xs leading-relaxed text-[#3a2f26]">
            {handoff.summary}
          </dd>
        </div>
      </dl>
    </section>
  );
}
