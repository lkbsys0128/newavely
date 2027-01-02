"use client";

import { useState } from "react";
import { ArchiveButton, PrayerSongArchive } from "@/components/prayer-song-archive";
import type { ArchivedSong } from "@/lib/prayer-song-archive";

export function PrayerArchivePreview() {
  const [selected, setSelected] = useState("");
  const song = (date: string, detail: string): ArchivedSong => ({ date, entry: { title: "찬양", detail } });
  return <PrayerSongArchive load={async before => before
    ? { songs: [song("2026-11-25", "Fixture B")], next: null }
    : { songs: [song("2026-12-02", "Fixture A")], next: "2026-12-02" }}>
    <ArchiveButton disabled={false} label="Fixture" choose={value => setSelected(value.entry.detail)} />
    <output>{selected}</output>
  </PrayerSongArchive>;
}
