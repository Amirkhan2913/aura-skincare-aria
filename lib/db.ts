import { Pool } from "pg";
import { SEED_ORDERS } from "@/lib/policies";
import { DEFAULT_VOICE_SETTINGS } from "@/lib/types";

export class DatabaseUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseUnavailableError";
  }
}

const SCHEMA_VERSION = 4;

const globalForDb = globalThis as unknown as {
  pgPool?: Pool;
  dbInitialized?: Promise<void>;
  dbSchemaVersion?: number;
};

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new DatabaseUnavailableError(
      "DATABASE_URL is missing. Add your Neon or Supabase Postgres connection string to .env.local or Vercel environment variables."
    );
  }

  if (!globalForDb.pgPool) {
    const needsSsl =
      connectionString.includes("sslmode=require") ||
      connectionString.includes("neon.tech") ||
      connectionString.includes("supabase");

    globalForDb.pgPool = new Pool({
      connectionString,
      max: 10,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 20000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  return globalForDb.pgPool;
}

async function runSchemaAndSeed(): Promise<void> {
  const pool = getPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone_last4 TEXT NOT NULL,
      item TEXT NOT NULL,
      value_text TEXT NOT NULL,
      status TEXT NOT NULL,
      notes TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS calls (
      call_id TEXT PRIMARY KEY,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status TEXT NOT NULL DEFAULT 'active',
      verified_orders JSONB NOT NULL DEFAULT '[]'::jsonb,
      tools_used JSONB NOT NULL DEFAULT '[]'::jsonb,
      tool_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
      last_order_id TEXT,
      handed_off_to_human BOOLEAN NOT NULL DEFAULT FALSE,
      voice_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
      transcript JSONB NOT NULL DEFAULT '[]'::jsonb,
      summary_record JSONB
    );

    ALTER TABLE calls
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

    CREATE TABLE IF NOT EXISTS handoffs (
      id SERIAL PRIMARY KEY,
      call_id TEXT NOT NULL REFERENCES calls(call_id) ON DELETE CASCADE,
      order_id TEXT,
      customer_name TEXT,
      reason TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS token_rate_limits (
      id SERIAL PRIMARY KEY,
      ip TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_token_rate_limits_ip_created
      ON token_rate_limits (ip, created_at DESC);

    CREATE TABLE IF NOT EXISTS unanswered_questions (
      id SERIAL PRIMARY KEY,
      call_id TEXT NOT NULL REFERENCES calls(call_id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      normalized_question TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unanswered_questions_call_norm
      ON unanswered_questions (call_id, normalized_question);

    CREATE SEQUENCE IF NOT EXISTS call_number_seq START WITH 1;
  `);

  const countRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM orders`
  );
  if (Number(countRes.rows[0]?.count ?? "0") === 0) {
    await seedOrdersOnly(pool);
  }

  await pool.query(
    `INSERT INTO app_settings (id, data)
     VALUES ('default', $1::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(DEFAULT_VOICE_SETTINGS)]
  );
}

async function seedOrdersOnly(pool: Pool): Promise<void> {
  for (const order of SEED_ORDERS) {
    await pool.query(
      `INSERT INTO orders (order_id, customer_name, phone_last4, item, value_text, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (order_id) DO UPDATE SET
         customer_name = EXCLUDED.customer_name,
         phone_last4 = EXCLUDED.phone_last4,
         item = EXCLUDED.item,
         value_text = EXCLUDED.value_text,
         status = EXCLUDED.status,
         notes = EXCLUDED.notes,
         updated_at = NOW()`,
      [
        order.order_id,
        order.customer_name,
        order.phone_last4,
        order.item,
        order.value_text,
        order.status,
        order.notes,
      ]
    );
  }
}

export async function ensureDbReady(): Promise<Pool> {
  const pool = getPool();
  if (
    !globalForDb.dbInitialized ||
    globalForDb.dbSchemaVersion !== SCHEMA_VERSION
  ) {
    globalForDb.dbSchemaVersion = SCHEMA_VERSION;
    globalForDb.dbInitialized = runSchemaAndSeed().catch((err) => {
      globalForDb.dbInitialized = undefined;
      globalForDb.dbSchemaVersion = undefined;
      throw err;
    });
  }
  await globalForDb.dbInitialized;
  return pool;
}

export async function resetDemoOrders(): Promise<void> {
  const pool = await ensureDbReady();
  await pool.query(`DELETE FROM orders`);
  await seedOrdersOnly(pool);
}
