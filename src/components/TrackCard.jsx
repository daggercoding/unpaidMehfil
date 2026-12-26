/**
 * TrackCard — Reusable track display component supporting two layouts:
 * - `variant="grid"` : Compact artwork card used on DiscoverPage.
 * - `variant="list"` : Horizontal row used inside LibraryPage playlists.
 *
 * Shows smart offline download status (Download icon -> spinner -> green CheckCircle2)
 * and optionally allows removing the cached blob without removing the track link.
 */
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { TRACK_SOURCES } from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';
import { formatBytes, formatTime } from '../utils/helpers.js';

export default function TrackCard({
  track,
  variant = 'grid',
  onPlay,
  onRemoveFromPlaylist,
}) {
  const {
    currentTrack,
    isPlaying,
    favoriteIds,
    downloadingIds,
    tracksMap,
    toggleFavorite,
    downloadTrack,
    removeDownload,
    openAddToPlaylist,
    addToQueue,
  } = usePlayer();

  const storedMeta = tracksMap[track.id];
  const isCurrent = currentTrack?.id === track.id;
  const isFav = favoriteIds.has(track.id);
  const isDownloading = Boolean(downloadingIds[track.id]);
  const isDownloaded = Boolean(storedMeta?.isDownloaded || track.isDownloaded);
  const fileSize = storedMeta?.fileSizeBytes || track.fileSizeBytes || 0;
  const isLocal = track.source === TRACK_SOURCES.LOCAL;
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [track.artworkUrl]);

  const handleDownloadClick = (e) => {
    e.stopPropagation();
    if (isDownloading) return;
    if (isDownloaded) {
      if (!isLocal) {
        removeDownload(track.id);
      }
      return;
    }
    downloadTrack(track);
  };

  // --- List Row Variant (Library Playlist View) ---
  if (variant === 'list') {
    return (
      <div
        className="glass-panel flex items-center gap-3 rounded-2xl p-2.5 transition-colors"
        style={{
          borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => onPlay(track)}
          className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl"
          style={{ background: 'var(--accent-soft)' }}
          aria-label={`Play ${track.title}`}
        >
          {track.artworkUrl && !imgFailed ? (
            <img
              src={track.artworkUrl}
              alt={track.title}
              className="h-full w-full object-cover"
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Music2 className="h-5 w-5" style={{ color: 'var(--accent)' }} />
            </div>
          )}
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 hover:opacity-100'
            }`}
          >
            {isCurrent && isPlaying ? (
              <Pause className="h-4 w-4 fill-white text-white" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onPlay(track)}
          className="min-w-0 flex-1 text-left"
        >
          <p
            className="truncate text-sm font-semibold"
            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
          >
            {track.title}
          </p>
          <div
            className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="truncate">{track.artist}</span>
            {track.duration > 0 && (
              <>
                <span>•</span>
                <span className="tabular-nums">{formatTime(track.duration)}</span>
              </>
            )}
            {isDownloaded && (
              <>
                <span>•</span>
                <span className="inline-flex items-center gap-0.5 font-medium text-emerald-500">
                  <CheckCircle2 className="h-3 w-3" />
                  {isLocal ? 'Local' : 'Offline'}
                  {fileSize > 0 ? ` (${formatBytes(fileSize)})` : ''}
                </span>
              </>
            )}
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          {/* Download / Remove Download Toggle */}
          <button
            type="button"
            onClick={handleDownloadClick}
            disabled={isDownloading || (isDownloaded && isLocal)}
            title={
              isLocal
                ? 'Stored locally offline'
                : isDownloaded
                  ? 'Remove offline download (keeps link)'
                  : 'Download for offline playback'
            }
            aria-label={
              isLocal
                ? 'Stored locally offline'
                : isDownloaded
                  ? `Remove offline download for ${track.title}`
                  : `Download ${track.title} offline`
            }
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/10 disabled:opacity-60"
            style={{ color: isDownloaded ? '#10b981' : 'var(--text-secondary)' }}
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
            ) : isDownloaded ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4" />
            )}
          </button>

          {/* Add to up-next queue */}
          <button
            type="button"
            onClick={() => addToQueue(track)}
            title="Add to queue"
            aria-label={`Add ${track.title} to queue`}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ListPlus className="h-4 w-4" />
          </button>

          {/* Add to another playlist */}
          <button
            type="button"
            onClick={() => openAddToPlaylist(track)}
            title="Add to playlist"
            aria-label={`Add ${track.title} to playlist`}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/10"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus className="h-4 w-4" />
          </button>

          {/* Remove from current playlist */}
          {onRemoveFromPlaylist && (
            <button
              type="button"
              onClick={() => onRemoveFromPlaylist(track.id)}
              title="Remove from playlist"
              aria-label={`Remove ${track.title} from playlist`}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-rose-500/15 hover:text-rose-400"
              style={{ color: 'var(--text-muted)' }}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- Grid Card Variant (Discover Page) ---
  return (
    <article
      className="glass-panel group flex flex-col overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5"
      style={{
        borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
      }}
    >
      {/* Square Artwork + Play Overlay */}
      <button
        type="button"
        onClick={() => onPlay(track)}
        className="relative aspect-square w-full overflow-hidden text-left"
        style={{ background: 'var(--accent-soft)' }}
        aria-label={`Play ${track.title} by ${track.artist}`}
      >
        {track.artworkUrl && !imgFailed ? (
          <img
            src={track.artworkUrl}
            alt={track.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Music2 className="h-10 w-10" style={{ color: 'var(--accent)' }} />
          </div>
        )}

        {/* Offline Badge on Artwork */}
        {isDownloaded && (
          <span
            className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 backdrop-blur-md"
          >
            <CheckCircle2 className="h-3 w-3" />
            Offline
          </span>
        )}

        {/* Play/Pause Button */}
        <span
          className={`absolute right-2.5 bottom-2.5 flex h-10 w-10 items-center justify-center rounded-full shadow-lg transition-all duration-200 ${
            isCurrent ? 'opacity-100 scale-100' : 'opacity-90 group-hover:scale-105'
          }`}
          style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          {isCurrent && isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </span>
      </button>

      {/* Metadata + Quick Actions */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <div className="min-w-0">
          <h3
            className="truncate text-sm font-semibold"
            style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
          >
            {track.title}
          </h3>
          <div
            className="mt-0.5 flex items-center justify-between gap-2 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="truncate">{track.artist}</span>
            {track.duration > 0 && (
              <span className="shrink-0 tabular-nums opacity-80">
                {formatTime(track.duration)}
              </span>
            )}
          </div>
        </div>

        <div
          className="mt-2.5 flex items-center justify-between border-t pt-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {/* Favorite toggle */}
          <button
            type="button"
            onClick={() => toggleFavorite(track)}
            aria-label={isFav ? `Remove ${track.title} from Favorites` : `Favorite ${track.title}`}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ color: isFav ? '#f43f5e' : 'var(--text-secondary)' }}
          >
            <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
          </button>

          {/* On-demand offline download toggle */}
          <button
            type="button"
            onClick={handleDownloadClick}
            disabled={isDownloading}
            aria-label={
              isDownloaded
                ? `Remove offline copy of ${track.title}`
                : `Download ${track.title} for offline use`
            }
            title={
              isDownloaded
                ? 'Saved offline — tap to remove download'
                : 'Download for offline playback'
            }
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ color: isDownloaded ? '#10b981' : 'var(--text-secondary)' }}
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
            ) : isDownloaded ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4" />
            )}
          </button>

          {/* Add to queue */}
          <button
            type="button"
            onClick={() => addToQueue(track)}
            aria-label={`Add ${track.title} to queue`}
            title="Add to queue"
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ListPlus className="h-4 w-4" />
          </button>

          {/* Add to playlist (link only) */}
          <button
            type="button"
            onClick={() => openAddToPlaylist(track)}
            aria-label={`Add ${track.title} to a playlist`}
            title="Add to playlist (link only)"
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-90"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}
