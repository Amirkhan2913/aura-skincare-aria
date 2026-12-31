"use client";

import { Package, RotateCcw } from "lucide-react";
import { OrderRecord } from "@/lib/types";

interface TestHelperBoxProps {
  orders: OrderRecord[];
  loading: boolean;
  resetting: boolean;
  dbError: string | null;
  onResetDemoData: () => void;
  onRetry: () => void;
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
  onRetry,
}: TestHelperBoxProps) {
  return (
    <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-4 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-[#355240]" />
          <div>
            <h3 className="text-sm font-semibold text-[#1f1b18]">
              Sample Orders
            </h3>
            <p className="text-[11px] text-[#75675a]">
              Live DB rows • resets orders only
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetDemoData}
          disabled={resetting}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#dfd3c3] bg-[#faf6f0] px-2.5 py-1 text-xs font-medium text-[#3e342c] transition hover:bg-[#f2eadf] disabled:opacity-50"
        >
          <RotateCcw className={`h-3 w-3 ${resetting ? "animate-spin" : ""}`} />
          {resetting ? "Resetting..." : "Reset demo data"}
        </button>
      </div>

      {dbError ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#ebc2b9] bg-[#fdf2f0] p-2.5 text-xs text-[#7d2e22]">
          <span className="min-w-0 flex-1 leading-relaxed">{dbError}</span>
          <button
            type="button"
            onClick={onRetry}
            disabled={loading}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#e3b5aa] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7d2e22] transition hover:bg-[#faf0ee] disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            Retry
          </button>
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-label="Loading sample orders"
          className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          <span className="sr-only">Loading sample orders...</span>
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-2.5 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="h-3 w-14 animate-pulse rounded bg-[#e6dccf] motion-reduce:animate-none" />
                  <div className="h-3 w-9 animate-pulse rounded bg-[#ede4d8] motion-reduce:animate-none" />
                </div>
                <div className="h-3.5 w-14 animate-pulse rounded-full bg-[#e6dccf] motion-reduce:animate-none" />
              </div>
              <div className="mt-2 h-2.5 w-4/5 animate-pulse rounded bg-[#ede4d8] motion-reduce:animate-none" />
              <div className="mt-1.5 h-2 w-3/5 animate-pulse rounded bg-[#f1e9de] motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {orders.map((order) => (
            <div
              key={order.order_id}
              title={`${order.value_text} • ${order.notes}`}
              className="rounded-2xl border border-[#ede4d8] bg-[#fcf9f4] px-2.5 py-2 text-[11px] transition hover:border-[#dccfbe]"
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 font-semibold text-[#1f1b18]">
                  <span className="font-mono text-[#355240]">
                    {order.order_id}
                  </span>
                  <code
                    title="Last 4 phone digits"
                    className="rounded border border-[#e3d7c6] bg-white px-1 py-0.2 font-mono text-[10px] text-[#5e5043]"
                  >
                    {order.phone_last4}
                  </code>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.2 text-[9px] font-semibold ${statusPillClass(
                    order.status
                  )}`}
                >
                  {order.status}
                </span>
              </div>
              <div className="mt-1 truncate font-medium text-[#3a3129]">
                {order.customer_name} • {order.item}
              </div>
              <div className="truncate text-[10px] text-[#7c6e60]">
                {order.value_text} • {order.notes}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
