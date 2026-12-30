import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import {
  listCallsWithHandoffs,
  listUnansweredQuestionsSummary,
} from "@/lib/call-finalizer";
import { computeDashboardStats } from "@/lib/dashboard-stats";

export async function GET() {
  try {
    const [calls, unanswered] = await Promise.all([
      listCallsWithHandoffs(),
      listUnansweredQuestionsSummary(100),
    ]);
    const dashboard = computeDashboardStats(calls, unanswered);
    return NextResponse.json({ calls, dashboard });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load calls.");
  }
}
