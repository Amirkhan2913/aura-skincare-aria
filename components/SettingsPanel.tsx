"use client";

import { Loader2, Play, RotateCcw, SlidersHorizontal, Square } from "lucide-react";
import { useRef, useState } from "react";
import { FEMALE_VOICES } from "@/lib/live-config";
import { CUSTOM_INSTRUCTIONS_MAX_LENGTH } from "@/lib/settings-schema";
import {
  LanguageOption,
  ReplyLengthOption,
  ToneOption,
  VoiceSettings,
} from "@/lib/types";

interface SettingsPanelProps {
  settings: VoiceSettings;
  callActive: boolean;
  saving: boolean;
  saveError: string | null;
  onChange: (next: VoiceSettings) => void;
  onResetToDefault: () => void;
}

const TONE_OPTIONS: Array<{
  value: ToneOption;
  summary: string;
}> = [
  { value: "Friendly", summary: "Warm & upbeat" },
  { value: "Formal", summary: "Polished & crisp" },
  { value: "Empathetic", summary: "Gentle & caring" },
];

const LANGUAGE_OPTIONS: LanguageOption[] = [
  "Auto",
  "English",
  "Hindi",
  "Hinglish",
];

const LENGTH_OPTIONS: Array<{ value: ReplyLengthOption; desc: string }> = [
  { value: "Short", desc: "Brief" },
  { value: "Detailed", desc: "Full" },
];

const SHORT_VOICE_TAG: Record<string, string> = {
  Aoede: "Warm",
  Kore: "Clear",
  Despina: "Smooth",
  Zephyr: "Bright",
};

