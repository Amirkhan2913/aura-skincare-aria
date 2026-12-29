import { NextResponse } from "next/server";
import { DatabaseUnavailableError } from "@/lib/db";

export function apiErrorResponse(err: unknown, fallbackMessage: string) {
  if (err instanceof DatabaseUnavailableError) {
    return NextResponse.json(
      { error: err.message, code: "DATABASE_UNAVAILABLE" },
      { status: 503 }
    );
  }

  const message =
    err instanceof Error ? err.message : fallbackMessage;
  const lower = message.toLowerCase();

  if (
    lower.includes("connect") ||
    lower.includes("econnrefused") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("enotfound") ||
    lower.includes("timeout") ||
    lower.includes("password authentication") ||
    lower.includes("postgres") ||
    lower.includes("relation ") ||
    lower.includes("database")
  ) {
    return NextResponse.json(
      {
        error: `Database error: ${message}`,
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return NextResponse.json(
      {
        error: "Gemini API rate limit or free quota exceeded. Please try again shortly.",
        code: "RATE_LIMIT",
      },
      { status: 429 }
    );
  }

  return NextResponse.json(
    { error: message || fallbackMessage, code: "INTERNAL_ERROR" },
    { status: 500 }
  );
}
