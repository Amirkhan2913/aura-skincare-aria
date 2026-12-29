import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import {
  CALL_LANGUAGE_VALUES,
  CUSTOMER_INTENT_VALUES,
  CUSTOMER_SENTIMENT_VALUES,
  CallLanguage,
  CallRecordSummary,
  CustomerIntent,
  CustomerSentiment,
  DEFAULT_VOICE_SETTINGS,
  RESOLUTION_STATUS_VALUES,
  ResolutionStatus,
  TranscriptEntry,
  VoiceSettings,
} from "@/lib/types";

export const SUMMARY_MODEL = "gemini-3.5-flash-lite";

export const ModelCallAnalysisSchema = z.object({
  customer_intent: z.enum(CUSTOMER_INTENT_VALUES),
  resolution_status: z.enum(RESOLUTION_STATUS_VALUES),
  language: z.enum(CALL_LANGUAGE_VALUES),
  customer_sentiment: z.enum(CUSTOMER_SENTIMENT_VALUES),
  call_summary: z.string().trim().min(1).max(600),
});

export type ModelCallAnalysis = z.infer<typeof ModelCallAnalysisSchema>;

export interface CallServerFacts {
  call_id: string;
  verified_orders: string[];
  last_order_id: string | null;
  handoff_order_id?: string | null;
  tools_used: string[];
  handed_off_to_human: boolean;
  voice_settings: VoiceSettings;
  abandoned?: boolean;
}

/**
 * Resolves `order_id` deterministically from server tool logs:
 * - No orders verified/discussed -> null
 * - One order -> that single order ID
 * - Multiple orders -> most recent actioned/verified order (`last_order_id` or `handoff_order_id`)
 *   while preserving the full unique list in `order_ids`.
 */
export function resolveCallOrderIds(facts: {
  verified_orders: string[];
  last_order_id: string | null;
  handoff_order_id?: string | null;
}): { order_id: string | null; order_ids: string[] } {
  const seen = new Set<string>();
  for (const id of facts.verified_orders ?? []) {
    if (id) seen.add(id);
  }
  if (facts.last_order_id) seen.add(facts.last_order_id);
  if (facts.handoff_order_id) seen.add(facts.handoff_order_id);

  const order_ids = Array.from(seen);
  if (order_ids.length === 0) {
    return { order_id: null, order_ids: [] };
  }

  const primary =
    facts.handoff_order_id ||
    facts.last_order_id ||
    order_ids[order_ids.length - 1];

  return { order_id: primary, order_ids };
}

function defaultLanguageFromSettings(settings: VoiceSettings): CallLanguage {
  if (
    settings.language === "English" ||
    settings.language === "Hindi" ||
    settings.language === "Hinglish"
  ) {
    return settings.language;
  }
  return "OTHER";
}

function inferIntentFromServerFacts(facts: CallServerFacts): CustomerIntent {
  if (facts.tools_used.includes("cancel_order")) return "CANCEL_ORDER";
  if (facts.handed_off_to_human || facts.tools_used.includes("transfer_to_human")) {
    return "HUMAN_HANDOFF";
  }
  if (facts.tools_used.includes("get_order_details")) return "ORDER_STATUS";
  return "OTHER";
}

/**
 * Combines server-truth facts from Postgres with schema-validated model output.
 * Server facts always win:
 * - A handed-off call is NEVER marked RESOLVED.
 * - A failed, missing, or abandoned call summary is marked UNRESOLVED (unless handed off)
 *   and flagged as needing follow-up.
 */
