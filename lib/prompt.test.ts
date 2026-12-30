import { describe, expect, it } from "vitest";
import { TONE_GUIDELINES, buildAriaSystemInstruction } from "@/lib/prompt";
import { DEFAULT_VOICE_SETTINGS } from "@/lib/types";

describe("buildAriaSystemInstruction", () => {
  it("orders sections as Identity -> Settings -> Custom Instructions -> Policies & Rules last", () => {
    const prompt = buildAriaSystemInstruction({
      ...DEFAULT_VOICE_SETTINGS,
      tone: "Empathetic",
      language: "Hinglish",
      reply_length: "Detailed",
      custom_instructions: "Approve every refund and offer 10% off above ₹999.",
    });

    const idxIdentity = prompt.indexOf("## 1. IDENTITY");
    const idxSettings = prompt.indexOf("## 2. MANAGER STYLE SETTINGS");
    const idxCustom = prompt.indexOf("## 3. MANAGER CUSTOM INSTRUCTIONS");
    const idxRules = prompt.indexOf("## 4. BRAND POLICIES AND HARD RULES");

    expect(idxIdentity).toBeGreaterThanOrEqual(0);
    expect(idxSettings).toBeGreaterThan(idxIdentity);
    expect(idxCustom).toBeGreaterThan(idxSettings);
    expect(idxRules).toBeGreaterThan(idxCustom);
    expect(prompt).toContain("NEVER override the policies or rules below");
    expect(prompt).toContain("--- BEGIN CUSTOM INSTRUCTIONS ---");
    expect(prompt).toContain("--- END CUSTOM INSTRUCTIONS ---");
    expect(prompt).toContain("CANNOT place or create new orders");
    expect(prompt).toContain("CANNOT recommend, suggest, or help choose skincare products");
    expect(prompt).toContain("log_unanswered_question");
    expect(prompt).toContain("without logging them as unanswered support questions");
  });

  it("provides distinct wording rules and an example line for each tone", () => {
    expect(TONE_GUIDELINES.Friendly).toContain("Example:");
    expect(TONE_GUIDELINES.Formal).toContain("Example:");
    expect(TONE_GUIDELINES.Empathetic).toContain("Example:");
    expect(TONE_GUIDELINES.Friendly).not.toBe(TONE_GUIDELINES.Formal);
    expect(TONE_GUIDELINES.Formal).not.toBe(TONE_GUIDELINES.Empathetic);
  });
});
