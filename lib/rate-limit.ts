import { ensureDbReady } from "@/lib/db";

export const DEFAULT_TOKEN_RATE_LIMIT_PER_MIN = 10;
export const DEFAULT_TOKEN_RATE_LIMIT_PER_HOUR = 60;

export interface RateLimitConfig {
  perMinute: number;
  perHour: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  window?: "minute" | "hour";
  limit: number;
  current: number;
  retryAfterSeconds: number;
  config: RateLimitConfig;
}

export interface RateLimitCountRow {
  per_min: number | string;
  per_hour: number | string;
  min_retry_sec: number | string | null;
  hour_retry_sec: number | string | null;
}

export type RateLimitQueryFn = <T extends Record<string, unknown>>(
  sql: string,
  params?: unknown[]
) => Promise<{ rows: T[] }>;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

export function getRateLimitConfig(
  env: Record<string, string | undefined> = process.env
): RateLimitConfig {
  return {
    perMinute: parsePositiveInt(
      env.TOKEN_RATE_LIMIT_PER_MIN,
      DEFAULT_TOKEN_RATE_LIMIT_PER_MIN
    ),
    perHour: parsePositiveInt(
      env.TOKEN_RATE_LIMIT_PER_HOUR,
      DEFAULT_TOKEN_RATE_LIMIT_PER_HOUR
    ),
  };
}

export function extractClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  return "unknown";
}

/**
 * Checks and records per-IP token requests in Postgres.
 * Errors are never swallowed so callers surface a 503 database error instead of hanging.
 */
export async function enforceTokenRateLimit(
  ip: string,
  options?: {
    queryFn?: RateLimitQueryFn;
    config?: RateLimitConfig;
  }
): Promise<RateLimitCheckResult> {
  const config = options?.config ?? getRateLimitConfig();
  const normalizedIp = ip.trim() || "unknown";

  const queryFn: RateLimitQueryFn =
    options?.queryFn ??
    (async <T extends Record<string, unknown>>(sql: string, params?: unknown[]) => {
      const pool = await ensureDbReady();
      const res = await pool.query<T>(sql, params);
      return { rows: res.rows };
    });

  const res = await queryFn<Record<string, unknown>>(
    `SELECT
       COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 minute')::int AS per_min,
       COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::int AS per_hour,
       EXTRACT(EPOCH FROM (
         MIN(created_at) FILTER (WHERE created_at > NOW() - INTERVAL '1 minute')
         + INTERVAL '1 minute' - NOW()
       ))::float AS min_retry_sec,
       EXTRACT(EPOCH FROM (
         MIN(created_at) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')
         + INTERVAL '1 hour' - NOW()
       ))::float AS hour_retry_sec
     FROM token_rate_limits
     WHERE ip = $1
       AND created_at > NOW() - INTERVAL '1 hour'`,
    [normalizedIp]
  );

  const row = (res.rows[0] ?? {}) as Partial<RateLimitCountRow>;
  const perMin = Number(row.per_min ?? 0);
  const perHour = Number(row.per_hour ?? 0);

  if (perMin >= config.perMinute) {
    const retrySec = Math.max(
      1,
      Math.ceil(Number(row.min_retry_sec ?? 60) || 60)
    );
    return {
      allowed: false,
      window: "minute",
      limit: config.perMinute,
      current: perMin,
      retryAfterSeconds: retrySec,
      config,
    };
  }

  if (perHour >= config.perHour) {
    const retrySec = Math.max(
      1,
      Math.ceil(Number(row.hour_retry_sec ?? 3600) || 3600)
    );
    return {
      allowed: false,
      window: "hour",
      limit: config.perHour,
      current: perHour,
      retryAfterSeconds: retrySec,
      config,
    };
  }

  await queryFn(
    `INSERT INTO token_rate_limits (ip) VALUES ($1)`,
    [normalizedIp]
  );

  // Best-effort cleanup of expired entries older than 2 hours so the table stays bounded
  await queryFn(
    `DELETE FROM token_rate_limits
     WHERE created_at < NOW() - INTERVAL '2 hours'`
  ).catch(() => {
    // Cleanup failure should never block an allowed request
  });

  return {
    allowed: true,
    limit: config.perMinute,
    current: perMin + 1,
    retryAfterSeconds: 0,
    config,
  };
}
