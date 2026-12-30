import { z } from "zod";
import { buildBibleLink } from "./bible-links";
import { maxPrayerSongs, prayerGenerationResultSchema, partialPrayerDraftSchema, researchResultSchema, type PrayerGenerationInput, type PrayerGenerationResult, type PrayerReuse } from "./prayer-generation";
import { createPrayerGenerationDraft } from "./prayer-generation-draft";
import { createPrayerSourceReader } from "./prayer-source-reader";
import { lyricTrackUrl, publicScoreReference, scoreImageProblem } from "./prayer-resource-links";
import historical from "../../agent/newavely-prayer/references/song-resources.json";
import { prayerResourceIssue, resourceFailures, type ResourceFailureReason } from "./prayer-resource-issues";

export const researchBudget = { searches: 18, responses: 2, outputTokens: 6600, scorePages: 36 };
const title = z.string().trim().max(120);
const url = z.string().max(2000);
const identity = z.object({ title, artist: title, composer: title, lyricist: title, album: title, version: title }).strict();
const scoreProposal = z.object({ sourceUrl: url, imageUrls: z.array(url).max(9) }).strict();
const failure = z.enum(resourceFailures);
export const researchProposalSchema = z.object({
  songs: z.array(z.object({
    index: z.number().int().min(0).max(maxPrayerSongs - 1), identity, ambiguous: z.boolean(),
    lyricsUrls: z.array(url).max(4), scores: z.array(scoreProposal).max(3),
  }).strict()).max(maxPrayerSongs),
  devotional: z.object({
    date: z.string().max(10), title, book: z.number().int(), chapter: z.number().int(), passage: title, sourceUrl: url,
  }).strict().nullable(),
}).strict();
export type ResearchProposal = z.infer<typeof researchProposalSchema>;

const referenceSchema = z.object({ url, type: z.enum(["pdf", "source_page", "purchase_page"]), label: z.string().max(120) }).strict();
const slotSchema = z.object({
  identity: identity.nullable(), lyrics: url.nullable(), images: z.array(url).max(9), scoreSource: url.nullable(),
  reference: referenceSchema.nullable(), lyricsFailure: failure.nullable(), scoreFailure: failure.nullable(),
}).strict();
export const prayerResearchCheckpointSchema = z.object({
  songs: z.array(slotSchema).min(1).max(maxPrayerSongs),
  devotional: prayerGenerationResultSchema.shape.devotional.nullable(),
  verifiedAt: z.iso.datetime(),
}).strict();
export type PrayerResearchCheckpoint = z.infer<typeof prayerResearchCheckpointSchema>;
type Slot = z.infer<typeof slotSchema>;
type ScoreSong = PrayerGenerationResult["songs"][number] & { composer?: string; version?: string };

export type ResearchHint = { title: string; artist: string; lyricsUrl: string; scoreSourceUrl: string };
const archiveTrack = z.object({ index: z.number().int().min(0).max(maxPrayerSongs - 1), url });
type ArchiveTrack = z.infer<typeof archiveTrack>;
export const prayerResearchContextSchema = z.object({
  archive: z.array(archiveTrack).max(maxPrayerSongs).default([]),
  history: z.array(z.object({ title, artist: title, lyricsUrl: url, scoreSourceUrl: url })).max(24),
  usage: z.object({ searches: z.number().nonnegative(), researchResponses: z.number().nonnegative(), outputTokens: z.number().nonnegative() }),
  checkpoint: prayerResearchCheckpointSchema.nullable(),
  reviewCheckpoint: prayerResearchCheckpointSchema.nullish(),
});
export const prayerResourceReviewSchema = z.object({
  claimed: z.boolean(), pending: z.boolean().default(false), checkpoint: prayerResearchCheckpointSchema.nullable(),
});
const normalize = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, "");
const trackQualifier = /\s*[(\[](?:live|acoustic|instrumental|remastered(?: \d{4})?|(?:feat\.?|ft\.?)\s+[^)\]]+)[)\]]\s*$/i;
const baseTrackTitle = (value: string) => value.normalize("NFKC").replace(trackQualifier, "");

