import type { Track } from '../types';

/**
 * Release radar for artists in the local library, using the public iTunes
 * Search / Lookup API (Apple Music catalogue). No backend is involved: only
 * artist names are sent to the catalogue; music itself stays on the device.
 */

export const RELEASES_CACHE_KEY = 'horizon:releases:v1';
export const RELEASES_CACHE_VERSION = 1;
export const RELEASES_TTL_MS = 6 * 60 * 60 * 1000;
export const ARTIST_MATCH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const UNMATCHED_RETRY_MS = 24 * 60 * 60 * 1000;
export const NEW_RELEASE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_TRACKED_ARTISTS = 40;
export const MAX_RELEASES_PER_ARTIST = 8;
const STOREFRONT = 'us';
const MAX_RETRIES = 2;

export type ReleaseKind = 'album' | 'single' | 'ep' | 'other';
export type ReleaseFilter = 'all' | 'new';

export interface LocalArtist {
  key: string;
  name: string;
  trackCount: number;
}

export interface CatalogArtist {
  artistId: number;
  artistName: string;
  primaryGenreName?: string;
  artistLinkUrl?: string;
}

export interface ArtistMatch {
  artistId: number;
  artistName: string;
  checkedAt: number;
  /** User picked this artist manually — never auto-replace it. */
  manual?: boolean;
}

export interface ReleaseItem {
  id: string;
  collectionId: number;
  artistId: number;
  localArtist: string;
  catalogArtist: string;
  title: string;
  kind: ReleaseKind;
  /** YYYY-MM-DD as returned by the catalogue. */
  releaseDate: string;
  trackCount: number;
  artworkUrl?: string;
  url?: string;
}

export interface ArtistEntry {
  key: string;
  localName: string;
  trackCount: number;
  match: ArtistMatch | null;
  matchCheckedAt: number;
  releases: ReleaseItem[];
  releasesFetchedAt: number;
  error?: string;
}

export interface ReleaseCache {
  version: number;
  fetchedAt: number;
  entries: ArtistEntry[];
}

export interface RefreshProgress {
  done: number;
  total: number;
  artist: string;
}

export interface RefreshOptions {
  force?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: RefreshProgress) => void;
}

export interface ReleaseFeed {
  all: ReleaseItem[];
  recent: ReleaseItem[];
  newCount: number;
}

const IGNORED_ARTISTS = new Set([
  'various artists',
  'various',
  'va',
  'v a',
  'unknown artist',
  'unknown',
  'artist',
  'неизвестный',
  'неизвестный исполнитель',
  'сборник',
]);

