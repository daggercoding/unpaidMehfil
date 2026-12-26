/**
 * Free public Audius Discovery API client (no API key required, CORS-friendly).
 * Automatically discovers a healthy API host, caches it in memory, and retries
 * cleanly if a host stops responding.
 */
import {
  AUDIUS_APP_NAME,
  AUDIUS_HOSTS_ENDPOINT,
  AUDIUS_SEARCH_LIMIT,
  AUDIUS_SIMILAR_LIMIT,
  AUDIUS_TRACK_ID_PREFIX,
  AUDIUS_TRENDING_LIMIT,
  DEFAULT_DISCOVER_QUERY,
  TRACK_SOURCES,
} from '../constants/appConstants.js';
import {
  buildAudiusStreamUrl,
  buildSimilarSearchQuery,
  extractAudiusTrackId,
} from '../utils/helpers.js';

// In-memory cache for the discovered Audius host URL
let cachedHost = null;

/**
 * Discovers a healthy Audius API host from `https://api.audius.co`.
 * Picks `data[0]` and caches it in memory for subsequent requests.
 * @param {boolean} [forceRefresh=false] - Bypass cache and pick a fresh host.
 * @returns {Promise<string>} Healthy discovery node base URL.
 */
export async function getAudiusHost(forceRefresh = false) {
  if (cachedHost && !forceRefresh) {
    return cachedHost;
  }

  const response = await fetch(AUDIUS_HOSTS_ENDPOINT);
  if (!response.ok) {
    throw new Error(`Could not discover Audius host (HTTP ${response.status}).`);
  }
  const payload = await response.json();
  const hosts = Array.isArray(payload?.data) ? payload.data : [];
  if (hosts.length === 0) {
    throw new Error('No healthy Audius API hosts available right now.');
  }

  cachedHost = hosts[0].replace(/\/+$/, '');
  return cachedHost;
}

/**
 * Normalizes a raw Audius track object into UnpaidMehfil's `tracks_meta` format.
 * @param {object} track - Raw track from Audius API.
 * @param {string} host - Active Audius host URL.
 * @returns {object} Normalized track metadata object.
 */
export function normalizeAudiusTrack(track, host) {
  const rawId = String(track.id);
  return {
    id: `${AUDIUS_TRACK_ID_PREFIX}${rawId}`,
    source: TRACK_SOURCES.AUDIUS,
    title: track.title || 'Untitled Track',
    artist: track.user?.name || 'Unknown Artist',
    artworkUrl: track.artwork?.['480x480'] || track.artwork?.['150x150'] || '',
    streamUrl: buildAudiusStreamUrl(host, rawId),
    duration: Number(track.duration) || 0,
    isDownloaded: false,
    fileSizeBytes: 0,
    addedAt: Date.now(),
  };
}

/**
 * Helper to fetch JSON from the active Audius host with a single host-refresh retry.
 * @param {string} pathAndQuery - Relative API path starting with "/v1/".
 * @returns {Promise<{ data: any, host: string }>} Parsed response data and host used.
 */
async function fetchFromAudius(pathAndQuery) {
  let host = await getAudiusHost(false);
  try {
    const res = await fetch(`${host}${pathAndQuery}`);
    if (!res.ok) {
      throw new Error(`Audius request failed (HTTP ${res.status}).`);
    }
    const json = await res.json();
    return { data: Array.isArray(json?.data) ? json.data : [], host };
  } catch (firstErr) {
    // Refresh host once in case the previously cached node went offline
    host = await getAudiusHost(true);
    const retryRes = await fetch(`${host}${pathAndQuery}`);
    if (!retryRes.ok) {
      throw firstErr;
    }
    const json = await retryRes.json();
    return { data: Array.isArray(json?.data) ? json.data : [], host };
  }
}

/**
 * Fetches trending tracks from Audius.
 * @param {number} [limit=30] - Maximum number of tracks to return.
 * @returns {Promise<object[]>} Normalized trending tracks array.
 */
export async function fetchTrendingTracks(limit = AUDIUS_TRENDING_LIMIT) {
  const { data, host } = await fetchFromAudius(
    `/v1/tracks/trending?limit=${limit}&app_name=${AUDIUS_APP_NAME}`
  );
  return data.map((track) => normalizeAudiusTrack(track, host));
}

