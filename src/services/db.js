/**
 * IndexedDB persistence layer for UnpaidMehfil using `idb`.
 *
 * Architecture:
 * - `playlists`   : Lightweight playlist records holding ordered `trackIds[]`.
 * - `tracks_meta` : Track metadata and stream URLs ONLY (no binary blobs).
 * - `audio_blobs` : On-demand offline audio binaries keyed by `trackId`.
 *
 * Separating metadata from blobs keeps backups tiny and lets users remove
 * cached audio files without losing songs from their playlists.
 */
import { openDB } from 'idb';
import {
  BACKUP_SCHEMA_VERSION,
  DB_NAME,
  DB_VERSION,
  FAVORITES_PLAYLIST_ID,
  FAVORITES_PLAYLIST_NAME,
  PLAYLIST_ID_PREFIX,
  STORES,
} from '../constants/appConstants.js';
import { generateId } from '../utils/helpers.js';

let dbPromise = null;

/**
 * Opens (and lazily upgrades) the IndexedDB database.
 * Ensures the default "Favorites" playlist always exists.
 * @returns {Promise<import('idb').IDBPDatabase>} Database instance.
 */
export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORES.PLAYLISTS)) {
          db.createObjectStore(STORES.PLAYLISTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.TRACKS_META)) {
          db.createObjectStore(STORES.TRACKS_META, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.AUDIO_BLOBS)) {
          db.createObjectStore(STORES.AUDIO_BLOBS, { keyPath: 'trackId' });
        }
      },
    }).then(async (db) => {
      // Guarantee default "Favorites" playlist exists on first launch
      const existingFav = await db.get(STORES.PLAYLISTS, FAVORITES_PLAYLIST_ID);
      if (!existingFav) {
        await db.put(STORES.PLAYLISTS, {
          id: FAVORITES_PLAYLIST_ID,
          name: FAVORITES_PLAYLIST_NAME,
          createdAt: Date.now(),
          trackIds: [],
        });
      }
      return db;
    });
  }
  return dbPromise;
}

// -----------------------------------------------------------------------------
// Track Metadata Helpers
// -----------------------------------------------------------------------------

/**
 * Retrieves metadata for a single track.
 * @param {string} id - Track ID.
 * @returns {Promise<object | undefined>} Track metadata record if found.
 */
export async function getTrackMeta(id) {
  const db = await getDB();
  return db.get(STORES.TRACKS_META, id);
}

/**
 * Retrieves all saved track metadata records.
 * @returns {Promise<object[]>} Array of track metadata objects.
 */
export async function getAllTracksMeta() {
  const db = await getDB();
  return db.getAll(STORES.TRACKS_META);
}

/**
 * Saves or updates a track's metadata while preserving existing offline download
 * flags if the record already exists in IndexedDB.
 * @param {object} meta - Track metadata object.
 * @returns {Promise<object>} Stored metadata record.
 */
export async function saveTrackMeta(meta) {
  const db = await getDB();
  const existing = await db.get(STORES.TRACKS_META, meta.id);

  const normalized = {
    id: meta.id,
    source: meta.source || 'audius',
    title: meta.title || 'Untitled Track',
    artist: meta.artist || 'Unknown Artist',
    artworkUrl: meta.artworkUrl || '',
    streamUrl: meta.streamUrl || '',
    duration: Number(meta.duration) || 0,
    isDownloaded: existing ? Boolean(existing.isDownloaded) : Boolean(meta.isDownloaded),
    fileSizeBytes: existing ? Number(existing.fileSizeBytes) || 0 : Number(meta.fileSizeBytes) || 0,
    addedAt: existing?.addedAt || meta.addedAt || Date.now(),
  };

  await db.put(STORES.TRACKS_META, normalized);
  return normalized;
}

// -----------------------------------------------------------------------------
// Playlist CRUD Helpers
// -----------------------------------------------------------------------------

/**
 * Returns all playlists with "Favorites" always pinned first.
 * @returns {Promise<object[]>} Sorted playlists array.
 */
