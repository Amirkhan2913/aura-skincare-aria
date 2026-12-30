import { Behavior, FunctionDeclaration, Type } from "@google/genai";

export const ARIA_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_order_details",
    behavior: Behavior.BLOCKING,
    description:
      "Look up and verify a customer's Aura Skincare order. Call this only after collecting both the order ID and the last 4 digits of the phone number.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description:
            "Order ID spoken or typed by the customer (for example ORD-103 or 103).",
        },
        phone_last4: {
          type: Type.STRING,
          description:
            "Exact last 4 digits of the customer's phone number (for example 1177).",
        },
      },
      required: ["order_id", "phone_last4"],
    },
  },
  {
    name: "cancel_order",
    behavior: Behavior.BLOCKING,
    description:
      "Cancel a verified Aura Skincare order. Must ONLY be called after get_order_details succeeded for this order AND after Aria has named the order ID and item and received an explicit 'yes' confirmation from the customer.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: {
          type: Type.STRING,
          description: "Verified order ID to cancel (for example ORD-103).",
        },
        customer_confirmed: {
          type: Type.BOOLEAN,
          description:
            "Set to true ONLY after naming the order ID and item aloud and hearing a clear yes/haan confirmation from the customer.",
        },
      },
      required: ["order_id", "customer_confirmed"],
    },
  },
  {
    name: "transfer_to_human",
    behavior: Behavior.BLOCKING,
    description:
      "Transfer the call to a human support specialist for damaged/defective product reports, direct customer requests for a human, or questions not covered by policy. Always tell the customer you are connecting them first.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description:
            "Short reason category (e.g. Damaged item, Customer requested human, Policy gap).",
        },
        summary: {
          type: Type.STRING,
          description:
            "Concise 1-2 sentence handoff summary so the customer does not need to repeat themselves.",
        },
        order_id: {
          type: Type.STRING,
          description:
            "Optional order ID if discussed during the call (for example ORD-106).",
        },
      },
      required: ["reason", "summary"],
    },
  },
  {
    name: "log_unanswered_question",
    behavior: Behavior.BLOCKING,
    description:
      "Log an Aura Skincare support question ONLY when brand policies and tool results do not cover it (for example student discounts or product recommendations), then offer a human specialist. NEVER call for off-topic trivia, policy-answered questions, or order verification errors.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description:
            "Brief summary of the unanswered Aura Skincare support question asked by the customer.",
        },
      },
      required: ["question"],
    },
  },
];
