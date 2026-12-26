/**
 * DiscoverPage — Online music discovery powered by the public Audius API.
 * Features a branded header with quick theme cycling, a debounced search bar,
 * and a responsive Trending/Search grid with Play, Favorite, Download & Add-to-Playlist.
 */
import {
  AlertCircle,
  History,
  Loader2,
  Moon,
  Music2,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import TrackCard from '../components/TrackCard.jsx';
import {
  APP_NAME,
  APP_TAGLINE,
  DEFAULT_DISCOVER_LABEL,
  DEFAULT_DISCOVER_QUERY,
  DISCOVER_FEEDS,
  QUICK_GENRE_CHIPS,
  SEARCH_DEBOUNCE_MS,
  THEME_MODES,
} from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import {
  fetchSimilarTracks,
  fetchTrendingTracks,
  searchTracks,
} from '../services/audiusApi.js';

export default function DiscoverPage() {
  const { playTrack, lastSeedTrack, recentTracks } = usePlayer();
  const { themeMode, cycleThemeMode } = useTheme();

  // --- Local State ---
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFeed, setActiveFeed] = useState(DISCOVER_FEEDS.FOR_YOU);
  const [tracks, setTracks] = useState([]);
  const [sectionTitle, setSectionTitle] = useState(DEFAULT_DISCOVER_LABEL);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // --- Debounce Search Input ---
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // --- Load Search, Personalized Similar, Bollywood Default, or Trending ---
  const loadTracks = useCallback(
    async (searchTerm, feedMode) => {
      setIsLoading(true);
      setError('');
      try {
        if (searchTerm) {
          setSectionTitle(`Results for "${searchTerm}"`);
          const results = await searchTracks(searchTerm);
          setTracks(results);
        } else if (feedMode === DISCOVER_FEEDS.TRENDING) {
          setSectionTitle('Trending on Audius');
          const results = await fetchTrendingTracks();
          setTracks(results);
        } else if (feedMode !== DISCOVER_FEEDS.FOR_YOU) {
          const matchedChip = QUICK_GENRE_CHIPS.find((c) => c.id === feedMode);
          const chipQuery = matchedChip?.query || DEFAULT_DISCOVER_QUERY;
          setSectionTitle(
            feedMode === DISCOVER_FEEDS.BOLLYWOOD
              ? DEFAULT_DISCOVER_LABEL
              : `${matchedChip?.label || 'Curated'} Picks`
          );
          const results = await searchTracks(chipQuery);
          setTracks(results);
        } else if (lastSeedTrack) {
          // Returning user: suggest similar tracks based on last played / favorited song
          const label =
            lastSeedTrack.artist && lastSeedTrack.artist !== 'Unknown Artist'
              ? lastSeedTrack.artist
              : lastSeedTrack.title;
          setSectionTitle(`Similar to ${label}`);
          const results = await fetchSimilarTracks(lastSeedTrack);
          setTracks(results);
        } else {
          // First-time user default: Bollywood songs
          setSectionTitle(DEFAULT_DISCOVER_LABEL);
          const results = await searchTracks(DEFAULT_DISCOVER_QUERY);
          setTracks(results);
        }
      } catch (err) {
        setTracks([]);
        setError(
          err?.message ||
            'Unable to reach Audius right now. You can still play downloaded tracks in Library.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [lastSeedTrack]
  );

  useEffect(() => {
    loadTracks(debouncedQuery, activeFeed);
  }, [debouncedQuery, activeFeed, loadTracks]);

  // Icon reflecting current theme mode for quick header switcher
  const ThemeIcon =
    themeMode === THEME_MODES.LIGHT
      ? Sun
      : themeMode === THEME_MODES.CUSTOM
        ? Palette
        : Moon;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 pt-safe pb-player-safe">
      {/* Branded Header */}
      <header className="flex items-center justify-between gap-3 pt-2 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="UnpaidMehfil icon"
            className="h-10 w-10 rounded-xl shadow-md"
          />
          <div>
            <h1
              className="text-xl font-extrabold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {APP_NAME}
            </h1>
            <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {APP_TAGLINE}
            </p>
          </div>
        </div>

        {/* Quick Theme Cycle Button (Dark -> Light -> Custom) */}
        <button
          type="button"
          onClick={cycleThemeMode}
          title={`Theme: ${themeMode} (tap to switch)`}
          aria-label={`Switch theme (currently ${themeMode})`}
          className="glass-panel flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold capitalize transition-transform active:scale-95"
          style={{ color: 'var(--text-primary)' }}
        >
          <ThemeIcon className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <span className="hidden sm:inline">{themeMode}</span>
        </button>
      </header>

      {/* Debounced Search Bar */}
      <div className="sticky top-2 z-20 mb-5">
        <div className="glass-panel-strong flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search songs, artists, moods on Audius…"
            aria-label="Search tracks"
            className="w-full bg-transparent text-sm outline-none placeholder:opacity-60"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
              style={{ background: 'var(--bg-surface-hover)', color: 'var(--text-secondary)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Mood / Vibe Chips (horizontally scrollable on mobile) */}
      {!debouncedQuery && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {QUICK_GENRE_CHIPS.map((chip) => {
            const isActive = activeFeed === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveFeed(chip.id)}
                className="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95"
                style={{
                  background: isActive ? 'var(--accent)' : 'var(--bg-surface)',
                  color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
                  border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border-subtle)'}`,
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Recently Played "Jump Back In" Strip */}
      {!debouncedQuery && recentTracks.length > 0 && (
        <section className="mb-5">
          <h2
            className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            <History className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            Jump Back In
          </h2>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {recentTracks.slice(0, 10).map((recent) => (
              <button
                key={recent.id}
                type="button"
                onClick={() => playTrack(recent, recentTracks)}
                className="glass-panel flex w-44 shrink-0 items-center gap-2.5 rounded-2xl p-2 text-left transition-transform active:scale-95"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl"
                  style={{ background: 'var(--accent-soft)' }}
                >
                  {recent.artworkUrl ? (
                    <img
                      src={recent.artworkUrl}
                      alt={recent.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  ) : (
                    <Music2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className="truncate text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {recent.title}
                  </p>
                  <p className="truncate text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                    {recent.artist}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Section Title */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          className="flex min-w-0 items-center gap-1.5 text-sm font-bold tracking-wide uppercase"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="truncate">{sectionTitle}</span>
        </h2>
        {!isLoading && tracks.length > 0 && (
          <span className="shrink-0 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {tracks.length} tracks
          </span>
        )}
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="glass-panel flex flex-col items-center justify-center gap-3 rounded-3xl py-16">
          <Loader2 className="h-7 w-7 animate-spin" style={{ color: 'var(--accent)' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
            {debouncedQuery ? 'Searching Audius…' : `Loading ${sectionTitle.toLowerCase()}…`}
          </p>
        </div>
      )}

      {/* Error / Offline Fallback State */}
      {!isLoading && error && (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-3xl p-8 text-center">
          <AlertCircle className="h-8 w-8 text-rose-400" />
          <div>
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Could not load tracks
            </p>
            <p className="mt-1 max-w-sm text-xs" style={{ color: 'var(--text-secondary)' }}>
              {error}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadTracks(debouncedQuery, activeFeed)}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-transform active:scale-95"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* Empty Search Result */}
      {!isLoading && !error && tracks.length === 0 && (
        <div className="glass-panel rounded-3xl p-10 text-center">
          <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            No tracks found
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Try a different artist name or keyword.
          </p>
        </div>
      )}

      {/* Responsive Track Grid */}
      {!isLoading && !error && tracks.length > 0 && (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
          {tracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              variant="grid"
              onPlay={(selected) => playTrack(selected, tracks)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
