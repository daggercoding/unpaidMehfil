/**
 * App — Root layout shell for UnpaidMehfil.
 * Connects tab navigation (Discover / Library / Settings), persistent MiniPlayer,
 * BottomNav, full-screen NowPlayingModal, AddToPlaylistModal, and Toast messages.
 */
import { useEffect, useState } from 'react';
import AddToPlaylistModal from './components/AddToPlaylistModal.jsx';
import BottomNav from './components/BottomNav.jsx';
import MiniPlayer from './components/MiniPlayer.jsx';
import NowPlayingModal from './components/NowPlayingModal.jsx';
import { NAV_TABS } from './constants/appConstants.js';
import { usePlayer } from './context/PlayerContext.jsx';
import DiscoverPage from './pages/DiscoverPage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

function ToastBanner() {
  const { toast } = usePlayer();
  if (!toast) return null;

  const badgeColor =
    toast.type === 'error'
      ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
      : toast.type === 'success'
        ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
        : 'border-white/15 bg-neutral-900/90 text-white';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`animate-toast-in fixed left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-full border px-4 py-2 text-center text-xs font-semibold shadow-2xl backdrop-blur-md ${badgeColor}`}
      style={{ top: 'max(env(safe-area-inset-top), 1rem)' }}
    >
      {toast.message}
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState(NAV_TABS.DISCOVER);
  const {
    currentTrack,
    currentTime,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    toggleMute,
    toggleFavorite,
  } = usePlayer();

  // Global desktop keyboard shortcuts (ignored while typing in form controls)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }
      if (!currentTrack) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        seekTo(currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        seekTo(currentTime - 5);
      } else if (e.key === 'n' || e.key === 'N') {
        playNext(false);
      } else if (e.key === 'p' || e.key === 'P') {
        playPrev();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === 'l' || e.key === 'L') {
        toggleFavorite(currentTrack);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentTrack, currentTime, togglePlay, playNext, playPrev, seekTo, toggleMute, toggleFavorite]);

  return (
    <div className="relative min-h-screen w-full">
      {/* Ambient Mehfil radial glow background driven by active theme CSS tokens */}
      <div className="mehfil-backdrop" aria-hidden="true" />

      {/* Active Page */}
      <main>
        {activeTab === NAV_TABS.DISCOVER && <DiscoverPage />}
        {activeTab === NAV_TABS.LIBRARY && <LibraryPage />}
        {activeTab === NAV_TABS.SETTINGS && <SettingsPage />}
      </main>

      {/* Persistent Global Playback UI */}
      <MiniPlayer />
      <BottomNav activeTab={activeTab} onChangeTab={setActiveTab} />

      {/* Full-Screen Player & Playlist Modal */}
      <NowPlayingModal />
      <AddToPlaylistModal />

      {/* Lightweight Toast Feedback */}
      <ToastBanner />
    </div>
  );
}
