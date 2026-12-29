import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { resetDemoOrders } from "@/lib/db";

export async function POST() {
  try {
    await resetDemoOrders();
    return NextResponse.json({
      ok: true,
      message: "Demo orders restored to original seed state.",
    });
  } catch (err) {
    return apiErrorResponse(err, "Failed to reset demo data.");
  }
}
