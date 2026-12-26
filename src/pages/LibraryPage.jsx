/**
 * LibraryPage — Manages Favorites, custom playlists (CRUD), and local MP3/M4A imports.
 * Inside a playlist view, users get Play All, Shuffle, Download/Offline badges,
 * Remove Download (keeps link), and Remove from Playlist actions.
 */
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FolderPlus,
  Heart,
  Link2,
  ListMusic,
  Loader2,
  Pencil,
  Play,
  Search,
  Share2,
  Shuffle,
  Trash2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import TrackCard from '../components/TrackCard.jsx';
import {
  ACCEPTED_AUDIO_ACCEPT_ATTR,
  FAVORITES_PLAYLIST_ID,
  PLAYLIST_SORT_OPTIONS,
} from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';
import { encodePlaylistSharePayload } from '../utils/helpers.js';

export default function LibraryPage() {
  const {
    playlists,
    tracksMap,
    bulkDownloadProgress,
    playTrack,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    downloadPlaylistTracks,
    cancelBulkDownload,
    importLocalAudioFiles,
    importSharedPlaylistCode,
    showToast,
  } = usePlayer();

  // --- Refs & Local State ---
  const fileInputRef = useRef(null);
  const [activePlaylistId, setActivePlaylistId] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showShareImportForm, setShowShareImportForm] = useState(false);
  const [shareCodeInput, setShareCodeInput] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [playlistFilterQuery, setPlaylistFilterQuery] = useState('');
  const [sortBy, setSortBy] = useState('added');
  const [offlineOnly, setOfflineOnly] = useState(false);

  // --- Derived Data ---
  const activePlaylist = useMemo(
    () => playlists.find((pl) => pl.id === activePlaylistId) || null,
    [playlists, activePlaylistId]
  );

  const activeTracks = useMemo(() => {
    if (!activePlaylist) return [];
    return activePlaylist.trackIds
      .map((id) => tracksMap[id])
      .filter(Boolean);
  }, [activePlaylist, tracksMap]);

  // Filtered and sorted playlist tracks for easy browsing in large libraries
  const visibleTracks = useMemo(() => {
    const q = playlistFilterQuery.trim().toLowerCase();
    let list = activeTracks.filter((track) => {
      if (offlineOnly && !track.isDownloaded) return false;
      if (!q) return true;
      return (
        (track.title || '').toLowerCase().includes(q) ||
        (track.artist || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'title') {
      list = [...list].sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sortBy === 'artist') {
      list = [...list].sort((a, b) => (a.artist || '').localeCompare(b.artist || ''));
    } else if (sortBy === 'duration') {
      list = [...list].sort((a, b) => (b.duration || 0) - (a.duration || 0));
    } else if (sortBy === 'offline') {
      list = [...list].sort((a, b) => Number(Boolean(b.isDownloaded)) - Number(Boolean(a.isDownloaded)));
    }
    return list;
  }, [activeTracks, playlistFilterQuery, offlineOnly, sortBy]);

  // --- Handlers ---
  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    // Import into currently open playlist, or Favorites from the Library overview
    const targetId = activePlaylist?.id || FAVORITES_PLAYLIST_ID;
    await importLocalAudioFiles(files, targetId);
    // Reset input so re-selecting the same file later still triggers onChange
    e.target.value = '';
  };

  const handleCreatePlaylist = async (e) => {
    e.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    try {
      await createPlaylist(trimmed);
      setNewPlaylistName('');
      setShowCreateForm(false);
    } catch (err) {
      showToast(err?.message || 'Could not create playlist.', 'error');
    }
  };

  const handleStartRename = (playlist, e) => {
    e.stopPropagation();
    setEditingId(playlist.id);
    setEditingName(playlist.name);
  };

  const handleSaveRename = async (e) => {
    e.preventDefault();
    if (!editingId || !editingName.trim()) return;
    try {
      await renamePlaylist(editingId, editingName.trim());
      setEditingId(null);
      setEditingName('');
    } catch (err) {
      showToast(err?.message || 'Could not rename playlist.', 'error');
    }
  };

  const handleDeletePlaylist = async (playlist, e) => {
    e.stopPropagation();
    const confirmed = window.confirm(
      `Delete playlist "${playlist.name}"? Downloaded tracks remain available in other playlists.`
    );
    if (!confirmed) return;
    await deletePlaylist(playlist.id);
    if (activePlaylistId === playlist.id) {
      setActivePlaylistId(null);
    }
  };

  const handlePlayAll = (tracks) => {
    if (tracks.length === 0) return;
    playTrack(tracks[0], tracks);
  };

  const handleShufflePlay = (tracks) => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0], shuffled);
  };

  const handleSharePlaylist = async () => {
    if (!activePlaylist) return;
    try {
      const code = encodePlaylistSharePayload(activePlaylist, activeTracks);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        showToast('Playlist share code copied! Friends can paste it in Library.', 'success');
      } else {
        window.prompt('Copy this playlist share code:', code);
      }
    } catch {
      showToast('Could not generate share code.', 'error');
    }
  };

  const handleImportSharedCode = async (e) => {
    e.preventDefault();
    if (!shareCodeInput.trim()) return;
    try {
      await importSharedPlaylistCode(shareCodeInput);
      setShareCodeInput('');
      setShowShareImportForm(false);
    } catch (err) {
      showToast(err?.message || 'Invalid playlist share code.', 'error');
    }
  };

  // Hidden file input shared between overview and detail views
  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      multiple
      accept={ACCEPTED_AUDIO_ACCEPT_ATTR}
      onChange={handleFileChange}
      className="hidden"
    />
  );

  // --- Playlist Detail View ---
  if (activePlaylist) {
    const offlineCount = activeTracks.filter((t) => t.isDownloaded).length;

    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-safe pb-player-safe">
        {hiddenFileInput}

        <div className="mb-4 flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={() => setActivePlaylistId(null)}
            className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-transform active:scale-95"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="h-4 w-4" />
            Library
          </button>

          <button
            type="button"
            onClick={handleImportClick}
            className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-transform active:scale-95"
            style={{ color: 'var(--accent)' }}
          >
            <Upload className="h-3.5 w-3.5" />
            Import Local Audio
          </button>
        </div>

        {/* Playlist Header Banner */}
        <section className="glass-panel-strong mb-5 rounded-3xl p-5">
          <div className="flex items-start gap-4">
            <div
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl"
              style={{ background: 'var(--accent-soft)' }}
            >
              {activePlaylist.id === FAVORITES_PLAYLIST_ID ? (
                <Heart className="h-8 w-8 fill-rose-500 text-rose-500" />
              ) : (
                <ListMusic className="h-8 w-8" style={{ color: 'var(--accent)' }} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1
                className="truncate text-2xl font-extrabold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {activePlaylist.name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span>
                  {activeTracks.length} track{activeTracks.length === 1 ? '' : 's'}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-emerald-500">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {offlineCount} offline
                </span>
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={visibleTracks.length === 0}
              onClick={() => handlePlayAll(visibleTracks)}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-transform active:scale-95 disabled:opacity-40"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              <Play className="h-4 w-4 fill-current" />
              Play All
            </button>
            <button
              type="button"
              disabled={visibleTracks.length === 0}
              onClick={() => handleShufflePlay(visibleTracks)}
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-transform active:scale-95 disabled:opacity-40"
              style={{ color: 'var(--text-primary)' }}
            >
              <Shuffle className="h-3.5 w-3.5" />
              Shuffle
            </button>

            {bulkDownloadProgress.active ? (
              <button
                type="button"
                onClick={cancelBulkDownload}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-400"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {bulkDownloadProgress.done}/{bulkDownloadProgress.total} • Cancel
              </button>
            ) : (
              <button
                type="button"
                disabled={activeTracks.length === 0}
                onClick={() => downloadPlaylistTracks(activeTracks, activePlaylist.name)}
                className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-transform active:scale-95 disabled:opacity-40"
                style={{ color: 'var(--text-primary)' }}
              >
                <Download className="h-3.5 w-3.5 text-emerald-500" />
                Download All
              </button>
            )}

            <button
              type="button"
              disabled={activeTracks.length === 0}
              onClick={handleSharePlaylist}
              title="Copy zero-server shareable playlist code"
              className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-transform active:scale-95 disabled:opacity-40"
              style={{ color: 'var(--text-primary)' }}
            >
              <Share2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              Share Code
            </button>
          </div>
        </section>

        {/* Search, Sort & Offline-Only Filter inside Playlist */}
        {activeTracks.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="glass-panel flex min-w-[160px] flex-1 items-center gap-2 rounded-xl px-3 py-1.5">
              <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="search"
                value={playlistFilterQuery}
                onChange={(e) => setPlaylistFilterQuery(e.target.value)}
                placeholder="Filter in playlist…"
                className="w-full bg-transparent text-xs outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              {playlistFilterQuery && (
                <button
                  type="button"
                  onClick={() => setPlaylistFilterQuery('')}
                  aria-label="Clear filter"
                >
                  <X className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort playlist tracks"
              className="glass-panel rounded-xl px-2.5 py-1.5 text-xs font-medium outline-none"
              style={{ color: 'var(--text-primary)', background: 'var(--bg-surface-strong)' }}
            >
              {PLAYLIST_SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOfflineOnly((prev) => !prev)}
              className="glass-panel inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all"
              style={{
                color: offlineOnly ? '#10b981' : 'var(--text-secondary)',
                borderColor: offlineOnly ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)',
              }}
            >
              <WifiOff className="h-3.5 w-3.5" />
              Offline Only
            </button>
          </div>
        )}

        {/* Track Rows */}
        {visibleTracks.length === 0 ? (
          <div className="glass-panel rounded-3xl p-10 text-center">
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {activeTracks.length === 0 ? 'This playlist is empty' : 'No matching tracks'}
            </p>
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {activeTracks.length === 0
                ? 'Add tracks from Discover or import local MP3/M4A files from your device.'
                : 'Try clearing your filter or turning off Offline Only.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                variant="list"
                onPlay={(selected) => playTrack(selected, visibleTracks)}
                onRemoveFromPlaylist={(trackId) =>
                  removeTrackFromPlaylist(activePlaylist.id, trackId)
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- Library Overview (Playlists + Import) ---
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-safe pb-player-safe">
      {hiddenFileInput}

      <header className="pt-2 pb-5">
        <h1
          className="text-2xl font-extrabold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Your Library
        </h1>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          Lightweight playlist links & on-demand offline audio cache
        </p>
      </header>

      {/* Primary Actions */}
      <div className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={handleImportClick}
          className="flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-md transition-transform active:scale-[0.98]"
          style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
        >
          <Upload className="h-4 w-4" />
          Import Local Audio
        </button>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setShowShareImportForm(false);
          }}
          className="glass-panel flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition-transform active:scale-[0.98]"
          style={{ color: 'var(--text-primary)' }}
        >
          <FolderPlus className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          New Playlist
        </button>

        <button
          type="button"
          onClick={() => {
            setShowShareImportForm((prev) => !prev);
            setShowCreateForm(false);
          }}
          className="glass-panel flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition-transform active:scale-[0.98]"
          style={{ color: 'var(--text-primary)' }}
        >
          <Link2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          Import Share Code
        </button>
      </div>

      {/* Inline Import Shared Playlist Code Form */}
      {showShareImportForm && (
        <form
          onSubmit={handleImportSharedCode}
          className="glass-panel-strong mb-5 flex flex-col gap-2 rounded-2xl p-3 sm:flex-row"
        >
          <input
            type="text"
            value={shareCodeInput}
            onChange={(e) => setShareCodeInput(e.target.value)}
            placeholder="Paste MEHFIL1:... share code"
            autoFocus
            className="flex-1 rounded-xl border bg-transparent px-3 py-2 text-xs outline-none"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
          />
          <button
            type="submit"
            disabled={!shareCodeInput.trim()}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Import
          </button>
        </form>
      )}

      {/* Inline Create Playlist Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreatePlaylist}
          className="glass-panel-strong mb-5 flex gap-2 rounded-2xl p-3"
        >
          <input
            type="text"
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            placeholder="Playlist name (e.g. Evening Mehfil)"
            autoFocus
            className="flex-1 rounded-xl border bg-transparent px-3 py-2 text-sm outline-none"
            style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
          />
          <button
            type="submit"
            disabled={!newPlaylistName.trim()}
            className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
          >
            Create
          </button>
        </form>
      )}

      {/* Playlists Grid */}
      <div className="space-y-2.5">
        {playlists.map((playlist) => {
          const isFavorites = playlist.id === FAVORITES_PLAYLIST_ID;
          const offlineCount = playlist.trackIds.filter(
            (id) => tracksMap[id]?.isDownloaded
          ).length;
          const isEditing = editingId === playlist.id;

          return (
            <div
              key={playlist.id}
              onClick={() => !isEditing && setActivePlaylistId(playlist.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  setActivePlaylistId(playlist.id);
                }
              }}
              className="glass-panel flex cursor-pointer items-center justify-between gap-3 rounded-2xl p-3.5 transition-all hover:-translate-y-0.5 active:scale-[0.99]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: 'var(--accent-soft)' }}
                >
                  {isFavorites ? (
                    <Heart className="h-5 w-5 fill-rose-500 text-rose-500" />
                  ) : (
                    <ListMusic className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  )}
                </div>

                {isEditing ? (
                  <form
                    onSubmit={handleSaveRename}
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-1 gap-2"
                  >
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      autoFocus
                      className="min-w-0 flex-1 rounded-lg border bg-transparent px-2.5 py-1 text-sm outline-none"
                      style={{
                        borderColor: 'var(--accent)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="submit"
                      className="rounded-lg px-3 py-1 text-xs font-semibold"
                      style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <div className="min-w-0">
                    <h2
                      className="truncate text-sm font-bold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {playlist.name}
                    </h2>
                    <p
                      className="mt-0.5 flex items-center gap-1.5 text-xs"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>
                        {playlist.trackIds.length} track
                        {playlist.trackIds.length === 1 ? '' : 's'}
                      </span>
                      {offlineCount > 0 && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-0.5 font-medium text-emerald-500">
                            <CheckCircle2 className="h-3 w-3" />
                            {offlineCount} offline
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                )}
              </div>

              {!isFavorites && !isEditing && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => handleStartRename(playlist, e)}
                    aria-label={`Rename ${playlist.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-black/10"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeletePlaylist(playlist, e)}
                    aria-label={`Delete ${playlist.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-rose-500/15 hover:text-rose-400"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
