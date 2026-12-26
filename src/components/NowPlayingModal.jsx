/**
 * NowPlayingModal — Full-screen glass sheet for focused playback control.
 *
 * Includes:
 * - Large artwork with subtle ambient glow
 * - Smooth HTML5 Canvas equalizer animation (intentionally driven by playback
 *   state rather than Web Audio `createMediaElementSource()` to avoid cross-origin
 *   CORS audio muting on iOS Safari with remote Audius streams)
 * - Seek bar with live timestamps
 * - Shuffle, Previous, Play/Pause, Next, Repeat ('off' | 'all' | 'one')
 * - Favorite, Download/Offline status toggle, and Add to Playlist actions
 */
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Mic2,
  Moon,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  REPEAT_MODES,
  SLEEP_TIMER_END_OF_TRACK,
  SLEEP_TIMER_PRESETS,
  TRACK_SOURCES,
} from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { fetchSimilarTracks } from '../services/audiusApi.js';
import { fetchLyricsForTrack } from '../services/lyricsApi.js';
import { formatBytes, formatTime } from '../utils/helpers.js';

/**
 * Lightweight animated equalizer bar visualizer rendered on HTML5 Canvas.
 * Adapts smoothly to active theme accent and secondary glow colors.
 */
function MehfilVisualizer({ isPlaying }) {
  const canvasRef = useRef(null);
  const { activePalette } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = 28;
    const heights = new Array(barCount).fill(0.16);
    const phases = Array.from({ length: barCount }, (_, i) => i * 0.45);
    let animId;
    let tick = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      tick += isPlaying ? 0.085 : 0.015;
      const gap = 4;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, activePalette.glow);
      gradient.addColorStop(0.5, activePalette.accent);
      gradient.addColorStop(1, activePalette.glow);
      ctx.fillStyle = gradient;

      for (let i = 0; i < barCount; i++) {
        // Gentle center-weighted Mehfil wave profile
        const centerWeight = 1 - Math.abs(i - (barCount - 1) / 2) / (barCount / 2);
        const wave =
          Math.sin(tick * 1.4 + phases[i]) * 0.32 +
          Math.sin(tick * 2.3 - phases[i] * 0.7) * 0.22 +
          0.46;
        const target = isPlaying
          ? Math.max(0.12, Math.min(0.95, wave * (0.45 + centerWeight * 0.58)))
          : 0.1 + centerWeight * 0.08;

        heights[i] += (target - heights[i]) * 0.18;
        const barH = Math.max(3, heights[i] * height);
        const x = i * (barWidth + gap);
        const y = (height - barH) / 2;

        ctx.globalAlpha = isPlaying ? 0.88 : 0.4;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, activePalette]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="h-10 w-full max-w-xs opacity-90"
    />
  );
}

