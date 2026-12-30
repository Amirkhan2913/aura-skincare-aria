import {
  CustomerIntent,
  DashboardReasonStat,
  DashboardStats,
  StoredCallRecord,
  UnansweredQuestionRecord,
} from "@/lib/types";

export function computeDashboardStats(
  calls: StoredCallRecord[],
  unanswered?: {
    totalCount: number;
    items: UnansweredQuestionRecord[];
  }
): DashboardStats {
  const completedCalls = calls.filter((c) => c.summary_record !== null);
  const totalCalls = completedCalls.length;

  let resolvedCount = 0;
  let handedOffCount = 0;
  let unresolvedCount = 0;
  const intentCounts = new Map<CustomerIntent, number>();
  const followupCalls: StoredCallRecord[] = [];

  for (const call of completedCalls) {
    const rec = call.summary_record!;
    if (rec.resolution_status === "RESOLVED") {
      resolvedCount++;
    } else if (rec.resolution_status === "HANDED_OFF") {
      handedOffCount++;
    } else {
      unresolvedCount++;
    }

    const prev = intentCounts.get(rec.customer_intent) ?? 0;
    intentCounts.set(rec.customer_intent, prev + 1);

    const needsFollowUp =
      rec.needs_followup === true ||
      rec.resolution_status !== "RESOLVED" ||
      rec.handed_off_to_human ||
      rec.summary_failed === true;

    if (needsFollowUp) {
      followupCalls.push(call);
    }
  }

  const shareResolvedPct =
    totalCalls === 0 ? 0 : Math.round((resolvedCount / totalCalls) * 100);
  const shareResolvedLabel = `${resolvedCount} of ${totalCalls}`;

  const topReasons: DashboardReasonStat[] = Array.from(intentCounts.entries())
    .map(([intent, count]) => ({
      intent,
      count,
      sharePct: totalCalls === 0 ? 0 : Math.round((count / totalCalls) * 100),
    }))
    .sort((a, b) => b.count - a.count || a.intent.localeCompare(b.intent));

  return {
    totalCalls,
    resolvedCount,
    handedOffCount,
    unresolvedCount,
    shareResolvedPct,
    shareResolvedLabel,
    topReasons,
    followupCalls,
    unansweredQuestionsCount:
      unanswered?.totalCount ?? (unanswered?.items.length ?? 0),
    unansweredQuestions: unanswered?.items ?? [],
  };
}
