// Returning null ends polling. The caller owns error handling and retry delays.
export function startVisiblePolling(poll: () => Promise<number | null>, initialDelay: number) {
  let stopped = false;
  let running = false;
  let dueAt = Date.now() + initialDelay;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function clearTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    clearTimer();
    if (stopped || running || document.visibilityState === "hidden") return;
    timer = setTimeout(run, Math.max(0, dueAt - Date.now()));
  }

  async function run() {
    timer = undefined;
    if (stopped || running || document.visibilityState === "hidden") return;
    running = true;
    try {
      const delay = await poll();
      if (delay === null) stop();
      else dueAt = Date.now() + delay;
    } catch {
      // Unexpected callback failures must not create a tight retry loop.
      stop();
    } finally {
      running = false;
      schedule();
    }
  }

  function stop() {
    stopped = true;
    clearTimer();
    document.removeEventListener("visibilitychange", schedule);
  }

  document.addEventListener("visibilitychange", schedule);
  schedule();
  return stop;
}
