import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { listCallsWithHandoffs } from "@/lib/call-finalizer";
import { computeDashboardStats } from "@/lib/dashboard-stats";

export async function GET() {
  try {
    const calls = await listCallsWithHandoffs();
    const dashboard = computeDashboardStats(calls);
    return NextResponse.json({ calls, dashboard });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load calls.");
  }
}
