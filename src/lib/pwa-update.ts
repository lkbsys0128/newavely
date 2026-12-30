const validRevision = /^[0-9a-f]{40}$/;
const editable = 'input:not([type="hidden"], [type="search"]), textarea, select, [contenteditable="true"]';
const blocked = '[data-pwa-blocked="true"], [aria-busy="true"], dialog[open]';

// Private drafts can outlive their input (e.g. while reauthorizing on resume).
// Only track the lock, never form values or account information.
const locks = new Set<symbol>();
const unlocked = "newavely:pwa-unlocked";
export function holdPwaUpdate() {
  const lock = Symbol();
  locks.add(lock);
  return () => {
    locks.delete(lock);
    if (!locks.size) window.dispatchEvent(new Event(unlocked));
  };
}

export function watchPwaUpdates(revision: string) {
  if (!validRevision.test(revision) ||
      !(window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone)) return;

  // For forms without an explicit save signal, wait until the edited field
  // leaves the document. React controlled fields also update defaultValue.
  const changed = new WeakSet<Element>();
  function markEdited(event: Event) {
    const field = event.target;
    if (field instanceof Element && field.matches(editable) && !field.closest("[data-pwa-managed]")) {
      changed.add(field);
    }
  }
  function busy() {
    return locks.size || document.querySelector(blocked) || document.activeElement?.matches(editable) ||
      Array.from(document.querySelectorAll(editable)).some(field => changed.has(field));
  }

  let hidden = document.hidden;
  let pending: "check" | "apply" | undefined;
  let retry = false;
  let timer: number | undefined;
  let request: AbortController | undefined;
  const observer = new MutationObserver(wake);

  function pause() {
    window.clearTimeout(timer);
    observer.disconnect();
    request?.abort();
    request = undefined;
  }

  function wake() {
    if (!pending || hidden || document.hidden || !navigator.onLine || request) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(check, 300);
  }

  function editorChanged() {
    if (pending === "apply") wake();
  }

  async function check() {
    if (!pending || hidden || document.hidden || !navigator.onLine || request) return;
    if (pending === "apply" && busy()) {
      // Only observe local editor transitions while a resume is waiting.
      observer.observe(document.body, { subtree: true, childList: true, attributes: true,
        attributeFilter: ["open", "aria-busy", "data-pwa-blocked"] });
      return;
    }
    observer.disconnect();
    if (pending === "apply") {
      pending = undefined;
      // Reload the same history entry, preserving query, hash and native scroll restoration.
      window.location.reload();
      return;
    }
    const controller = new AbortController();
    request = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch("/api/release-features", {
        cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
      });
      if (!response.ok) throw new Error("Release unavailable");
      const latest = (await response.json())?.revision;
      if (request !== controller || controller.signal.aborted) return;
      pending = typeof latest === "string" && validRevision.test(latest) && latest !== revision ? "apply" : undefined;
    } catch {
      if (request !== controller) return;
      // A radio can take a moment to reconnect even when onLine is already true.
      if (retry && navigator.onLine) pending = undefined;
      if (!retry && navigator.onLine && !document.hidden) {
        retry = true;
        timer = window.setTimeout(check, 3000);
      }
      return;
    } finally {
      window.clearTimeout(timeout);
      if (request === controller) request = undefined;
    }
    // Recheck the guards in case typing started during the request.
    if (pending === "apply") void check();
  }

  function sleep() {
    hidden = true;
    pause();
  }
  function visibility() {
    if (document.hidden) return sleep();
    if (!hidden) return;
    hidden = false;
    pending = "check";
    retry = false;
    wake();
  }
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", sleep);
  window.addEventListener("pageshow", visibility);
  window.addEventListener("offline", pause);
  window.addEventListener("online", wake);
  window.addEventListener(unlocked, editorChanged);
  document.addEventListener("focusout", editorChanged);
  document.addEventListener("input", markEdited, true);
  document.addEventListener("change", markEdited, true);
  return () => {
    pending = undefined;
    pause();
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", sleep);
    window.removeEventListener("pageshow", visibility);
    window.removeEventListener("offline", pause);
    window.removeEventListener("online", wake);
    window.removeEventListener(unlocked, editorChanged);
    document.removeEventListener("focusout", editorChanged);
    document.removeEventListener("input", markEdited, true);
    document.removeEventListener("change", markEdited, true);
  };
}
