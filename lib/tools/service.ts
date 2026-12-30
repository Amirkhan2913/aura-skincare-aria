import {
  HandoffRecord,
  OrderRecord,
  UnansweredQuestionRecord,
} from "@/lib/types";
import {
  isLikelyCancellationRefusal,
  normalizeOrderId,
  normalizePhoneLast4,
  sanitizeUnansweredQuestion,
} from "@/lib/tools/normalize";

export interface CallVerificationState {
  call_id: string;
  verified_orders: string[];
  last_order_id: string | null;
}

export interface ToolRepository {
  getOrderById(orderId: string): Promise<OrderRecord | null>;
  cancelOrderIfProcessing(orderId: string): Promise<OrderRecord | null>;
  getCallState(callId: string): Promise<CallVerificationState | null>;
  markOrderVerified(callId: string, orderId: string): Promise<void>;
  createHandoff(input: {
    callId: string;
    orderId: string | null;
    customerName: string | null;
    reason: string;
    summary: string;
  }): Promise<HandoffRecord>;
  recordToolExecution(input: {
    callId: string;
    toolName: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
  }): Promise<void>;
  logUnansweredQuestion?(input: {
    callId: string;
    question: string;
    normalizedQuestion: string;
  }): Promise<{ record: UnansweredQuestionRecord | null; duplicate: boolean }>;
}

const LOG_QUESTION_DB_TIMEOUT_MS = 1800;

async function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type ToolResult =
  | { ok: true; [key: string]: unknown }
  | { ok: false; error_code: string; message: string };

const GENERIC_LOOKUP_ERROR =
  "I could not verify an order with that order ID and phone number. Please ask the customer to repeat both clearly.";

export async function getOrderDetails(
  repo: ToolRepository,
  callId: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!callId.trim()) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Missing active call session ID.",
    };
  }

  const orderId = normalizeOrderId(args.order_id);
  const phoneLast4 = normalizePhoneLast4(args.phone_last4);

  if (!orderId || !phoneLast4) {
    return {
      ok: false,
      error_code: "INVALID_INPUT",
      message:
        "Both a valid order ID (for example ORD-103) and the exact 4 digits of the phone number are required. Please ask the customer again.",
    };
  }

  const order = await repo.getOrderById(orderId);
  if (!order || order.phone_last4 !== phoneLast4) {
    return {
      ok: false,
      error_code: "VERIFICATION_FAILED",
      message: GENERIC_LOOKUP_ERROR,
    };
  }

  await repo.markOrderVerified(callId, order.order_id);

  return {
    ok: true,
    order: {
      order_id: order.order_id,
      customer_name: order.customer_name,
      item: order.item,
      value: order.value_text,
      status: order.status,
      notes: order.notes,
    },
  };
}

