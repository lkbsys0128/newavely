// Read-only effects. Unlike a workflow poll, even a one-shot private read must
// clear on hide and reauthorize on return. Never share responses between hooks.
export function startVisibleRead<T>(options: {
  read: (signal: AbortSignal) => Promise<T>;
  receive: (data: T) => void;
  onError?: (error: unknown) => void;
  clearPrivate?: () => void;
  interval: number | ((data: T) => number);
  delay: number;
  timeout: number;
}) {
  let due = Date.now() + options.delay;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | undefined;
  let failures = 0;

  function schedule() {
    clearTimeout(timer);
    if (active || document.hidden || !navigator.onLine || !Number.isFinite(due)) return;
    timer = setTimeout(run, Math.max(0, due - Date.now()));
  }

  async function run() {
    if (active || document.hidden || !navigator.onLine) return;
    const request = new AbortController();
    active = request;
    const started = Date.now();
    timeout = setTimeout(() => request.abort(), options.timeout);
    try {
      const data = await options.read(request.signal);
      if (active !== request) return;
      if (request.signal.aborted) throw new Error("Read aborted");
      const interval = typeof options.interval === "function" ? options.interval(data) : options.interval;
      due = interval ? Math.max(started + interval, Date.now() + 1000) : Infinity;
      failures = 0;
      options.receive(data);
    } catch (error) {
      if (active !== request) return;
      const base = typeof options.interval === "number" ? Math.min(60_000, options.interval) : 60_000;
      due = base ? Date.now() + Math.min(300_000, base * 2 ** failures) : Infinity;
      failures = Math.min(failures + 1, 5);
      options.onError?.(error);
    } finally {
      if (active === request) {
        clearTimeout(timeout);
        active = undefined;
        schedule();
      }
    }
  }

  function cancel() {
    clearTimeout(timer);
    clearTimeout(timeout);
    active?.abort();
    active = undefined;
  }

  function offline() {
    cancel();
    if (options.clearPrivate) {
      due = Date.now() + options.delay;
      if (!document.hidden) options.onError?.(new Error("offline"));
    }
  }

  function visibility() {
    if (document.hidden) {
      cancel();
      options.clearPrivate?.();
      return;
    }
    if (!navigator.onLine) return offline();
    if (options.clearPrivate) due = Date.now() + Math.max(150, options.delay);
    schedule();
  }

  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("offline", offline);
  window.addEventListener("online", schedule);
  if (document.hidden) options.clearPrivate?.();
  if (!navigator.onLine) offline();
  else schedule();
  return () => {
    cancel();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", schedule);
  };
}
