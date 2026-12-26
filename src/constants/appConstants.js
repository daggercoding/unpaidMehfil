/**
 * Centralized application constants for UnpaidMehfil.
 * Keeping configuration, store names, API endpoints, enums, and theme presets
 * in one file makes future updates predictable and prevents magic strings.
 */

// -----------------------------------------------------------------------------
// Branding & Metadata
// -----------------------------------------------------------------------------
export const APP_NAME = 'UnpaidMehfil';
export const APP_TAGLINE = 'Music without the bill';
export const APP_DESCRIPTION = 'Offline-first PWA music player — zero ads, zero login.';
export const AUDIUS_APP_NAME = 'UnpaidMehfil';

// -----------------------------------------------------------------------------
// IndexedDB Schema Constants
// -----------------------------------------------------------------------------
export const DB_NAME = 'unpaid-mehfil-db';
export const DB_VERSION = 1;

export const STORES = {
  PLAYLISTS: 'playlists',
  TRACKS_META: 'tracks_meta',
  AUDIO_BLOBS: 'audio_blobs',
};

export const FAVORITES_PLAYLIST_ID = 'favorites';
export const FAVORITES_PLAYLIST_NAME = 'Favorites';

// -----------------------------------------------------------------------------
// Audius Public API Constants
// -----------------------------------------------------------------------------
export const AUDIUS_HOSTS_ENDPOINT = 'https://api.audius.co';
export const AUDIUS_TRENDING_LIMIT = 30;
export const AUDIUS_SEARCH_LIMIT = 25;
export const AUDIUS_SIMILAR_LIMIT = 18;
export const SEARCH_DEBOUNCE_MS = 400;
export const AUDIUS_TRACK_ID_PREFIX = 'aud_';
export const LOCAL_TRACK_ID_PREFIX = 'loc_';
export const PLAYLIST_ID_PREFIX = 'pl_';

// -----------------------------------------------------------------------------
// Discovery Feed & Similar Song Suggestion Defaults
// -----------------------------------------------------------------------------
export const DEFAULT_DISCOVER_QUERY = 'bollywood';
export const DEFAULT_DISCOVER_LABEL = 'Bollywood Picks';
export const DISCOVER_FEEDS = {
  FOR_YOU: 'for_you',
  BOLLYWOOD: 'bollywood',
  PUNJABI: 'punjabi',
  SUFI: 'sufi',
  LOFI: 'lofi',
  RETRO: 'retro',
  WORKOUT: 'workout',
  TRENDING: 'trending',
};
export const QUICK_GENRE_CHIPS = [
  { id: DISCOVER_FEEDS.FOR_YOU, label: 'For You', query: null },
  { id: DISCOVER_FEEDS.BOLLYWOOD, label: 'Bollywood', query: 'bollywood' },
  { id: DISCOVER_FEEDS.PUNJABI, label: 'Punjabi', query: 'punjabi hits' },
  { id: DISCOVER_FEEDS.SUFI, label: 'Sufi / Ghazal', query: 'sufi ghazal hindi' },
  { id: DISCOVER_FEEDS.LOFI, label: 'Lo-fi', query: 'lofi chill' },
  { id: DISCOVER_FEEDS.RETRO, label: '90s Retro', query: '90s bollywood retro' },
  { id: DISCOVER_FEEDS.WORKOUT, label: 'Workout', query: 'workout gym bass' },
  { id: DISCOVER_FEEDS.TRENDING, label: 'Trending', query: null },
];

// -----------------------------------------------------------------------------
// Free Synced Lyrics API (LRCLIB — open source, no API key, CORS-friendly)
// -----------------------------------------------------------------------------
export const LRCLIB_API_ENDPOINT = 'https://lrclib.net/api';

// -----------------------------------------------------------------------------
// Playback Extras (Speed, Sleep Timer, History, Playlist Sorting & Sharing)
// -----------------------------------------------------------------------------
export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];
export const SLEEP_TIMER_PRESETS = [15, 30, 45, 60]; // minutes
export const SLEEP_TIMER_END_OF_TRACK = 'end_of_track';
export const SLEEP_FADE_SECONDS = 10;
export const MAX_RECENT_TRACKS = 20;
export const SHARE_CODE_PREFIX = 'MEHFIL1:';