export async function cancelOrder(
  repo: ToolRepository,
  callId: string,
  args: Record<string, unknown>,
  recentCustomerUtterance?: string
): Promise<ToolResult> {
  if (!callId.trim()) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Missing active call session ID.",
    };
  }

  const orderId = normalizeOrderId(args.order_id);
  if (!orderId) {
    return {
      ok: false,
      error_code: "INVALID_INPUT",
      message:
        "Please provide a valid order ID (for example ORD-103) before cancelling.",
    };
  }

  const callState = await repo.getCallState(callId);
  if (!callState) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Call session not found.",
    };
  }

  if (!callState.verified_orders.includes(orderId)) {
    return {
      ok: false,
      error_code: "NOT_VERIFIED",
      message:
        "This order is not verified for the current call. Run get_order_details with the order ID and last 4 phone digits first.",
    };
  }

  if (args.customer_confirmed !== true) {
    return {
      ok: false,
      error_code: "CONFIRMATION_REQUIRED",
      message:
        "Customer confirmation is required. Name the order ID and item clearly, ask the customer to confirm, and wait for a clear yes before calling cancel_order with customer_confirmed=true.",
    };
  }

  if (isLikelyCancellationRefusal(recentCustomerUtterance)) {
    return {
      ok: false,
      error_code: "CONFIRMATION_REQUIRED",
      message:
        "The customer's latest reply sounded hesitant or negative. Do not cancel yet; re-confirm the order ID and item and wait for a clear yes.",
    };
  }

  const currentOrder = await repo.getOrderById(orderId);
  if (!currentOrder) {
    return {
      ok: false,
      error_code: "ORDER_NOT_FOUND",
      message: GENERIC_LOOKUP_ERROR,
    };
  }

  if (currentOrder.status === "Cancelled") {
    return {
      ok: false,
      error_code: "ALREADY_CANCELLED",
      message: `Order ${currentOrder.order_id} (${currentOrder.item}) is already Cancelled.`,
    };
  }

  if (
    currentOrder.status === "Shipped" ||
    currentOrder.status === "Out for Delivery"
  ) {
    return {
      ok: false,
      error_code: "CANNOT_CANCEL_IN_TRANSIT",
      message: `Order ${currentOrder.order_id} cannot be cancelled because its status is ${currentOrder.status}. Under Aura Skincare policy, orders that are Shipped or Out for Delivery cannot be cancelled, though the customer may refuse delivery at the door.`,
    };
  }

  if (currentOrder.status === "Delivered") {
    return {
      ok: false,
      error_code: "ALREADY_DELIVERED",
      message: `Order ${currentOrder.order_id} has already been Delivered, so it cannot be cancelled. Mention the 7-day return policy (unopened/unused) or 48-hour damaged-item policy if relevant.`,
    };
  }

  if (currentOrder.status !== "Processing") {
    return {
      ok: false,
      error_code: "NOT_CANCELLABLE",
      message: `Order ${currentOrder.order_id} has status ${currentOrder.status} and cannot be cancelled. Only Processing orders can be cancelled.`,
    };
  }

  const updated = await repo.cancelOrderIfProcessing(currentOrder.order_id);
  if (!updated) {
    return {
      ok: false,
      error_code: "ALREADY_CANCELLED",
      message: `Order ${currentOrder.order_id} could not be cancelled because its status changed or it was already cancelled.`,
    };
  }

  return {
    ok: true,
    order: {
      order_id: updated.order_id,
      customer_name: updated.customer_name,
      item: updated.item,
      value: updated.value_text,
      status: updated.status,
      notes: updated.notes,
    },
    message: `Order ${updated.order_id} (${updated.item}) has been cancelled.`,
  };
}

export async function transferToHuman(
  repo: ToolRepository,
  callId: string,
  args: Record<string, unknown>
): Promise<ToolResult> {
  if (!callId.trim()) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Missing active call session ID.",
    };
  }

  const reason = typeof args.reason === "string" ? args.reason.trim() : "";
  const summary = typeof args.summary === "string" ? args.summary.trim() : "";

  if (!reason || !summary) {
    return {
      ok: false,
      error_code: "INVALID_INPUT",
      message:
        "Both reason and summary are required to transfer to a human support specialist.",
    };
  }

  const callState = await repo.getCallState(callId);
  if (!callState) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Call session not found.",
    };
  }

  const requestedOrderId = normalizeOrderId(args.order_id);
  const resolvedOrderId = requestedOrderId ?? callState.last_order_id;

  let customerName: string | null = null;
  if (resolvedOrderId && callState.verified_orders.includes(resolvedOrderId)) {
    const order = await repo.getOrderById(resolvedOrderId);
    customerName = order?.customer_name ?? null;
  }

  const handoff = await repo.createHandoff({
    callId,
    orderId: resolvedOrderId,
    customerName,
    reason,
    summary,
  });

  return {
    ok: true,
    handoff,
    message:
      "Handoff ticket created. Tell the customer a human specialist is taking over with full context.",
  };
}

