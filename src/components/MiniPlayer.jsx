/**
 * MiniPlayer — Floating glass player bar positioned directly above BottomNav.
 * Tapping the track area opens the full-screen NowPlayingModal sheet.
 */
import { useEffect, useState } from 'react';
import { Loader2, Music2, Pause, Play, SkipForward, WifiOff } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext.jsx';

export default function MiniPlayer() {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    isPlayingOffline,
    togglePlay,
    playNext,
    setIsNowPlayingOpen,
  } = usePlayer();

  const [imgFailed, setImgFailed] = useState(false);

  // Reset image error state whenever a new track loads
  useEffect(() => {
    setImgFailed(false);
  }, [currentTrack?.artworkUrl]);

  if (!currentTrack) {
    return null;
  }

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className="fixed right-0 left-0 z-30 px-3"
      style={{ bottom: 'calc(4.65rem + max(env(safe-area-inset-bottom), 0.45rem))' }}
    >
      <div className="glass-panel-strong relative mx-auto flex max-w-xl items-center gap-3 overflow-hidden rounded-2xl px-3 py-2.5">
        {/* Tappable track info opens the full-screen Now Playing sheet */}
        <button
          type="button"
          onClick={() => setIsNowPlayingOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
          aria-label={`Open now playing for ${currentTrack.title}`}
        >
          <div
            className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl"
            style={{ background: 'var(--accent-soft)' }}
          >
            {currentTrack.artworkUrl && !imgFailed ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
                loading="lazy"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <Music2 className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p
                className="truncate text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {currentTrack.title}
              </p>
              {isPlayingOffline && (
                <WifiOff
                  className="h-3 w-3 shrink-0 text-emerald-500"
                  title="Playing from offline cache"
                />
              )}
            </div>
            <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
              {currentTrack.artist}
            </p>
          </div>
        </button>

        {/* Playback Controls */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 items-center justify-center rounded-full transition-transform active:scale-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            {isBuffering ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={() => playNext(false)}
            aria-label="Next track"
            className="flex h-9 w-9 items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ color: 'var(--text-primary)' }}
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        {/* Thin bottom progress indicator */}
        <div
          className="absolute right-0 bottom-0 left-0 h-[2.5px]"
          style={{ background: 'var(--border-subtle)' }}
        >
          <div
            className="h-full transition-[width] duration-200"
            style={{ width: `${progressPercent}%`, background: 'var(--accent)' }}
          />
        </div>
      </div>
    </div>
  );
}