export function normalizeArtistName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function artistVariants(raw: string): string[] {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split(/\s*(?:,|;|\s\/\s|\s(?:feat\.?|ft\.?|featuring)\s)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 ? [...new Set(parts)] : [cleaned];
}

/**
 * Collects artists from local tracks. Splits "A feat. B", "A, B", "A; B" and
 * keeps albumArtist as a separate candidate. Ordered by presence in library;
 * capped so a huge library does not hammer the public catalogue API.
 */
export function collectTrackArtists(
  tracks: Array<Pick<Track, 'artist' | 'albumArtist'>>,
  limit = MAX_TRACKED_ARTISTS,
): LocalArtist[] {
  const counts = new Map<string, { name: string; count: number }>();
  const add = (raw: string, weight = 1) => {
    const variants = artistVariants(raw);
    for (const name of variants) {
      const key = normalizeArtistName(name);
      if (!key || key.length < 2 || IGNORED_ARTISTS.has(key)) continue;
      const current = counts.get(key);
      if (current) current.count += weight;
      else counts.set(key, { name, count: weight });
    }
  };
  for (const track of tracks) {
    if (track.artist) add(track.artist);
    if (track.albumArtist && normalizeArtistName(track.albumArtist) !== normalizeArtistName(track.artist || '')) {
      add(track.albumArtist);
    }
  }
  return [...counts.entries()]
    .map(([key, value]) => ({ key, name: value.name, trackCount: value.count }))
    .sort((a, b) => b.trackCount - a.trackCount || a.name.localeCompare(b.name, 'ru'))
    .slice(0, Math.max(1, limit));
}

function withoutLeadingThe(value: string): string {
  return value.replace(/^the /, '');
}

/**
 * Only accepts a confident name match. Ambiguous or transliterated artists are
 * left for the manual "Уточнить" picker instead of guessing.
 */
export function pickBestArtistMatch(
  localName: string,
  candidates: CatalogArtist[],
): CatalogArtist | null {
  const query = normalizeArtistName(localName);
  if (!query) return null;
  for (const candidate of candidates) {
    const name = normalizeArtistName(candidate.artistName || '');
    if (name === query) return candidate;
  }
  for (const candidate of candidates) {
    const name = normalizeArtistName(candidate.artistName || '');
    if (withoutLeadingThe(name) === withoutLeadingThe(query) || withoutLeadingThe(name) === query) {
      return candidate;
    }
  }
  return null;
}

function releaseKind(name: string, trackCount: number): ReleaseKind {
  if (/\s[-–—]\s*single\s*$/i.test(name) || /\bсингл\b/i.test(name)) return 'single';
  if (/\s[-–—]\s*ep\s*$/i.test(name) || /\bep\b/i.test(name)) return 'ep';
  if (trackCount === 1) return 'single';
  return 'album';
}

export function cleanReleaseTitle(name: string): string {
  return name.replace(/\s[-–—]\s*(single|ep)\s*$/i, '').trim() || name;
}

function upgradeArtwork(url?: string): string | undefined {
  if (!url) return undefined;
  return url.replace(/\/100x100bb\./, '/600x600bb.');
}

function releaseDateOnly(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = value.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : '';
}

export function dateToMs(date: string): number {
  const parsed = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isFreshEnough(cache: ReleaseCache | null, now = Date.now()): boolean {
  return !!cache && now - cache.fetchedAt < RELEASES_TTL_MS;
}

function entryFresh(entry: ArtistEntry, now: number, force: boolean): boolean {
  if (force) return false;
  if (!entry.match) {
    return entry.matchCheckedAt > 0 && now - entry.matchCheckedAt < UNMATCHED_RETRY_MS;
  }
  const releasesFresh =
    entry.releasesFetchedAt > 0 && now - entry.releasesFetchedAt < RELEASES_TTL_MS;
  // A manual match never expires; an auto match is re-checked monthly.
  const matchFresh = !!entry.match.manual || now - entry.matchCheckedAt < ARTIST_MATCH_TTL_MS;
  return releasesFresh && matchFresh;
}

export function needsAutoRefresh(
  cache: ReleaseCache | null,
  artists: LocalArtist[],
  now = Date.now(),
): boolean {
  if (artists.length === 0) return false;
  if (!cache || cache.version !== RELEASES_CACHE_VERSION) return true;
  if (now - cache.fetchedAt > RELEASES_TTL_MS) return true;
  for (const artist of artists) {
    const entry = cache.entries.find((item) => item.key === artist.key);
    if (!entry || !entryFresh(entry, now, false)) return true;
  }
  return false;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const response = await fetch(url, {
        signal,
        headers: { Accept: 'application/json' },
      });
      if (response.ok) return await response.json();
      const retriable = response.status === 429 || response.status === 403 || response.status >= 500;
      if (!retriable || attempt === MAX_RETRIES) {
        throw new Error(`HTTP ${response.status}`);
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
      if (attempt === MAX_RETRIES) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error('Request failed');
}

export async function searchArtistCandidates(
  term: string,
  signal?: AbortSignal,
): Promise<CatalogArtist[]> {
  const trimmed = term.trim();
  if (trimmed.length < 2) return [];
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=musicArtist&limit=10&country=${STOREFRONT}`;
  const data = (await fetchJson(url, signal)) as { results?: Array<Record<string, unknown>> };
  const results: CatalogArtist[] = [];
  const seen = new Set<number>();
  for (const raw of data.results || []) {
    const artistId = Number(raw.artistId);
    const artistName = typeof raw.artistName === 'string' ? raw.artistName : '';
    if (!Number.isFinite(artistId) || !artistName || seen.has(artistId)) continue;
    seen.add(artistId);
    results.push({
      artistId,
      artistName,
      primaryGenreName: typeof raw.primaryGenreName === 'string' ? raw.primaryGenreName : undefined,
      artistLinkUrl: typeof raw.artistLinkUrl === 'string' ? raw.artistLinkUrl : undefined,
    });
  }
  return results;
}

function albumToRelease(raw: Record<string, unknown>, entry: ArtistEntry, artist: ArtistMatch): ReleaseItem | null {
  const collectionId = Number(raw.collectionId);
  const title = typeof raw.collectionName === 'string' ? raw.collectionName : '';
  const releaseDate = releaseDateOnly(raw.releaseDate);
  if (!Number.isFinite(collectionId) || !title || !releaseDate) return null;
  const trackCount = Number(raw.trackCount) || 0;
  return {
    id: `itunes:${collectionId}`,
    collectionId,
    artistId: artist.artistId,
    localArtist: entry.localName,
    catalogArtist: typeof raw.artistName === 'string' ? raw.artistName : artist.artistName,
    title: cleanReleaseTitle(title),
    kind: releaseKind(title, trackCount),
    releaseDate,
    trackCount,
    artworkUrl: upgradeArtwork(typeof raw.artworkUrl100 === 'string' ? raw.artworkUrl100 : undefined),
    url: typeof raw.collectionViewUrl === 'string' ? raw.collectionViewUrl : undefined,
  };
}

async function fetchArtistAlbums(entry: ArtistEntry, artist: ArtistMatch, signal?: AbortSignal): Promise<ReleaseItem[]> {
  const url = `https://itunes.apple.com/lookup?id=${artist.artistId}&entity=album&limit=200&country=${STOREFRONT}`;
  const data = (await fetchJson(url, signal)) as { results?: Array<Record<string, unknown>> };
  const localKey = normalizeArtistName(entry.localName);
  const seen = new Set<number>();
  const releases: ReleaseItem[] = [];
  for (const raw of data.results || []) {
    if (!raw.collectionId || raw.wrapperType === 'artist') continue;
    const collectionId = Number(raw.collectionId);
    if (seen.has(collectionId)) continue;
    // The lookup may include collaborations under a different primary id;
    // keep only records related to this artist or containing its name.
    const rowArtistId = Number(raw.artistId);
    const rowArtistName = normalizeArtistName(typeof raw.artistName === 'string' ? raw.artistName : '');
    if (rowArtistId !== artist.artistId && !rowArtistName.includes(localKey)) continue;
    const item = albumToRelease(raw, entry, artist);
    if (!item) continue;
    seen.add(collectionId);
    releases.push(item);
  }
  return releases
    .sort((a, b) => dateToMs(b.releaseDate) - dateToMs(a.releaseDate) || b.collectionId - a.collectionId)
    .slice(0, MAX_RELEASES_PER_ARTIST);
}

async function refreshEntry(entry: ArtistEntry, options: RefreshOptions): Promise<void> {
  const now = Date.now();
  let match = entry.match;
  if (!match || (!match.manual && now - entry.matchCheckedAt >= ARTIST_MATCH_TTL_MS)) {
    const candidates = await searchArtistCandidates(entry.localName, options.signal);
    const selected = pickBestArtistMatch(entry.localName, candidates);
    const previousId = match?.artistId;
    entry.match = selected
      ? { artistId: selected.artistId, artistName: selected.artistName, checkedAt: now }
      : null;
    entry.matchCheckedAt = now;
    match = entry.match;
    if (!match) {
      entry.releases = [];
      entry.releasesFetchedAt = now;
      entry.error = undefined;
      return;
    }
    if (previousId !== undefined && previousId !== match.artistId) entry.releases = [];
  }
  const releases = await fetchArtistAlbums(entry, match, options.signal);
  entry.releases = releases;
  entry.releasesFetchedAt = now;
  entry.error = undefined;
}

export async function refreshReleases(
  artists: LocalArtist[],
  previous: ReleaseCache | null,
  options: RefreshOptions = {},
): Promise<ReleaseCache> {
  const now = Date.now();
  const previousMap = new Map((previous?.entries || []).map((entry) => [entry.key, entry]));
  const entries: ArtistEntry[] = artists.map((artist) => {
    const old = previousMap.get(artist.key);
    return {
      key: artist.key,
      localName: artist.name,
      trackCount: artist.trackCount,
      match: old?.match ?? null,
      matchCheckedAt: old?.matchCheckedAt ?? 0,
      releases: old?.releases ?? [],
      releasesFetchedAt: old?.releasesFetchedAt ?? 0,
      error: undefined,
    };
  });
  const jobs = entries.filter((entry) => !entryFresh(entry, now, !!options.force));
  const total = jobs.length;
  let done = 0;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const entry = jobs[next];
      next += 1;
      if (options.signal?.aborted) return;
      try {
        await refreshEntry(entry, options);
      } catch (error) {
        if (options.signal?.aborted) return;
        console.warn('Horizon: не удалось проверить релизы', entry.localName, error);
        entry.error = error instanceof Error ? error.message : 'request failed';
      }
      done += 1;
      options.onProgress?.({ done, total, artist: entry.localName });
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, Math.max(1, total)) }, () => worker()));
  if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return { version: RELEASES_CACHE_VERSION, fetchedAt: Date.now(), entries };
}

