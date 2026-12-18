export type StopwatchStatus = "idle" | "running" | "paused";

export interface StopwatchState {
  status: StopwatchStatus;
  accumulatedMs: number;
  startedAtMs: number | null;
}

/** Creates an initial idle stopwatch state at 0 ms. */
export function createStopwatchState(): StopwatchState {
  return {
    status: "idle",
    accumulatedMs: 0,
    startedAtMs: null,
  };
}

/** Starts the stopwatch from idle or resumes from paused (no-op if already running). */
export function startStopwatch(
  state: StopwatchState,
  now = Date.now()
): StopwatchState {
  if (state.status === "running") {
    return state;
  }
  return {
    status: "running",
    accumulatedMs: state.status === "idle" ? 0 : Math.max(0, state.accumulatedMs),
    startedAtMs: now,
  };
}

/** Pauses a running stopwatch, freezing elapsed time into accumulatedMs. */
export function pauseStopwatch(
  state: StopwatchState,
  now = Date.now()
): StopwatchState {
  if (state.status !== "running" || state.startedAtMs === null) {
    return state;
  }
  const delta = Math.max(0, now - state.startedAtMs);
  return {
    status: "paused",
    accumulatedMs: Math.max(0, state.accumulatedMs) + delta,
    startedAtMs: null,
  };
}

/** Resumes a paused stopwatch without losing accumulated elapsed time. */
export function resumeStopwatch(
  state: StopwatchState,
  now = Date.now()
): StopwatchState {
  if (state.status !== "paused") {
    return state;
  }
  return {
    status: "running",
    accumulatedMs: Math.max(0, state.accumulatedMs),
    startedAtMs: now,
  };
}

/** Resets the stopwatch back to idle with zero elapsed time. */
export function resetStopwatch(): StopwatchState {
  return createStopwatchState();
}

/** Computes total active elapsed milliseconds, excluding any paused intervals. */
export function getElapsedMs(
  state: StopwatchState,
  now = Date.now()
): number {
  const base = Math.max(0, state.accumulatedMs);
  if (state.status === "running" && state.startedAtMs !== null) {
    return base + Math.max(0, now - state.startedAtMs);
  }
  return base;
}

/** Formats milliseconds into "HH:MM:SS" duration string. */
export function formatDuration(ms: number): string {
  const safeMs = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(seconds).padStart(2, "0"),
  ].join(":");
}