export async function getPlaylists() {
  const db = await getDB();
  const all = await db.getAll(STORES.PLAYLISTS);

  // Ensure Favorites is always present even if cleared manually
  if (!all.some((pl) => pl.id === FAVORITES_PLAYLIST_ID)) {
    const favorites = {
      id: FAVORITES_PLAYLIST_ID,
      name: FAVORITES_PLAYLIST_NAME,
      createdAt: Date.now(),
      trackIds: [],
    };
    await db.put(STORES.PLAYLISTS, favorites);
    all.unshift(favorites);
  }

  return all.sort((a, b) => {
    if (a.id === FAVORITES_PLAYLIST_ID) return -1;
    if (b.id === FAVORITES_PLAYLIST_ID) return 1;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/**
 * Creates a new custom playlist.
 * @param {string} name - Playlist name.
 * @returns {Promise<object>} Newly created playlist record.
 */
export async function createPlaylist(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    throw new Error('Playlist name cannot be empty.');
  }
  const db = await getDB();
  const playlist = {
    id: generateId(PLAYLIST_ID_PREFIX),
    name: trimmed,
    createdAt: Date.now(),
    trackIds: [],
  };
  await db.put(STORES.PLAYLISTS, playlist);
  return playlist;
}

/**
 * Renames a custom playlist. The default Favorites playlist cannot be renamed.
 * @param {string} id - Playlist ID.
 * @param {string} name - New playlist name.
 * @returns {Promise<object>} Updated playlist record.
 */
export async function renamePlaylist(id, name) {
  if (id === FAVORITES_PLAYLIST_ID) {
    throw new Error('The Favorites playlist cannot be renamed.');
  }
  const trimmed = (name || '').trim();
  if (!trimmed) {
    throw new Error('Playlist name cannot be empty.');
  }
  const db = await getDB();
  const playlist = await db.get(STORES.PLAYLISTS, id);
  if (!playlist) {
    throw new Error('Playlist not found.');
  }
  playlist.name = trimmed;
  await db.put(STORES.PLAYLISTS, playlist);
  return playlist;
}

/**
 * Deletes a custom playlist. Tracks metadata and blobs remain untouched in case
 * other playlists still reference them.
 * @param {string} id - Playlist ID.
 */
export async function deletePlaylist(id) {
  if (id === FAVORITES_PLAYLIST_ID) {
    throw new Error('The Favorites playlist cannot be deleted.');
  }
  const db = await getDB();
  await db.delete(STORES.PLAYLISTS, id);
}

/**
 * Adds a track link (metadata only, no blob download) to a playlist.
 * Prevents duplicate entries for the same track ID.
 * @param {string} playlistId - Target playlist ID.
 * @param {object} trackMeta - Track metadata object.
 * @returns {Promise<object>} Updated playlist record.
 */
export async function addTrackToPlaylist(playlistId, trackMeta) {
  const db = await getDB();
  const playlist = await db.get(STORES.PLAYLISTS, playlistId);
  if (!playlist) {
    throw new Error('Playlist not found.');
  }

  await saveTrackMeta(trackMeta);

  if (!playlist.trackIds.includes(trackMeta.id)) {
    playlist.trackIds.push(trackMeta.id);
    await db.put(STORES.PLAYLISTS, playlist);
  }
  return playlist;
}

/**
 * Removes a track reference from a playlist without deleting its audio blob.
 * @param {string} playlistId - Playlist ID.
 * @param {string} trackId - Track ID to unlink.
 * @returns {Promise<object>} Updated playlist record.
 */
export async function removeTrackFromPlaylist(playlistId, trackId) {
  const db = await getDB();
  const playlist = await db.get(STORES.PLAYLISTS, playlistId);
  if (!playlist) {
    throw new Error('Playlist not found.');
  }
  playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId);
  await db.put(STORES.PLAYLISTS, playlist);
  return playlist;
}

// -----------------------------------------------------------------------------
// Favorites Helpers
// -----------------------------------------------------------------------------

/**
 * Checks whether a track ID is inside the Favorites playlist.
 * @param {string} trackId - Track ID.
 * @returns {Promise<boolean>} True if favorited.
 */
export async function isFavorite(trackId) {
  const db = await getDB();
  const favorites = await db.get(STORES.PLAYLISTS, FAVORITES_PLAYLIST_ID);
  return Boolean(favorites && favorites.trackIds.includes(trackId));
}

/**
 * Adds or removes a track from the Favorites playlist.
 * @param {object} trackMeta - Track metadata object.
 * @returns {Promise<boolean>} New favorite state (true = added, false = removed).
 */
export async function toggleFavorite(trackMeta) {
  const currentlyFav = await isFavorite(trackMeta.id);
  if (currentlyFav) {
    await removeTrackFromPlaylist(FAVORITES_PLAYLIST_ID, trackMeta.id);
    return false;
  }
  await addTrackToPlaylist(FAVORITES_PLAYLIST_ID, trackMeta);
  return true;
}

// -----------------------------------------------------------------------------
// Offline Audio Blob Cache Helpers
// -----------------------------------------------------------------------------

/**
 * Stores an audio binary blob for offline playback and updates `tracks_meta`
 * with `isDownloaded: true` and `fileSizeBytes: blob.size`.
 * @param {string} trackId - Track ID.
 * @param {Blob} blob - Audio binary blob.
 * @param {string} mimeType - MIME type (e.g. "audio/mpeg").
 * @param {object} [fallbackMeta] - Optional metadata if track is not yet saved.
 */
export async function saveAudioBlob(trackId, blob, mimeType, fallbackMeta) {
  const db = await getDB();
  const record = {
    trackId,
    blob,
    mimeType: mimeType || blob.type || 'audio/mpeg',
    downloadedAt: Date.now(),
  };

  await db.put(STORES.AUDIO_BLOBS, record);

  const existingMeta = await db.get(STORES.TRACKS_META, trackId);
  const updatedMeta = {
    ...(existingMeta || fallbackMeta || { id: trackId, source: 'audius', title: 'Untitled Track', artist: 'Unknown Artist' }),
    id: trackId,
    isDownloaded: true,
    fileSizeBytes: blob.size,
    addedAt: existingMeta?.addedAt || fallbackMeta?.addedAt || Date.now(),
  };
  await db.put(STORES.TRACKS_META, updatedMeta);
  return updatedMeta;
}

/**
 * Retrieves an offline cached audio blob record by track ID.
 * @param {string} trackId - Track ID.
 * @returns {Promise<object | undefined>} Blob record `{ trackId, blob, mimeType, downloadedAt }`.
 */
export async function getAudioBlob(trackId) {
  const db = await getDB();
  return db.get(STORES.AUDIO_BLOBS, trackId);
}

/**
 * Deletes only the binary audio blob for a track while keeping its metadata
 * and playlist links intact. Resets `isDownloaded` and `fileSizeBytes`.
 * @param {string} trackId - Track ID.
 */
export async function deleteAudioBlob(trackId) {
  const db = await getDB();
  await db.delete(STORES.AUDIO_BLOBS, trackId);

  const meta = await db.get(STORES.TRACKS_META, trackId);
  if (meta) {
    meta.isDownloaded = false;
    meta.fileSizeBytes = 0;
    await db.put(STORES.TRACKS_META, meta);
  }
}

/**
 * Wipes all cached offline audio blobs while keeping every playlist and track link.
 * Resets download flags on all metadata records inside a single transaction.
 */
export async function clearAllAudioBlobs() {
  const db = await getDB();
  const tx = db.transaction([STORES.AUDIO_BLOBS, STORES.TRACKS_META], 'readwrite');
  await tx.objectStore(STORES.AUDIO_BLOBS).clear();

  const metaStore = tx.objectStore(STORES.TRACKS_META);
  const allTracks = await metaStore.getAll();
  for (const track of allTracks) {
    if (track.isDownloaded || track.fileSizeBytes > 0) {
      await metaStore.put({
        ...track,
        isDownloaded: false,
        fileSizeBytes: 0,
      });
    }
  }
  await tx.done;
}

// -----------------------------------------------------------------------------
// JSON Backup Export / Import (Metadata & Playlists Only — No Blobs)
// -----------------------------------------------------------------------------

/**
 * Exports all playlists and lightweight track metadata as a JSON-ready object.
 * Binary audio blobs are intentionally excluded so backups stay small & portable.
 * @returns {Promise<object>} Backup payload.
 */
export async function exportLibraryJSON() {
  const [playlists, tracks] = await Promise.all([getPlaylists(), getAllTracksMeta()]);
  const sanitizedTracks = tracks.map((track) => ({
    ...track,
    // Reset download status on export because audio binaries are not included
    isDownloaded: false,
    fileSizeBytes: 0,
  }));

  return {
    app: 'UnpaidMehfil',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    playlists,
    tracks_meta: sanitizedTracks,
  };
}

/**
 * Imports playlists and track metadata from a JSON backup object (merging cleanly
 * with any existing library data and preserving local offline blobs already on disk).
 * @param {object} jsonData - Parsed backup JSON object.
 * @returns {Promise<{ playlistsImported: number, tracksImported: number }>} Import summary.
 */
export async function importLibraryJSON(jsonData) {
  if (!jsonData || typeof jsonData !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const incomingPlaylists = Array.isArray(jsonData.playlists) ? jsonData.playlists : [];
  const incomingTracks = Array.isArray(jsonData.tracks_meta) ? jsonData.tracks_meta : [];

  if (incomingPlaylists.length === 0 && incomingTracks.length === 0) {
    throw new Error('Backup file does not contain any playlists or tracks.');
  }

  const db = await getDB();
  const tx = db.transaction([STORES.PLAYLISTS, STORES.TRACKS_META], 'readwrite');
  const trackStore = tx.objectStore(STORES.TRACKS_META);
  const playlistStore = tx.objectStore(STORES.PLAYLISTS);

  // Merge track metadata while preserving existing local download state if present
  let tracksImported = 0;
  for (const rawTrack of incomingTracks) {
    if (!rawTrack || !rawTrack.id) continue;
    const existing = await trackStore.get(rawTrack.id);
    await trackStore.put({
      id: rawTrack.id,
      source: rawTrack.source || 'audius',
      title: rawTrack.title || 'Untitled Track',
      artist: rawTrack.artist || 'Unknown Artist',
      artworkUrl: rawTrack.artworkUrl || '',
      streamUrl: rawTrack.streamUrl || '',
      duration: Number(rawTrack.duration) || 0,
      isDownloaded: existing ? Boolean(existing.isDownloaded) : false,
      fileSizeBytes: existing ? Number(existing.fileSizeBytes) || 0 : 0,
      addedAt: rawTrack.addedAt || existing?.addedAt || Date.now(),
    });
    tracksImported += 1;
  }

  // Merge playlists (union trackIds so existing songs are never accidentally lost)
  let playlistsImported = 0;
  for (const rawPl of incomingPlaylists) {
    if (!rawPl || !rawPl.id || !rawPl.name) continue;
    const existing = await playlistStore.get(rawPl.id);
    const incomingIds = Array.isArray(rawPl.trackIds) ? rawPl.trackIds.filter(Boolean) : [];
    const mergedIds = existing
      ? Array.from(new Set([...existing.trackIds, ...incomingIds]))
      : Array.from(new Set(incomingIds));

    await playlistStore.put({
      id: rawPl.id,
      name: rawPl.id === FAVORITES_PLAYLIST_ID ? FAVORITES_PLAYLIST_NAME : rawPl.name,
      createdAt: existing?.createdAt || rawPl.createdAt || Date.now(),
      trackIds: mergedIds,
    });
    playlistsImported += 1;
  }

  await tx.done;
  return { playlistsImported, tracksImported };
}