function artistMatches(a: string, b: string) {
  if (normalize(a) === normalize(b)) return true;
  const variants = (artist: string) => {
    const alias = artist.normalize("NFKC").match(/^(.+?)\s*\(([\p{L}\p{N}. -]+)\)\s*$/u);
    if (!alias || /^(?:feat\.?|with|ft\.?)\s/i.test(alias[2])) return [normalize(artist)];
    return [normalize(artist), normalize(alias[1]), normalize(alias[2])];
  };
  return variants(a).some((key) => variants(b).includes(key));
}

function trackMatches(target: string, title: string) {
  if (normalize(target) === normalize(title)) return true;
  return target.normalize("NFKC").trim() === baseTrackTitle(target).trim()
    && normalize(target) === normalize(baseTrackTitle(title));
}

function songRequest(value: string) {
  const [name = "", artist = ""] = value.split(/\s+(?:\/|[-–—])\s+/, 2);
  const key = normalize(name);
  const references = historical.songs.filter((song) => [song.canonicalTitle, ...song.aliases,
    "observedUserTypo" in song ? song.observedUserTypo ?? "" : ""].some((alias) => normalize(alias) === key));
  return { title: references[0]?.canonicalTitle ?? name, artist, aliases: references.flatMap((song) => song.aliases), references };
}

export function prayerSongTargets(input: PrayerGenerationInput) {
  return [...input.beforeSongs, ...input.afterSongs].map((requestedTitle, index) => {
    const song = songRequest(requestedTitle);
    return { index, title: song.title, artist: song.artist, aliases: song.aliases };
  });
}

export function prayerResearchHints(input: PrayerGenerationInput, prior: readonly ResearchHint[]) {
  return prayerSongTargets(input).map((target) => {
    const song = songRequest([target.title, target.artist].filter(Boolean).join(" / "));
    const matchesTitle = (value: string) => [song.title, ...song.aliases].some((known) => trackMatches(known, value));
    const hints = [...song.references.map((row) => ({ title: row.canonicalTitle, artist: row.artist, lyricsUrl: row.lyricsUrl, scoreSourceUrl: row.scoreSourceUrl })), ...prior]
      .filter((row) => matchesTitle(row.title) && (!target.artist || artistMatches(target.artist, row.artist)));
    const unique = new Map(hints.flatMap((row) => {
      const track = lyricTrackUrl(row.lyricsUrl);
      return track ? [[track.href, { ...row, lyricsUrl: track.href, scoreSourceUrl: publicScoreReference(row.scoreSourceUrl)?.url ?? "" }] as const] : [];
    }));
    return { ...target, hints: [...unique.values()].slice(0, 3) };
  });
}

function publicationIdentity(target: ReturnType<typeof songRequest>, confirmedArtist: string, page: { title?: string; artist?: string }) {
  if (!page.title || !page.artist || ![target.title, ...target.aliases].some((name) => trackMatches(name, page.title ?? ""))) return "ambiguous_song";
  const artist = target.artist || confirmedArtist;
  if (artist && !artistMatches(artist, page.artist)) return "artist_mismatch";
  return null;
}

function sourceFailure(page: { status: string; httpStatus?: number }): ResourceFailureReason {
  if (page.status === "source_timeout") return "source_timeout";
  if (page.httpStatus && [401, 403, 429, 451].includes(page.httpStatus)) return "source_access_denied";
  if (page.status === "unsupported_source") return "invalid_url";
  if (page.status === "unsupported_content" || page.status === "source_too_large") return "unsupported_resource_type";
  return "no_search_results";
}

function sourcePriority(href: string) { return new URL(href).hostname === "music.bugs.co.kr" ? 0 : 1; }

function evidenceKeys(value: string) {
  const track = lyricTrackUrl(value);
  const reference = publicScoreReference(value);
  return [track?.href, reference?.url, value].filter((key): key is string => Boolean(key));
}

const blankSlot: Slot = { identity: null, lyrics: null, images: [], scoreSource: null, reference: null,
  lyricsFailure: "no_search_results", scoreFailure: "no_search_results" };

