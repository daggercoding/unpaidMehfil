/**
 * PlayerContext — Global audio engine, queue controller, IndexedDB library sync,
 * on-demand download helper, MediaSession (iOS Lock Screen), and toast manager.
 *
 * Key architecture notes:
 * 1. Manages a single HTML5 <audio> element so playback persists across tab switches.
 * 2. Smart Playback: Always checks IndexedDB (`audio_blobs`) before streaming.
 *    If found locally, creates an Object URL and revokes the previous one to avoid leaks.
 * 3. Calls `navigator.storage.persist()` once on startup so iOS Safari retains
 *    explicitly downloaded offline tracks safely.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  FAVORITES_PLAYLIST_ID,
  LOCAL_TRACK_ID_PREFIX,
  MAX_RECENT_TRACKS,
  PLAYBACK_RATES,
  REPEAT_MODES,
  SLEEP_FADE_SECONDS,
  SLEEP_TIMER_END_OF_TRACK,
  STORAGE_KEYS,
  TOAST_DURATION_MS,
  TRACK_SOURCES,
} from '../constants/appConstants.js';
import { fetchTrackAudioBlob, resolveFreshStreamUrl } from '../services/audiusApi.js';
import {
  addTrackToPlaylist as dbAddTrackToPlaylist,
  clearAllAudioBlobs as dbClearAllAudioBlobs,
  createPlaylist as dbCreatePlaylist,
  deleteAudioBlob as dbDeleteAudioBlob,
  deletePlaylist as dbDeletePlaylist,
  getAllTracksMeta,
  getAudioBlob,
  getPlaylists,
  importLibraryJSON as dbImportLibraryJSON,
  removeTrackFromPlaylist as dbRemoveTrackFromPlaylist,
  renamePlaylist as dbRenamePlaylist,
  saveAudioBlob,
  saveTrackMeta,
  toggleFavorite as dbToggleFavorite,
} from '../services/db.js';
import {
  decodePlaylistSharePayload,
  extractAudioDuration,
  generateId,
  safeJsonParse,
  stripFileExtension,
} from '../utils/helpers.js';

/** Reads recently played tracks from localStorage for "Jump Back In". */
function readInitialRecentTracks() {
  try {
    const parsed = safeJsonParse(localStorage.getItem(STORAGE_KEYS.RECENT_HISTORY), []);
    return Array.isArray(parsed) ? parsed.filter((t) => t && t.id && t.title) : [];
  } catch {
    return [];
  }
}

/** Reads saved playback speed preference (defaults to 1x). */
function readInitialPlaybackRate() {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEYS.PLAYBACK_RATE));
    return PLAYBACK_RATES.includes(raw) ? raw : 1;
  } catch {
    return 1;
  }
}

/** Reads smooth volume fade preference (defaults to true). */
function readInitialFadeEnabled() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.FADE_ENABLED);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

/**
 * Reads the last played/favorited seed track from localStorage so DiscoverPage
 * can show personalized similar song suggestions across sessions.
 * @returns {object | null} Lightweight seed track summary or null on first visit.
 */
function readInitialSeedTrack() {
  try {
    const parsed = safeJsonParse(localStorage.getItem(STORAGE_KEYS.LAST_SEED_TRACK), null);
    return parsed && parsed.id && parsed.title ? parsed : null;
  } catch {
    return null;
  }
}

const PlayerContext = createContext(null);

