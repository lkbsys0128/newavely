"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "./language-provider";
import styles from "./notification-center.module.css";

type Device = { publicKey: string; enabled: boolean; groups: boolean; music: boolean; musicAvailable: boolean };
type Action = "status" | "enable" | "disable" | "settings";

async function save(action: Action, locale: string, subscription: PushSubscription | null, settings?: Partial<Device>) {
  const response = await fetch("/api/web-push", {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", "X-Newavely": "push" },
    body: JSON.stringify({ action, locale, subscription, groups: settings?.groups, music: settings?.music }),
  });
  const data = await response.json();
  if (data.available === false) return null;
  if (!response.ok || !data.publicKey) throw new Error();
  return data as Device;
}

type PushTopic = "groups" | "music";

export function PushTopicSettings({ device, busy, onChange }: {
  device: Device;
  busy: boolean;
  onChange: (settings: Partial<Device>) => void;
}) {
  const { t } = useLanguage();
  if (!device.enabled) return null;
  const topics: PushTopic[] = device.musicAvailable === true ? ["groups", "music"] : ["groups"];
  return topics.map(key =>
    <label key={key} className={styles.option}>
      {t(key === "groups" ? "pushGroup" : "pushMusic")}
      <input type="checkbox" role="switch" checked={device[key]} disabled={busy}
        onChange={() => onChange({ groups: device.groups, music: device.music, [key]: !device[key] })}/>
    </label>);
}

export function PushSettings() {
  const { locale, t } = useLanguage();
  const [device, setDevice] = useState<Device | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [supported] = useState(() => typeof window !== "undefined" && "serviceWorker" in navigator &&
    "PushManager" in window && "Notification" in window);
  const [note, setNote] = useState<"pushUnsupported" | "pushDenied" | "pushError" | null>(supported ? null : "pushUnsupported");

  useEffect(() => {
    if (!supported) return;
    let active = true;
    async function load() {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const sub = await registration?.pushManager.getSubscription() ?? null;
      const current = await save("status", locale, sub);
      if (active) {
        setSubscription(sub);
        setDevice(current);
        setNote(Notification.permission === "denied" ? "pushDenied" : null);
      }
    }
    load().catch(() => { if (active) setNote("pushError"); }).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [locale, supported]);

  async function change(action: Action, settings?: Partial<Device>) {
    if (!device || busy) return;
    setBusy(true);
    setNote(null);
    let sub = subscription;
    try {
      if (action === "enable") {
        if (await Notification.requestPermission() !== "granted") {
          setNote(Notification.permission === "denied" ? "pushDenied" : "pushError");
          return;
        }
        await navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
        const registration = await navigator.serviceWorker.ready;
        const key = atob(device.publicKey.replace(/-/g, "+").replace(/_/g, "/"));
        const applicationServerKey = Uint8Array.from(key, c => c.charCodeAt(0));
        sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      const updated = await save(action, locale, sub, settings);
      if (!updated) throw new Error();
      setDevice(updated);
      if (action === "disable") await sub?.unsubscribe();
      setSubscription(action === "disable" ? null : sub);
    } catch {
      if (sub && !subscription) await sub.unsubscribe().catch(() => false);
      setNote("pushError");
    } finally { setBusy(false); }
  }

  return <section className={styles.push} aria-label={t("uiPushSection")}>
    <h3>{t("uiPushSection")}</h3>
    {device && <label className={styles.option}>
      <strong>{t("pushDevice")}</strong>
      <input type="checkbox" role="switch" checked={device.enabled} disabled={busy || (!device.enabled && note === "pushDenied")}
        onChange={() => change(device.enabled ? "disable" : "enable")}/>
    </label>}
    <p role="status">{note ? t(note) : device ? t("pushHint") : !loaded && supported ? t("uiPushLoading") : t("uiPushUnavailable")}</p>
    {device && <PushTopicSettings device={device} busy={busy} onChange={settings => change("settings", settings)} />}
  </section>;
}