// The archive is user-edited. Never trust the stored title as proof of identity.
// Recheck at dispatch and at completion, without persisting a new verified flag.
export async function verifiedArchiveTracks(input: PrayerGenerationInput, history: ResearchHint[], archive: ArchiveTrack[],
  read = createPrayerSourceReader(fetch, Date.now() + 3500)) {
  const targets = prayerResearchHints(input, history);
  const matches = new Map<number, { lyrics: string; identity: NonNullable<Slot["identity"]> }>();
  const requested = [...input.beforeSongs, ...input.afterSongs];
  const exact = (name: string) => name.normalize("NFC").toLowerCase().replace(/\s+/g, "");
  await Promise.all(archive.map(async ({ index, url }) => {
    const target = targets[index];
    const track = lyricTrackUrl(url);
    if (!target || !track || archive.filter(item => item.index === index).length !== 1 ||
      target.hints.some(hint => hint.lyricsUrl !== track.href)) return;
    const page = await read(track.href);
    if (page.status !== "read" || page.kind !== "song" || !page.lyricsPresent || !page.artist ||
      exact(page.title) !== exact(songRequest(requested[index]).title) ||
      (target.artist && !artistMatches(target.artist, page.artist))) return;
    const parsed = identity.safeParse({ title: page.title, artist: page.artist, album: page.album,
      composer: page.credits.find(credit => credit.label === "작곡")?.value ?? "",
      lyricist: page.credits.find(credit => credit.label === "작사")?.value ?? "", version: "" });
    if (parsed.success && parsed.data.artist && parsed.data.title) matches.set(index, { lyrics: track.href, identity: parsed.data });
  }));
  return matches;
}

