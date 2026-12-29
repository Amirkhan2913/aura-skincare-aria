"use client";

import { RotateCcw } from "lucide-react";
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
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Cancelled":
      return "bg-red-50 text-red-700 border-red-200";
    case "Delivered":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Out for Delivery":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Shipped":
      return "bg-purple-50 text-purple-700 border-purple-200";
    default:
      return "bg-stone-100 text-stone-700 border-stone-200";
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
    <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-stone-900">
            Test Helper — Sample Orders
          </h3>
          <p className="text-xs text-stone-500">
            Live database rows. Cancellations update here automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetDemoData}
          disabled={resetting}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
          {resetting ? "Resetting..." : "Reset demo data"}
        </button>
      </div>

      {dbError ? (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {dbError}
        </div>
      ) : loading ? (
        <p className="mt-4 text-xs text-stone-400">Loading sample orders...</p>
      ) : (
        <div className="mt-3 space-y-2">
          {orders.map((order) => (
            <div
              key={order.order_id}
              className="rounded-xl border border-stone-100 bg-stone-50/70 px-3 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-stone-900">
                  {order.order_id}{" "}
                  <span className="font-normal text-stone-600">
                    • {order.customer_name} (last 4:{" "}
                    <code className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[11px] text-stone-900">
                      {order.phone_last4}
                    </code>
                    )
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusPillClass(
                    order.status
                  )}`}
                >
                  {order.status}
                </span>
              </div>
              <div className="mt-1 text-stone-700">
                {order.item} • {order.value_text}
              </div>
              <div className="mt-0.5 text-[11px] text-stone-500">
                {order.notes}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
