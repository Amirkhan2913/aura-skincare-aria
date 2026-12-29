import { describe, expect, it } from "vitest";
import {
  DEFAULT_TOKEN_RATE_LIMIT_PER_HOUR,
  DEFAULT_TOKEN_RATE_LIMIT_PER_MIN,
  enforceTokenRateLimit,
  extractClientIp,
  getRateLimitConfig,
} from "@/lib/rate-limit";

describe("rate-limit helpers", () => {
  it("uses generous defaults (10/min, 60/hour) when env vars are missing or invalid", () => {
    expect(getRateLimitConfig({})).toEqual({
      perMinute: DEFAULT_TOKEN_RATE_LIMIT_PER_MIN,
      perHour: DEFAULT_TOKEN_RATE_LIMIT_PER_HOUR,
    });
    expect(
      getRateLimitConfig({
        TOKEN_RATE_LIMIT_PER_MIN: "0",
        TOKEN_RATE_LIMIT_PER_HOUR: "abc",
      })
    ).toEqual({ perMinute: 10, perHour: 60 });
  });

  it("reads custom positive env limits", () => {
    expect(
      getRateLimitConfig({
        TOKEN_RATE_LIMIT_PER_MIN: "25",
        TOKEN_RATE_LIMIT_PER_HOUR: "120",
      })
    ).toEqual({ perMinute: 25, perHour: 120 });
  });

  it("extracts client IP from x-forwarded-for or fallback headers", () => {
    const h1 = new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" });
    expect(extractClientIp(h1)).toBe("203.0.113.5");

    const h2 = new Headers({ "x-real-ip": "198.51.100.8" });
    expect(extractClientIp(h2)).toBe("198.51.100.8");

    expect(extractClientIp(new Headers())).toBe("unknown");
  });

  it("allows calls below limits and records a hit", async () => {
    const queries: string[] = [];
    const result = await enforceTokenRateLimit("203.0.113.5", {
      config: { perMinute: 10, perHour: 60 },
      queryFn: async <T extends Record<string, unknown>>(sql: string) => {
        queries.push(sql);
        if (sql.trim().startsWith("SELECT")) {
          return {
            rows: [
              { per_min: 9, per_hour: 15, min_retry_sec: 18, hour_retry_sec: 1200 },
            ] as unknown as T[],
          };
        }
        return { rows: [] };
      },
    });

    expect(result.allowed).toBe(true);
    expect(result.current).toBe(10);
    expect(queries.some((q) => q.includes("INSERT INTO token_rate_limits"))).toBe(true);
  });

  it("blocks when per-minute limit is reached and returns Retry-After", async () => {
    const result = await enforceTokenRateLimit("203.0.113.5", {
      config: { perMinute: 10, perHour: 60 },
      queryFn: async <T extends Record<string, unknown>>() => ({
        rows: [
          { per_min: 10, per_hour: 10, min_retry_sec: 22.3, hour_retry_sec: 1000 },
        ] as unknown as T[],
      }),
    });

    expect(result.allowed).toBe(false);
    expect(result.window).toBe("minute");
    expect(result.retryAfterSeconds).toBe(23);
  });

  it("blocks when per-hour limit is reached", async () => {
    const result = await enforceTokenRateLimit("203.0.113.5", {
      config: { perMinute: 10, perHour: 60 },
      queryFn: async <T extends Record<string, unknown>>() => ({
        rows: [
          { per_min: 2, per_hour: 60, min_retry_sec: 12, hour_retry_sec: 410.1 },
        ] as unknown as T[],
      }),
    });

    expect(result.allowed).toBe(false);
    expect(result.window).toBe("hour");
    expect(result.retryAfterSeconds).toBe(411);
  });

  it("propagates database check errors instead of hanging or failing open", async () => {
    await expect(
      enforceTokenRateLimit("203.0.113.5", {
        config: { perMinute: 10, perHour: 60 },
        queryFn: async () => {
          throw new Error("Connection terminated unexpectedly (postgres timeout)");
        },
      })
    ).rejects.toThrow(/postgres timeout/i);
  });
});
