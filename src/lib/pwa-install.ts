// This is a preference for this browser, never an account-wide install status.
const key = "newavely:pwa-installed";
type InstallNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<{ platform: string; url?: string; id?: string }[]>;
};
let remembered = false;
const listeners = new Set<() => void>();

function isAppWindow() {
  return (navigator as InstallNavigator).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches;
}

function readFlag() {
  try { return window.localStorage.getItem(key) === "1"; }
  catch { return remembered; }
}

function remember(installed: boolean) {
  remembered = installed;
  try {
    if (installed) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
  } catch { /* Private browsing may allow only in-memory state. */ }
  listeners.forEach(refresh => refresh());
}

export function confirmHomeInstall() {
  remember(true);
}

// Install can finish on any route. Don't intercept or suppress the browser prompt.
export function trackHomeInstall() {
  if (isAppWindow() && !readFlag()) confirmHomeInstall();
  const available = () => { if (!isAppWindow() && readFlag()) remember(false); };
  window.addEventListener("appinstalled", confirmHomeInstall);
  window.addEventListener("beforeinstallprompt", available);
  return () => {
    window.removeEventListener("appinstalled", confirmHomeInstall);
    window.removeEventListener("beforeinstallprompt", available);
  };
}

export function watchInstallGuide(show: (visible: boolean) => void) {
  const browser = navigator as InstallNavigator;
  const standalone = window.matchMedia("(display-mode: standalone)");
  let version = 0;
  async function refresh() {
    const request = ++version;
    if (isAppWindow() || readFlag() || remembered) {
      show(false);
      return;
    }
    let installed = false;
    try {
      const apps = await browser.getInstalledRelatedApps?.();
      // The manifest declares just our own PWA. Ignore any native app entries.
      installed = apps?.some(app => app.platform === "webapp" &&
        (app.url && new URL(app.url, location.origin).href === location.origin + "/manifest.webmanifest" ||
         app.id && new URL(app.id, location.origin).href === location.origin + "/")) ?? false;
    } catch { /* Safari and restricted contexts may not expose an install check. */ }
    if (request === version) show(!installed);
  }
  function storage(event: StorageEvent) {
    if (event.key !== key && event.key !== null) return;
    remembered = event.newValue === "1";
    void refresh();
  }
  listeners.add(refresh);
  window.addEventListener("storage", storage);
  window.addEventListener("pageshow", refresh);
  standalone.addEventListener?.("change", refresh);
  void refresh();
  return () => {
    ++version;
    listeners.delete(refresh);
    window.removeEventListener("storage", storage);
    window.removeEventListener("pageshow", refresh);
    standalone.removeEventListener?.("change", refresh);
  };
}
