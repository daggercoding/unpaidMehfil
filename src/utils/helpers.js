/**
 * Shared pure utility functions used across services, contexts, and UI components.
 * All helpers are side-effect free (except explicit browser actions like file download).
 */
import {
  AUDIUS_APP_NAME,
  AUDIUS_TRACK_ID_PREFIX,
  DURATION_READ_TIMEOUT_MS,
  SHARE_CODE_PREFIX,
} from '../constants/appConstants.js';

// -----------------------------------------------------------------------------
// Time, Size & String Formatting
// -----------------------------------------------------------------------------

/**
 * Formats seconds into mm:ss (or h:mm:ss for tracks longer than one hour).
 * @param {number} seconds - Duration or playback position in seconds.
 * @returns {string} Formatted timestamp string.
 */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const paddedSecs = String(secs).padStart(2, '0');

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSecs}`;
  }
  return `${minutes}:${paddedSecs}`;
}

/**
 * Formats a byte count into a readable string (B, KB, MB, GB).
 * @param {number} bytes - File or storage size in bytes.
 * @returns {string} Human-readable size label.
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 MB';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

/**
 * Removes the trailing file extension from a filename (used for imported audio titles).
 * @param {string} filename - Original filename (e.g. "My Song.mp3").
 * @returns {string} Cleaned display name.
 */
export function stripFileExtension(filename) {
  if (!filename) return 'Untitled Track';
  return filename.replace(/\.[^/.]+$/, '').trim() || 'Untitled Track';
}

/**
 * Builds a clean search query string from a track's artist and title to fetch
 * similar song suggestions from Audius (strips noise like "(Official Audio)", "ft.").
 * @param {object | null} track - Seed track metadata.
 * @returns {string} Clean query string (empty if track has no usable text).
 */
export function buildSimilarSearchQuery(track) {
  if (!track) return '';

  const artist = (track.artist || '').trim();
  const ignoreArtist =
    !artist ||
    artist.toLowerCase() === 'unknown artist' ||
    artist.toLowerCase() === 'local audio';

  if (!ignoreArtist) {
    // Prefer artist name first because Audius search ranks artist matches strongly
    return artist;
  }

  // Fallback to cleaned title words (e.g. for local MP3 files without artist metadata)
  const cleanedTitle = (track.title || '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(official|audio|video|lyrics|lyric|ft|feat|remix|full|song|hd|4k)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleanedTitle.split(' ').slice(0, 3).join(' ');
}

/**
 * Cleans noise tags from a song title before querying LRCLIB for lyrics.
 * @param {string} title - Raw track title.
 * @returns {string} Cleaned title string.
 */
export function cleanTrackTitleForLyrics(title) {
  if (!title) return '';
  return title
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(official|audio|video|lyrics|lyric|ft\.?|feat\.?|remix|full song|hd|4k)\b/gi, ' ')
    .replace(/\s+-\s+.+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses LRC-formatted time-synced lyrics (`[mm:ss.xx] line`) into sorted entries.
 * @param {string} lrcText - Raw LRC string returned by LRCLIB.
 * @returns {{ time: number, text: string }[]} Sorted lyric lines with seconds offset.
 */
export function parseLrcLyrics(lrcText) {
  if (typeof lrcText !== 'string' || !lrcText.trim()) {
    return [];
  }
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
  const parsed = [];

  for (const rawLine of lrcText.split(/\r?\n/)) {
    const match = rawLine.match(lineRegex);
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const fracRaw = match[3] || '0';
    const millis = Number(fracRaw.padEnd(3, '0'));
    const text = (match[4] || '').trim();
    const time = mins * 60 + secs + millis / 1000;
    if (Number.isFinite(time) && text) {
      parsed.push({ time, text });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

/**
 * Encodes a lightweight playlist (metadata links only, never audio blobs) into
 * a copyable share code so friends can import it without any backend server.
 * @param {object} playlist - Playlist object `{ id, name, trackIds }`.
 * @param {object[]} tracks - Resolved track metadata items belonging to playlist.
 * @returns {string} Shareable code string starting with `MEHFIL1:`.
 */
export function encodePlaylistSharePayload(playlist, tracks) {
  const payload = {
    n: playlist?.name || 'Shared Playlist',
    t: (tracks || [])
      .filter((t) => t && t.source !== 'local')
      .map((t) => ({
        i: t.id,
        s: t.source || 'audius',
        ti: t.title,
        a: t.artist,
        ar: t.artworkUrl || '',
        u: t.streamUrl || '',
        d: Number(t.duration) || 0,
      })),
  };

  const json = JSON.stringify(payload);
  // UTF-8 safe base64 encoding (handles Hindi/Punjabi/emoji titles cleanly)
  const utf8Bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return `${SHARE_CODE_PREFIX}${btoa(binary)}`;
}

/**
 * Decodes a shareable `MEHFIL1:...` playlist code into standard playlist data.
 * Throws a readable error if the code is corrupted or incomplete.
 * @param {string} rawCode - User-pasted share code.
 * @returns {{ name: string, tracks: object[] }} Decoded playlist name and track metadata.
 */
export function decodePlaylistSharePayload(rawCode) {
  const trimmed = (rawCode || '').trim();
  if (!trimmed.startsWith(SHARE_CODE_PREFIX)) {
    throw new Error('Invalid share code. It should start with MEHFIL1:');
  }

  try {
    const base64 = trimmed.slice(SHARE_CODE_PREFIX.length);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json);

    if (!parsed || typeof parsed.n !== 'string' || !Array.isArray(parsed.t)) {
      throw new Error('Malformed payload');
    }

    const tracks = parsed.t
      .filter((t) => t && t.i && t.ti)
      .map((t) => ({
        id: t.i,
        source: t.s || 'audius',
        title: t.ti,
        artist: t.a || 'Unknown Artist',
        artworkUrl: t.ar || '',
        streamUrl: t.u || '',
        duration: Number(t.d) || 0,
        isDownloaded: false,
        fileSizeBytes: 0,
        addedAt: Date.now(),
      }));

    return {
      name: parsed.n.trim() || 'Shared Playlist',
      tracks,
    };
  } catch {
    throw new Error('Could not decode playlist share code. Please copy the full code.');
  }
}

// -----------------------------------------------------------------------------
// IDs & Audius Track Helpers
// -----------------------------------------------------------------------------

/**
 * Generates a collision-safe unique identifier with an optional prefix.
 * Uses crypto.randomUUID when available, with a timestamp/random fallback.
 * @param {string} prefix - Prefix string (e.g. "pl_", "loc_").
 * @returns {string} Unique ID string.
 */
export function generateId(prefix = '') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}_${rand}`;
}