/** Discoveries can populate individual slots only after their corresponding validation. */
export async function reviewPrayerResources(input: PrayerGenerationInput, proposal: ResearchProposal,
  options: {
    observedUrls: string[]; history: ResearchHint[]; archive?: ArchiveTrack[]; previous?: PrayerResearchCheckpoint; now?: number; reuse?: PrayerReuse;
    read?: ReturnType<typeof createPrayerSourceReader>; verifyScores: (songs: ScoreSong[]) => Promise<boolean[]>;
    onObservation?: (event: Record<string, number | string | boolean>) => void;
  }): Promise<PrayerResearchCheckpoint> {
  const verifiedAt = new Date(options.now ?? Date.now()).toISOString();
  const read = options.read ?? createPrayerSourceReader();
  const hints = prayerResearchHints(input, options.history);
  const candidatesToRead = options.archive?.filter(track => !options.reuse?.[track.index]);
  const archived = !options.previous && candidatesToRead?.length
    ? await verifiedArchiveTracks(input, options.history, candidatesToRead, read) : undefined;
  const observed = new Set([...options.observedUrls, ...hints.flatMap(({ hints }) => hints.flatMap((hint) => [hint.lyricsUrl, hint.scoreSourceUrl]))].flatMap(evidenceKeys));
  const requested = [...input.beforeSongs, ...input.afterSongs];
  const candidates = new Map<number, ResearchProposal["songs"][number]>();
  const duplicate = new Set<number>();
  for (const row of proposal.songs) {
    if (duplicate.has(row.index)) continue;
    if (candidates.has(row.index)) { candidates.delete(row.index); duplicate.add(row.index); continue; }
    candidates.set(row.index, row);
  }
  const slots: Slot[] = [];
  const scoreChecks: { index: number; song: ScoreSong }[] = [];
  let pageCount = 0;
  async function inspect(index: number) {
    // Keep the original slot in checkpoints without treating a copied link as verified.
    if (options.reuse?.[index]) return { slot: { ...blankSlot, lyricsFailure: null, scoreFailure: null } };
    const started = Date.now();
    const match = archived?.get(index);
    const prior = options.previous?.songs[index] ?? (match ? { ...blankSlot, ...match, lyricsFailure: null } : blankSlot);
    const slot = { ...prior, reference: prior.reference ? publicScoreReference(prior.reference.url) : null };
    const row = candidates.get(index);
    const target = songRequest(requested[index]);
    const references = hints[index].hints;
    const candidateIdentity = row?.identity;
    const identityMatches = candidateIdentity && [target.title, ...target.aliases].some((name) => trackMatches(name, candidateIdentity.title))
      && (!target.artist || artistMatches(target.artist, candidateIdentity.artist));
    if (!slot.identity && identityMatches && !row?.ambiguous) slot.identity = candidateIdentity;
    if (row?.ambiguous && !target.artist && !prior.identity) {
      return { slot: { ...slot, lyricsFailure: "ambiguous_song", scoreFailure: "ambiguous_song" } as Slot, score: null };
    }
    let checkedLyrics = 0;
    let cacheHit = Boolean(match);
    if (!slot.lyrics) {
      const lyrics = [...new Set([...references.map((item) => item.lyricsUrl), ...(row?.lyricsUrls ?? [])]
        .map((value) => lyricTrackUrl(value)?.href).filter((href): href is string => Boolean(href)))]
        .filter((href) => observed.has(href)).sort((a,b) => sourcePriority(a) - sourcePriority(b)).slice(0, 4);
      if (!lyrics.length && row?.lyricsUrls.length) slot.lyricsFailure = "invalid_url";
      const accepted: { href: string; identity: NonNullable<Slot["identity"]>; cached: boolean }[] = [];
      for (const href of lyrics) {
        checkedLyrics += 1;
        const source = await read(href);
        const hint = references.find((item) => lyricTrackUrl(item.lyricsUrl)?.href === href);
        if (source.status !== "read" || source.kind !== "song") { slot.lyricsFailure = sourceFailure(source); continue; }
        const selected = prior.identity ?? (hint ? { ...candidateIdentity, artist: hint.artist, title: hint.title } : candidateIdentity);
        const mismatch = publicationIdentity(target, prior.identity?.artist ?? "", source);
        if (mismatch) { slot.lyricsFailure = mismatch; continue; }
        if (!source.lyricsPresent) { slot.lyricsFailure = "lyrics_not_found"; continue; }
        const credits = source.credits ?? [];
        const metadata = identity.safeParse({ title: source.title, artist: source.artist, album: source.album ?? "",
          composer: credits.find((credit) => credit.label === "작곡")?.value ?? "",
          lyricist: credits.find((credit) => credit.label === "작사")?.value ?? "", version: selected?.version ?? "" });
        if (!metadata.success || !metadata.data.title || !metadata.data.artist) continue;
        accepted.push({ href, identity: metadata.data, cached: Boolean(hint) });
        if (target.artist || lyrics.length === 1) break;
      }
      const distinctArtists = accepted.filter((item, index) => accepted.slice(0, index)
        .every((prior) => !artistMatches(prior.identity.artist, item.identity.artist)));
      const distinctComposers = new Set(accepted.map((item) => normalize(item.identity.composer)).filter(Boolean));
      const sameComposition = distinctComposers.size === 1 && accepted.every((item) => item.identity.composer);
      if (!target.artist && distinctArtists.length > 1 && !sameComposition) {
        slot.identity = null;
        slot.lyricsFailure = "ambiguous_song";
        slot.scoreFailure = "ambiguous_song";
        return { slot, score: null };
      }
      const winner = accepted[0];
      if (winner) {
        slot.identity = winner.identity;
        slot.lyrics = winner.href;
        slot.lyricsFailure = null;
        cacheHit = winner.cached;
      }
    }
    let score: ScoreSong | null = null;
    if (!slot.images.length && slot.identity) {
      const selected = slot.identity;
      const composer = normalize(selected.composer);
      const sameVersion = !row || !row.identity.artist || artistMatches(row.identity.artist, selected.artist)
        || Boolean(composer && normalize(row.identity.composer) === composer);
      const historicalScores = references.filter((hint) => hint.scoreSourceUrl && artistMatches(hint.artist, selected.artist))
        .map((hint) => ({ sourceUrl: hint.scoreSourceUrl, imageUrls: [] }));
      const scoreRows = [...new Map([...historicalScores, ...(sameVersion ? row?.scores ?? [] : [])]
        .map((candidate) => [candidate.sourceUrl, candidate])).values()].slice(0, 4);
      for (const candidate of scoreRows) {
        if (!evidenceKeys(candidate.sourceUrl).some((key) => observed.has(key))) { slot.scoreFailure = "invalid_url"; continue; }
        const reference = publicScoreReference(candidate.sourceUrl);
        if (!reference) { slot.scoreFailure = "invalid_url"; continue; }
        if (!slot.reference || (slot.reference.type === "purchase_page" && reference.type !== "purchase_page")) {
          slot.reference = reference;
        }
        slot.scoreFailure = reference.type === "source_page" ? "image_extraction_failed" : "unsupported_resource_type";
        if (reference.type !== "source_page") continue;
        const source = await read(candidate.sourceUrl);
        const fromPage = source.status === "read" && source.kind === "score_candidates" ? source.images ?? [] : [];
        const proposed = candidate.imageUrls.length ? candidate.imageUrls : fromPage;
        const images = [...new Set(proposed)];
        if (!images.length || images.length > 9 || images.length !== proposed.length) continue;
        const imageProblem = images.map(scoreImageProblem).find(Boolean);
        if (imageProblem) { slot.scoreFailure = imageProblem; continue; }
        // Every embedded page must have been observed by search or the scoped source adapter.
        if (!images.every((value) => observed.has(value) || fromPage.includes(value))) continue;
        score = { requestedTitle: requested[index], title: slot.identity.title, artist: slot.identity.artist,
          lyricsUrl: slot.lyrics ?? "", lyricsVerified: true, scoreSourceUrl: reference.url, scoreImageUrl: images[0],
          additionalScoreImageUrls: images.slice(1), scoreImageVerified: false, verifiedAt,
          composer: slot.identity.composer, version: slot.identity.version };
        break;
      }
    }
    options.onObservation?.({ songIndex: index, lyricsAttempts: checkedLyrics, candidateCount: (row?.lyricsUrls.length ?? 0) + (row?.scores.length ?? 0),
      cacheHit, lyricsProvider: slot.lyrics ? new URL(slot.lyrics).hostname : "none", lyrics: slot.lyricsFailure ?? "verified",
      score: score ? "pending_vision" : slot.scoreFailure ?? "verified", latencyMs: Date.now() - started });
    return { slot, score };
  }

  for (let offset = 0; offset < requested.length; offset += 3) {
    const checked = await Promise.all(requested.slice(offset, offset + 3).map((_, index) => inspect(offset + index)));
    for (const { slot, score } of checked) {
      const index = slots.push(slot) - 1;
      if (!score) continue;
      const count = 1 + (score.additionalScoreImageUrls?.length ?? 0);
      if (pageCount + count > researchBudget.scorePages) { slot.scoreFailure = "budget_exhausted"; continue; }
      pageCount += count;
      scoreChecks.push({ song: score, index });
    }
  }
  if (scoreChecks.length) {
    const validated = await options.verifyScores(scoreChecks.map(({ song }) => song)).catch(() => []);
    scoreChecks.forEach(({ song, index }, position) => {
      if (validated[position] === true) {
        Object.assign(slots[index], { images: [song.scoreImageUrl, ...(song.additionalScoreImageUrls ?? [])],
          scoreSource: song.scoreSourceUrl, scoreFailure: null });
      }
      options.onObservation?.({ songIndex: index, vision: validated[position] === true ? "verified" : "image_extraction_failed" });
    });
  }
  let devotional = options.previous?.devotional ?? null;
  if (!devotional && proposal.devotional?.date === input.eventDate) {
    const requestedDevotional = proposal.devotional;
    const source = await read(requestedDevotional.sourceUrl);
    const passage = requestedDevotional.passage.replace(/[ \t]+/g, " ").replace(/ *: */g, ":").replace(/ *[~～–-] */g, "-");
    const confirmed = source.status === "read" && source.kind === "devotional"
      && source.date?.replaceAll(".", "-") === input.eventDate && source.title === requestedDevotional.title
      && source.passage?.replace(/\s+/g, "").replace(/[~～–]/g, "-") === passage.replace(/\s+/g, "");
    const official = source.status === "read" && source.kind === "official_episode_candidates"
      && (source.headings ?? []).some((text) => text.replace(/[.\/]/g, "-").includes(input.eventDate))
      && [source.title, ...(source.headings ?? [])].some((text) => text?.includes(requestedDevotional.title))
      && (source.headings ?? []).some((text) => text.includes(requestedDevotional.passage));
    if (confirmed || official) {
      const parsed = prayerGenerationResultSchema.shape.devotional.safeParse({ ...requestedDevotional, passage, verifiedAt });
      if (parsed.success) devotional = parsed.data;
    }
  }
  return prayerResearchCheckpointSchema.parse({ songs: slots, devotional, verifiedAt });
}

