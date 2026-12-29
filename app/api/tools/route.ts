import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-errors";
import { PostgresToolRepository } from "@/lib/tools/pg-repository";
import { executeToolCall } from "@/lib/tools/service";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      callId?: unknown;
      name?: unknown;
      args?: unknown;
      recentCustomerUtterance?: unknown;
    };

    const callId = typeof body.callId === "string" ? body.callId.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const args =
      body.args && typeof body.args === "object" && !Array.isArray(body.args)
        ? (body.args as Record<string, unknown>)
        : {};
    const recentCustomerUtterance =
      typeof body.recentCustomerUtterance === "string"
        ? body.recentCustomerUtterance
        : undefined;

    if (!callId || !name) {
      return NextResponse.json(
        {
          ok: false,
          error_code: "INVALID_INPUT",
          message: "callId and tool name are required.",
        },
        { status: 400 }
      );
    }

    const repo = new PostgresToolRepository();
    const result = await executeToolCall(repo, {
      callId,
      name,
      args,
      recentCustomerUtterance,
    });

    return NextResponse.json(result);
  } catch (err) {
    return apiErrorResponse(err, "Failed to execute tool.");
  }
}
