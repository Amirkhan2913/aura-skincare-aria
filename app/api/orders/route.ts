import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { ensureDbReady } from "@/lib/db";

export async function GET() {
  try {
    const pool = await ensureDbReady();
    const res = await pool.query(
      `SELECT order_id, customer_name, phone_last4, item, value_text, status, notes, updated_at
       FROM orders
       ORDER BY order_id ASC`
    );
    return NextResponse.json({ orders: res.rows });
  } catch (err) {
    return apiErrorResponse(err, "Failed to fetch orders.");
  }
}
