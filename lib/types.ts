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

export interface ToolCallLog {
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  timestamp: string;
}
