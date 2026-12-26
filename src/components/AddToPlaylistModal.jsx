/**
 * AddToPlaylistModal — Glass bottom-sheet allowing users to link or unlink a track
 * across any playlist (metadata only — never triggers a blob download).
 * Also supports creating a new playlist inline and adding the track right away.
 */
import { Check, Heart, ListMusic, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { FAVORITES_PLAYLIST_ID } from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';

export default function AddToPlaylistModal() {
  const {
    playlistModalTrack,
    closeAddToPlaylist,
    playlists,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    createPlaylist,
  } = usePlayer();

  const [newName, setNewName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  if (!playlistModalTrack) {
    return null;
  }

  const handleTogglePlaylist = async (playlist) => {
    const exists = playlist.trackIds.includes(playlistModalTrack.id);
    if (exists) {
      await removeTrackFromPlaylist(playlist.id, playlistModalTrack.id);
    } else {
      await addTrackToPlaylist(playlist.id, playlistModalTrack);
    }
  };

  const handleCreateAndAdd = async (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    try {
      const created = await createPlaylist(trimmed);
      await addTrackToPlaylist(created.id, playlistModalTrack);
      setNewName('');
      setIsCreating(false);
    } catch {
      // Toast handled inside PlayerContext
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
      onClick={closeAddToPlaylist}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-playlist-title"
    >
      <div
        className="glass-panel-strong animate-sheet-up w-full max-w-md overflow-hidden rounded-3xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="add-to-playlist-title"
              className="text-lg font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              Add to Playlist
            </h2>
            <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
              {playlistModalTrack.title} • saves link only (no auto-download)
            </p>
          </div>
          <button
            type="button"
            onClick={closeAddToPlaylist}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
            style={{ background: 'var(--bg-surface-hover)', color: 'var(--text-primary)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Playlist List */}
        <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
          {playlists.map((playlist) => {
            const isInPlaylist = playlist.trackIds.includes(playlistModalTrack.id);
            const isFavorites = playlist.id === FAVORITES_PLAYLIST_ID;
            return (
              <button
                key={playlist.id}
                type="button"
                onClick={() => handleTogglePlaylist(playlist)}
                className="flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left transition-all active:scale-[0.99]"
                style={{
                  borderColor: isInPlaylist ? 'var(--accent)' : 'var(--border-subtle)',
                  background: isInPlaylist ? 'var(--accent-soft)' : 'var(--bg-surface-hover)',
                }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {isFavorites ? (
                    <Heart className="h-4 w-4 shrink-0 text-rose-500" />
                  ) : (
                    <ListMusic
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {playlist.name}
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {playlist.trackIds.length} track{playlist.trackIds.length === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>
                <span
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    borderColor: isInPlaylist ? 'var(--accent)' : 'var(--border-strong)',
                    background: isInPlaylist ? 'var(--accent)' : 'transparent',
                    color: 'var(--accent-text)',
                  }}
                >
                  {isInPlaylist && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Create New Playlist */}
        <div className="mt-4 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
          {isCreating ? (
            <form onSubmit={handleCreateAndAdd} className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Playlist name (e.g. Late Night)"
                autoFocus
                className="flex-1 rounded-xl border bg-transparent px-3 py-2 text-sm outline-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                disabled={!newName.trim()}
                className="rounded-xl px-4 py-2 text-sm font-semibold transition-opacity disabled:opacity-40"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
              >
                Save
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed py-2.5 text-sm font-medium transition-colors"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--accent)',
              }}
            >
              <Plus className="h-4 w-4" />
              Create New Playlist
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
