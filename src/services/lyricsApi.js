/**
 * Free public lyrics client powered by LRCLIB (https://lrclib.net).
 * Zero API key, zero login, CORS-friendly, and supports time-synced LRC lyrics.
 * Results are cached in memory per track ID to avoid redundant requests.
 */
import { LRCLIB_API_ENDPOINT } from '../constants/appConstants.js';
import { cleanTrackTitleForLyrics, parseLrcLyrics } from '../utils/helpers.js';

const lyricsCache = new Map();

/**
 * Fetches synced (or plain fallback) lyrics for a given track.
 * @param {object} track - Track metadata `{ id, title, artist, duration }`.
 * @returns {Promise<{ syncedLines: { time: number, text: string }[], plainLyrics: string } | null>}
 */
export async function fetchLyricsForTrack(track) {
  if (!track?.id || !track?.title) {
    return null;
  }

  if (lyricsCache.has(track.id)) {
    return lyricsCache.get(track.id);
  }

  const cleanTitle = cleanTrackTitleForLyrics(track.title) || track.title;
  const artist =
    track.artist &&
    !['unknown artist', 'local audio'].includes(track.artist.toLowerCase())
      ? track.artist.trim()
      : '';

  try {
    // 1. Try exact match endpoint first for best time-sync accuracy
    if (artist) {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: artist,
      });
      if (track.duration > 0) {
        params.set('duration', String(Math.round(track.duration)));
      }
      const exactRes = await fetch(`${LRCLIB_API_ENDPOINT}/get?${params.toString()}`);
      if (exactRes.ok) {
        const data = await exactRes.json();
        const result = formatLyricsResult(data);
        if (result) {
          lyricsCache.set(track.id, result);
          return result;
        }
      }
    }

    // 2. Fallback to fuzzy search endpoint
    const searchQuery = [cleanTitle, artist].filter(Boolean).join(' ');
    const searchRes = await fetch(
      `${LRCLIB_API_ENDPOINT}/search?q=${encodeURIComponent(searchQuery)}`
    );
    if (searchRes.ok) {
      const matches = await searchRes.json();
      if (Array.isArray(matches) && matches.length > 0) {
        // Prefer an entry that has synced lyrics over plain-only
        const best = matches.find((m) => m.syncedLyrics) || matches[0];
        const result = formatLyricsResult(best);
        if (result) {
          lyricsCache.set(track.id, result);
          return result;
        }
      }
    }
  } catch {
    // Network or offline error — return null gracefully without noisy errors
    return null;
  }

  lyricsCache.set(track.id, null);
  return null;
}

function formatLyricsResult(entry) {
  if (!entry) return null;
  const syncedLines = parseLrcLyrics(entry.syncedLyrics || '');
  const plainLyrics = (entry.plainLyrics || '').trim();
  if (syncedLines.length === 0 && !plainLyrics) {
    return null;
  }
  return { syncedLines, plainLyrics };
}