export function missingPrayerResources(state: PrayerResearchCheckpoint, reuse?: PrayerReuse) {
  return state.songs.flatMap((song, index) => {
    if (reuse?.[index]) return [];
    const lyrics = !song.lyrics && song.lyricsFailure !== "ambiguous_song";
    const score = !song.images.length && song.scoreFailure !== "ambiguous_song";
    return lyrics || score ? [{ index, lyrics, score }] : [];
  });
}

export function prayerResourceSearchInput(input: PrayerGenerationInput, history: ResearchHint[], previous?: PrayerResearchCheckpoint,
  archive?: Awaited<ReturnType<typeof verifiedArchiveTracks>>, reuse?: PrayerReuse) {
  const missing = previous ? missingPrayerResources(previous, reuse) : [];
  const targets = prayerResearchHints(input, history).flatMap((target) => {
    if (reuse?.[target.index]) return [];
    if (!previous) {
      const confirmedIdentity = archive?.get(target.index)?.identity;
      return confirmedIdentity ? [{ ...target, artist: confirmedIdentity.artist, confirmedIdentity, resources: ["score"] }]
        : [{ ...target, resources: ["lyrics", "score"] }];
    }
    const needed = missing.find((entry) => entry.index === target.index);
    if (!needed) return [];
    const confirmed = previous.songs[target.index].identity;
    return [{ ...target, artist: confirmed?.artist || target.artist, confirmedIdentity: confirmed,
      resources: [...(needed.lyrics ? ["lyrics"] : []), ...(needed.score ? ["score"] : [])] }];
  });
  return JSON.stringify({ eventDate: input.eventDate, songs: targets, devotional: !previous?.devotional });
}

