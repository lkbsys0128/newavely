// The Google library is initialized once per document. Each visible button has
// its own state, so the credential is delivered only to the surface that
// initiated sign-in (e.g. home versus a protected prayer-note link).
type GoogleCredential = { credential?: string; state?: string };
type GoogleIdentityApi = {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredential) => void;
    nonce: string;
    auto_select: false;
    button_auto_select: false;
    use_fedcm_for_button: boolean;
    ux_mode: "popup";
  }): void;
  renderButton(parent: HTMLElement, config: {
    type: "standard";
    theme: "outline";
    size: "large";
    text: "signin_with";
    shape: "pill";
    logo_alignment: "center";
    width: number;
    locale: string;
    state: string;
  }): void;
};

type ButtonHandler = {
  credential: (token: string, nonce: string) => void;
  unavailable: () => void;
};

export function isGoogleWebClientId(value: string | undefined): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(value);
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

// Raw nonce stays in memory. Google receives only its SHA-256 digest; Supabase
// checks the raw nonce against the signed ID token, not a client-decoded JWT.
export async function createGoogleNonce() {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hashed = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))));
  return { raw, hashed };
}

export function createGoogleIdentitySession(nonce: string) {
  const handlers = new Map<string, ButtonHandler>();
  let used = false;
  return {
    register(state: string, handler: ButtonHandler) {
      if (used || !state || handlers.has(state)) {
        handler.unavailable();
        return null;
      }
      handlers.set(state, handler);
      return () => { if (handlers.get(state) === handler) handlers.delete(state); };
    },
    receive(response: GoogleCredential) {
      if (used) return;
      // A credential is single-use for this document. On any delivery we
      // retire all the buttons rather than risk exchanging the nonce twice.
      used = true;
      const selected = response.state ? handlers.get(response.state) : undefined;
      const token = response.credential;
      for (const handler of handlers.values()) {
        if (handler !== selected || !token) handler.unavailable();
      }
      handlers.clear();
      if (selected && token) selected.credential(token, nonce);
    },
  };
}

function googleApi(): GoogleIdentityApi | undefined {
  return (window as Window & { google?: { accounts?: { id?: GoogleIdentityApi } } }).google?.accounts?.id;
}

let loadPromise: Promise<GoogleIdentityApi> | undefined;
function loadGoogleIdentity() {
  const existing = googleApi();
  if (existing) return Promise.resolve(existing);
  loadPromise ??= new Promise<GoogleIdentityApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    const timeout = window.setTimeout(() => fail(), 8000);
    function fail() {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error("google_identity_unavailable"));
    }
    script.onload = () => {
      window.clearTimeout(timeout);
      const api = googleApi();
      if (api) resolve(api);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loadPromise;
}

let initialized: Promise<{ api: GoogleIdentityApi; session: ReturnType<typeof createGoogleIdentitySession> }> | undefined;
let initializedClientId: string | undefined;
function initialize(clientId: string) {
  if (initialized && initializedClientId !== clientId) throw new Error("google_identity_client_mismatch");
  initializedClientId = clientId;
  initialized ??= (async () => {
    const [api, nonce] = await Promise.all([loadGoogleIdentity(), createGoogleNonce()]);
    const session = createGoogleIdentitySession(nonce.raw);
    api.initialize({
      client_id: clientId,
      callback: session.receive,
      nonce: nonce.hashed,
      auto_select: false,
      button_auto_select: false,
      use_fedcm_for_button: process.env.NEXT_PUBLIC_GOOGLE_FEDCM_BUTTON !== "false",
      ux_mode: "popup",
    });
    return { api, session };
  })();
  return initialized;
}

export async function renderGoogleIdentityButton(options: {
  clientId: string;
  container: HTMLElement;
  locale: string;
  signal: AbortSignal;
  onCredential: ButtonHandler["credential"];
  onUnavailable: ButtonHandler["unavailable"];
}) {
  const { clientId, container, locale, signal } = options;
  const { api, session } = await initialize(clientId);
  if (signal.aborted || !container.isConnected) return null;
  // GIS echoes an opaque button identifier. Chrome 91 has getRandomValues but no randomUUID.
  const state = hex(crypto.getRandomValues(new Uint8Array(16)));
  let observer: ResizeObserver | undefined;
  let timer: number | undefined;
  let retired = false;
  const clearButton = () => {
    if (retired) return;
    retired = true;
    observer?.disconnect();
    if (timer !== undefined) window.clearTimeout(timer);
    container.replaceChildren();
  };
  const unregister = session.register(state, {
    credential: (token, nonce) => {
      clearButton();
      options.onCredential(token, nonce);
    },
    unavailable: () => {
      clearButton();
      options.onUnavailable();
    },
  });
  if (!unregister) return null;
  const cleanup = () => {
    unregister();
    clearButton();
    signal.removeEventListener("abort", cleanup);
  };
  const buttonWidth = () => Math.min(400, Math.max(160, container.clientWidth));
  let width = buttonWidth();
  const render = () => {
    api.renderButton(container, {
      type: "standard",
      theme: "outline",
      size: "large",
      text: "signin_with",
      shape: "pill",
      logo_alignment: "center",
      width,
      locale,
      state,
    });
  };
  // GIS fixes the iframe width at render time. After resizing settles, reuse
  // this button's registration and nonce instead of starting another session.
  const resize = () => {
    if (retired || !container.isConnected || !container.clientWidth) return;
    const nextWidth = buttonWidth();
    if (nextWidth === width) return;
    width = nextWidth;
    container.replaceChildren();
    try {
      render();
    } catch {
      cleanup();
      options.onUnavailable();
    }
  };
  try {
    render();
    if (typeof ResizeObserver !== "undefined" && !retired) {
      observer = new ResizeObserver(() => {
        if (timer !== undefined) window.clearTimeout(timer);
        if (!retired && container.clientWidth && buttonWidth() !== width) {
          timer = window.setTimeout(resize, 150);
        }
      });
      observer.observe(container);
    }
  } catch (error) {
    cleanup();
    throw error;
  }
  signal.addEventListener("abort", cleanup, { once: true });
  return cleanup;
}
