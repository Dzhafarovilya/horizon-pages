import type { Album, Artist, Playlist, Track, TrackSort } from '../types';
import { hashString, normalizeSearch } from './format';

export function albumIdFor(albumArtist: string, album: string): string {
  return `al_${hashString(`${albumArtist.toLocaleLowerCase('ru')}\u0000${album.toLocaleLowerCase('ru')}`)}`;
}

export function artistIdFor(artist: string): string {
  return `ar_${hashString(artist.toLocaleLowerCase('ru'))}`;
}

export function albumGroupKey(track: Pick<Track, 'artist' | 'albumArtist' | 'album'>): string {
  const albumArtist = track.albumArtist || track.artist;
  return `${albumArtist.toLocaleLowerCase('ru')}\u0000${track.album.toLocaleLowerCase('ru')}`;
}

export function sortAlbumTracks(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => {
    const discA = a.discNo ?? 1;
    const discB = b.discNo ?? 1;
    if (discA !== discB) return discA - discB;
    const noA = a.trackNo ?? 9999;
    const noB = b.trackNo ?? 9999;
    if (noA !== noB) return noA - noB;
    return a.title.localeCompare(b.title, 'ru', { numeric: true });
  });
}

export function buildAlbums(tracks: Track[]): Album[] {
  const groups = new Map<string, { title: string; artist: string; tracks: Track[] }>();
  for (const track of tracks) {
    const albumArtist = track.albumArtist || track.artist;
    const key = albumGroupKey(track);
    let group = groups.get(key);
    if (!group) {
      group = { title: track.album, artist: albumArtist, tracks: [] };
      groups.set(key, group);
    }
    group.tracks.push(track);
  }

  const albums: Album[] = [];
  for (const group of groups.values()) {
    const sorted = sortAlbumTracks(group.tracks);
    const withCover = sorted.find((track) => track.coverUrl);
    const withYear = sorted.find((track) => track.year);
    const withGenre = sorted.find((track) => track.genre);
    albums.push({
      id: albumIdFor(group.artist, group.title),
      title: group.title,
      artist: group.artist,
      coverUrl: withCover?.coverUrl,
      year: withYear?.year,
      genre: withGenre?.genre,
      trackIds: sorted.map((track) => track.id),
      duration: sorted.reduce((total, track) => total + track.duration, 0),
      addedAt: sorted.reduce((latest, track) => Math.max(latest, track.addedAt), 0),
    });
  }
  return albums.sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title, 'ru'));
}

export function buildArtists(tracks: Track[], albums: Album[]): Artist[] {
  const trackAlbum = new Map<string, string>();
  for (const album of albums) {
    for (const id of album.trackIds) trackAlbum.set(id, album.id);
  }
  const groups = new Map<string, { name: string; tracks: Track[]; albumIds: Set<string> }>();
  for (const track of tracks) {
    const names = new Set<string>([track.artist]);
    if (track.albumArtist) names.add(track.albumArtist);
    for (const name of names) {
      let group = groups.get(name);
      if (!group) {
        group = { name, tracks: [], albumIds: new Set() };
        groups.set(name, group);
      }
      group.tracks.push(track);
      const albumId = trackAlbum.get(track.id);
      if (albumId) group.albumIds.add(albumId);
    }
  }

  const artists: Artist[] = [];
  for (const group of groups.values()) {
    const sorted = sortTracks(group.tracks, 'artist');
    const withCover = sorted.find((track) => track.coverUrl);
    artists.push({
      id: artistIdFor(group.name),
      name: group.name,
      coverUrl: withCover?.coverUrl,
      trackIds: sorted.map((track) => track.id),
      albumIds: [...group.albumIds],
    });
  }
  return artists.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export function sortTracks(tracks: Track[], sort: TrackSort): Track[] {
  const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, 'ru', { numeric: true });
  const result = [...tracks];
  switch (sort) {
    case 'title':
      return result.sort((a, b) => byTitle(a, b) || a.artist.localeCompare(b.artist, 'ru'));
    case 'artist':
      return result.sort(
        (a, b) =>
          a.artist.localeCompare(b.artist, 'ru', { numeric: true }) ||
          a.album.localeCompare(b.album, 'ru', { numeric: true }) ||
          (a.discNo ?? 1) - (b.discNo ?? 1) ||
          (a.trackNo ?? 9999) - (b.trackNo ?? 9999) ||
          byTitle(a, b),
      );
    case 'album':
      return result.sort(
        (a, b) =>
          a.albumArtist.localeCompare(b.albumArtist, 'ru', { numeric: true }) ||
          a.album.localeCompare(b.album, 'ru', { numeric: true }) ||
          (a.discNo ?? 1) - (b.discNo ?? 1) ||
          (a.trackNo ?? 9999) - (b.trackNo ?? 9999) ||
          byTitle(a, b),
      );
    case 'duration':
      return result.sort((a, b) => a.duration - b.duration || byTitle(a, b));
    case 'added':
    default:
      return result.sort((a, b) => b.addedAt - a.addedAt || byTitle(a, b));
  }
}