/**
 * Builds the Audius stream URL for a raw Audius track ID.
 * @param {string} host - Healthy Audius discovery host URL (without trailing slash).
 * @param {string} rawTrackId - Raw Audius track ID (without "aud_" prefix).
 * @returns {string} Direct stream URL.
 */
export function buildAudiusStreamUrl(host, rawTrackId) {
  const cleanHost = (host || '').replace(/\/+$/, '');
  return `${cleanHost}/v1/tracks/${encodeURIComponent(rawTrackId)}/stream?app_name=${AUDIUS_APP_NAME}`;
}

/**
 * Extracts the raw Audius track ID from a normalized track ID (e.g. "aud_123" -> "123").
 * Returns null if the track ID is not an Audius track.
 * @param {string} trackId - Normalized track ID.
 * @returns {string | null} Raw Audius ID or null.
 */
export function extractAudiusTrackId(trackId) {
  if (typeof trackId !== 'string' || !trackId.startsWith(AUDIUS_TRACK_ID_PREFIX)) {
    return null;
  }
  return trackId.slice(AUDIUS_TRACK_ID_PREFIX.length);
}

/**
 * Attempts to read duration (in seconds) from a local audio File/Blob.
 * Safely resolves to 0 on error or timeout so imports never hang.
 * @param {File | Blob} fileOrBlob - Audio file or blob.
 * @returns {Promise<number>} Duration in seconds (0 if unavailable).
 */
