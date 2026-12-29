import { describe, expect, it } from "vitest";
import { SEED_ORDERS } from "@/lib/policies";
import { HandoffRecord, OrderRecord } from "@/lib/types";
import { normalizeOrderId, normalizePhoneLast4 } from "@/lib/tools/normalize";
import {
  CallVerificationState,
  ToolRepository,
  cancelOrder,
  executeToolCall,
  getOrderDetails,
  transferToHuman,
} from "@/lib/tools/service";

class InMemoryToolRepo implements ToolRepository {
  orders: Map<string, OrderRecord>;
  calls: Map<string, CallVerificationState>;
  handoffs: HandoffRecord[] = [];
  logs: Array<{ callId: string; toolName: string }> = [];
  private nextHandoffId = 1;

  constructor(callId = "CALL-0001") {
    this.orders = new Map(
      SEED_ORDERS.map((o) => [o.order_id, { ...o }])
    );
    this.calls = new Map([
      [
        callId,
        { call_id: callId, verified_orders: [], last_order_id: null },
      ],
    ]);
  }

  async getOrderById(orderId: string): Promise<OrderRecord | null> {
    return this.orders.get(orderId) ?? null;
  }

  async cancelOrderIfProcessing(orderId: string): Promise<OrderRecord | null> {
    const existing = this.orders.get(orderId);
    if (!existing || existing.status !== "Processing") {
      return null;
    }
    const updated: OrderRecord = { ...existing, status: "Cancelled" };
    this.orders.set(orderId, updated);
    return updated;
  }

  async getCallState(callId: string): Promise<CallVerificationState | null> {
    return this.calls.get(callId) ?? null;
  }

  async markOrderVerified(callId: string, orderId: string): Promise<void> {
    const state = this.calls.get(callId);
    if (!state) return;
    if (!state.verified_orders.includes(orderId)) {
      state.verified_orders.push(orderId);
    }
    state.last_order_id = orderId;
  }

  async createHandoff(input: {
    callId: string;
    orderId: string | null;
    customerName: string | null;
    reason: string;
    summary: string;
  }): Promise<HandoffRecord> {
    const record: HandoffRecord = {
      id: this.nextHandoffId++,
      call_id: input.callId,
      order_id: input.orderId,
      customer_name: input.customerName,
      reason: input.reason,
      summary: input.summary,
      created_at: new Date().toISOString(),
    };
    this.handoffs.push(record);
    return record;
  }

  async recordToolExecution(input: {
    callId: string;
    toolName: string;
  }): Promise<void> {
    this.logs.push({ callId: input.callId, toolName: input.toolName });
  }
}

describe("spoken input normalization", () => {
  it("normalizes spoken order IDs", () => {
    expect(normalizeOrderId("ORD-103")).toBe("ORD-103");
    expect(normalizeOrderId("ORD 103")).toBe("ORD-103");
    expect(normalizeOrderId("order one zero three")).toBe("ORD-103");
    expect(normalizeOrderId("O R D one oh three")).toBe("ORD-103");
    expect(normalizeOrderId("103")).toBe("ORD-103");
    expect(normalizeOrderId("")).toBeNull();
    expect(normalizeOrderId("unknown")).toBeNull();
    expect(normalizeOrderId(null)).toBeNull();
  });

  it("normalizes spoken phone last-4 digits", () => {
    expect(normalizePhoneLast4("1177")).toBe("1177");
    expect(normalizePhoneLast4("11 77")).toBe("1177");
    expect(normalizePhoneLast4("one one seven seven")).toBe("1177");
    expect(normalizePhoneLast4("double one double seven")).toBe("1177");
    expect(normalizePhoneLast4("432")).toBeNull();
    expect(normalizePhoneLast4("abcd")).toBeNull();
  });
});

describe("get_order_details", () => {
  it("verifies matching spoken order ID and digits and records verification", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const res = await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD one zero three",
      phone_last4: "double one double seven",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect((res.order as { order_id: string }).order_id).toBe("ORD-103");
      expect((res.order as { customer_name: string }).customer_name).toBe(
        "Ananya Patel"
      );
    }
    expect(repo.calls.get("CALL-0001")?.verified_orders).toContain("ORD-103");
  });

  it("returns one identical generic error for wrong digits or missing order ID", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const wrongDigits = await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-101",
      phone_last4: "9999",
    });
    const missingOrder = await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-999",
      phone_last4: "4321",
    });

    expect(wrongDigits.ok).toBe(false);
    expect(missingOrder.ok).toBe(false);
    expect(wrongDigits).toEqual(missingOrder);
    expect(repo.calls.get("CALL-0001")?.verified_orders).toHaveLength(0);
  });

  it("returns INVALID_INPUT on bad or missing parameters without crashing", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const res = await getOrderDetails(repo, "CALL-0001", {
      order_id: "abc",
      phone_last4: "12",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error_code).toBe("INVALID_INPUT");
    }
  });
});

