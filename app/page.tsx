"use client";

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
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
        <div>
          <span className="text-xs font-semibold tracking-wider text-rose-700 uppercase">
            Aura Skincare Support
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">
            Aria — AI Voice Support Agent
          </h1>
        </div>
        <div className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-600">
          English • Hindi • Hinglish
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

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-stone-900">
              Aura Skincare Policies (Source of Truth)
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-stone-600">
              {AURA_POLICIES.map((p) => (
                <li key={p.topic}>
                  <span className="font-semibold text-stone-800">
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
