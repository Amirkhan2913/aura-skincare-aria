import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_VOICE_SETTINGS } from "@/lib/types";

const mockGenerateSummary = vi.fn();
const mockQueries: Array<{ sql: string; params?: unknown[] }> = [];

let mockCallRow: {
  call_id: string;
  started_at: string;
  ended_at: string | null;
  updated_at: string;
  status: string;
  verified_orders: string[];
  tools_used: string[];
  tool_logs: unknown[];
  last_order_id: string | null;
  handed_off_to_human: boolean;
  voice_settings: typeof DEFAULT_VOICE_SETTINGS;
  transcript: Array<{ id: string; speaker: string; text: string; timestamp: string }>;
  summary_record: Record<string, unknown> | null;
};

vi.mock("@/lib/call-summary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/call-summary")>();
  return {
    ...actual,
    generateStructuredCallSummary: (...args: unknown[]) =>
      mockGenerateSummary(...args),
  };
});

vi.mock("@/lib/db", () => ({
  ensureDbReady: async () => ({
    query: async (sql: string, params?: unknown[]) => {
      mockQueries.push({ sql, params });
      if (sql.includes("SET status = 'finalizing'")) {
        const canClaim =
          mockCallRow.status === "active" ||
          (mockCallRow.status === "completed" && mockCallRow.summary_record === null);
        if (!canClaim) {
          return { rowCount: 0, rows: [] };
        }
        mockCallRow = {
          ...mockCallRow,
          status: "finalizing",
          ended_at: mockCallRow.ended_at ?? new Date().toISOString(),
        };
        return { rowCount: 1, rows: [mockCallRow] };
      }
      if (sql.includes("WHERE (status = 'completed' AND summary_record IS NULL)")) {
        if (mockCallRow.status === "completed" && mockCallRow.summary_record === null) {
          return { rowCount: 1, rows: [{ call_id: mockCallRow.call_id, status: mockCallRow.status }] };
        }
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes("FROM handoffs")) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes("SET status = 'completed'")) {
        mockCallRow = {
          ...mockCallRow,
          status: "completed",
          summary_record: JSON.parse(String(params?.[2] ?? "null")),
        };
        return { rowCount: 1, rows: [mockCallRow] };
      }
      if (sql.includes("FROM calls") && sql.includes("WHERE call_id = $1")) {
        return { rowCount: 1, rows: [mockCallRow] };
      }
      return { rowCount: 0, rows: [] };
    },
  }),
  resetDemoOrders: async () => {},
}));

describe("finalizeCallSession idempotency", () => {
  beforeEach(() => {
    mockQueries.length = 0;
    mockGenerateSummary.mockReset();
    mockCallRow = {
      call_id: "CALL-0007",
      started_at: new Date().toISOString(),
      ended_at: null,
      updated_at: new Date().toISOString(),
      status: "active",
      verified_orders: ["ORD-103"],
      tools_used: ["get_order_details", "cancel_order"],
      tool_logs: [],
      last_order_id: "ORD-103",
      handed_off_to_human: false,
      voice_settings: DEFAULT_VOICE_SETTINGS,
      transcript: [
        { id: "1", speaker: "customer", text: "Cancel ORD-103", timestamp: "12:00:00" },
      ],
      summary_record: null,
    };
  });

  it("calls summary generator only once even when /api/calls/end runs twice concurrently", async () => {
    const { finalizeCallSession } = await import("@/lib/call-finalizer");

    mockGenerateSummary.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return {
        call_id: "CALL-0007",
        customer_intent: "CANCEL_ORDER",
        order_id: "ORD-103",
        customer_verified: true,
        resolution_status: "RESOLVED",
        tools_used: ["get_order_details", "cancel_order"],
        handed_off_to_human: false,
        language: "English",
        customer_sentiment: "NEUTRAL",
        voice_settings: { speed: 1, tone: "Friendly", reply_length: "Short" },
        call_summary: "Cancelled ORD-103.",
        needs_followup: false,
      };
    });

    const [first, second] = await Promise.all([
      finalizeCallSession({ callId: "CALL-0007" }),
      finalizeCallSession({ callId: "CALL-0007" }),
    ]);

    expect(mockGenerateSummary).toHaveBeenCalledTimes(1);
    expect([first.alreadyFinalized, second.alreadyFinalized].sort()).toEqual([
      false,
      true,
    ]);
    expect(first.call?.summary_record?.call_id).toBe("CALL-0007");
    expect(second.call?.summary_record?.call_id).toBe("CALL-0007");
  });

  it("backfills old calls stuck as completed with null summary_record", async () => {
    const { finalizeAbandonedCalls } = await import("@/lib/call-finalizer");

    mockCallRow = {
      ...mockCallRow,
      call_id: "CALL-0004",
      status: "completed",
      ended_at: new Date().toISOString(),
      summary_record: null,
    };

    mockGenerateSummary.mockResolvedValue({
      call_id: "CALL-0004",
      customer_intent: "OTHER",
      order_id: null,
      customer_verified: false,
      resolution_status: "UNRESOLVED",
      tools_used: [],
      handed_off_to_human: false,
      language: "Hindi",
      customer_sentiment: "NEUTRAL",
      voice_settings: { speed: 1, tone: "Friendly", reply_length: "Short" },
      call_summary: "Backfilled legacy call.",
      needs_followup: true,
    });

    const count = await finalizeAbandonedCalls(120);
    expect(count).toBe(1);
    expect(mockCallRow.status).toBe("completed");
    expect(mockCallRow.summary_record).not.toBeNull();
  });
});
