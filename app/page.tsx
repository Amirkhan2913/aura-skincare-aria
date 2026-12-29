"use client";

import { Leaf, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallControls } from "@/components/CallControls";
import { HandoffCard } from "@/components/HandoffCard";
import { TestHelperBox } from "@/components/TestHelperBox";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import { AURA_POLICIES } from "@/lib/policies";
import {
  CallAgentState,
  DEFAULT_VOICE_SETTINGS,
  HandoffRecord,
  OrderRecord,
  TranscriptEntry,
} from "@/lib/types";
import { LiveVoiceController } from "@/lib/voice/live-session";

export default function HomePage() {
  const [agentState, setAgentState] = useState<CallAgentState>("idle");
  const [callId, setCallId] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [handoffs, setHandoffs] = useState<HandoffRecord[]>([]);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const controllerRef = useRef<LiveVoiceController | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/orders", { cache: "no-store" });
      const data = (await res.json()) as {
        orders?: OrderRecord[];
        error?: string;
      };
      if (!res.ok) {
        setDbError(data.error || "Failed to load orders from database.");
        return;
      }
      setDbError(null);
      setOrders(data.orders ?? []);
    } catch {
      setDbError("Network error while fetching orders from database.");
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    return () => {
      void controllerRef.current?.endCall();
    };
  }, []);

  const handleStartCall = useCallback(async () => {
    setError(null);
    setHandoffs([]);

    const controller = new LiveVoiceController({
      onCallId: setCallId,
      onStateChange: setAgentState,
      onTranscriptChange: setTranscript,
      onHandoff: (h) => setHandoffs((prev) => [h, ...prev]),
      onOrdersMutated: () => {
        void fetchOrders();
      },
      onError: setError,
      onMicLevel: setMicLevel,
    });

    controllerRef.current = controller;
    await controller.startCall(DEFAULT_VOICE_SETTINGS);
  }, [fetchOrders]);

  const handleEndCall = useCallback(async () => {
    await controllerRef.current?.endCall("Call ended by user.");
    setMicLevel(0);
    void fetchOrders();
  }, [fetchOrders]);

  const handleResetDemoData = useCallback(async () => {
    setResetting(true);
    try {
      const res = await fetch("/api/reset", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDbError(data.error || "Failed to reset demo data.");
        return;
      }
      setDbError(null);
      await fetchOrders();
    } catch {
      setDbError("Network error while resetting demo data.");
    } finally {
      setResetting(false);
    }
  }, [fetchOrders]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <header className="mb-7 flex flex-wrap items-center justify-between gap-4 border-b border-[#e4d9ca] pb-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#355240] to-[#4c6f59] text-[#faf6f0] shadow-sm">
            <Leaf className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold tracking-[0.18em] text-[#b86a5a] uppercase">
                Aura Skincare
              </span>
              <span className="text-[#c9bba9]">•</span>
              <span className="text-[11px] font-medium text-[#6f6154]">
                Botanical Care Concierge
              </span>
            </div>
            <h1 className="font-serif-display text-3xl font-semibold tracking-tight text-[#1f1b18] sm:text-4xl">
              Aria Voice Support Studio
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[#e3d7c6] bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#52463c] shadow-2xs">
            English • हिन्दी • Hinglish
          </span>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <CallControls
            agentState={agentState}
            callId={callId}
            micLevel={micLevel}
            error={error}
            onStartCall={handleStartCall}
            onEndCall={handleEndCall}
            onDismissError={() => setError(null)}
          />

          {handoffs.map((h, idx) => (
            <HandoffCard key={`${h.call_id}-${idx}`} handoff={h} />
          ))}

          <TranscriptPanel entries={transcript} />
        </div>

        <aside className="space-y-5 lg:col-span-5">
          <TestHelperBox
            orders={orders}
            loading={ordersLoading}
            resetting={resetting}
            dbError={dbError}
            onResetDemoData={handleResetDemoData}
          />

          <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-5 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#b86a5a]" />
              <h3 className="text-sm font-semibold text-[#1f1b18]">
                Aura Skincare Policies
              </h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#75675a]">
              Aria answers strictly from these guardrails.
            </p>
            <ul className="mt-3.5 space-y-2.5 text-xs text-[#54483d]">
              {AURA_POLICIES.map((p) => (
                <li
                  key={p.topic}
                  className="rounded-2xl border border-[#efe7dc] bg-[#fcf9f4] px-3 py-2 leading-relaxed"
                >
                  <span className="font-semibold text-[#355240]">
                    {p.topic}:
                  </span>{" "}
                  {p.rule}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  );
}
