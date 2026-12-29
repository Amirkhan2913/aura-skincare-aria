import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { getCallDetailById } from "@/lib/call-finalizer";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const callId = id?.trim();
    if (!callId) {
      return NextResponse.json(
        { error: "callId is required.", code: "INVALID_INPUT" },
        { status: 400 }
      );
    }

    const call = await getCallDetailById(callId);
    if (!call) {
      return NextResponse.json(
        { error: "Call not found.", code: "CALL_NOT_FOUND" },
        { status: 404 }
      );
    }

    return NextResponse.json({ call });
  } catch (err) {
    return apiErrorResponse(err, "Failed to load call detail.");
  }
}