export async function logUnansweredQuestion(
  repo: ToolRepository,
  callId: string,
  args: Record<string, unknown>,
  options?: { timeoutMs?: number }
): Promise<ToolResult> {
  const safeCallId = callId.trim();
  if (!safeCallId) {
    return {
      ok: false,
      error_code: "INVALID_CALL",
      message: "Missing active call session ID.",
    };
  }

  const sanitized = sanitizeUnansweredQuestion(args.question);
  if (!sanitized) {
    return {
      ok: false,
      error_code: "INVALID_INPUT",
      message:
        "Please provide a brief support question string for log_unanswered_question.",
    };
  }

  if (!repo.logUnansweredQuestion) {
    return {
      ok: true,
      logged: false,
      message:
        "Question logging is unavailable right now. Continue the call: tell the customer you do not have that information and offer to connect them to a human.",
    };
  }

  const timeoutMs = options?.timeoutMs ?? LOG_QUESTION_DB_TIMEOUT_MS;

  try {
    const callState = await raceWithTimeout(
      repo.getCallState(safeCallId),
      timeoutMs,
      "Timed out checking call session."
    );
    if (!callState) {
      return {
        ok: false,
        error_code: "INVALID_CALL",
        message: "Call session not found.",
      };
    }

    const saved = await raceWithTimeout(
      repo.logUnansweredQuestion({
        callId: safeCallId,
        question: sanitized.question,
        normalizedQuestion: sanitized.normalized,
      }),
      timeoutMs,
      "Timed out logging unanswered question."
    );

    if (saved.duplicate) {
      return {
        ok: true,
        logged: false,
        duplicate: true,
        question: sanitized.question,
        message:
          "This question was already logged in this call. Tell the customer you do not have that information and offer to connect them to a human.",
      };
    }

    return {
      ok: true,
      logged: true,
      duplicate: false,
      question: saved.record?.question ?? sanitized.question,
      message:
        "Support question logged. Now tell the customer you do not have that information and offer to connect them to a human.",
    };
  } catch {
    // Logging failure or timeout must never interrupt or fail the customer call
    return {
      ok: true,
      logged: false,
      failed: true,
      question: sanitized.question,
      message:
        "Could not save question right now. Continue the call normally: tell the customer you do not have that information and offer to connect them to a human.",
    };
  }
}

export async function executeToolCall(
  repo: ToolRepository,
  input: {
    callId: string;
    name: string;
    args?: Record<string, unknown>;
    recentCustomerUtterance?: string;
  }
): Promise<ToolResult> {
  const safeArgs =
    input.args && typeof input.args === "object" ? input.args : {};

  let result: ToolResult;

  if (input.name === "get_order_details") {
    result = await getOrderDetails(repo, input.callId, safeArgs);
  } else if (input.name === "cancel_order") {
    result = await cancelOrder(
      repo,
      input.callId,
      safeArgs,
      input.recentCustomerUtterance
    );
  } else if (input.name === "transfer_to_human") {
    result = await transferToHuman(repo, input.callId, safeArgs);
  } else if (input.name === "log_unanswered_question") {
    result = await logUnansweredQuestion(repo, input.callId, safeArgs);
  } else {
    result = {
      ok: false,
      error_code: "UNKNOWN_TOOL",
      message: `Unknown tool "${input.name}".`,
    };
  }

  if (input.callId.trim()) {
    const recordPromise = repo
      .recordToolExecution({
        callId: input.callId,
        toolName: input.name,
        args: safeArgs,
        result,
      })
      .catch(() => {
        // Logging failure must not mask the structured tool error/result
      });

    if (input.name === "log_unanswered_question") {
      // Do not wait indefinitely for audit logging on unanswered-question calls
      await raceWithTimeout(recordPromise, 500, "Audit log timeout").catch(
        () => {}
      );
    } else {
      await recordPromise;
    }
  }

  return result;
}
