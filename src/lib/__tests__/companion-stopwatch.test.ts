import { describe, expect, it } from "vitest";
import {
  createStopwatchState,
  formatDuration,
  getElapsedMs,
  pauseStopwatch,
  resetStopwatch,
  resumeStopwatch,
  startStopwatch,
} from "../companion/stopwatch";

describe("companion stopwatch", () => {
  it("starts in idle state with zero elapsed time", () => {
    const state = createStopwatchState();
    expect(state).toEqual({
      status: "idle",
      accumulatedMs: 0,
      startedAtMs: null,
    });
    expect(getElapsedMs(state, 5000)).toBe(0);
  });

  it("tracks elapsed time while running and is idempotent on repeated start", () => {
    const idle = createStopwatchState();
    const started = startStopwatch(idle, 1000);
    expect(started.status).toBe("running");
    expect(getElapsedMs(started, 4500)).toBe(3500);

    const repeatedStart = startStopwatch(started, 2000);
    expect(repeatedStart).toBe(started);
    expect(getElapsedMs(repeatedStart, 4500)).toBe(3500);
  });

  it("excludes paused intervals across multiple pause/resume cycles", () => {
    let state = createStopwatchState();
    state = startStopwatch(state, 1000);
    // Active for 4s (1000 -> 5000)
    state = pauseStopwatch(state, 5000);
    expect(state.status).toBe("paused");
    expect(getElapsedMs(state, 5000)).toBe(4000);
    // Time passes while paused (5000 -> 15000)
    expect(getElapsedMs(state, 15000)).toBe(4000);

    // Resume at 15000, run for 2.5s until 17500
    state = resumeStopwatch(state, 15000);
    expect(state.status).toBe("running");
    expect(getElapsedMs(state, 17500)).toBe(6500);

    // Pause again at 17500, idle for 10s, resume at 27500, check at 30000 (+2.5s)
    state = pauseStopwatch(state, 17500);
    expect(getElapsedMs(state, 25000)).toBe(6500);
    state = resumeStopwatch(state, 27500);
    expect(getElapsedMs(state, 30000)).toBe(9000);
  });

  it("handles no-op transitions and negative clock skew safely", () => {
    const idle = createStopwatchState();
    expect(pauseStopwatch(idle, 1000)).toBe(idle);
    expect(resumeStopwatch(idle, 1000)).toBe(idle);

    const running = startStopwatch(idle, 5000);
    expect(resumeStopwatch(running, 6000)).toBe(running);
    expect(getElapsedMs(running, 4000)).toBe(0);

    const paused = pauseStopwatch(running, 4000);
    expect(paused.accumulatedMs).toBe(0);
    expect(pauseStopwatch(paused, 8000)).toBe(paused);
  });

  it("resets back to idle zero state", () => {
    const running = startStopwatch(createStopwatchState(), 1000);
    const paused = pauseStopwatch(running, 6000);
    expect(getElapsedMs(paused)).toBe(5000);

    const reset = resetStopwatch();
    expect(reset).toEqual(createStopwatchState());
    expect(getElapsedMs(reset, 9999)).toBe(0);
  });

  it("formats durations as HH:MM:SS", () => {
    expect(formatDuration(0)).toBe("00:00:00");
    expect(formatDuration(-500)).toBe("00:00:00");
    expect(formatDuration(Number.NaN)).toBe("00:00:00");
    expect(formatDuration(999)).toBe("00:00:00");
    expect(formatDuration(1000)).toBe("00:00:01");
    expect(formatDuration(65_400)).toBe("00:01:05");
    expect(formatDuration(3_661_000)).toBe("01:01:01");
    expect(formatDuration(366_100_000)).toBe("101:41:40");
  });
});