/**
 * Searches Audius tracks by query string.
 * @param {string} query - Search term.
 * @param {number} [limit=25] - Maximum number of tracks to return.
 * @returns {Promise<object[]>} Normalized search results array.
 */
export async function searchTracks(query, limit = AUDIUS_SEARCH_LIMIT) {
  const trimmed = (query || '').trim();
  if (!trimmed) {
    return [];
  }
  const { data, host } = await fetchFromAudius(
    `/v1/tracks/search?query=${encodeURIComponent(trimmed)}&limit=${limit}&app_name=${AUDIUS_APP_NAME}`
  );
  return data.map((track) => normalizeAudiusTrack(track, host));
}

/**
 * Fetches tracks similar to a given seed track (by artist / title keywords).
 * Deduplicates results, excludes the seed track itself, and backfills with
 * Bollywood songs if Audius returns too few matches.
 * @param {object} seedTrack - Track to base suggestions on.
 * @param {string[]} [excludeIds=[]] - Track IDs to skip from suggestions.
 * @param {number} [limit=18] - Max number of suggested tracks to return.
 * @returns {Promise<object[]>} Deduplicated list of similar tracks.
 */
export async function fetchSimilarTracks(
  seedTrack,
  excludeIds = [],
  limit = AUDIUS_SIMILAR_LIMIT
) {
  const excluded = new Set([...(excludeIds || []), seedTrack?.id].filter(Boolean));
  const seen = new Set();
  const collected = [];

  const appendUnique = (items) => {
    for (const item of items) {
      if (!item?.id || excluded.has(item.id) || seen.has(item.id)) continue;
      seen.add(item.id);
      collected.push(item);
      if (collected.length >= limit) break;
    }
  };

  const primaryQuery = buildSimilarSearchQuery(seedTrack);
  if (primaryQuery) {
    const bySeed = await searchTracks(primaryQuery, Math.max(limit + 6, 20));
    appendUnique(bySeed);
  }

  // If the artist has very few tracks, backfill with title keyword or Bollywood default
  if (collected.length < Math.min(limit, 8)) {
    const fallbackQuery =
      primaryQuery && primaryQuery.toLowerCase() !== DEFAULT_DISCOVER_QUERY
        ? DEFAULT_DISCOVER_QUERY
        : 'hindi hits';
    const fallbackTracks = await searchTracks(fallbackQuery, limit);
    appendUnique(fallbackTracks);
  }

  return collected;
}

/**
 * Resolves a fresh stream URL for an Audius track using a newly discovered host.
 * Useful when playing or downloading older saved tracks whose original node went down.
 * @param {object} track - Normalized track metadata.
 * @returns {Promise<string>} Fresh stream URL.
 */
export async function resolveFreshStreamUrl(track) {
  const rawId = extractAudiusTrackId(track?.id);
  if (!rawId) {
    return track?.streamUrl || '';
  }
  const host = await getAudiusHost(true);
  return buildAudiusStreamUrl(host, rawId);
}

/**
 * Downloads a track's audio stream as a Blob for offline IndexedDB caching.
 * Throws descriptive errors for CORS, network, or HTTP failures so the UI can
 * display a clear toast/inline message.
 * @param {object} track - Normalized track metadata with `streamUrl`.
 * @returns {Promise<{ blob: Blob, mimeType: string }>} Downloaded audio blob and MIME type.
 */
export async function fetchTrackAudioBlob(track) {
  if (!track?.streamUrl) {
    throw new Error('This track does not have a downloadable stream URL.');
  }

  let response;
  try {
    response = await fetch(track.streamUrl, { mode: 'cors' });
  } catch {
    // Try once with a fresh Audius node if applicable before reporting CORS/network error
    if (track.source === TRACK_SOURCES.AUDIUS) {
      try {
        const freshUrl = await resolveFreshStreamUrl(track);
        response = await fetch(freshUrl, { mode: 'cors' });
      } catch {
        throw new Error(
          'Offline download was blocked by CORS or network error. You can still stream this track online.'
        );
      }
    } else {
      throw new Error(
        'Offline download failed due to CORS or network error. Check your connection and try again.'
      );
    }
  }

  if (!response.ok) {
    throw new Error(`Download failed (HTTP ${response.status}). Please try again later.`);
  }

  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new Error('Downloaded audio file was empty.');
  }

  const mimeType = response.headers.get('content-type') || blob.type || 'audio/mpeg';
  return { blob, mimeType };
}
