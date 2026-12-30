export type OrderStatus =
  | "Processing"
  | "Shipped"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled";

export interface OrderRecord {
  order_id: string;
  customer_name: string;
  phone_last4: string;
  item: string;
  value_text: string;
  status: OrderStatus;
  notes: string;
  updated_at?: string;
}

export type ToneOption = "Friendly" | "Formal" | "Empathetic";
export type LanguageOption = "Auto" | "English" | "Hindi" | "Hinglish";
export type ReplyLengthOption = "Short" | "Detailed";

export interface VoiceSettings {
  speed: number;
  tone: ToneOption;
  voice: string;
  language: LanguageOption;
  reply_length: ReplyLengthOption;
  custom_instructions: string;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  speed: 1.0,
  tone: "Friendly",
  voice: "Aoede",
  language: "Auto",
  reply_length: "Short",
  custom_instructions: "",
};

export type CallAgentState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking";

export interface TranscriptEntry {
  id: string;
  speaker: "customer" | "aria" | "system";
  text: string;
  timestamp: string;
  responseTimeMs?: number;
}

export interface HandoffRecord {
  id?: number;
  call_id: string;
  order_id: string | null;
  customer_name: string | null;
  reason: string;
  summary: string;
  created_at: string;
}

export interface UnansweredQuestionRecord {
  id?: number;
  call_id: string;
  question: string;
  created_at: string;
}

export interface ToolCallLog {
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  timestamp: string;
}

export const CUSTOMER_INTENT_VALUES = [
  "ORDER_STATUS",
  "CANCEL_ORDER",
  "RETURN_INQUIRY",
  "DAMAGED_ITEM",
  "SHIPPING_COD_POLICY",
  "DISCOUNT_OFFER",
  "HUMAN_HANDOFF",
  "OFF_TOPIC",
  "OTHER",
] as const;
export type CustomerIntent = (typeof CUSTOMER_INTENT_VALUES)[number];

export const RESOLUTION_STATUS_VALUES = [
  "RESOLVED",
  "HANDED_OFF",
  "UNRESOLVED",
] as const;
export type ResolutionStatus = (typeof RESOLUTION_STATUS_VALUES)[number];

export const CALL_LANGUAGE_VALUES = [
  "English",
  "Hindi",
  "Hinglish",
  "OTHER",
] as const;
export type CallLanguage = (typeof CALL_LANGUAGE_VALUES)[number];

export const CUSTOMER_SENTIMENT_VALUES = [
  "POSITIVE",
  "NEUTRAL",
  "FRUSTRATED",
  "OTHER",
] as const;
export type CustomerSentiment = (typeof CUSTOMER_SENTIMENT_VALUES)[number];

export interface CallRecordSummary {
  call_id: string;
  customer_intent: CustomerIntent;
  order_id: string | null;
  order_ids?: string[];
  customer_verified: boolean;
  resolution_status: ResolutionStatus;
  tools_used: string[];
  handed_off_to_human: boolean;
  language: CallLanguage;
  customer_sentiment: CustomerSentiment;
  voice_settings: {
    speed: number;
    tone: ToneOption;
    reply_length: ReplyLengthOption;
    voice?: string;
    language?: LanguageOption;
  };
  call_summary: string;
  summary_failed?: boolean;
  needs_followup?: boolean;
}

export interface StoredCallRecord {
  call_id: string;
  started_at: string;
  ended_at: string | null;
  updated_at?: string;
  status: string;
  verified_orders: string[];
  tools_used: string[];
  tool_logs: ToolCallLog[];
  last_order_id: string | null;
  handed_off_to_human: boolean;
  voice_settings: VoiceSettings;
  transcript: TranscriptEntry[];
  summary_record: CallRecordSummary | null;
  handoff?: HandoffRecord | null;
}

export interface DashboardReasonStat {
  intent: CustomerIntent;
  count: number;
  sharePct: number;
}

export interface DashboardStats {
  totalCalls: number;
  resolvedCount: number;
  handedOffCount: number;
  unresolvedCount: number;
  shareResolvedPct: number;
  shareResolvedLabel: string;
  topReasons: DashboardReasonStat[];
  followupCalls: StoredCallRecord[];
  unansweredQuestionsCount: number;
  unansweredQuestions: UnansweredQuestionRecord[];
}
