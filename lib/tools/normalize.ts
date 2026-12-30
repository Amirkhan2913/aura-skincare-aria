const WORD_DIGITS: Record<string, string> = {
  zero: "0",
  oh: "0",
  o: "0",
  one: "1",
  two: "2",
  to: "2",
  too: "2",
  three: "3",
  four: "4",
  for: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ate: "8",
  nine: "9",
};

function spokenWordsToDigits(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[-_,./]+/g, " ")
    .trim();
  if (!cleaned) return "";

  const tokens = cleaned.split(/\s+/);
  const digits: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^\d+$/.test(token)) {
      digits.push(token);
      continue;
    }
    if (token === "double" && i + 1 < tokens.length) {
      const next = WORD_DIGITS[tokens[i + 1]] ?? (/^\d$/.test(tokens[i + 1]) ? tokens[i + 1] : "");
      if (next) {
        digits.push(next, next);
        i++;
        continue;
      }
    }
    if (token === "triple" && i + 1 < tokens.length) {
      const next = WORD_DIGITS[tokens[i + 1]] ?? (/^\d$/.test(tokens[i + 1]) ? tokens[i + 1] : "");
      if (next) {
        digits.push(next, next, next);
        i++;
        continue;
      }
    }
    if (WORD_DIGITS[token] !== undefined) {
      digits.push(WORD_DIGITS[token]);
    }
  }

  return digits.join("");
}

/**
 * Normalizes spoken or typed order IDs such as:
 * "ORD-103", "ord 103", "order one zero three", "O R D 103", "103" -> "ORD-103".
 * Returns null if no 3+ digit order number can be extracted.
 */
export function normalizeOrderId(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!text) return null;

  // Strip common spoken prefixes before parsing digits
  const withoutPrefix = text
    .replace(/\b(order|ord)\b/gi, " ")
    .replace(/\bo\s+r\s+d\b/gi, " ")
    .trim();

  // First try direct digits in the string (e.g. "ORD-103" or "ORD 103")
  const directDigits = withoutPrefix.replace(/\s+/g, "").match(/^[-#:]?(\d{3,6})$/);
  if (directDigits) {
    return `ORD-${directDigits[1]}`;
  }

  // Try spoken number words ("one zero three", "one oh three")
  const spokenDigits = spokenWordsToDigits(withoutPrefix);
  if (/^\d{3,6}$/.test(spokenDigits)) {
    return `ORD-${spokenDigits}`;
  }

  return null;
}

/**
 * Normalizes spoken or typed last-4 phone digits such as:
 * "1177", "11 77", "double one double seven", "one one seven seven" -> "1177".
 * Returns null if the normalized result is not exactly 4 digits.
 */
export function normalizePhoneLast4(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!text) return null;

  const digitsOnly = text.replace(/[\s\-().]+/g, "");
  if (/^\d{4}$/.test(digitsOnly)) {
    return digitsOnly;
  }

  const spokenDigits = spokenWordsToDigits(text);
  if (/^\d{4}$/.test(spokenDigits)) {
    return spokenDigits;
  }

  return null;
}

const REFUSAL_PATTERN = /\b(no|nope|nah|don't|do not|dont|wait|cancel mat|mat karo|nahi|nahin|ruko|hold on)\b/i;
const AFFIRM_PATTERN = /\b(yes|yeah|yep|yup|sure|confirm|confirmed|go ahead|please cancel|cancel it|ok|okay|haan|ha|hanji|ji|kar do|kardo|theek hai|thik hai)\b/i;

/**
 * Best-effort transcript check used as a secondary safety net for cancel_order.
 * Returns true if the recent customer utterance clearly expresses a refusal without affirmation.
 */
export function isLikelyCancellationRefusal(utterance: string | null | undefined): boolean {
  if (!utterance || !utterance.trim()) return false;
  return REFUSAL_PATTERN.test(utterance) && !AFFIRM_PATTERN.test(utterance);
}

const PRICE_PREFIX_RE =
  /(?:₹|rs\.?|inr)\s*\d{1,6}(?:,\d{2,3})*(?:\.\d{1,2})?\b/gi;
const PRICE_SUFFIX_RE =
  /\b\d{1,6}(?:,\d{2,3})*(?:\.\d{1,2})?\s*(?:rupees?|inr|rs\.?|₹)(?!\w)/gi;
const FORMATTED_PHONE_RE = /(?:\+\d{1,3}[\s-]?)?\(?\d{2,5}\)?(?:[\s-]+\d{2,5}){1,3}/g;
const SEPARATED_LAST4_RE =
  /\b(phone|mobile|number|ending(?:\s+in)?|last\s*4(?:\s+digits)?|digits?|no\.?)\s*(?:is|are|:)?\s*\d{2}[\s-]+\d{2}\b/gi;
const DIGIT_RUN_4_PLUS_RE = /(?<!\w)\+?\d{4,}\b/g;

/**
 * Cleans and masks sensitive numbers inside an unanswered support question:
 * - Preserves prices such as "₹2500", "Rs. 499", "INR 1,250", or "499 rupees"
 * - Masks formatted phone numbers, long digit strings, and standalone 4-digit phone endings
 * - Caps length (default 240 chars) and returns lowercase normalized key for deduping
 */
export function sanitizeUnansweredQuestion(
  raw: unknown,
  maxLength = 240
): { question: string; normalized: string } | null {
  if (typeof raw !== "string") return null;

  const collapsed = raw.trim().replace(/\s+/g, " ");
  if (!collapsed) return null;

  // Temporarily protect currency prices so 4-digit amounts like ₹2500 stay readable
  const protectedPrices: string[] = [];
  const stashPrice = (match: string): string => {
    const idx = protectedPrices.length;
    protectedPrices.push(match);
    return `__PRICE_TOKEN_${idx}__`;
  };

  let masked = collapsed
    .replace(PRICE_PREFIX_RE, stashPrice)
    .replace(PRICE_SUFFIX_RE, stashPrice);

  // Mask formatted/country-code phone numbers only when total digit count >= 7
  // (avoids masking ranges like "3-5 business days" or "11-12")
  masked = masked.replace(FORMATTED_PHONE_RE, (segment) => {
    const digitCount = segment.replace(/\D/g, "").length;
    return digitCount >= 7 ? "[REDACTED]" : segment;
  });

  // Mask spaced/hyphenated 4-digit endings right after phone cues (e.g. "last 4 digits 11 77")
  masked = masked.replace(SEPARATED_LAST4_RE, "$1 [REDACTED]");

  // Mask standalone 4-digit endings and any remaining 4+ digit numbers
  masked = masked.replace(DIGIT_RUN_4_PLUS_RE, "[REDACTED]");

  // Collapse adjacent redaction markers produced by separated digits
  masked = masked.replace(/(?:\[REDACTED\][\s-]*){2,}/g, "[REDACTED] ");
  masked = masked.replace(/\s+/g, " ").trim();

  // Restore protected price tokens
  masked = masked.replace(/__PRICE_TOKEN_(\d+)__/g, (_, iStr) => {
    const idx = Number(iStr);
    return protectedPrices[idx] ?? "";
  });

  const safeMax = Math.max(16, maxLength);
  const limited =
    masked.length > safeMax
      ? `${masked.slice(0, safeMax - 1).trimEnd()}…`
      : masked;

  if (!limited) return null;

  return {
    question: limited,
    normalized: limited.toLowerCase(),
  };
}
