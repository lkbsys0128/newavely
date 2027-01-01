"use client";

import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { newUuid, timeoutSignal } from "@/lib/browser-compat";
import { createClient } from "@/lib/supabase/browser";
import css from "./worship-music.module.css";

export function MusicPresence({ day }: { day: string }) {
  const { t } = useLanguage();
  const [names, setNames] = useState<string[] | null>([]);
  useEffect(() => {
    let session: string | undefined;
    let timer: number | undefined;

    async function announce(id: string, active: boolean) {
      try {
        const { data, error } = await createClient().rpc("worship_music_editors", {
          p_day: day, p_session: id, p_active: active,
        }).abortSignal(timeoutSignal(8000));
        if (id === session && active) setNames(!error && Array.isArray(data) ? data : null);
      } catch {
        if (id === session && active) setNames(null);
      } finally {
        if (active && session === id) timer = window.setTimeout(() => void announce(id, true), 15000);
      }
    }

    function stop() {
      window.clearTimeout(timer);
      const id = session;
      session = undefined;
      if (id) void announce(id, false);
    }
    function sync() {
      if (document.hidden) return stop();
      if (session) return;
      setNames([]);
      session = newUuid();
      void announce(session, true);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", sync);
      stop();
    };
  }, [day]);

  if (names?.length === 0) return null;
  return <p role="status" className={css.presence}>
    <Users size={16} aria-hidden />
    {names ? t("worshipMusicEditing").replace("{names}", () => names.join(", ")) : t("worshipMusicPresenceError")}
  </p>;
}
