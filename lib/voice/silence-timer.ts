export interface SilenceTimerOptions {
  checkInDelayMs?: number;
  endDelayAfterCheckInMs?: number;
  onCheckIn: () => void;
  onTimeoutEnd: () => void;
}

/**
 * Tracks customer silence while Aria is listening.
 * Explicitly pauses while Aria is speaking, thinking, or executing a tool.
 */
export class SilenceTimer {
  private readonly checkInDelayMs: number;
  private readonly endDelayAfterCheckInMs: number;
  private readonly onCheckIn: () => void;
  private readonly onTimeoutEnd: () => void;

  private timerId: ReturnType<typeof setTimeout> | null = null;
  private paused = true;
  private checkedInOnce = false;
  private disposed = false;

  constructor(options: SilenceTimerOptions) {
    this.checkInDelayMs = options.checkInDelayMs ?? 12_000;
    this.endDelayAfterCheckInMs = options.endDelayAfterCheckInMs ?? 10_000;
    this.onCheckIn = options.onCheckIn;
    this.onTimeoutEnd = options.onTimeoutEnd;
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.clearTimer();
    } else {
      this.scheduleNext();
    }
  }

  markUserActivity(): void {
    if (this.disposed) return;
    this.checkedInOnce = false;
    if (!this.paused) {
      this.clearTimer();
      this.scheduleNext();
    }
  }

  private scheduleNext(): void {
    this.clearTimer();
    if (this.disposed || this.paused) return;

    const delay = this.checkedInOnce
      ? this.endDelayAfterCheckInMs
      : this.checkInDelayMs;

    this.timerId = setTimeout(() => {
      this.timerId = null;
      if (this.disposed || this.paused) return;

      if (!this.checkedInOnce) {
        this.checkedInOnce = true;
        this.paused = true;
        this.onCheckIn();
      } else {
        this.paused = true;
        this.onTimeoutEnd();
      }
    }, delay);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
  }
}