export function extractAudioDuration(fileOrBlob) {
  return new Promise((resolve) => {
    const tempUrl = URL.createObjectURL(fileOrBlob);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.src = '';
      URL.revokeObjectURL(tempUrl);
      resolve(Number.isFinite(value) && value > 0 ? Math.round(value) : 0);
    };

    const timer = setTimeout(() => finish(0), DURATION_READ_TIMEOUT_MS);
    audio.addEventListener('loadedmetadata', () => finish(audio.duration), { once: true });
    audio.addEventListener('error', () => finish(0), { once: true });
    audio.src = tempUrl;
  });
}

// -----------------------------------------------------------------------------
// Color & Contrast Helpers (used by Light / Dark / Custom Theme System)
// -----------------------------------------------------------------------------

/**
 * Validates a 6-digit hex color string (with leading "#").
 * @param {string} hex - Candidate hex color.
 * @returns {boolean} True when valid.
 */
export function isValidHex(hex) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex);
}

/**
 * Converts a 6-digit hex color to an RGB object.
 * @param {string} hex - Hex color string.
 * @returns {{ r: number, g: number, b: number }} RGB components (0–255).
 */
export function hexToRgb(hex) {
  const safe = isValidHex(hex) ? hex : '#0b0a10';
  const num = parseInt(safe.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Converts a hex color and alpha into a CSS rgba() string.
 * @param {string} hex - Hex color string.
 * @param {number} alpha - Opacity between 0 and 1.
 * @returns {string} CSS rgba() value.
 */
export function hexToRgba(hex, alpha = 1) {
  const { r, g, b } = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

/**
 * Computes WCAG relative luminance (0 = black, 1 = white) for auto-contrast.
 * @param {string} hex - Hex color string.
 * @returns {number} Relative luminance between 0 and 1.
 */
export function getRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Determines whether a background hex color should use dark foreground text.
 * @param {string} hex - Background hex color.
 * @returns {boolean} True when the color is light.
 */
export function isLightColor(hex) {
  return getRelativeLuminance(hex) > 0.42;
}

/**
 * Returns a high-contrast foreground color (near-black or near-white)
 * for text placed directly on top of the given hex color.
 * @param {string} hex - Background hex color.
 * @returns {string} Accessible text color hex.
 */
export function getContrastTextColor(hex) {
  return isLightColor(hex) ? '#14131c' : '#f8f7fb';
}

/**
 * Shifts a hex color lighter (positive percent) or darker (negative percent).
 * @param {string} hex - Base hex color.
 * @param {number} amount - Adjustment in range -100 to 100.
 * @returns {string} Adjusted hex color.
 */
export function shiftHexBrightness(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const delta = Math.round((amount / 100) * 255);
  const clampByte = (v) => Math.max(0, Math.min(255, v));
  const toHex = (v) => clampByte(v).toString(16).padStart(2, '0');
  return `#${toHex(r + delta)}${toHex(g + delta)}${toHex(b + delta)}`;
}

// -----------------------------------------------------------------------------
// Backup JSON & Platform Detection Helpers
// -----------------------------------------------------------------------------

/**
 * Safely parses a JSON string, returning fallback if parsing fails.
 * @param {string | null} value - Raw JSON string.
 * @param {any} fallback - Value returned on error or null input.
 * @returns {any} Parsed value or fallback.
 */
export function safeJsonParse(value, fallback = null) {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/**
 * Triggers a browser download for a JSON object (used for playlist backup export).
 * @param {object} data - Serializable JSON payload.
 * @param {string} filename - Desired download filename.
 */
export function downloadJsonFile(data, filename) {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Defer revocation briefly so iOS Safari completes the download handoff
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Detects whether the current browser is running on iOS (iPhone / iPad / iPod).
 * Includes iPadOS 13+ check where userAgent reports Macintosh with touch points.
 * @returns {boolean} True on iOS devices.
 */
export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isClassicIos = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

/**
 * Detects whether the PWA is currently running in installed standalone mode.
 * @returns {boolean} True when launched from Home Screen / installed window.
 */
export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  const iosStandalone = window.navigator?.standalone === true;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  return iosStandalone || mediaStandalone;
}