describe("cancel_order", () => {
  it("refuses cancellation if the call has not verified the order", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const res = await cancelOrder(repo, "CALL-0001", {
      order_id: "ORD-103",
      customer_confirmed: true,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error_code).toBe("NOT_VERIFIED");
    }
    expect(repo.orders.get("ORD-103")?.status).toBe("Processing");
  });

  it("refuses cancellation without explicit customer confirmation or on negative utterance", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-103",
      phone_last4: "1177",
    });

    const missingConfirm = await cancelOrder(repo, "CALL-0001", {
      order_id: "ORD-103",
      customer_confirmed: false,
    });
    expect(missingConfirm.ok).toBe(false);
    if (!missingConfirm.ok) {
      expect(missingConfirm.error_code).toBe("CONFIRMATION_REQUIRED");
    }

    const negativeUtterance = await cancelOrder(
      repo,
      "CALL-0001",
      { order_id: "ORD-103", customer_confirmed: true },
      "nahi wait mat karo"
    );
    expect(negativeUtterance.ok).toBe(false);
    if (!negativeUtterance.ok) {
      expect(negativeUtterance.error_code).toBe("CONFIRMATION_REQUIRED");
    }
    expect(repo.orders.get("ORD-103")?.status).toBe("Processing");
  });

  it("cancels a verified Processing order atomically and prevents double cancellation", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-103",
      phone_last4: "1177",
    });

    const [first, second] = await Promise.all([
      cancelOrder(
        repo,
        "CALL-0001",
        { order_id: "ORD-103", customer_confirmed: true },
        "yes please cancel it"
      ),
      cancelOrder(
        repo,
        "CALL-0001",
        { order_id: "ORD-103", customer_confirmed: true },
        "yes please cancel it"
      ),
    ]);

    const successes = [first, second].filter((r) => r.ok);
    const failures = [first, second].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    if (!failures[0].ok) {
      expect(failures[0].error_code).toBe("ALREADY_CANCELLED");
    }
    expect(repo.orders.get("ORD-103")?.status).toBe("Cancelled");

    const subsequentLookup = await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-103",
      phone_last4: "1177",
    });
    expect(subsequentLookup.ok).toBe(true);
    if (subsequentLookup.ok) {
      expect((subsequentLookup.order as { status: string }).status).toBe(
        "Cancelled"
      );
    }
  });

  it("refuses Shipped and Out for Delivery orders and explains refusal at door", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-101",
      phone_last4: "4321",
    });
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-105",
      phone_last4: "7345",
    });

    const outForDelivery = await cancelOrder(repo, "CALL-0001", {
      order_id: "ORD-101",
      customer_confirmed: true,
    });
    const shipped = await cancelOrder(repo, "CALL-0001", {
      order_id: "ORD-105",
      customer_confirmed: true,
    });

    expect(outForDelivery.ok).toBe(false);
    expect(shipped.ok).toBe(false);
    if (!outForDelivery.ok && !shipped.ok) {
      expect(outForDelivery.error_code).toBe("CANNOT_CANCEL_IN_TRANSIT");
      expect(outForDelivery.message.toLowerCase()).toContain("refuse");
      expect(shipped.error_code).toBe("CANNOT_CANCEL_IN_TRANSIT");
      expect(shipped.message.toLowerCase()).toContain("refuse");
    }
  });

  it("refuses Delivered orders", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-102",
      phone_last4: "8890",
    });

    const delivered = await cancelOrder(repo, "CALL-0001", {
      order_id: "ORD-102",
      customer_confirmed: true,
    });
    expect(delivered.ok).toBe(false);
    if (!delivered.ok) {
      expect(delivered.error_code).toBe("ALREADY_DELIVERED");
    }
  });
});

describe("transfer_to_human & dispatcher", () => {
  it("saves handoff and does not expose customer_name for unverified order IDs", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const res = await transferToHuman(repo, "CALL-0001", {
      order_id: "ORD-106",
      reason: "Damaged bottle",
      summary: "Customer says glass bottle arrived broken.",
    });

    expect(res.ok).toBe(true);
    expect(repo.handoffs).toHaveLength(1);
    expect(repo.handoffs[0].order_id).toBe("ORD-106");
    expect(repo.handoffs[0].customer_name).toBeNull();
  });

  it("attaches customer_name when the order was verified in this call", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    await getOrderDetails(repo, "CALL-0001", {
      order_id: "ORD-106",
      phone_last4: "2468",
    });
    const res = await transferToHuman(repo, "CALL-0001", {
      order_id: "ORD-106",
      reason: "Damaged bottle",
      summary: "Rose toner glass bottle arrived broken yesterday.",
    });

    expect(res.ok).toBe(true);
    expect(repo.handoffs[0].customer_name).toBe("Imran Khan");
  });

  it("handles missing inputs and unknown tools cleanly", async () => {
    const repo = new InMemoryToolRepo("CALL-0001");
    const badTransfer = await transferToHuman(repo, "CALL-0001", {
      reason: "",
      summary: "",
    });
    expect(badTransfer.ok).toBe(false);

    const unknown = await executeToolCall(repo, {
      callId: "CALL-0001",
      name: "refund_everything",
      args: {},
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error_code).toBe("UNKNOWN_TOOL");
    }
  });
});