export function assemblePrayerResearch(input: PrayerGenerationInput, state: PrayerResearchCheckpoint, reuse?: PrayerReuse) {
  const draft = createPrayerGenerationDraft(input);
  const original = [...input.beforeSongs, ...input.afterSongs];
  const issues: { entryIndex: number; message: string }[] = [];
  const songs = state.songs.flatMap((song, index) => {
    const entryIndex = index + 1 + (index >= input.beforeSongs.length ? 2 : 0);
    if (reuse?.[index]) {
      draft.entries[entryIndex] = reuse[index].entry;
      return [];
    }
    const entry = draft.entries[entryIndex];
    const links: [string, string][] = [];
    if (song.lyrics) links.push([song.lyrics, "가사"]);
    else issues.push({ entryIndex, message: prayerResourceIssue(index, "lyrics", song.lyricsFailure ?? "no_search_results") });
    if (song.images.length) song.images.forEach((page, i) => links.push([page, song.images.length === 1 ? "악보" : `악보 ${i + 1}`]));
    else {
      const reference = song.reference ? publicScoreReference(song.reference.url) : null;
      if (reference) links.push([reference.url, reference.label]);
      issues.push({ entryIndex, message: prayerResourceIssue(index, "score", song.scoreFailure ?? "no_search_results") });
    }
    if (links.length) {
      const unique = [...new Map(links).entries()];
      Object.assign(entry, { sourceUrl: unique[0][0], additionalSourceUrls: unique.slice(1).map(([href]) => href), sourceLabels: Object.fromEntries(unique) });
    }
    return song.identity && song.lyrics && song.images.length && song.scoreSource ? [{
      requestedTitle: original[index], title: song.identity.title, artist: song.identity.artist, lyricsUrl: song.lyrics,
      scoreSourceUrl: song.scoreSource, scoreImageUrl: song.images[0], additionalScoreImageUrls: song.images.slice(1),
      lyricsVerified: true as const, scoreImageVerified: true, verifiedAt: state.verifiedAt,
    }] : [];
  });
  const devotionalIndex = input.beforeSongs.length + 2;
  if (state.devotional) {
    const { book, chapter, passage, title } = state.devotional;
    const bible = buildBibleLink(book, chapter);
    draft.entries[devotionalIndex] = { title: "묵상/나눔", detail: `${passage}\n생명의삶 — ${title}`, sourceUrl: bible, sourceLabels: { [bible]: "성경 말씀" } };
  } else issues.push({ entryIndex: devotionalIndex, message: "research:devotional" });
  const candidate = researchResultSchema(input, reuse).safeParse({ songs, devotional: state.devotional, notes: [] });
  return { draft: partialPrayerDraftSchema.parse({ ...draft, issues }),
    result: candidate.success && issues.length === 0 && songs.length + Object.keys(reuse ?? {}).length === original.length ? candidate.data : null };
}
