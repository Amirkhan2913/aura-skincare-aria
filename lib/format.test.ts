import { describe, expect, it } from "vitest";
import {
  formatDisplayDateTime,
  formatIntentLabel,
  formatResolutionLabel,
  formatSentimentLabel,
} from "@/lib/format";

describe("UI formatting helpers", () => {
  it("formats customer intents and statuses into readable labels", () => {
    expect(formatIntentLabel("ORDER_STATUS")).toBe("Order status");
    expect(formatIntentLabel("CANCEL_ORDER")).toBe("Cancel order");
    expect(formatIntentLabel(null)).toBe("Call in progress");
    expect(formatResolutionLabel("RESOLVED")).toBe("Resolved");
    expect(formatSentimentLabel("NEUTRAL")).toBe("Neutral");
  });

  it("formats dates as '29 Dec 2026, 8:27 PM' style", () => {
    const sample = new Date(2026, 11, 29, 20, 27, 0);
    expect(formatDisplayDateTime(sample)).toBe("29 Dec 2026, 8:27 PM");
  });
});
