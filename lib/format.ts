import { CustomerIntent, CustomerSentiment, ResolutionStatus } from "@/lib/types";

const INTENT_LABELS: Record<CustomerIntent, string> = {
  ORDER_STATUS: "Order status",
  CANCEL_ORDER: "Cancel order",
  RETURN_INQUIRY: "Return inquiry",
  DAMAGED_ITEM: "Damaged item",
  SHIPPING_COD_POLICY: "Shipping & COD",
  DISCOUNT_OFFER: "Discount offer",
  HUMAN_HANDOFF: "Human handoff",
  OFF_TOPIC: "Off-topic",
  OTHER: "General support",
};

const RESOLUTION_LABELS: Record<ResolutionStatus, string> = {
  RESOLVED: "Resolved",
  HANDED_OFF: "Handed off",
  UNRESOLVED: "Unresolved",
};

const SENTIMENT_LABELS: Record<CustomerSentiment, string> = {
  POSITIVE: "Positive",
  NEUTRAL: "Neutral",
  FRUSTRATED: "Frustrated",
  OTHER: "Other",
};

export function formatIntentLabel(intent: string | undefined | null): string {
  if (!intent) return "Call in progress";
  return INTENT_LABELS[intent as CustomerIntent] ?? intent;
}

export function formatResolutionLabel(
  status: string | undefined | null
): string {
  if (!status) return "In progress";
  return RESOLUTION_LABELS[status as ResolutionStatus] ?? status;
}

export function formatSentimentLabel(
  sentiment: string | undefined | null
): string {
  if (!sentiment) return "—";
  return SENTIMENT_LABELS[sentiment as CustomerSentiment] ?? sentiment;
}

/**
 * Formats timestamps consistently as "29 Dec 2026, 8:27 PM".
 */
export function formatDisplayDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);

  const day = date.toLocaleString("en-GB", { day: "numeric" });
  const month = date.toLocaleString("en-GB", { month: "short" });
  const year = date.toLocaleString("en-GB", { year: "numeric" });
  const time = date.toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${day} ${month} ${year}, ${time}`;
}