export function SettingsPanel({
  settings,
  callActive,
  saving,
  saveError,
  onChange,
  onResetToDefault,
}: SettingsPanelProps) {
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreviewAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingVoice(null);
  };

  const handlePreviewVoice = async (voiceId: string) => {
    if (playingVoice === voiceId) {
      stopPreviewAudio();
      return;
    }

    stopPreviewAudio();
    setPreviewError(null);
    setPreviewingVoice(voiceId);

    try {
      const res = await fetch("/api/voice-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice: voiceId }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || "Could not preview voice.");
      }

      const audio = new Audio(
        `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`
      );
      audioRef.current = audio;
      setPlayingVoice(voiceId);
      audio.onended = () => {
        setPlayingVoice(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingVoice(null);
        setPreviewError("Browser could not play preview audio.");
      };
      await audio.play();
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "Voice preview failed."
      );
    } finally {
      setPreviewingVoice(null);
    }
  };

  const customLen = settings.custom_instructions.length;

  return (
    <section className="rounded-3xl border border-[#e6dccf] bg-white/90 p-4 shadow-[0_12px_36px_-18px_rgba(53,42,33,0.16)] backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe7dc] pb-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#b86a5a]" />
          <div>
            <h3 className="text-sm font-semibold text-[#1f1b18]">
              Voice Control Panel
            </h3>
            <p className="text-[11px] text-[#75675a]">
              {callActive
                ? "Changes apply from next reply (Voice: next call)."
                : "Saved across refresh."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#8a7a6c]">
            {saving ? "Saving..." : "Saved"}
          </span>
          <button
            type="button"
            onClick={onResetToDefault}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#dfd3c3] bg-[#faf6f0] px-2.5 py-1 text-[11px] font-medium text-[#3e342c] transition hover:bg-[#f2eadf]"
          >
            <RotateCcw className="h-3 w-3" />
            Reset to default
          </button>
        </div>
      </div>

      {saveError && (
        <div className="mt-2.5 rounded-xl border border-[#ebc2b9] bg-[#fdf2f0] px-3 py-1.5 text-xs text-[#7d2e22]">
          {saveError}
        </div>
      )}

      <div className="mt-3 space-y-3">
        {/* Speed */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="aria-speed-slider"
              className="text-xs font-semibold text-[#2d2620]"
            >
              Speed
            </label>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#edf6f0] px-2 py-0.2 text-[10px] font-medium text-[#26573b]">
                Live • Next reply
              </span>
              <span className="font-mono text-xs font-semibold text-[#355240]">
                {settings.speed.toFixed(2)}x
              </span>
            </div>
          </div>
          <input
            id="aria-speed-slider"
            type="range"
            min={0.7}
            max={1.3}
            step={0.05}
            value={settings.speed}
            onChange={(e) =>
              onChange({ ...settings, speed: Number(e.target.value) })
            }
            className="h-1.5 w-full cursor-pointer accent-[#355240]"
          />
        </div>

        {/* Tone */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#2d2620]">Tone</span>
            <span className="rounded-full bg-[#edf6f0] px-2 py-0.2 text-[10px] font-medium text-[#26573b]">
              Live • Next reply
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TONE_OPTIONS.map((opt) => {
              const selected = settings.tone === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChange({ ...settings, tone: opt.value })}
                  className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-left transition ${
                    selected
                      ? "border-[#355240] bg-[#355240] text-[#faf6f0] shadow-xs"
                      : "border-[#e6dccf] bg-[#fcf9f4] text-[#3a3129] hover:border-[#cbbba6]"
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.value}</div>
                  <div
                    className={`text-[10px] ${
                      selected ? "text-[#dbe7df]" : "text-[#7d6e60]"
                    }`}
                  >
                    {opt.summary}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Female Voices 2x2 Grid */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#2d2620]">
              Voice (Female)
            </span>
            <span className="rounded-full border border-[#e7d6c3] bg-[#fdf6ea] px-2 py-0.2 text-[10px] font-medium text-[#8a5818]">
              Applies from next call
            </span>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {FEMALE_VOICES.map((voice) => {
              const selected = settings.voice === voice.id;
              const isLoading = previewingVoice === voice.id;
              const isPlaying = playingVoice === voice.id;
              return (
                <div
                  key={voice.id}
                  className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 transition ${
                    selected
                      ? "border-[#355240] bg-[#f2f7f4]"
                      : "border-[#e6dccf] bg-[#fcf9f4]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onChange({ ...settings, voice: voice.id })}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full border-2 ${
                        selected
                          ? "border-[#355240] bg-[#355240] ring-2 ring-[#cce0d3]"
                          : "border-[#b8aa99] bg-white"
                      }`}
                    />
                    <span className="truncate text-xs font-medium text-[#1f1b18]">
                      {voice.id}{" "}
                      <span className="font-normal text-[#75675a]">
                        • {SHORT_VOICE_TAG[voice.id] ?? ""}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePreviewVoice(voice.id)}
                    disabled={isLoading}
                    aria-label={`Preview ${voice.id}`}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#dfd3c3] bg-white px-2 py-0.5 text-[10px] font-medium text-[#3e342c] transition hover:bg-[#f6efe6] disabled:opacity-50"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : isPlaying ? (
                      <Square className="h-2.5 w-2.5 fill-current text-[#9e4c3d]" />
                    ) : (
                      <Play className="h-2.5 w-2.5 fill-current text-[#355240]" />
                    )}
                    {isPlaying ? "Stop" : "Preview"}
                  </button>
                </div>
              );
            })}
          </div>
          {previewError && (
            <p className="mt-1 text-[11px] text-[#9e4c3d]">{previewError}</p>
          )}
        </div>

        {/* Language & Reply length */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#2d2620]">
                Language
              </span>
              <span className="rounded-full bg-[#edf6f0] px-1.5 py-0.2 text-[10px] font-medium text-[#26573b]">
                Live
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {LANGUAGE_OPTIONS.map((lang) => {
                const selected = settings.language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => onChange({ ...settings, language: lang })}
                    className={`cursor-pointer rounded-xl border px-2 py-1 text-[11px] font-medium transition ${
                      selected
                        ? "border-[#355240] bg-[#355240] text-[#faf6f0]"
                        : "border-[#e6dccf] bg-[#fcf9f4] text-[#3a3129] hover:border-[#cbbba6]"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#2d2620]">
                Reply Length
              </span>
              <span className="rounded-full bg-[#edf6f0] px-1.5 py-0.2 text-[10px] font-medium text-[#26573b]">
                Live
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-1">
              {LENGTH_OPTIONS.map((opt) => {
                const selected = settings.reply_length === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onChange({ ...settings, reply_length: opt.value })
                    }
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-2.5 py-1 text-left transition ${
                      selected
                        ? "border-[#355240] bg-[#355240] text-[#faf6f0]"
                        : "border-[#e6dccf] bg-[#fcf9f4] text-[#3a3129] hover:border-[#cbbba6]"
                    }`}
                  >
                    <span className="text-[11px] font-semibold">
                      {opt.value}
                    </span>
                    <span
                      className={`text-[10px] ${
                        selected ? "text-[#dbe7df]" : "text-[#7d6e60]"
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Custom Instructions */}
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="custom-instructions-input"
              className="text-xs font-semibold text-[#2d2620]"
            >
              Custom Instructions (Style &amp; Offers Only)
            </label>
            <span className="font-mono text-[10px] text-[#7c6e60]">
              {customLen}/{CUSTOM_INSTRUCTIONS_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="custom-instructions-input"
            rows={2}
            maxLength={CUSTOM_INSTRUCTIONS_MAX_LENGTH}
            value={settings.custom_instructions}
            onChange={(e) =>
              onChange({
                ...settings,
                custom_instructions: e.target.value.slice(
                  0,
                  CUSTOM_INSTRUCTIONS_MAX_LENGTH
                ),
              })
            }
            placeholder="Example: Mention 10% off orders above ₹999 (policies always override)."
            className="w-full rounded-2xl border border-[#e2d6c6] bg-[#fcf9f4] px-3 py-2 text-xs leading-relaxed text-[#1f1b18] placeholder-[#9c8d7e] focus:border-[#355240] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </section>
  );
}