export function tracksByIds(tracks: Track[], ids: string[]): Track[] {
  const map = new Map(tracks.map((track) => [track.id, track]));
  const result: Track[] = [];
  for (const id of ids) {
    const track = map.get(id);
    if (track) result.push(track);
  }
  return result;
}

export function getPlaylistTracks(playlist: Playlist, tracks: Track[]): Track[] {
  return tracksByIds(tracks, playlist.trackIds);
}

export function getLikedTracks(tracks: Track[], likedIds: string[]): Track[] {
  const map = new Map(tracks.map((track) => [track.id, track]));
  const result: Track[] = [];
  for (const id of [...likedIds].reverse()) {
    const track = map.get(id);
    if (track) result.push(track);
  }
  return result;
}

export function getPlaylistCovers(playlist: Playlist, tracks: Track[]): string[] {
  const map = new Map(tracks.map((track) => [track.id, track]));
  const covers: string[] = [];
  for (const id of playlist.trackIds) {
    const track = map.get(id);
    if (track?.coverUrl && !covers.includes(track.coverUrl)) covers.push(track.coverUrl);
    if (covers.length >= 4) break;
  }
  return covers;
}

export function getLibraryArtists(albums: Album[], tracks: Track[]): Artist[] {
  return buildArtists(tracks, albums);
}

export interface SearchResults {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

function textScore(text: string, query: string, base: number): number {
  if (!text) return Number.POSITIVE_INFINITY;
  if (text === query) return base;
  if (text.startsWith(query)) return base + 1;
  const wordStart = text.indexOf(` ${query}`);
  if (wordStart >= 0) return base + 2;
  if (text.includes(query)) return base + 3;
  return Number.POSITIVE_INFINITY;
}

function trackSearchScore(track: Track, query: string): number {
  return Math.min(
    textScore(normalizeSearch(track.title), query, 0),
    textScore(normalizeSearch(track.artist), query, 4),
    textScore(normalizeSearch(track.album), query, 8),
    textScore(normalizeSearch(track.albumArtist), query, 10),
    track.genre ? textScore(normalizeSearch(track.genre), query, 12) : Number.POSITIVE_INFINITY,
  );
}

export function searchLibrary(
  { tracks, albums, artists, playlists }: { tracks: Track[]; albums: Album[]; artists: Artist[]; playlists: Playlist[] },
  rawQuery: string,
): SearchResults {
  const query = normalizeSearch(rawQuery);
  if (!query) return { tracks: [], albums: [], artists: [], playlists: [] };

  const matchedTracks = tracks
    .map((track) => ({ track, score: trackSearchScore(track, query) }))
    .filter((item) => Number.isFinite(item.score))
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.track.title.localeCompare(b.track.title, 'ru', { numeric: true }),
    )
    .map((item) => item.track);

  const matchedAlbums = albums
    .map((album) => ({
      album,
      score: Math.min(
        textScore(normalizeSearch(album.title), query, 0),
        textScore(normalizeSearch(album.artist), query, 5),
        album.genre ? textScore(normalizeSearch(album.genre), query, 8) : Number.POSITIVE_INFINITY,
      ),
    }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || a.album.title.localeCompare(b.album.title, 'ru'))
    .map((item) => item.album);

  const matchedArtists = artists
    .map((artist) => ({ artist, score: textScore(normalizeSearch(artist.name), query, 0) }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || a.artist.name.localeCompare(b.artist.name, 'ru'))
    .map((item) => item.artist);

  const matchedPlaylists = playlists
    .map((playlist) => ({
      playlist,
      score: Math.min(
        textScore(normalizeSearch(playlist.name), query, 0),
        textScore(normalizeSearch(playlist.description), query, 6),
      ),
    }))
    .filter((item) => Number.isFinite(item.score))
    .sort((a, b) => a.score - b.score || a.playlist.name.localeCompare(b.playlist.name, 'ru'))
    .map((item) => item.playlist);

  return {
    tracks: matchedTracks,
    albums: matchedAlbums,
    artists: matchedArtists,
    playlists: matchedPlaylists,
  };
}

export function collectGenres(tracks: Track[]): string[] {
  const counts = new Map<string, number>();
  for (const track of tracks) {
    if (!track.genre) continue;
    counts.set(track.genre, (counts.get(track.genre) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
    .map(([genre]) => genre)
    .slice(0, 10);
}