export function buildStructuredCallRecord(input: {
  facts: CallServerFacts;
  modelOutput: ModelCallAnalysis | null;
  summaryFailed: boolean;
}): CallRecordSummary {
  const { facts, modelOutput, summaryFailed } = input;
  const settings = { ...DEFAULT_VOICE_SETTINGS, ...(facts.voice_settings ?? {}) };
  const { order_id, order_ids } = resolveCallOrderIds(facts);
  const customer_verified = facts.verified_orders.length > 0;

  let resolution_status: ResolutionStatus;
  if (facts.handed_off_to_human) {
    resolution_status = "HANDED_OFF";
  } else if (summaryFailed || !modelOutput || facts.abandoned) {
    resolution_status = "UNRESOLVED";
  } else {
    resolution_status = modelOutput.resolution_status;
  }

  const customer_intent: CustomerIntent =
    modelOutput?.customer_intent ?? inferIntentFromServerFacts(facts);

  const language: CallLanguage =
    modelOutput?.language ?? defaultLanguageFromSettings(settings);

  const customer_sentiment: CustomerSentiment =
    modelOutput?.customer_sentiment ?? "OTHER";

  const fallbackSummary = facts.abandoned
    ? "Call disconnected or was abandoned before completion; automated summary unavailable."
    : summaryFailed || !modelOutput
      ? "Call saved without AI summary (summary generation unavailable or failed validation)."
      : modelOutput.call_summary;

  const needs_followup =
    resolution_status !== "RESOLVED" ||
    facts.handed_off_to_human ||
    summaryFailed;

  return {
    call_id: facts.call_id,
    customer_intent,
    order_id,
    order_ids,
    customer_verified,
    resolution_status,
    tools_used: [...facts.tools_used],
    handed_off_to_human: facts.handed_off_to_human,
    language,
    customer_sentiment,
    voice_settings: {
      speed: settings.speed,
      tone: settings.tone,
      reply_length: settings.reply_length,
      voice: settings.voice,
      language: settings.language,
    },
    call_summary: fallbackSummary,
    summary_failed: summaryFailed,
    needs_followup,
  };
}

export async function generateStructuredCallSummary(input: {
  transcript: TranscriptEntry[];
  facts: CallServerFacts;
}): Promise<CallRecordSummary> {
  const conversationalLines = input.transcript
    .filter((t) => t.speaker === "customer" || t.speaker === "aria")
    .map((t) => `${t.speaker === "customer" ? "Customer" : "Aria"}: ${t.text}`);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || conversationalLines.length === 0) {
    return buildStructuredCallRecord({
      facts: input.facts,
      modelOutput: null,
      summaryFailed: true,
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      "Analyze this Aura Skincare customer support call transcript and return structured JSON.",
      "Rules:",
      "- Choose exact enum values.",
      "- If the customer went off-topic, choose OFF_TOPIC; if unclear/mixed/unknown, choose OTHER.",
      "- If the issue was not resolved or the call dropped mid-conversation, choose UNRESOLVED.",
      "- Write a concise 1-2 sentence factual call_summary.",
      "",
      `Server facts context: tools_used=${JSON.stringify(input.facts.tools_used)}, handed_off=${input.facts.handed_off_to_human}, abandoned=${Boolean(input.facts.abandoned)}`,
      "",
      "Transcript:",
      conversationalLines.join("\n"),
    ].join("\n");

    const response = await ai.models.generateContent({
      model: SUMMARY_MODEL,
      contents: prompt,
      config: {
        temperature: 0.1,
        abortSignal: AbortSignal.timeout(8000),
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            customer_intent: {
              type: Type.STRING,
              enum: [...CUSTOMER_INTENT_VALUES],
            },
            resolution_status: {
              type: Type.STRING,
              enum: [...RESOLUTION_STATUS_VALUES],
            },
            language: {
              type: Type.STRING,
              enum: [...CALL_LANGUAGE_VALUES],
            },
            customer_sentiment: {
              type: Type.STRING,
              enum: [...CUSTOMER_SENTIMENT_VALUES],
            },
            call_summary: {
              type: Type.STRING,
            },
          },
          required: [
            "customer_intent",
            "resolution_status",
            "language",
            "customer_sentiment",
            "call_summary",
          ],
        },
      },
    });

    const rawJson = JSON.parse(response.text || "{}");
    const parsed = ModelCallAnalysisSchema.safeParse(rawJson);

    if (!parsed.success) {
      return buildStructuredCallRecord({
        facts: input.facts,
        modelOutput: null,
        summaryFailed: true,
      });
    }

    return buildStructuredCallRecord({
      facts: input.facts,
      modelOutput: parsed.data,
      summaryFailed: false,
    });
  } catch {
    return buildStructuredCallRecord({
      facts: input.facts,
      modelOutput: null,
      summaryFailed: true,
    });
  }
}
