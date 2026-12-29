import { browserGeneration, browserSessionHint } from "./auth-generation";

// Signals only invalidate the current layout. Only the server can establish
// the new account and permissions; never send credentials or paths across tabs.
const signedIn = "newavely:signed-in";
const signedOut = "newavely:signed-out";
export const authReturnSignal = "newavely-auth-complete";
let channel: BroadcastChannel | undefined;

export function notifyAuthChange(event: "SIGNED_IN" | "SIGNED_OUT") {
  const key = event === "SIGNED_IN" ? signedIn : signedOut;
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // BroadcastChannel does not deliver a message to its own sender.
    channel?.postMessage(key);
  }
}

export function watchAuthChanges() {
  let leaving = false;
  const generation = browserGeneration();
  const hadSession = browserSessionHint();
  function invalidate(key: unknown) {
    if (leaving || (key !== signedIn && key !== signedOut)) return;
    leaving = true;
    if (key === signedOut) window.location.replace("/");
    else window.location.reload();
  }
  const storage = (event: StorageEvent) => {
    if (event.newValue) invalidate(event.key);
  };
  const resume = (event: PageTransitionEvent) => {
    if (event.persisted) window.location.reload();
  };
  // Suspended tabs can miss the storage event. Check on resume and Back,
  // without polling the auth server or refreshing for ordinary token renewal.
  function reconcile() {
    if (generation !== browserGeneration()) invalidate(signedOut);
    else if (hadSession !== browserSessionHint()) invalidate(hadSession ? signedOut : signedIn);
  }
  window.addEventListener("focus", reconcile);
  window.addEventListener("popstate", reconcile);
  window.addEventListener("storage", storage);
  window.addEventListener("pageshow", resume);
  try {
    channel = new BroadcastChannel("newavely:auth");
    channel.onmessage = event => invalidate(event.data);
  } catch { /* Not available in every browser. */ }

  // The redirect flow exchanges its code on the server, outside the browser SDK.
  if (document.cookie.split(";").some(part => part.trim() === authReturnSignal + "=1")) {
    document.cookie = authReturnSignal + "=; Path=/; Max-Age=0; SameSite=Lax";
    notifyAuthChange("SIGNED_IN");
  }
  return () => {
    window.removeEventListener("focus", reconcile);
    window.removeEventListener("popstate", reconcile);
    window.removeEventListener("storage", storage);
    window.removeEventListener("pageshow", resume);
    channel?.close();
    channel = undefined;
  };
}
