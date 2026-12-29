import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SilenceTimer } from "@/lib/voice/silence-timer";

describe("SilenceTimer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not fire while paused (speaking or tool running)", () => {
    const onCheckIn = vi.fn();
    const onTimeoutEnd = vi.fn();
    const timer = new SilenceTimer({
      checkInDelayMs: 5000,
      endDelayAfterCheckInMs: 4000,
      onCheckIn,
      onTimeoutEnd,
    });

    timer.setPaused(true);
    vi.advanceTimersByTime(20000);
    expect(onCheckIn).not.toHaveBeenCalled();
    expect(onTimeoutEnd).not.toHaveBeenCalled();
  });

  it("checks in once, waits while Aria responds, then ends after second silence", () => {
    const onCheckIn = vi.fn();
    const onTimeoutEnd = vi.fn();
    const timer = new SilenceTimer({
      checkInDelayMs: 5000,
      endDelayAfterCheckInMs: 4000,
      onCheckIn,
      onTimeoutEnd,
    });

    timer.setPaused(false);
    vi.advanceTimersByTime(4999);
    expect(onCheckIn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onCheckIn).toHaveBeenCalledTimes(1);

    // Timer stays paused while Aria speaks check-in
    vi.advanceTimersByTime(10000);
    expect(onTimeoutEnd).not.toHaveBeenCalled();

    // Aria finishes speaking check-in -> resume listening
    timer.setPaused(false);
    vi.advanceTimersByTime(4000);
    expect(onTimeoutEnd).toHaveBeenCalledTimes(1);
  });

  it("resets check-in state when customer speaks again", () => {
    const onCheckIn = vi.fn();
    const onTimeoutEnd = vi.fn();
    const timer = new SilenceTimer({
      checkInDelayMs: 5000,
      endDelayAfterCheckInMs: 4000,
      onCheckIn,
      onTimeoutEnd,
    });

    timer.setPaused(false);
    vi.advanceTimersByTime(5000);
    expect(onCheckIn).toHaveBeenCalledTimes(1);

    timer.setPaused(false);
    timer.markUserActivity();
    vi.advanceTimersByTime(4500);
    expect(onTimeoutEnd).not.toHaveBeenCalled();
    expect(onCheckIn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(500);
    expect(onCheckIn).toHaveBeenCalledTimes(2);
    expect(onTimeoutEnd).not.toHaveBeenCalled();
  });
});
