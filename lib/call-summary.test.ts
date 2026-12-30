import { describe, expect, it } from "vitest";
import {
  buildStructuredCallRecord,
  resolveCallOrderIds,
} from "@/lib/call-summary";
import { computeDashboardStats } from "@/lib/dashboard-stats";
import { DEFAULT_VOICE_SETTINGS, StoredCallRecord } from "@/lib/types";

describe("resolveCallOrderIds", () => {
  it("handles zero, single, and multiple orders deterministically", () => {
    expect(
      resolveCallOrderIds({
        verified_orders: [],
        last_order_id: null,
        handoff_order_id: null,
      })
    ).toEqual({ order_id: null, order_ids: [] });

    expect(
      resolveCallOrderIds({
        verified_orders: ["ORD-103"],
        last_order_id: "ORD-103",
        handoff_order_id: null,
      })
    ).toEqual({ order_id: "ORD-103", order_ids: ["ORD-103"] });

    expect(
      resolveCallOrderIds({
        verified_orders: ["ORD-101", "ORD-103"],
        last_order_id: "ORD-103",
        handoff_order_id: null,
      })
    ).toEqual({ order_id: "ORD-103", order_ids: ["ORD-101", "ORD-103"] });
  });
});

describe("buildStructuredCallRecord", () => {
  it("enforces server facts: handed-off call is never RESOLVED", () => {
    const record = buildStructuredCallRecord({
      facts: {
        call_id: "CALL-0008",
        verified_orders: ["ORD-106"],
        last_order_id: "ORD-106",
        handoff_order_id: "ORD-106",
        tools_used: ["get_order_details", "transfer_to_human"],
        handed_off_to_human: true,
        voice_settings: DEFAULT_VOICE_SETTINGS,
      },
      modelOutput: {
        customer_intent: "DAMAGED_ITEM",
        // Even if model hallucinates RESOLVED, server facts force HANDED_OFF
        resolution_status: "RESOLVED",
        language: "Hinglish",
        customer_sentiment: "FRUSTRATED",
        call_summary: "Broken rose toner bottle reported within 48 hours.",
      },
      summaryFailed: false,
    });

    expect(record.resolution_status).toBe("HANDED_OFF");
    expect(record.handed_off_to_human).toBe(true);
    expect(record.customer_verified).toBe(true);
    expect(record.tools_used).toEqual([
      "get_order_details",
      "transfer_to_human",
    ]);
    expect(record.needs_followup).toBe(true);
  });

  it("forces UNRESOLVED and needs_followup when summary fails", () => {
    const record = buildStructuredCallRecord({
      facts: {
        call_id: "CALL-0009",
        verified_orders: [],
        last_order_id: null,
        tools_used: [],
        handed_off_to_human: false,
        voice_settings: { ...DEFAULT_VOICE_SETTINGS, speed: 1.15 },
      },
      modelOutput: null,
      summaryFailed: true,
    });

    expect(record.resolution_status).toBe("UNRESOLVED");
    expect(record.summary_failed).toBe(true);
    expect(record.needs_followup).toBe(true);
    expect(record.customer_intent).toBe("OTHER");
    expect(record.language).toBe("OTHER");
    expect(record.customer_sentiment).toBe("OTHER");
    expect(record.voice_settings.speed).toBe(1.15);
  });

  it("marks dropped (abandoned) calls as UNRESOLVED and needing follow-up", () => {
    const record = buildStructuredCallRecord({
      facts: {
        call_id: "CALL-0012",
        verified_orders: ["ORD-101"],
        last_order_id: "ORD-101",
        tools_used: ["get_order_details"],
        handed_off_to_human: false,
        voice_settings: DEFAULT_VOICE_SETTINGS,
        abandoned: true,
      },
      modelOutput: {
        customer_intent: "ORDER_STATUS",
        resolution_status: "RESOLVED",
        language: "English",
        customer_sentiment: "NEUTRAL",
        call_summary: "Customer verified ORD-101 before the connection dropped.",
      },
      summaryFailed: false,
    });

    expect(record.resolution_status).toBe("UNRESOLVED");
    expect(record.needs_followup).toBe(true);
    expect(record.order_id).toBe("ORD-101");
  });
});

describe("computeDashboardStats", () => {
  it("handles zero calls safely", () => {
    const stats = computeDashboardStats([]);
    expect(stats.totalCalls).toBe(0);
    expect(stats.shareResolvedPct).toBe(0);
    expect(stats.shareResolvedLabel).toBe("0 of 0");
    expect(stats.topReasons).toEqual([]);
    expect(stats.followupCalls).toEqual([]);
  });

  it("calculates share resolved with raw numbers and identifies follow-ups", () => {
    const makeCall = (
      id: string,
      intent: "CANCEL_ORDER" | "DAMAGED_ITEM" | "OTHER",
      resolution: "RESOLVED" | "HANDED_OFF" | "UNRESOLVED",
      handedOff = false
    ): StoredCallRecord => ({
      call_id: id,
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
      status: "completed",
      verified_orders: [],
      tools_used: [],
      tool_logs: [],
      last_order_id: null,
      handed_off_to_human: handedOff,
      voice_settings: DEFAULT_VOICE_SETTINGS,
      transcript: [],
      summary_record: {
        call_id: id,
        customer_intent: intent,
        order_id: null,
        customer_verified: false,
        resolution_status: resolution,
        tools_used: [],
        handed_off_to_human: handedOff,
        language: "English",
        customer_sentiment: "NEUTRAL",
        voice_settings: {
          speed: 1,
          tone: "Friendly",
          reply_length: "Short",
        },
        call_summary: "Test",
        needs_followup: resolution !== "RESOLVED" || handedOff,
      },
    });

    const stats = computeDashboardStats([
      makeCall("CALL-1", "CANCEL_ORDER", "RESOLVED"),
      makeCall("CALL-2", "CANCEL_ORDER", "RESOLVED"),
      makeCall("CALL-3", "OTHER", "RESOLVED"),
      makeCall("CALL-4", "DAMAGED_ITEM", "HANDED_OFF", true),
      makeCall("CALL-5", "OTHER", "UNRESOLVED"),
    ]);

    expect(stats.totalCalls).toBe(5);
    expect(stats.resolvedCount).toBe(3);
    expect(stats.shareResolvedPct).toBe(60);
    expect(stats.shareResolvedLabel).toBe("3 of 5");
    expect(stats.topReasons[0].intent).toBe("CANCEL_ORDER");
    expect(stats.topReasons[0].count).toBe(2);
    expect(stats.followupCalls.map((c) => c.call_id)).toEqual([
      "CALL-4",
      "CALL-5",
    ]);
    expect(stats.unansweredQuestionsCount).toBe(0);
    expect(stats.unansweredQuestions).toEqual([]);

    const withQuestions = computeDashboardStats([], {
      totalCount: 1,
      items: [
        {
          id: 7,
          call_id: "CALL-5",
          question: "Do you have a student discount?",
          created_at: "2026-12-30T10:00:00.000Z",
        },
      ],
    });
    expect(withQuestions.unansweredQuestionsCount).toBe(1);
    expect(withQuestions.unansweredQuestions[0].call_id).toBe("CALL-5");
  });
});
