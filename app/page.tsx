"use client";

import { BarChart3, Check, History, Leaf, Mic, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CallControls } from "@/components/CallControls";
import { CallHistory } from "@/components/CallHistory";
import { CallRecordDetail } from "@/components/CallRecordDetail";
import { HandoffCard } from "@/components/HandoffCard";
import { ManagerDashboard } from "@/components/ManagerDashboard";
import { SettingsPanel } from "@/components/SettingsPanel";
import { TestHelperBox } from "@/components/TestHelperBox";
import { TranscriptPanel } from "@/components/TranscriptPanel";
import { computeDashboardStats } from "@/lib/dashboard-stats";
import { AURA_POLICIES } from "@/lib/policies";
import { normalizeVoiceSettings } from "@/lib/settings-schema";
import {
  CallAgentState,
  DEFAULT_VOICE_SETTINGS,
  DashboardStats,
  HandoffRecord,
  OrderRecord,
  StoredCallRecord,
  TranscriptEntry,
  VoiceSettings,
} from "@/lib/types";
import { LiveVoiceController } from "@/lib/voice/live-session";

const LOCAL_SETTINGS_KEY = "aura_aria_voice_settings_v1";

type ActiveTab = "studio" | "history" | "dashboard";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");

  const [agentState, setAgentState] = useState<CallAgentState>("idle");
  const [callId, setCallId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [handoffs, setHandoffs] = useState<HandoffRecord[]>([]);
  const [latestCompletedCall, setLatestCompletedCall] =
    useState<StoredCallRecord | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [settings, setSettings] = useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [calls, setCalls] = useState<StoredCallRecord[]>([]);
  const [callsLoading, setCallsLoading] = useState(true);
  const [callsError, setCallsError] = useState<string | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [serverDashboard, setServerDashboard] =
    useState<DashboardStats | null>(null);

  const controllerRef = useRef<LiveVoiceController | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userEditedSettingsRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const fetchOrders = useCallback(async () => {
    setOrdersLoading(true);
    setDbError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      const res = await fetch("/api/orders", {
        cache: "no-store",
        signal: controller.signal,
      });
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
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setDbError("Timed out loading sample orders from database. Please retry.");
      } else {
        setDbError("Network error while fetching orders from database.");
      }
    } finally {
      clearTimeout(timer);
      setOrdersLoading(false);
    }
  }, []);

  const fetchCalls = useCallback(async () => {
    setCallsLoading(true);
    try {
      const res = await fetch("/api/calls", { cache: "no-store" });
      const data = (await res.json()) as {
        calls?: StoredCallRecord[];
        dashboard?: DashboardStats;
        error?: string;
      };
      if (!res.ok) {
        setCallsError(data.error || "Failed to load call history.");
        return;
      }
      setCallsError(null);
      const loaded = data.calls ?? [];
      setCalls(loaded);
      if (data.dashboard) {
        setServerDashboard(data.dashboard);
      }
      setSelectedCallId((prev) => prev ?? loaded[0]?.call_id ?? null);
    } catch {
      setCallsError("Network error while loading call history.");
    } finally {
      setCallsLoading(false);
    }
  }, []);

  const handleSelectHistoryCall = useCallback(async (targetId: string) => {
    setSelectedCallId(targetId);
    try {
      const res = await fetch(`/api/calls/${encodeURIComponent(targetId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { call?: StoredCallRecord };
      if (data.call) {
        setCalls((prev) =>
          prev.map((c) => (c.call_id === data.call!.call_id ? data.call! : c))
        );
      }
    } catch {
      // Keep existing list item if detail fetch fails
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
    void fetchCalls();

    try {
      const cached = localStorage.getItem(LOCAL_SETTINGS_KEY);
      if (cached) {
        setSettings(normalizeVoiceSettings(JSON.parse(cached)));
      }
    } catch {
      // Ignore malformed localStorage cache
    }

    fetch("/api/settings", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok || userEditedSettingsRef.current) return;
        const data = (await res.json()) as { settings?: VoiceSettings };
        if (data.settings && !userEditedSettingsRef.current) {
          const normalized = normalizeVoiceSettings(data.settings);
          setSettings(normalized);
          try {
            localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(normalized));
          } catch {
            // Ignore storage quota errors
          }
        }
      })
      .catch(() => {});
  }, [fetchCalls, fetchOrders]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      void controllerRef.current?.endCall();
    };
  }, []);

  const handleSettingsChange = useCallback((rawNext: VoiceSettings) => {
    userEditedSettingsRef.current = true;
    const next = normalizeVoiceSettings(rawNext);
    setSettings(next);
    setSettingsError(null);

    try {
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }

    controllerRef.current?.updateSettingsLive(next);

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    setSavingSettings(true);
    saveTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: next }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          setSettingsError(data.error || "Could not save settings to server.");
        }
      } catch {
        setSettingsError("Network error while saving settings.");
      } finally {
        setSavingSettings(false);
      }
    }, 300);
  }, []);

  const handleResetSettings = useCallback(async () => {
    userEditedSettingsRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    setSettings(DEFAULT_VOICE_SETTINGS);
    setSettingsError(null);

    try {
      localStorage.setItem(
        LOCAL_SETTINGS_KEY,
        JSON.stringify(DEFAULT_VOICE_SETTINGS)
      );
    } catch {
      // Ignore storage quota errors
    }

    controllerRef.current?.updateSettingsLive(DEFAULT_VOICE_SETTINGS);
    showToast("Settings reset to default.");

    setSavingSettings(true);
    try {
      const res = await fetch("/api/settings", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setSettingsError(data.error || "Could not reset settings on server.");
      }
    } catch {
      setSettingsError("Network error while resetting settings.");
    } finally {
      setSavingSettings(false);
    }
  }, [showToast]);

  const getAnalysers = useCallback(
    () => controllerRef.current?.getAnalysers() ?? { mic: null, playback: null },
    []
  );

  const handleStartCall = useCallback(async () => {
    setError(null);
    setHandoffs([]);
    setLatestCompletedCall(null);

    const controller = new LiveVoiceController({
      onCallId: setCallId,
      onStateChange: setAgentState,
      onTranscriptChange: setTranscript,
      onHandoff: (h) => setHandoffs((prev) => [h, ...prev]),
      onOrdersMutated: () => {
        void fetchOrders();
      },
      onCallFinalized: (completedCall) => {
        setLatestCompletedCall(completedCall);
        setSelectedCallId(completedCall.call_id);
        void fetchCalls();
      },
      onSettingsToast: showToast,
      onError: setError,
    });

    controllerRef.current = controller;
    await controller.startCall(settings);
  }, [fetchCalls, fetchOrders, settings, showToast]);

  const handleEndCall = useCallback(async () => {
    await controllerRef.current?.endCall("Call ended by user.");
    void fetchOrders();
    void fetchCalls();
  }, [fetchCalls, fetchOrders]);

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
      showToast("Demo orders restored.");
    } catch {
      setDbError("Network error while resetting demo data.");
    } finally {
      setResetting(false);
    }
  }, [fetchOrders, showToast]);

  const dashboardStats = useMemo(
    () => serverDashboard ?? computeDashboardStats(calls),
    [calls, serverDashboard]
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-3.5 sm:px-6 lg:px-8">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#e4d9ca] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#355240] to-[#4c6f59] text-[#faf6f0] shadow-xs">
            <Leaf className="h-4 w-4" />
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="font-serif-display text-xl font-semibold tracking-tight text-[#1f1b18] sm:text-2xl">
              Aria Voice Studio
            </h1>
            <span className="text-[11px] font-semibold tracking-[0.14em] text-[#b86a5a] uppercase">
              Aura Skincare
            </span>
          </div>
        </div>

        <nav
          aria-label="Primary workspace views"
          className="flex flex-wrap items-center gap-1 rounded-2xl border border-[#e3d7c6] bg-white/85 p-1 shadow-2xs"
        >
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "studio"
                ? "bg-[#355240] text-[#faf6f0]"
                : "text-[#52463c] hover:bg-[#f6efe6]"
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            Voice Studio
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("history");
              void fetchCalls();
            }}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "history"
                ? "bg-[#355240] text-[#faf6f0]"
                : "text-[#52463c] hover:bg-[#f6efe6]"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Call History
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                activeTab === "history"
                  ? "bg-white/20 text-white"
                  : "bg-[#f3ece2] text-[#5e5043]"
              }`}
            >
              {calls.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("dashboard");
              void fetchCalls();
            }}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "dashboard"
                ? "bg-[#355240] text-[#faf6f0]"
                : "text-[#52463c] hover:bg-[#f6efe6]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Dashboard
          </button>
        </nav>
      </header>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-2xl border border-[#c8e3d2] bg-[#edf6f0] px-4 py-2.5 text-xs font-medium text-[#26573b] shadow-lg"
        >
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Keep Voice Studio mounted so switching tabs never tears down an active call */}
      <div className={activeTab === "studio" ? "block" : "hidden"}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <CallControls
              agentState={agentState}
              callId={callId}
              getAnalysers={getAnalysers}
              error={error}
              onStartCall={handleStartCall}
              onEndCall={handleEndCall}
              onDismissError={() => setError(null)}
            />

            {handoffs.map((h, idx) => (
              <HandoffCard key={`${h.call_id}-${idx}`} handoff={h} />
            ))}

            <TranscriptPanel entries={transcript} />

            {latestCompletedCall && (
              <CallRecordDetail
                call={latestCompletedCall}
                title="Latest Call Summary & Record"
              />
            )}

            <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-4 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#b86a5a]" />
                <h3 className="text-sm font-semibold text-[#1f1b18]">
                  Aura Skincare Policies
                </h3>
              </div>
              <ul className="mt-2.5 grid grid-cols-1 gap-2 text-xs text-[#54483d] sm:grid-cols-2">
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
          </div>

          <aside className="space-y-4 lg:col-span-5">
            <TestHelperBox
              orders={orders}
              loading={ordersLoading}
              resetting={resetting}
              dbError={dbError}
              onResetDemoData={handleResetDemoData}
              onRetry={() => void fetchOrders()}
            />

            <SettingsPanel
              settings={settings}
              callActive={agentState !== "idle"}
              saving={savingSettings}
              saveError={settingsError}
              onChange={handleSettingsChange}
              onResetToDefault={() => void handleResetSettings()}
            />
          </aside>
        </div>
      </div>

      {activeTab === "history" && (
        <CallHistory
          calls={calls}
          selectedCallId={selectedCallId}
          loading={callsLoading}
          error={callsError}
          onSelectCall={(id) => void handleSelectHistoryCall(id)}
          onRefresh={() => void fetchCalls()}
        />
      )}

      {activeTab === "dashboard" && (
        <ManagerDashboard
          stats={dashboardStats}
          loading={callsLoading}
          onRefresh={() => void fetchCalls()}
          onOpenCall={(id) => {
            setActiveTab("history");
            void handleSelectHistoryCall(id);
          }}
          onMakeTestCall={() => setActiveTab("studio")}
        />
      )}
    </main>
  );
}