export function PlayerProvider({ children }) {
  // --- Refs ---
  const audioRef = useRef(null);
  const currentObjectUrlRef = useRef(null);
  const streamRetryAttemptedRef = useRef(false);
  const toastTimerRef = useRef(null);
  const bulkCancelRef = useRef(false);
  const fadeIntervalRef = useRef(null);

  // --- Playback State ---
  const [queue, setQueue] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(REPEAT_MODES.OFF);
  const [isPlayingOffline, setIsPlayingOffline] = useState(false);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(readInitialPlaybackRate);
  const [fadeEnabled, setFadeEnabledState] = useState(readInitialFadeEnabled);

  // --- Sleep Timer State ---
  const [sleepTimerMode, setSleepTimerMode] = useState(null); // null | number (mins) | 'end_of_track'
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState(0);

  // --- Library & Offline Cache State ---
  const [playlists, setPlaylists] = useState([]);
  const [tracksMap, setTracksMap] = useState({});
  const [downloadingIds, setDownloadingIds] = useState({});
  const [bulkDownloadProgress, setBulkDownloadProgress] = useState({
    active: false,
    done: 0,
    total: 0,
    label: '',
  });
  const [playlistModalTrack, setPlaylistModalTrack] = useState(null);
  const [lastSeedTrack, setLastSeedTrack] = useState(readInitialSeedTrack);
  const [recentTracks, setRecentTracks] = useState(readInitialRecentTracks);

  // Saves a lightweight seed snapshot & updates Recently Played history
  const recordSeedTrack = useCallback((track) => {
    if (!track?.id) return;
    const seed = {
      id: track.id,
      title: track.title || 'Untitled Track',
      artist: track.artist || '',
      source: track.source || TRACK_SOURCES.AUDIUS,
    };
    setLastSeedTrack(seed);
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_SEED_TRACK, JSON.stringify(seed));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const recordRecentPlay = useCallback((track) => {
    if (!track?.id) return;
    const compact = {
      id: track.id,
      source: track.source || TRACK_SOURCES.AUDIUS,
      title: track.title || 'Untitled Track',
      artist: track.artist || 'Unknown Artist',
      artworkUrl: track.artworkUrl || '',
      streamUrl: track.streamUrl || '',
      duration: Number(track.duration) || 0,
      playedAt: Date.now(),
    };
    setRecentTracks((prev) => {
      const next = [compact, ...prev.filter((item) => item.id !== track.id)].slice(
        0,
        MAX_RECENT_TRACKS
      );
      try {
        localStorage.setItem(STORAGE_KEYS.RECENT_HISTORY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    // Track local play counts silently for future personalization
    try {
      const counts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PLAY_COUNTS), {});
      counts[track.id] = (Number(counts[track.id]) || 0) + 1;
      localStorage.setItem(STORAGE_KEYS.PLAY_COUNTS, JSON.stringify(counts));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // --- Toast Feedback State ---
  const [toast, setToast] = useState(null);

  // --- Derived Values ---
  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const favoriteIds = useMemo(() => {
    const fav = playlists.find((pl) => pl.id === FAVORITES_PLAYLIST_ID);
    return new Set(fav?.trackIds || []);
  }, [playlists]);

  const downloadedCount = useMemo(
    () => Object.values(tracksMap).filter((t) => t.isDownloaded).length,
    [tracksMap]
  );

  // --- Toast Helper ---
  const showToast = useCallback((message, type = 'info') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type, id: Date.now() });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, TOAST_DURATION_MS);
  }, []);

  const clearRecentHistory = useCallback(() => {
    setRecentTracks([]);
    try {
      localStorage.removeItem(STORAGE_KEYS.RECENT_HISTORY);
    } catch {
      // Ignore storage errors
    }
    showToast('Recently played history cleared', 'info');
  }, [showToast]);

  // --- Object URL Cleanup Helper (prevents memory leaks on mobile Safari) ---
  const revokeActiveObjectUrl = useCallback(() => {
    if (currentObjectUrlRef.current) {
      URL.revokeObjectURL(currentObjectUrlRef.current);
      currentObjectUrlRef.current = null;
    }
  }, []);

  // --- Refresh Library State from IndexedDB ---
  const refreshLibrary = useCallback(async () => {
    try {
      const [loadedPlaylists, loadedTracks] = await Promise.all([
        getPlaylists(),
        getAllTracksMeta(),
      ]);
      const nextMap = {};
      for (const track of loadedTracks) {
        nextMap[track.id] = track;
      }
      setPlaylists(loadedPlaylists);
      setTracksMap(nextMap);
    } catch (err) {
      console.error('Failed to load IndexedDB library:', err);
      showToast('Could not read local music library.', 'error');
    }
  }, [showToast]);

  // --- Startup: initialize Audio element, persist storage & hydrate library ---
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;

    // Ask browser/iOS Safari to treat offline IndexedDB storage as persistent
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {
        // Safe to ignore when unsupported or declined
      });
    }

    refreshLibrary();

    return () => {
      audio.pause();
      audio.src = '';
      revokeActiveObjectUrl();
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (fadeIntervalRef.current) {
        clearInterval(fadeIntervalRef.current);
      }
    };
  }, [refreshLibrary, revokeActiveObjectUrl]);

  // --- Internal Core Loader: Blob First, Stream Fallback ---
  const loadAndPlayTrack = useCallback(
    async (track) => {
      const audio = audioRef.current;
      if (!audio || !track) return;

      setIsBuffering(true);
      setCurrentTime(0);
      setDuration(track.duration || 0);
      streamRetryAttemptedRef.current = false;

      // Always revoke the previous blob Object URL before assigning a new source
      revokeActiveObjectUrl();

      try {
        const offlineRecord = await getAudioBlob(track.id);
        if (offlineRecord?.blob) {
          const objectUrl = URL.createObjectURL(offlineRecord.blob);
          currentObjectUrlRef.current = objectUrl;
          audio.src = objectUrl;
          setIsPlayingOffline(true);
        } else if (track.streamUrl) {
          audio.src = track.streamUrl;
          setIsPlayingOffline(false);
        } else {
          throw new Error('This local track has no cached audio file available.');
        }

        audio.playbackRate = playbackRate;
        audio.muted = isMuted;
        audio.volume = fadeEnabled ? 0.15 : 1;
        await audio.play();
        setIsPlaying(true);
        recordRecentPlay(track);

        // Smooth fade-in on track start when enabled
        if (fadeEnabled) {
          if (fadeIntervalRef.current) clearInterval(fadeIntervalRef.current);
          let vol = 0.15;
          fadeIntervalRef.current = setInterval(() => {
            vol = Math.min(1, vol + 0.17);
            if (audioRef.current) audioRef.current.volume = vol;
            if (vol >= 1) {
              clearInterval(fadeIntervalRef.current);
              fadeIntervalRef.current = null;
            }
          }, 60);
        }
      } catch (err) {
        setIsPlaying(false);
        if (err?.name !== 'AbortError') {
          showToast(err?.message || 'Unable to play this track.', 'error');
        }
      } finally {
        setIsBuffering(false);
      }
    },
    [revokeActiveObjectUrl, showToast, playbackRate, isMuted, fadeEnabled, recordRecentPlay]
  );

  // --- Public Queue & Transport Controls ---
  const playTrack = useCallback(
    (track, trackList = null) => {
      if (!track) return;
      const nextQueue = Array.isArray(trackList) && trackList.length > 0 ? trackList : [track];
      const foundIndex = nextQueue.findIndex((item) => item.id === track.id);
      const safeIndex = foundIndex >= 0 ? foundIndex : 0;

      setQueue(nextQueue);
      setCurrentIndex(safeIndex);
      recordSeedTrack(nextQueue[safeIndex]);
      loadAndPlayTrack(nextQueue[safeIndex]);
    },
    [loadAndPlayTrack, recordSeedTrack]
  );

  const togglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
    }

    if (audio.paused) {
      try {
        audio.volume = fadeEnabled ? 0.25 : 1;
        await audio.play();
        setIsPlaying(true);
        if (fadeEnabled) {
          let vol = 0.25;
          fadeIntervalRef.current = setInterval(() => {
            vol = Math.min(1, vol + 0.2);
            if (audioRef.current) audioRef.current.volume = vol;
            if (vol >= 1) {
              clearInterval(fadeIntervalRef.current);
              fadeIntervalRef.current = null;
            }
          }, 45);
        }
      } catch {
        // Retry loading cleanly if audio source was cleared by OS memory pressure
        loadAndPlayTrack(currentTrack);
      }
    } else if (fadeEnabled) {
      let vol = audio.volume;
      fadeIntervalRef.current = setInterval(() => {
        vol = Math.max(0, vol - 0.25);
        if (audioRef.current) audioRef.current.volume = vol;
        if (vol <= 0) {
          clearInterval(fadeIntervalRef.current);
          fadeIntervalRef.current = null;
          if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.volume = 1;
          }
          setIsPlaying(false);
        }
      }, 40);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack, loadAndPlayTrack, fadeEnabled]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const setPlaybackRate = useCallback(
    (rate) => {
      const safe = PLAYBACK_RATES.includes(rate) ? rate : 1;
      setPlaybackRateState(safe);
      if (audioRef.current) audioRef.current.playbackRate = safe;
      try {
        localStorage.setItem(STORAGE_KEYS.PLAYBACK_RATE, String(safe));
      } catch {
        // Ignore storage errors
      }
      showToast(`Speed set to ${safe}×`, 'info');
    },
    [showToast]
  );

  const cyclePlaybackRate = useCallback(() => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(next);
  }, [playbackRate, setPlaybackRate]);

  const setFadeEnabled = useCallback((enabled) => {
    const next = Boolean(enabled);
    setFadeEnabledState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.FADE_ENABLED, String(next));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // --- Up Next Queue Management Helpers ---
  const addToQueue = useCallback(
    (track) => {
      if (!track?.id) return;
      if (!currentTrack) {
        playTrack(track, [track]);
        return;
      }
      setQueue((prev) => [...prev, track]);
      showToast(`Added to queue: ${track.title}`, 'success');
    },
    [currentTrack, playTrack, showToast]
  );

  const playNextInQueue = useCallback(
    (track) => {
      if (!track?.id) return;
      if (!currentTrack) {
        playTrack(track, [track]);
        return;
      }
      setQueue((prev) => {
        const next = [...prev];
        next.splice(currentIndex + 1, 0, track);
        return next;
      });
      showToast(`Will play next: ${track.title}`, 'success');
    },
    [currentTrack, currentIndex, playTrack, showToast]
  );

  const removeFromQueue = useCallback(
    (index) => {
      setQueue((prev) => {
        if (index < 0 || index >= prev.length || index === currentIndex) return prev;
        const next = prev.filter((_, i) => i !== index);
        if (index < currentIndex) {
          setCurrentIndex((ci) => Math.max(0, ci - 1));
        }
        return next;
      });
    },
    [currentIndex]
  );

  const moveQueueItem = useCallback(
    (fromIndex, toIndex) => {
      setQueue((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.length ||
          toIndex >= prev.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const next = [...prev];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);

        // Keep currentIndex pointed at the active playing track
        setCurrentIndex((curr) => {
          if (curr === fromIndex) return toIndex;
          if (fromIndex < curr && toIndex >= curr) return curr - 1;
          if (fromIndex > curr && toIndex <= curr) return curr + 1;
          return curr;
        });
        return next;
      });
    },
    []
  );

  const clearUpcomingQueue = useCallback(() => {
    setQueue((prev) => {
      if (currentIndex < 0 || currentIndex >= prev.length) return [];
      return [prev[currentIndex]];
    });
    setCurrentIndex(0);
    showToast('Cleared upcoming queue', 'info');
  }, [currentIndex, showToast]);

  // --- Sleep Timer Controls ---
  const cancelSleepTimer = useCallback(() => {
    setSleepTimerMode(null);
    setSleepTimerRemainingSec(0);
    if (audioRef.current) audioRef.current.volume = 1;
  }, []);

  const setSleepTimer = useCallback(
    (option) => {
      if (!option) {
        cancelSleepTimer();
        showToast('Sleep timer cancelled', 'info');
        return;
      }
      if (option === SLEEP_TIMER_END_OF_TRACK) {
        setSleepTimerMode(SLEEP_TIMER_END_OF_TRACK);
        setSleepTimerRemainingSec(0);
        showToast('Sleep timer: stop after this track', 'success');
        return;
      }
      const mins = Number(option);
      if (Number.isFinite(mins) && mins > 0) {
        setSleepTimerMode(mins);
        setSleepTimerRemainingSec(mins * 60);
        showToast(`Sleep timer set for ${mins} min`, 'success');
      }
    },
    [cancelSleepTimer, showToast]
  );

  // Countdown tick for timed sleep timer (with gentle volume fade in final 10s)
  useEffect(() => {
    if (typeof sleepTimerMode !== 'number' || sleepTimerRemainingSec <= 0) return;

    const interval = setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        const next = prev - 1;
        const audio = audioRef.current;

        if (audio && next <= SLEEP_FADE_SECONDS && next > 0) {
          audio.volume = Math.max(0.05, next / SLEEP_FADE_SECONDS);
        }

        if (next <= 0) {
          if (audio) {
            audio.pause();
            audio.volume = 1;
          }
          setIsPlaying(false);
          setSleepTimerMode(null);
          showToast('Sleep timer ended — playback paused', 'info');
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [sleepTimerMode, sleepTimerRemainingSec, showToast]);

  const seekTo = useCallback((timeInSeconds) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(timeInSeconds)) return;
    const clamped = Math.max(0, Math.min(timeInSeconds, audio.duration || duration || 0));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  const playNext = useCallback(
    (fromEndedEvent = false) => {
      if (queue.length === 0) return;

      // End-of-track sleep timer stops playback cleanly when the song finishes
      if (fromEndedEvent && sleepTimerMode === SLEEP_TIMER_END_OF_TRACK) {
        setIsPlaying(false);
        setSleepTimerMode(null);
        showToast('Sleep timer ended — playback paused', 'info');
        return;
      }

      // Repeat One loops the current track cleanly
      if (fromEndedEvent && repeat === REPEAT_MODES.ONE) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          audio.play().catch(() => {});
          setIsPlaying(true);
        }
        return;
      }

      if (shuffle && queue.length > 1) {
        let randomIdx = currentIndex;
        while (randomIdx === currentIndex) {
          randomIdx = Math.floor(Math.random() * queue.length);
        }
        setCurrentIndex(randomIdx);
        recordSeedTrack(queue[randomIdx]);
        loadAndPlayTrack(queue[randomIdx]);
        return;
      }

      const nextIndex = currentIndex + 1;
      if (nextIndex < queue.length) {
        setCurrentIndex(nextIndex);
        recordSeedTrack(queue[nextIndex]);
        loadAndPlayTrack(queue[nextIndex]);
      } else if (repeat === REPEAT_MODES.ALL || !fromEndedEvent) {
        setCurrentIndex(0);
        recordSeedTrack(queue[0]);
        loadAndPlayTrack(queue[0]);
      } else {
        setIsPlaying(false);
      }
    },
    [queue, currentIndex, shuffle, repeat, sleepTimerMode, loadAndPlayTrack, recordSeedTrack, showToast]
  );

  const playPrev = useCallback(() => {
    if (queue.length === 0) return;
    const audio = audioRef.current;

    // Restart track if more than 3 seconds have played (standard music player UX)
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const prevIndex = currentIndex - 1 >= 0 ? currentIndex - 1 : queue.length - 1;
    setCurrentIndex(prevIndex);
    loadAndPlayTrack(queue[prevIndex]);
  }, [queue, currentIndex, loadAndPlayTrack]);

  const toggleShuffle = useCallback(() => setShuffle((prev) => !prev), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => {
      if (prev === REPEAT_MODES.OFF) return REPEAT_MODES.ALL;
      if (prev === REPEAT_MODES.ALL) return REPEAT_MODES.ONE;
      return REPEAT_MODES.OFF;
    });
  }, []);

  // --- Wire HTML5 <audio> DOM events ---
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleWaiting = () => setIsBuffering(true);
    const handleCanPlay = () => setIsBuffering(false);
    const handleEnded = () => playNext(true);

    const handleError = async () => {
      // Retry Audius stream once with a fresh host if online playback failed
      if (
        currentTrack &&
        !isPlayingOffline &&
        currentTrack.source === TRACK_SOURCES.AUDIUS &&
        !streamRetryAttemptedRef.current
      ) {
        streamRetryAttemptedRef.current = true;
        try {
          const freshUrl = await resolveFreshStreamUrl(currentTrack);
          audio.src = freshUrl;
          await audio.play();
          return;
        } catch {
          // Fall through to user-facing error toast
        }
      }
      setIsPlaying(false);
      setIsBuffering(false);
      if (currentTrack) {
        showToast('Stream unavailable. Try downloading or checking your connection.', 'error');
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('waiting', handleWaiting);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('waiting', handleWaiting);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
  }, [currentTrack, isPlayingOffline, playNext, showToast]);

  // --- Wire iOS Lock Screen & Bluetooth Controls (MediaSession API) ---
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }

    try {
      const artwork = currentTrack.artworkUrl
        ? [
            { src: currentTrack.artworkUrl, sizes: '480x480', type: 'image/jpeg' },
            { src: currentTrack.artworkUrl, sizes: '150x150', type: 'image/jpeg' },
          ]
        : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }];

      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title || 'Untitled Track',
        artist: currentTrack.artist || 'Unknown Artist',
        album: 'UnpaidMehfil',
        artwork,
      });

      navigator.mediaSession.setActionHandler('play', () => togglePlay());
      navigator.mediaSession.setActionHandler('pause', () => togglePlay());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          seekTo(details.seekTime);
        }
      });
    } catch {
      // Ignore MediaSession errors on older browsers
    }
  }, [currentTrack, togglePlay, playNext, playPrev, seekTo]);

  // Keep lock-screen scrub bar position synced while playing
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function' ||
      !currentTrack ||
      !duration
    ) {
      return;
    }
    try {
      navigator.mediaSession.setPositionState({
        duration: Math.max(duration, 0),
        playbackRate: 1,
        position: Math.min(Math.max(currentTime, 0), duration),
      });
    } catch {
      // Ignore invalid position state errors during track switches
    }
  }, [currentTrack, currentTime, duration]);

  // --- Library Action Helpers ---
  const toggleFavorite = useCallback(
    async (track) => {
      if (!track) return;
      try {
        const added = await dbToggleFavorite(track);
        await refreshLibrary();
        if (added) {
          recordSeedTrack(track);
        }
        showToast(added ? 'Added to Favorites' : 'Removed from Favorites', 'success');
      } catch (err) {
        showToast(err?.message || 'Could not update Favorites.', 'error');
      }
    },
    [refreshLibrary, recordSeedTrack, showToast]
  );

  const createPlaylist = useCallback(
    async (name) => {
      const created = await dbCreatePlaylist(name);
      await refreshLibrary();
      showToast(`Created "${created.name}"`, 'success');
      return created;
    },
    [refreshLibrary, showToast]
  );

  const renamePlaylist = useCallback(
    async (id, name) => {
      const updated = await dbRenamePlaylist(id, name);
      await refreshLibrary();
      showToast(`Renamed to "${updated.name}"`, 'success');
      return updated;
    },
    [refreshLibrary, showToast]
  );

  const deletePlaylist = useCallback(
    async (id) => {
      await dbDeletePlaylist(id);
      await refreshLibrary();
      showToast('Playlist deleted', 'info');
    },
    [refreshLibrary, showToast]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId, track) => {
      await dbAddTrackToPlaylist(playlistId, track);
      await refreshLibrary();
      const target = playlists.find((p) => p.id === playlistId);
      showToast(`Added to ${target?.name || 'playlist'}`, 'success');
    },
    [playlists, refreshLibrary, showToast]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId, trackId) => {
      await dbRemoveTrackFromPlaylist(playlistId, trackId);
      await refreshLibrary();
      showToast('Removed from playlist', 'info');
    },
    [refreshLibrary, showToast]
  );

  // --- On-Demand Download / Offline Cache Helpers ---
  const downloadTrack = useCallback(
    async (track) => {
      if (!track || downloadingIds[track.id]) return;
      if (track.source === TRACK_SOURCES.LOCAL) {
        showToast('Local files are already stored offline.', 'info');
        return;
      }

      setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
      try {
        await saveTrackMeta(track);
        const { blob, mimeType } = await fetchTrackAudioBlob(track);
        await saveAudioBlob(track.id, blob, mimeType, track);
        await refreshLibrary();
        showToast(`Saved offline: ${track.title}`, 'success');
      } catch (err) {
        showToast(err?.message || 'Offline download failed.', 'error');
      } finally {
        setDownloadingIds((prev) => {
          const next = { ...prev };
          delete next[track.id];
          return next;
        });
      }
    },
    [downloadingIds, refreshLibrary, showToast]
  );

  const removeDownload = useCallback(
    async (trackId) => {
      try {
        await dbDeleteAudioBlob(trackId);
        await refreshLibrary();
        if (currentTrack?.id === trackId) {
          setIsPlayingOffline(false);
        }
        showToast('Offline download removed (link kept)', 'info');
      } catch (err) {
        showToast(err?.message || 'Could not remove download.', 'error');
      }
    },
    [currentTrack, refreshLibrary, showToast]
  );

  const clearAllDownloads = useCallback(async () => {
    try {
      await dbClearAllAudioBlobs();
      await refreshLibrary();
      setIsPlayingOffline(false);
      showToast('All offline downloads cleared. Playlists kept intact.', 'success');
    } catch (err) {
      showToast(err?.message || 'Failed to clear downloads.', 'error');
    }
  }, [refreshLibrary, showToast]);

  // --- Import Local MP3/M4A Audio Files ---
  const importLocalAudioFiles = useCallback(
    async (fileList, targetPlaylistId = FAVORITES_PLAYLIST_ID) => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return 0;

      let importedCount = 0;
      for (const file of files) {
        try {
          const id = generateId(LOCAL_TRACK_ID_PREFIX);
          const trackDuration = await extractAudioDuration(file);
          const trackMeta = {
            id,
            source: TRACK_SOURCES.LOCAL,
            title: stripFileExtension(file.name),
            artist: 'Local Audio',
            artworkUrl: '',
            streamUrl: '',
            duration: trackDuration,
            isDownloaded: true,
            fileSizeBytes: file.size,
            addedAt: Date.now(),
          };

          await dbAddTrackToPlaylist(targetPlaylistId, trackMeta);
          await saveAudioBlob(id, file, file.type || 'audio/mpeg', trackMeta);
          importedCount += 1;
        } catch (err) {
          console.error('Failed to import file:', file.name, err);
        }
      }

      await refreshLibrary();
      if (importedCount > 0) {
        showToast(
          `Imported ${importedCount} local track${importedCount > 1 ? 's' : ''} offline`,
          'success'
        );
      } else {
        showToast('No supported MP3/M4A files could be imported.', 'error');
      }
      return importedCount;
    },
    [refreshLibrary, showToast]
  );

  const importLibraryBackup = useCallback(
    async (jsonData) => {
      const summary = await dbImportLibraryJSON(jsonData);
      await refreshLibrary();
      showToast(
        `Imported ${summary.playlistsImported} playlists & ${summary.tracksImported} track links`,
        'success'
      );
      return summary;
    },
    [refreshLibrary, showToast]
  );

  // --- Bulk Download All Tracks Inside a Playlist (sequential, cancellable) ---
  const cancelBulkDownload = useCallback(() => {
    bulkCancelRef.current = true;
  }, []);

  const downloadPlaylistTracks = useCallback(
    async (tracks, playlistName = 'playlist') => {
      if (bulkDownloadProgress.active) return;
      const targets = (tracks || []).filter(
        (t) => t && t.source !== TRACK_SOURCES.LOCAL && !tracksMap[t.id]?.isDownloaded && t.streamUrl
      );
      if (targets.length === 0) {
        showToast('All tracks in this playlist are already saved offline!', 'info');
        return;
      }

      bulkCancelRef.current = false;
      setBulkDownloadProgress({ active: true, done: 0, total: targets.length, label: playlistName });

      let succeeded = 0;
      for (let i = 0; i < targets.length; i++) {
        if (bulkCancelRef.current) break;
        const track = targets[i];
        setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
        try {
          await saveTrackMeta(track);
          const { blob, mimeType } = await fetchTrackAudioBlob(track);
          await saveAudioBlob(track.id, blob, mimeType, track);
          succeeded += 1;
        } catch {
          // Continue saving remaining tracks even if one track hits a CORS/network error
        } finally {
          setDownloadingIds((prev) => {
            const next = { ...prev };
            delete next[track.id];
            return next;
          });
          setBulkDownloadProgress({
            active: true,
            done: i + 1,
            total: targets.length,
            label: playlistName,
          });
        }
      }

      await refreshLibrary();
      setBulkDownloadProgress({ active: false, done: 0, total: 0, label: '' });

      if (bulkCancelRef.current) {
        showToast(`Download stopped (${succeeded} saved)`, 'info');
      } else {
        showToast(`Saved ${succeeded} of ${targets.length} tracks offline`, 'success');
      }
    },
    [bulkDownloadProgress.active, tracksMap, refreshLibrary, showToast]
  );

  // --- Import Zero-Server Shared Playlist Code (`MEHFIL1:...`) ---
  const importSharedPlaylistCode = useCallback(
    async (rawCode) => {
      const { name, tracks } = decodePlaylistSharePayload(rawCode);
      const created = await dbCreatePlaylist(name);
      for (const track of tracks) {
        await dbAddTrackToPlaylist(created.id, track);
      }
      await refreshLibrary();
      showToast(`Imported "${name}" (${tracks.length} tracks)`, 'success');
      return created;
    },
    [refreshLibrary, showToast]
  );

  /** Helper returning true when a track is currently stored offline in IndexedDB. */
  const isTrackDownloaded = useCallback(
    (trackId) => Boolean(tracksMap[trackId]?.isDownloaded),
    [tracksMap]
  );

  const value = useMemo(
    () => ({
      // Playback
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      shuffle,
      repeat,
      isPlayingOffline,
      isNowPlayingOpen,
      isMuted,
      playbackRate,
      fadeEnabled,
      sleepTimerMode,
      sleepTimerRemainingSec,
      setIsNowPlayingOpen,
      playTrack,
      togglePlay,
      playNext,
      playPrev,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      toggleMute,
      setPlaybackRate,
      cyclePlaybackRate,
      setFadeEnabled,
      // Queue Management
      addToQueue,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearUpcomingQueue,
      // Sleep Timer
      setSleepTimer,
      cancelSleepTimer,
      // Library & Offline Cache
      playlists,
      tracksMap,
      favoriteIds,
      downloadedCount,
      downloadingIds,
      bulkDownloadProgress,
      lastSeedTrack,
      recentTracks,
      clearRecentHistory,
      isTrackDownloaded,
      refreshLibrary,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      downloadTrack,
      removeDownload,
      clearAllDownloads,
      downloadPlaylistTracks,
      cancelBulkDownload,
      importLocalAudioFiles,
      importLibraryBackup,
      importSharedPlaylistCode,
      // Add-to-playlist modal state
      playlistModalTrack,
      openAddToPlaylist: setPlaylistModalTrack,
      closeAddToPlaylist: () => setPlaylistModalTrack(null),
      // Toast
      toast,
      showToast,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      shuffle,
      repeat,
      isPlayingOffline,
      isNowPlayingOpen,
      isMuted,
      playbackRate,
      fadeEnabled,
      sleepTimerMode,
      sleepTimerRemainingSec,
      playTrack,
      togglePlay,
      playNext,
      playPrev,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      toggleMute,
      setPlaybackRate,
      cyclePlaybackRate,
      setFadeEnabled,
      addToQueue,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      clearUpcomingQueue,
      setSleepTimer,
      cancelSleepTimer,
      playlists,
      tracksMap,
      favoriteIds,
      downloadedCount,
      downloadingIds,
      bulkDownloadProgress,
      lastSeedTrack,
      recentTracks,
      clearRecentHistory,
      isTrackDownloaded,
      refreshLibrary,
      toggleFavorite,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      downloadTrack,
      removeDownload,
      clearAllDownloads,
      downloadPlaylistTracks,
      cancelBulkDownload,
      importLocalAudioFiles,
      importLibraryBackup,
      importSharedPlaylistCode,
      playlistModalTrack,
      toast,
      showToast,
    ]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

/**
 * Hook for accessing global playback controls, offline cache actions, and library state.
 * @returns {object} Player context value.
 */
export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used inside a <PlayerProvider>.');
  }
  return ctx;
}