export function setManualArtistMatch(
  cache: ReleaseCache,
  entryKey: string,
  candidate: CatalogArtist,
): ReleaseCache {
  return {
    ...cache,
    entries: cache.entries.map((entry) =>
      entry.key === entryKey
        ? {
            ...entry,
            match: {
              artistId: candidate.artistId,
              artistName: candidate.artistName,
              checkedAt: Date.now(),
              manual: true,
            },
            matchCheckedAt: Date.now(),
            releases: [],
            releasesFetchedAt: 0,
            error: undefined,
          }
        : entry,
    ),
  };
}

export function loadReleaseCache(): ReleaseCache | null {
  try {
    const raw = localStorage.getItem(RELEASES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReleaseCache>;
    if (parsed.version !== RELEASES_CACHE_VERSION || !Array.isArray(parsed.entries)) return null;
    return {
      version: RELEASES_CACHE_VERSION,
      fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
      entries: parsed.entries.filter(
        (entry): entry is ArtistEntry => !!entry && typeof entry.key === 'string' && typeof entry.localName === 'string',
      ),
    };
  } catch {
    return null;
  }
}

export function saveReleaseCache(cache: ReleaseCache): void {
  try {
    localStorage.setItem(RELEASES_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Private mode/storage full: the feed still works for this session.
  }
}

export function buildReleaseFeed(entries: ArtistEntry[], now = Date.now()): ReleaseFeed {
  const byId = new Map<string, ReleaseItem>();
  for (const entry of entries) {
    for (const release of entry.releases || []) {
      // Deduplicate collaboration albums by their catalogue collection id.
      if (!byId.has(release.id)) byId.set(release.id, release);
    }
  }
  const all = [...byId.values()].sort(
    (a, b) => dateToMs(b.releaseDate) - dateToMs(a.releaseDate) || a.title.localeCompare(b.title, 'ru'),
  );
  const recent = all.filter((release) => {
    const time = dateToMs(release.releaseDate);
    return time >= now - NEW_RELEASE_WINDOW_MS && time <= now + 24 * 60 * 60 * 1000;
  });
  return { all, recent, newCount: recent.length };
}

export function releaseKindLabel(kind: ReleaseKind): string {
  switch (kind) {
    case 'single':
      return 'Сингл';
    case 'ep':
      return 'EP';
    case 'album':
      return 'Альбом';
    default:
      return 'Релиз';
  }
}

export interface ReleaseBadges {
  isNew: boolean;
  isUpcoming: boolean;
}

export function getReleaseBadges(release: ReleaseItem, now = Date.now()): ReleaseBadges {
  const time = dateToMs(release.releaseDate);
  if (!time) return { isNew: false, isUpcoming: false };
  return {
    isNew: time >= now - NEW_RELEASE_WINDOW_MS && time <= now + 24 * 60 * 60 * 1000,
    isUpcoming: time > now + 24 * 60 * 60 * 1000,
  };
}