export default function NowPlayingModal() {
  const {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    shuffle,
    repeat,
    playbackRate,
    sleepTimerMode,
    sleepTimerRemainingSec,
    isPlayingOffline,
    isNowPlayingOpen,
    setIsNowPlayingOpen,
    favoriteIds,
    downloadingIds,
    tracksMap,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    cyclePlaybackRate,
    setSleepTimer,
    toggleFavorite,
    downloadTrack,
    removeDownload,
    openAddToPlaylist,
    playTrack,
    removeFromQueue,
    moveQueueItem,
    clearUpcomingQueue,
  } = usePlayer();

  // Hooks must always run before any early return
  const [imgFailed, setImgFailed] = useState(false);
  // Active bottom tray: null | 'similar' | 'lyrics' | 'queue' | 'sleep'
  const [activeTray, setActiveTray] = useState(null);
  const [similarTracks, setSimilarTracks] = useState([]);
  const [loadingSimilar, setLoadingSimilar] = useState(false);
  const [similarSeedId, setSimilarSeedId] = useState(null);

  const [lyricsData, setLyricsData] = useState(null);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [lyricsSeedId, setLyricsSeedId] = useState(null);
  const activeLyricRef = useRef(null);
  const touchStartYRef = useRef(null);

  useEffect(() => {
    setImgFailed(false);
  }, [currentTrack?.artworkUrl]);

  // Fetch similar tracks lazily when user opens the Similar Songs tray
  useEffect(() => {
    if (!isNowPlayingOpen || activeTray !== 'similar' || !currentTrack) return;
    if (similarSeedId === currentTrack.id && similarTracks.length > 0) return;

    let cancelled = false;
    setLoadingSimilar(true);
    fetchSimilarTracks(currentTrack, [], 10)
      .then((results) => {
        if (!cancelled) {
          setSimilarTracks(results);
          setSimilarSeedId(currentTrack.id);
        }
      })
      .catch(() => {
        if (!cancelled) setSimilarTracks([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSimilar(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isNowPlayingOpen, activeTray, currentTrack, similarSeedId, similarTracks.length]);

  // Fetch free synced/plain lyrics from LRCLIB lazily when Lyrics tray opens
  useEffect(() => {
    if (!isNowPlayingOpen || activeTray !== 'lyrics' || !currentTrack) return;
    if (lyricsSeedId === currentTrack.id) return;

    let cancelled = false;
    setLoadingLyrics(true);
    fetchLyricsForTrack(currentTrack)
      .then((data) => {
        if (!cancelled) {
          setLyricsData(data);
          setLyricsSeedId(currentTrack.id);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsData(null);
          setLyricsSeedId(currentTrack.id);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isNowPlayingOpen, activeTray, currentTrack, lyricsSeedId]);

  // Determine active synced lyric line index from currentTime
  const activeLyricIndex = useMemo(() => {
    const lines = lyricsData?.syncedLines || [];
    if (lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (currentTime >= lines[i].time) idx = i;
      else break;
    }
    return idx;
  }, [lyricsData, currentTime]);

  useEffect(() => {
    if (activeTray === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, activeTray]);

  const toggleTray = (name) => {
    setActiveTray((prev) => (prev === name ? null : name));
  };

  // Swipe-down gesture on the header collapses the Now Playing sheet
  const handleTouchStart = (e) => {
    touchStartYRef.current = e.touches?.[0]?.clientY ?? null;
  };
  const handleTouchEnd = (e) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches?.[0]?.clientY ?? touchStartYRef.current;
    if (endY - touchStartYRef.current > 75) {
      setIsNowPlayingOpen(false);
    }
    touchStartYRef.current = null;
  };

  if (!isNowPlayingOpen || !currentTrack) {
    return null;
  }

  const storedMeta = tracksMap[currentTrack.id];
  const isFav = favoriteIds.has(currentTrack.id);
  const isDownloading = Boolean(downloadingIds[currentTrack.id]);
  const isDownloaded = Boolean(storedMeta?.isDownloaded || currentTrack.isDownloaded);
  const isLocal = currentTrack.source === TRACK_SOURCES.LOCAL;
  const fileSize = storedMeta?.fileSizeBytes || currentTrack.fileSizeBytes || 0;
  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const handleDownloadToggle = () => {
    if (isDownloading) return;
    if (isDownloaded) {
      if (!isLocal) removeDownload(currentTrack.id);
      return;
    }
    downloadTrack(currentTrack);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col overflow-y-auto pt-safe pb-safe animate-sheet-up"
      style={{ background: 'var(--bg-primary)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
      {/* Ambient theme glow inside full-screen player */}
      <div className="mehfil-backdrop" aria-hidden="true" />

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-between px-6 py-4">
        {/* Top Bar (swipe down to collapse) */}
        <header
          className="flex items-center justify-between"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <button
            type="button"
            onClick={() => setIsNowPlayingOpen(false)}
            aria-label="Collapse now playing"
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
            style={{ background: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            <ChevronDown className="h-5 w-5" />
          </button>

          <div className="text-center">
            <p
              className="text-[11px] font-semibold tracking-[0.2em] uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Now Playing
            </p>
            {(isPlayingOffline || isDownloaded) && (
              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
                <WifiOff className="h-3 w-3" />
                {isPlayingOffline ? 'Playing Offline' : 'Available Offline'}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => openAddToPlaylist(currentTrack)}
            aria-label="Add current track to playlist"
            className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
            style={{ background: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            <Plus className="h-5 w-5" />
          </button>
        </header>

        {/* Artwork + Equalizer */}
        <div className="my-6 flex flex-col items-center gap-5">
          <div
            className="relative aspect-square w-full max-w-[300px] overflow-hidden rounded-[2rem] shadow-2xl"
            style={{
              background: 'var(--accent-soft)',
              boxShadow: '0 24px 60px var(--glow-secondary-soft)',
            }}
          >
            {currentTrack.artworkUrl && !imgFailed ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Music2 className="h-20 w-20" style={{ color: 'var(--accent)' }} />
              </div>
            )}
          </div>

          <MehfilVisualizer isPlaying={isPlaying} />
        </div>

        {/* Track Title, Controls & Seek Bar */}
        <div className="space-y-5">
          {/* Title / Artist / Favorite */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2
                className="truncate text-2xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {currentTrack.title}
              </h2>
              <p className="truncate text-sm" style={{ color: 'var(--text-secondary)' }}>
                {currentTrack.artist}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleFavorite(currentTrack)}
              aria-label={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90"
              style={{
                background: 'var(--bg-surface-hover)',
                color: isFav ? '#f43f5e' : 'var(--text-primary)',
              }}
            >
              <Heart className={`h-5 w-5 ${isFav ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Seek Bar + Timestamps */}
          <div>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.5}
              value={Math.min(currentTime, duration || 0)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Seek track position"
              className="mehfil-range"
              style={{
                background: `linear-gradient(to right, var(--accent) ${progressPercent}%, var(--border-strong) ${progressPercent}%)`,
              }}
            />
            <div
              className="mt-2 flex justify-between text-xs font-medium tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Primary Transport Controls */}
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
              style={{
                color: shuffle ? 'var(--accent)' : 'var(--text-muted)',
                background: shuffle ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              <Shuffle className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={playPrev}
              aria-label="Previous track"
              className="flex h-12 w-12 items-center justify-center rounded-full transition-transform active:scale-90"
              style={{ color: 'var(--text-primary)' }}
            >
              <SkipBack className="h-6 w-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-16 w-16 items-center justify-center rounded-full shadow-xl transition-transform active:scale-95"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-text)',
                boxShadow: '0 10px 30px var(--glow-accent-soft)',
              }}
            >
              {isBuffering ? (
                <Loader2 className="h-7 w-7 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : (
                <Play className="ml-1 h-7 w-7 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => playNext(false)}
              aria-label="Next track"
              className="flex h-12 w-12 items-center justify-center rounded-full transition-transform active:scale-90"
              style={{ color: 'var(--text-primary)' }}
            >
              <SkipForward className="h-6 w-6 fill-current" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode: ${repeat}`}
              className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
              style={{
                color: repeat !== REPEAT_MODES.OFF ? 'var(--accent)' : 'var(--text-muted)',
                background: repeat !== REPEAT_MODES.OFF ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              {repeat === REPEAT_MODES.ONE ? (
                <Repeat1 className="h-5 w-5" />
              ) : (
                <Repeat className="h-5 w-5" />
              )}
            </button>
          </div>

          {/* Compact Action Pill Row */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleDownloadToggle}
              disabled={isDownloading || (isDownloaded && isLocal)}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-95 disabled:opacity-70"
              style={{
                color: isDownloaded ? '#10b981' : 'var(--text-primary)',
                borderColor: isDownloaded ? 'rgba(16, 185, 129, 0.35)' : 'var(--border-subtle)',
              }}
            >
              {isDownloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
              ) : isDownloaded ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              )}
              {isDownloading
                ? 'Saving…'
                : isDownloaded
                  ? isLocal
                    ? `Local`
                    : `Offline${fileSize > 0 ? ` (${formatBytes(fileSize)})` : ''}`
                  : 'Download'}
            </button>

            <button
              type="button"
              onClick={() => toggleTray('lyrics')}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-all active:scale-95"
              style={{
                color: activeTray === 'lyrics' ? 'var(--accent-text)' : 'var(--text-primary)',
                background: activeTray === 'lyrics' ? 'var(--accent)' : 'var(--bg-surface)',
              }}
            >
              <Mic2 className="h-3.5 w-3.5" />
              Lyrics
            </button>

            <button
              type="button"
              onClick={() => toggleTray('queue')}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-all active:scale-95"
              style={{
                color: activeTray === 'queue' ? 'var(--accent-text)' : 'var(--text-primary)',
                background: activeTray === 'queue' ? 'var(--accent)' : 'var(--bg-surface)',
              }}
            >
              <ListMusic className="h-3.5 w-3.5" />
              Queue ({queue.length})
            </button>

            <button
              type="button"
              onClick={() => toggleTray('similar')}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-all active:scale-95"
              style={{
                color: activeTray === 'similar' ? 'var(--accent-text)' : 'var(--text-primary)',
                background: activeTray === 'similar' ? 'var(--accent)' : 'var(--bg-surface)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Similar
            </button>

            <button
              type="button"
              onClick={() => toggleTray('sleep')}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-all active:scale-95"
              style={{
                color:
                  activeTray === 'sleep' || sleepTimerMode
                    ? 'var(--accent-text)'
                    : 'var(--text-primary)',
                background:
                  activeTray === 'sleep' || sleepTimerMode
                    ? 'var(--accent)'
                    : 'var(--bg-surface)',
              }}
            >
              <Moon className="h-3.5 w-3.5" />
              {typeof sleepTimerMode === 'number'
                ? formatTime(sleepTimerRemainingSec)
                : sleepTimerMode === SLEEP_TIMER_END_OF_TRACK
                  ? 'End'
                  : 'Sleep'}
            </button>

            <button
              type="button"
              onClick={cyclePlaybackRate}
              title="Change playback speed"
              className="glass-panel inline-flex items-center rounded-full px-3 py-2 text-xs font-semibold tabular-nums transition-all active:scale-95"
              style={{ color: playbackRate !== 1 ? 'var(--accent)' : 'var(--text-primary)' }}
            >
              {playbackRate}×
            </button>
          </div>

          {/* Expandable Similar Songs Tray */}
          {activeTray === 'similar' && (
            <div className="glass-panel rounded-2xl p-3">
              <div className="mb-2 flex items-center justify-between">
                <p
                  className="text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Similar to this track
                </p>
                {loadingSimilar && (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    style={{ color: 'var(--accent)' }}
                  />
                )}
              </div>

              {!loadingSimilar && similarTracks.length === 0 ? (
                <p className="py-3 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No similar suggestions available right now (check connection).
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {similarTracks.map((suggestion) => (
                    <button
                      key={suggestion.id}
                      type="button"
                      onClick={() => playTrack(suggestion, similarTracks)}
                      className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-white/5"
                    >
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                        style={{ background: 'var(--accent-soft)' }}
                      >
                        {suggestion.artworkUrl ? (
                          <img
                            src={suggestion.artworkUrl}
                            alt={suggestion.title}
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
                          {suggestion.title}
                        </p>
                        <p
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {suggestion.artist}
                        </p>
                      </div>
                      <Play
                        className="h-3.5 w-3.5 shrink-0 fill-current"
                        style={{ color: 'var(--accent)' }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Expandable Synced Lyrics Tray (LRCLIB — Free & No Key) */}
          {activeTray === 'lyrics' && (
            <div className="glass-panel rounded-2xl p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <p
                  className="text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Lyrics (via LRCLIB)
                </p>
                {loadingLyrics && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
                )}
              </div>

              {!loadingLyrics && !lyricsData && (
                <p className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No lyrics found for this track yet.
                </p>
              )}

              {!loadingLyrics && lyricsData?.syncedLines?.length > 0 && (
                <div className="max-h-52 space-y-2 overflow-y-auto pr-1 text-center">
                  {lyricsData.syncedLines.map((line, i) => {
                    const isActive = i === activeLyricIndex;
                    return (
                      <button
                        key={`${line.time}-${i}`}
                        ref={isActive ? activeLyricRef : null}
                        type="button"
                        onClick={() => seekTo(line.time)}
                        className={`block w-full rounded-lg px-2 py-1 text-center transition-all ${
                          isActive ? 'text-sm font-bold' : 'text-xs opacity-60 hover:opacity-100'
                        }`}
                        style={{ color: isActive ? 'var(--accent)' : 'var(--text-primary)' }}
                      >
                        {line.text}
                      </button>
                    );
                  })}
                </div>
              )}

              {!loadingLyrics &&
                lyricsData &&
                lyricsData.syncedLines.length === 0 &&
                lyricsData.plainLyrics && (
                  <pre
                    className="max-h-52 overflow-y-auto whitespace-pre-wrap text-center font-sans text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {lyricsData.plainLyrics}
                  </pre>
                )}
            </div>
          )}

          {/* Expandable Up Next Queue Tray */}
          {activeTray === 'queue' && (
            <div className="glass-panel rounded-2xl p-3">
              <div className="mb-2 flex items-center justify-between">
                <p
                  className="text-[11px] font-bold tracking-wider uppercase"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Up Next Queue ({queue.length})
                </p>
                {queue.length > 1 && (
                  <button
                    type="button"
                    onClick={clearUpcomingQueue}
                    className="text-[11px] font-semibold text-rose-400 hover:underline"
                  >
                    Clear upcoming
                  </button>
                )}
              </div>

              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {queue.map((item, idx) => {
                  const isCurrent = idx === currentIndex;
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className="flex items-center gap-2 rounded-xl px-2 py-1.5"
                      style={{
                        background: isCurrent ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => playTrack(item, queue)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className="truncate text-xs font-semibold"
                          style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          {item.title}
                        </p>
                        <p
                          className="truncate text-[10px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.artist}
                        </p>
                      </button>

                      {!isCurrent && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveQueueItem(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label="Move up in queue"
                            className="flex h-6 w-6 items-center justify-center rounded-full disabled:opacity-30"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQueueItem(idx, idx + 1)}
                            disabled={idx === queue.length - 1}
                            aria-label="Move down in queue"
                            className="flex h-6 w-6 items-center justify-center rounded-full disabled:opacity-30"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromQueue(idx)}
                            aria-label="Remove from queue"
                            className="flex h-6 w-6 items-center justify-center rounded-full hover:text-rose-400"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Expandable Sleep Timer Tray */}
          {activeTray === 'sleep' && (
            <div className="glass-panel rounded-2xl p-3">
              <p
                className="mb-2 text-[11px] font-bold tracking-wider uppercase"
                style={{ color: 'var(--text-secondary)' }}
              >
                Sleep Timer (soft fade-out)
              </p>
              <div className="flex flex-wrap gap-2">
                {SLEEP_TIMER_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => {
                      setSleepTimer(mins);
                      setActiveTray(null);
                    }}
                    className="rounded-full px-3 py-1.5 text-xs font-semibold transition-transform active:scale-95"
                    style={{
                      background:
                        sleepTimerMode === mins ? 'var(--accent)' : 'var(--bg-surface-hover)',
                      color:
                        sleepTimerMode === mins ? 'var(--accent-text)' : 'var(--text-primary)',
                    }}
                  >
                    {mins} min
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSleepTimer(SLEEP_TIMER_END_OF_TRACK);
                    setActiveTray(null);
                  }}
                  className="rounded-full px-3 py-1.5 text-xs font-semibold transition-transform active:scale-95"
                  style={{
                    background:
                      sleepTimerMode === SLEEP_TIMER_END_OF_TRACK
                        ? 'var(--accent)'
                        : 'var(--bg-surface-hover)',
                    color:
                      sleepTimerMode === SLEEP_TIMER_END_OF_TRACK
                        ? 'var(--accent-text)'
                        : 'var(--text-primary)',
                  }}
                >
                  End of track
                </button>
                {sleepTimerMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setSleepTimer(null);
                      setActiveTray(null);
                    }}
                    className="rounded-full bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-400"
                  >
                    Turn off
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
