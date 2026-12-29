"use client";

import { Package, RotateCcw } from "lucide-react";
import { OrderRecord } from "@/lib/types";

interface TestHelperBoxProps {
  orders: OrderRecord[];
  loading: boolean;
  resetting: boolean;
  dbError: string | null;
  onResetDemoData: () => void;
}

function statusPillClass(status: string): string {
  switch (status) {
    case "Processing":
      return "bg-[#eef4fa] text-[#28527a] border-[#cde0f2]";
    case "Cancelled":
      return "bg-[#fdf0ee] text-[#9e3f32] border-[#efc7c0]";
    case "Delivered":
      return "bg-[#edf6f0] text-[#26573b] border-[#c8e3d2]";
    case "Out for Delivery":
      return "bg-[#fdf6ea] text-[#8a5818] border-[#eed6b0]";
    case "Shipped":
      return "bg-[#f4effa] text-[#5c3e82] border-[#dccfed]";
    default:
      return "bg-[#f3ece2] text-[#5e5248] border-[#e2d6c6]";
  }
}

export function TestHelperBox({
  orders,
  loading,
  resetting,
  dbError,
  onResetDemoData,
}: TestHelperBoxProps) {
  return (
    <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-5 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-[#355240]" />
          <div>
            <h3 className="text-sm font-semibold text-[#1f1b18]">
              Sample Orders Desk
            </h3>
            <p className="text-[11px] text-[#75675a]">
              Live database state — updates when Aria verifies or cancels.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetDemoData}
          disabled={resetting}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dfd3c3] bg-[#faf6f0] px-3 py-1.5 text-xs font-medium text-[#3e342c] transition hover:bg-[#f2eadf] disabled:opacity-50"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
          {resetting ? "Resetting..." : "Reset demo data"}
        </button>
      </div>

      {dbError ? (
        <div className="mt-3 rounded-2xl border border-[#ebc2b9] bg-[#fdf2f0] p-3 text-xs text-[#7d2e22]">
          {dbError}
        </div>
      ) : loading ? (
        <p className="mt-4 text-xs text-[#8f8072]">Loading sample orders...</p>
      ) : (
        <div className="mt-3.5 space-y-2.5">
          {orders.map((order) => (
            <div
              key={order.order_id}
              className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-3.5 py-2.5 text-xs transition hover:border-[#dccfbe]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#1f1b18]">
                  <span className="font-mono text-[11px] text-[#355240]">
                    {order.order_id}
                  </span>
                  <span className="text-[#c5b7a6]">•</span>
                  <span>{order.customer_name}</span>
                  <code className="rounded-md border border-[#e3d7c6] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5e5043]">
                    {order.phone_last4}
                  </code>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusPillClass(
                    order.status
                  )}`}
                >
                  {order.status}
                </span>
              </div>
              <div className="mt-1 font-medium text-[#423830]">
                {order.item} <span className="text-[#998979]">•</span>{" "}
                {order.value_text}
              </div>
              <div className="mt-0.5 text-[11px] text-[#7c6e60]">
                {order.notes}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
