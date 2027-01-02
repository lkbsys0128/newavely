import type { WorshipMusicPlan, WorshipSong } from "./worship-music";

type Content = Pick<WorshipMusicPlan, "songs" | "memo">;
export type Side = "mine" | "latest";
export type MusicDifference = {
  label: "worshipMusicMemo" | "worshipMusicTitle" | "worshipMusicKey" | "worshipMusicFlowBuilder"
    | "praiseLink" | "worshipMusicScore" | "worshipMusicReference" | "worshipSegue";
  song?: string;
  mine: string;
  latest: string;
  preferred?: Side;
};

function form(song: WorshipSong) {
  return [song.flow, ...(song.partLyrics ?? []).map(part => "[" + part.label + "]\n" + part.text)].join("\n");
}

function listen(song?: WorshipSong) {
  const choice = song?.listen;
  if (!choice) return "Auto";
  return "artist" in choice ? "YouTube · " + [song?.title, choice.artist, "찬양"].filter(Boolean).join(" ")
    : "https://youtu.be/" + choice.videoId;
}

function describe(songs: WorshipSong[], segueLabel: string) {
  return songs.map((s, i) => [`${i + 1}. ${s.title}`, s.key, form(s), s.scoreUrl, s.referenceUrl, s.listen && listen(s), s.segue && "↓ " + segueLabel]
    .filter(Boolean).join("\n")).join("\n\n");
}

function sameSong(a: WorshipSong, b: WorshipSong) {
  return listen(a) === listen(b) && a.key === b.key && a.scoreUrl === b.scoreUrl && a.referenceUrl === b.referenceUrl &&
    a.flow === b.flow && JSON.stringify(a.partLyrics ?? []) === JSON.stringify(b.partLyrics ?? []);
}

// Songs have no persistent IDs. Only pair unique, exact titles (including the response marker).
export function compareSetlists(base: Content, mine: Content, latest: Content, segueLabel = "Segue") {
  const differences: MusicDifference[] = [];
  const changes: ((content: Content) => void)[] = [];
  function add(diff: MusicDifference, useMine: (content: Content) => void) {
    differences.push(diff);
    changes.push(useMine);
  }
  function preferred(localUnchanged: boolean, remoteUnchanged: boolean): Side | undefined {
    return localUnchanged ? "latest" : remoteUnchanged ? "mine" : undefined;
  }
  const index = (list: Content) => new Map(list.songs.map(song => [song.title, song]));
  const original = index(base), local = index(mine), remote = index(latest);
  const ambiguous = [base, mine, latest].some(list => index(list).size !== list.songs.length);
  const shared = (title: string) => !ambiguous && local.has(title) && remote.has(title);
  const unchangedOrder = !ambiguous && [mine, latest].every(list => list.songs.length === base.songs.length &&
    list.songs.every((s, i) => s.title === base.songs[i].title));
  const sameList = (a: Content, b: Content) => a.songs.length === b.songs.length && a.songs.every((song, i) =>
    song.title === b.songs[i].title && (unchangedOrder || song.segue === b.songs[i].segue) &&
    (shared(song.title) || sameSong(song, b.songs[i])));

  // Keep additions, removals and ordering together. A removal vs an edit must be explicitly resolved.
  if (!sameList(mine, latest)) {
    const outline = (list: Content) => describe(list.songs.map(s => shared(s.title)
      ? { title: s.title, key: "", flow: "", scoreUrl: "", referenceUrl: "", segue: s.segue } : s), segueLabel);
    add({ label: "worshipMusicTitle", mine: outline(mine), latest: outline(latest),
      preferred: preferred(sameList(mine, base), sameList(latest, base)) }, result => {
      result.songs = mine.songs.map(s => {
        const copy = { ...(shared(s.title) ? remote.get(s.title)! : s) };
        if (s.segue) copy.segue = true;
        else delete copy.segue;
        return copy;
      });
    });
  }

  for (const [song, a] of local) {
    if (!shared(song)) continue;
    const b = remote.get(song)!;
    const before = original.get(song);
    if (unchangedOrder && a.segue !== b.segue) {
      const index = mine.songs.indexOf(a);
      add({ song: song + " → " + mine.songs[index + 1].title, label: "worshipSegue",
        mine: a.segue ? segueLabel : "", latest: b.segue ? segueLabel : "",
        preferred: preferred(a.segue === before?.segue, b.segue === before?.segue) }, result => {
        if (a.segue) result.songs[index].segue = true;
        else delete result.songs[index].segue;
      });
    }
    if (listen(a) !== listen(b)) {
      add({ song, label: "praiseLink", mine: listen(a), latest: listen(b),
        preferred: preferred(listen(a) === listen(before), listen(b) === listen(before)) }, result => {
        result.songs.find(s => s.title === song)!.listen = a.listen;
      });
    }
    const fields = { key: "worshipMusicKey", scoreUrl: "worshipMusicScore", referenceUrl: "worshipMusicReference" } as const;
    for (const field of Object.keys(fields) as (keyof typeof fields)[]) {
      if (a[field] === b[field]) continue;
      add({ song, label: fields[field], mine: a[field], latest: b[field],
        preferred: preferred(a[field] === before?.[field], b[field] === before?.[field]) },
      result => { result.songs.find(s => s.title === song)![field] = a[field]; });
    }
    // Section labels connect the arrangement to its lyrics; never mix the two versions.
    const sameForm = (s: WorshipSong, t?: WorshipSong) => s.flow === t?.flow &&
      JSON.stringify(s.partLyrics ?? []) === JSON.stringify(t.partLyrics ?? []);
    if (!sameForm(a, b)) {
      add({ song, label: "worshipMusicFlowBuilder", mine: form(a), latest: form(b),
        preferred: preferred(sameForm(a, before), sameForm(b, before)) }, result => {
        const target = result.songs.find(s => s.title === song)!;
        target.flow = a.flow;
        target.partLyrics = a.partLyrics;
      });
    }
  }
  if (mine.memo !== latest.memo) {
    add({ label: "worshipMusicMemo", mine: mine.memo, latest: latest.memo,
      preferred: preferred(mine.memo === base.memo, latest.memo === base.memo) },
    result => { result.memo = mine.memo; });
  }
  return {
    differences,
    resolve(choices: (Side | undefined)[]) {
      const result = { songs: latest.songs.map(song => ({ ...song })), memo: latest.memo };
      for (const [i, change] of changes.entries()) {
        if (choices[i] === "mine") change(result);
        else if (choices[i] !== "latest") return null;
      }
      return result;
    },
  };
}
