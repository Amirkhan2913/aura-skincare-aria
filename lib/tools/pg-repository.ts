import { ensureDbReady } from "@/lib/db";
import {
  HandoffRecord,
  OrderRecord,
  UnansweredQuestionRecord,
} from "@/lib/types";
import { CallVerificationState, ToolRepository } from "@/lib/tools/service";

export class PostgresToolRepository implements ToolRepository {
  async getOrderById(orderId: string): Promise<OrderRecord | null> {
    const pool = await ensureDbReady();
    const res = await pool.query<OrderRecord>(
      `SELECT order_id, customer_name, phone_last4, item, value_text, status, notes, updated_at
       FROM orders
       WHERE order_id = $1`,
      [orderId]
    );
    return res.rows[0] ?? null;
  }

  async cancelOrderIfProcessing(orderId: string): Promise<OrderRecord | null> {
    const pool = await ensureDbReady();
    const res = await pool.query<OrderRecord>(
      `UPDATE orders
       SET status = 'Cancelled', updated_at = NOW()
       WHERE order_id = $1 AND status = 'Processing'
       RETURNING order_id, customer_name, phone_last4, item, value_text, status, notes, updated_at`,
      [orderId]
    );
    return res.rows[0] ?? null;
  }

  async getCallState(callId: string): Promise<CallVerificationState | null> {
    const pool = await ensureDbReady();
    const res = await pool.query<{
      call_id: string;
      verified_orders: string[];
      last_order_id: string | null;
    }>(
      `SELECT call_id, verified_orders, last_order_id
       FROM calls
       WHERE call_id = $1`,
      [callId]
    );
    return res.rows[0] ?? null;
  }

  async markOrderVerified(callId: string, orderId: string): Promise<void> {
    const pool = await ensureDbReady();
    await pool.query(
      `UPDATE calls
       SET verified_orders = CASE
             WHEN verified_orders @> to_jsonb($2::text) THEN verified_orders
             ELSE verified_orders || to_jsonb($2::text)
           END,
           last_order_id = $2,
           updated_at = NOW()
       WHERE call_id = $1`,
      [callId, orderId]
    );
  }

  async createHandoff(input: {
    callId: string;
    orderId: string | null;
    customerName: string | null;
    reason: string;
    summary: string;
  }): Promise<HandoffRecord> {
    const pool = await ensureDbReady();
    const res = await pool.query<HandoffRecord>(
      `INSERT INTO handoffs (call_id, order_id, customer_name, reason, summary)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, call_id, order_id, customer_name, reason, summary, created_at`,
      [
        input.callId,
        input.orderId,
        input.customerName,
        input.reason,
        input.summary,
      ]
    );

    await pool.query(
      `UPDATE calls
       SET handed_off_to_human = TRUE,
           last_order_id = COALESCE($2, last_order_id),
           updated_at = NOW()
       WHERE call_id = $1`,
      [input.callId, input.orderId]
    );

    return res.rows[0];
  }

  async recordToolExecution(input: {
    callId: string;
    toolName: string;
    args: Record<string, unknown>;
    result: Record<string, unknown>;
  }): Promise<void> {
    const pool = await ensureDbReady();
    const logEntry = {
      name: input.toolName,
      args: input.args,
      result: input.result,
      timestamp: new Date().toISOString(),
    };

    await pool.query(
      `UPDATE calls
       SET tools_used = CASE
             WHEN tools_used @> to_jsonb($2::text) THEN tools_used
             ELSE tools_used || to_jsonb($2::text)
           END,
           tool_logs = tool_logs || jsonb_build_array($3::jsonb),
           updated_at = NOW()
       WHERE call_id = $1`,
      [input.callId, input.toolName, JSON.stringify(logEntry)]
    );
  }

  async logUnansweredQuestion(input: {
    callId: string;
    question: string;
    normalizedQuestion: string;
  }): Promise<{ record: UnansweredQuestionRecord | null; duplicate: boolean }> {
    const pool = await ensureDbReady();
    const res = await pool.query<UnansweredQuestionRecord>(
      `INSERT INTO unanswered_questions (call_id, question, normalized_question)
       VALUES ($1, $2, $3)
       ON CONFLICT (call_id, normalized_question) DO NOTHING
       RETURNING id, call_id, question, created_at`,
      [input.callId, input.question, input.normalizedQuestion]
    );
    if (res.rowCount === 0) {
      return { record: null, duplicate: true };
    }
    return { record: res.rows[0], duplicate: false };
  }
}
