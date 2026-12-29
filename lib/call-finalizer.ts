import {
  buildStructuredCallRecord,
  generateStructuredCallSummary,
} from "@/lib/call-summary";
import { ensureDbReady } from "@/lib/db";
import { normalizeVoiceSettings } from "@/lib/settings-schema";
import {
  CallRecordSummary,
  HandoffRecord,
  StoredCallRecord,
  TranscriptEntry,
  VoiceSettings,
} from "@/lib/types";

interface DbCallRow {
  call_id: string;
  started_at: string;
  ended_at: string | null;
  updated_at?: string;
  status: string;
  verified_orders: string[];
  tools_used: string[];
  tool_logs: StoredCallRecord["tool_logs"];
  last_order_id: string | null;
  handed_off_to_human: boolean;
  voice_settings: VoiceSettings;
  transcript: TranscriptEntry[];
  summary_record: CallRecordSummary | null;
}

async function fetchHandoffForCall(
  callId: string
): Promise<HandoffRecord | null> {
  const pool = await ensureDbReady();
  const res = await pool.query<HandoffRecord>(
    `SELECT id, call_id, order_id, customer_name, reason, summary, created_at
     FROM handoffs
     WHERE call_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [callId]
  );
  return res.rows[0] ?? null;
}

async function fetchCallById(callId: string): Promise<StoredCallRecord | null> {
  const pool = await ensureDbReady();
  const res = await pool.query<DbCallRow>(
    `SELECT call_id, started_at, ended_at, updated_at, status, verified_orders, tools_used, tool_logs, last_order_id, handed_off_to_human, voice_settings, transcript, summary_record
     FROM calls
     WHERE call_id = $1`,
    [callId]
  );
  const row = res.rows[0];
  if (!row) return null;

  const handoff = await fetchHandoffForCall(callId);
  return {
    ...row,
    handoff,
  };
}

/**
 * Idempotently finalizes a call session and generates a single post-call record.
 * Concurrent or repeated calls to /api/calls/end will never trigger a second
 * summary or create duplicate rows.
 */
export async function finalizeCallSession(input: {
  callId: string;
  transcript?: TranscriptEntry[];
  voiceSettings?: Partial<VoiceSettings>;
  abandoned?: boolean;
}): Promise<{ call: StoredCallRecord | null; alreadyFinalized: boolean }> {
  const pool = await ensureDbReady();
  const transcriptParam = Array.isArray(input.transcript)
    ? JSON.stringify(input.transcript)
    : null;
  const settingsParam = input.voiceSettings
    ? JSON.stringify(normalizeVoiceSettings(input.voiceSettings))
    : null;

  // Atomically claim the transition active -> finalizing so only one caller runs Flash
  const claimRes = await pool.query<DbCallRow>(
    `UPDATE calls
     SET status = 'finalizing',
         ended_at = COALESCE(ended_at, NOW()),
         updated_at = NOW(),
         transcript = CASE
           WHEN $2::jsonb IS NOT NULL AND jsonb_array_length($2::jsonb) >= jsonb_array_length(transcript)
             THEN $2::jsonb
           ELSE transcript
         END,
         voice_settings = COALESCE($3::jsonb, voice_settings)
     WHERE call_id = $1 AND status = 'active'
     RETURNING *`,
    [input.callId, transcriptParam, settingsParam]
  );

  if (claimRes.rowCount === 0) {
    // Either missing, already completed, or another concurrent request is finalizing
    for (let attempt = 0; attempt < 12; attempt++) {
      const existing = await fetchCallById(input.callId);
      if (!existing) {
        return { call: null, alreadyFinalized: false };
      }
      if (existing.status !== "finalizing" || existing.summary_record) {
        return { call: existing, alreadyFinalized: true };
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    const existing = await fetchCallById(input.callId);
    return { call: existing, alreadyFinalized: true };
  }

  const row = claimRes.rows[0];
  const handoff = await fetchHandoffForCall(row.call_id);
  const effectiveSettings = normalizeVoiceSettings(row.voice_settings);

  const facts = {
    call_id: row.call_id,
    verified_orders: Array.isArray(row.verified_orders) ? row.verified_orders : [],
    last_order_id: row.last_order_id,
    handoff_order_id: handoff?.order_id ?? null,
    tools_used: Array.isArray(row.tools_used) ? row.tools_used : [],
    handed_off_to_human: Boolean(row.handed_off_to_human || handoff),
    voice_settings: effectiveSettings,
    abandoned: Boolean(input.abandoned),
  };

  let summaryRecord: CallRecordSummary;
  try {
    summaryRecord = await generateStructuredCallSummary({
      transcript: Array.isArray(row.transcript) ? row.transcript : [],
      facts,
    });
  } catch {
    summaryRecord = buildStructuredCallRecord({
      facts,
      modelOutput: null,
      summaryFailed: true,
    });
  }

  const doneRes = await pool.query<DbCallRow>(
    `UPDATE calls
     SET status = 'completed',
         handed_off_to_human = $2,
         summary_record = $3::jsonb,
         updated_at = NOW()
     WHERE call_id = $1
     RETURNING *`,
    [row.call_id, facts.handed_off_to_human, JSON.stringify(summaryRecord)]
  );

  const finalRow = doneRes.rows[0] ?? row;
  return {
    call: {
      ...finalRow,
      summary_record: summaryRecord,
      handoff,
    },
    alreadyFinalized: false,
  };
}

/**
 * Finds active calls that stopped sending updates (e.g. tab crash or dropped network)
 * and finalizes them so they appear in history and the manager dashboard.
 */
export async function finalizeAbandonedCalls(
  staleAfterSeconds = 180
): Promise<number> {
  const pool = await ensureDbReady();
  const staleRes = await pool.query<{ call_id: string }>(
    `SELECT call_id
     FROM calls
     WHERE status = 'active'
       AND updated_at < NOW() - ($1::int * INTERVAL '1 second')
     ORDER BY started_at ASC
     LIMIT 10`,
    [staleAfterSeconds]
  );

  let finalizedCount = 0;
  for (const row of staleRes.rows) {
    const res = await finalizeCallSession({
      callId: row.call_id,
      abandoned: true,
    });
    if (res.call && !res.alreadyFinalized) {
      finalizedCount++;
    }
  }
  return finalizedCount;
}

export async function listCallsWithHandoffs(): Promise<StoredCallRecord[]> {
  await finalizeAbandonedCalls(180);

  const pool = await ensureDbReady();
  const res = await pool.query<
    DbCallRow & { handoff: HandoffRecord | null }
  >(
    `SELECT
       c.call_id,
       c.started_at,
       c.ended_at,
       c.updated_at,
       c.status,
       c.verified_orders,
       c.tools_used,
       c.tool_logs,
       c.last_order_id,
       c.handed_off_to_human,
       c.voice_settings,
       c.transcript,
       c.summary_record,
       (
         SELECT row_to_json(h)
         FROM (
           SELECT id, call_id, order_id, customer_name, reason, summary, created_at
           FROM handoffs
           WHERE handoffs.call_id = c.call_id
           ORDER BY created_at DESC
           LIMIT 1
         ) h
       ) AS handoff
     FROM calls c
     ORDER BY c.started_at DESC
     LIMIT 100`
  );
  return res.rows;
}

export async function getCallDetailById(
  callId: string
): Promise<StoredCallRecord | null> {
  const existing = await fetchCallById(callId);
  if (!existing) return null;

  // If caller inspects an abandoned active call that's stale, finalize it on read
  if (existing.status === "active" && existing.updated_at) {
    const ageMs = Date.now() - new Date(existing.updated_at).getTime();
    if (ageMs > 180_000) {
      const finalized = await finalizeCallSession({
        callId: existing.call_id,
        abandoned: true,
      });
      return finalized.call;
    }
  }

  return existing;
}