export const PLAYLIST_SORT_OPTIONS = [
  { id: 'added', label: 'Order Added' },
  { id: 'title', label: 'Title (A–Z)' },
  { id: 'artist', label: 'Artist (A–Z)' },
  { id: 'duration', label: 'Duration' },
  { id: 'offline', label: 'Offline First' },
];

// -----------------------------------------------------------------------------
// Enums & Navigation
// -----------------------------------------------------------------------------
export const TRACK_SOURCES = {
  AUDIUS: 'audius',
  LOCAL: 'local',
  URL: 'url',
};

export const REPEAT_MODES = {
  OFF: 'off',
  ALL: 'all',
  ONE: 'one',
};

export const NAV_TABS = {
  DISCOVER: 'discover',
  LIBRARY: 'library',
  SETTINGS: 'settings',
};

// -----------------------------------------------------------------------------
// Local Audio Import Settings
// -----------------------------------------------------------------------------
export const ACCEPTED_AUDIO_EXTENSIONS = ['.mp3', '.m4a'];
export const ACCEPTED_AUDIO_ACCEPT_ATTR = 'audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a';
export const DURATION_READ_TIMEOUT_MS = 5000;

// -----------------------------------------------------------------------------
// Theme System Constants (Dark / Light / Custom)
// -----------------------------------------------------------------------------
export const THEME_MODES = {
  DARK: 'dark',
  LIGHT: 'light',
  CUSTOM: 'custom',
};

export const STORAGE_KEYS = {
  THEME_MODE: 'unpaid_mehfil_theme_mode',
  CUSTOM_THEME: 'unpaid_mehfil_custom_theme',
  LAST_SEED_TRACK: 'unpaid_mehfil_last_seed_track',
  RECENT_HISTORY: 'unpaid_mehfil_recent_history',
  PLAY_COUNTS: 'unpaid_mehfil_play_counts',
  FADE_ENABLED: 'unpaid_mehfil_fade_enabled',
  PLAYBACK_RATE: 'unpaid_mehfil_playback_rate',
};

/** Default Dark theme — obsidian glassmorphism with saffron-gold & violet glow */
export const DEFAULT_DARK_THEME = {
  background: '#0b0a10',
  surface: '#161321',
  accent: '#f59e0b',
  glow: '#7c3aed',
};

/** Default Light theme — warm ivory glass with amber & soft violet glow */
export const DEFAULT_LIGHT_THEME = {
  background: '#f6f4ef',
  surface: '#ffffff',
  accent: '#d97706',
  glow: '#7c3aed',
};

/** Starting palette when the user switches to Custom mode for the first time */
export const DEFAULT_CUSTOM_THEME = {
  background: '#0d1520',
  surface: '#162233',
  accent: '#38bdf8',
  glow: '#8b5cf6',
};

/** Curated starter presets shown inside the Custom Theme editor */
export const CUSTOM_THEME_PRESETS = [
  {
    id: 'emerald-night',
    label: 'Emerald Night',
    palette: {
      background: '#071412',
      surface: '#102421',
      accent: '#10b981',
      glow: '#06b6d4',
    },
  },
  {
    id: 'rosewood-dusk',
    label: 'Rosewood Dusk',
    palette: {
      background: '#160b14',
      surface: '#261423',
      accent: '#fb7185',
      glow: '#a855f7',
    },
  },
  {
    id: 'ocean-mist',
    label: 'Ocean Mist',
    palette: {
      background: '#eef6fb',
      surface: '#ffffff',
      accent: '#0284c7',
      glow: '#6366f1',
    },
  },
  {
    id: 'saffron-paper',
    label: 'Saffron Paper',
    palette: {
      background: '#fbf5e9',
      surface: '#ffffff',
      accent: '#c2410c',
      glow: '#eab308',
    },
  },
];

// -----------------------------------------------------------------------------
// Toast & Backup Constants
// -----------------------------------------------------------------------------
export const TOAST_DURATION_MS = 3200;
export const BACKUP_SCHEMA_VERSION = 1;
export const BACKUP_FILE_PREFIX = 'unpaid-mehfil-backup';
