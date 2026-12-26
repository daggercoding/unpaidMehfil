/**
 * SettingsPage — Controls:
 * 1. Appearance: Dark / Light / Custom Theme editor (with color pickers, live preview,
 *    curated starter presets, and automatic readable contrast calculation).
 * 2. Storage: Live `navigator.storage.estimate()` indicator + Clear All Offline Downloads
 *    (preserves playlists & metadata links).
 * 3. Backup: Export / Import Library JSON (playlists & links only, no blobs).
 * 4. iOS Install Helper Banner: Shown only when not running in standalone PWA mode.
 */
import {
  Download,
  HardDrive,
  Keyboard,
  Moon,
  Palette,
  RotateCcw,
  Share,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_NAME,
  BACKUP_FILE_PREFIX,
  CUSTOM_THEME_PRESETS,
  PLAYBACK_RATES,
  THEME_MODES,
} from '../constants/appConstants.js';
import { usePlayer } from '../context/PlayerContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { exportLibraryJSON } from '../services/db.js';
import {
  downloadJsonFile,
  formatBytes,
  isIosDevice,
  isStandalonePwa,
  safeJsonParse,
} from '../utils/helpers.js';

const THEME_OPTIONS = [
  { id: THEME_MODES.DARK, label: 'Dark', icon: Moon },
  { id: THEME_MODES.LIGHT, label: 'Light', icon: Sun },
  { id: THEME_MODES.CUSTOM, label: 'Custom', icon: Palette },
];

const CUSTOM_COLOR_FIELDS = [
  { key: 'background', label: 'Background', hint: 'Main canvas color' },
  { key: 'surface', label: 'Card Surface', hint: 'Glass panel base tint' },
  { key: 'accent', label: 'Accent', hint: 'Buttons, active tab & seek bar' },
  { key: 'glow', label: 'Ambient Glow', hint: 'Subtle Mehfil backdrop glow' },
];

export default function SettingsPage() {
  const {
    downloadedCount,
    playbackRate,
    setPlaybackRate,
    fadeEnabled,
    setFadeEnabled,
    recentTracks,
    clearRecentHistory,
    clearAllDownloads,
    importLibraryBackup,
    showToast,
  } = usePlayer();

  const {
    themeMode,
    customTheme,
    setThemeMode,
    updateCustomColor,
    applyCustomPreset,
    resetCustomTheme,
  } = useTheme();

  // --- Refs & Local State ---
  const backupInputRef = useRef(null);
  const [storageInfo, setStorageInfo] = useState({ usage: 0, quota: 0, supported: true });
  const [showInstallBanner, setShowInstallBanner] = useState(false);

  // --- Estimate Browser Storage ---
  const refreshStorageEstimate = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
      setStorageInfo({ usage: 0, quota: 0, supported: false });
      return;
    }
    try {
      const estimate = await navigator.storage.estimate();
      setStorageInfo({
        usage: estimate.usage || 0,
        quota: estimate.quota || 0,
        supported: true,
      });
    } catch {
      setStorageInfo({ usage: 0, quota: 0, supported: false });
    }
  }, []);

  useEffect(() => {
    refreshStorageEstimate();
    // Show iOS Home Screen install helper whenever not already running standalone
    setShowInstallBanner(!isStandalonePwa());
  }, [refreshStorageEstimate, downloadedCount]);

  // --- Handlers ---
  const handleClearDownloads = async () => {
    if (downloadedCount === 0) {
      showToast('No offline downloads to clear.', 'info');
      return;
    }
    const confirmed = window.confirm(
      'Clear all downloaded offline audio files? Your playlists, Favorites, and track links will be kept safe.'
    );
    if (!confirmed) return;
    await clearAllDownloads();
    refreshStorageEstimate();
  };

  const handleExportBackup = async () => {
    try {
      const data = await exportLibraryJSON();
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadJsonFile(data, `${BACKUP_FILE_PREFIX}-${dateStamp}.json`);
      showToast('Backup JSON downloaded!', 'success');
    } catch (err) {
      showToast(err?.message || 'Could not export backup.', 'error');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = safeJsonParse(text, null);
      if (!parsed) {
        throw new Error('The selected file is not valid JSON.');
      }
      await importLibraryBackup(parsed);
    } catch (err) {
      showToast(err?.message || 'Could not import backup JSON.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const usagePercent =
    storageInfo.quota > 0
      ? Math.min(100, Math.max(0, (storageInfo.usage / storageInfo.quota) * 100))
      : 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-safe pb-player-safe">
      <header className="pt-2 pb-5">
        <h1
          className="text-2xl font-extrabold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Settings
        </h1>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          Theme, offline storage & backup controls
        </p>
      </header>

      <div className="space-y-4">
        {/* iOS Install Helper Banner (hidden when already installed as standalone PWA) */}
        {showInstallBanner && (
          <section
            className="glass-panel rounded-3xl p-4"
            style={{ borderColor: 'var(--accent)' }}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Install {APP_NAME} on your device
                </h2>
                <p
                  className="mt-1 flex flex-wrap items-center gap-1 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {isIosDevice() ? (
                    <>
                      Tap <Share className="inline h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />{' '}
                      <strong>Share → Add to Home Screen</strong> on iPhone for full-screen offline use.
                    </>
                  ) : (
                    <>
                      Tap <strong>Share → Add to Home Screen</strong> on iPhone (or your browser’s
                      Install icon) for full-screen offline use.
                    </>
                  )}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* 1. Appearance / Theme Section (Dark | Light | Custom) */}
        <section className="glass-panel-strong rounded-3xl p-5">
          <div className="mb-3.5 flex items-center gap-2">
            <Palette className="h-5 w-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Appearance
            </h2>
          </div>

          {/* Segmented Mode Selector */}
          <div
            className="grid grid-cols-3 gap-1.5 rounded-2xl p-1"
            style={{ background: 'var(--bg-surface-hover)' }}
            role="radiogroup"
            aria-label="Theme mode"
          >
            {THEME_OPTIONS.map(({ id, label, icon: Icon }) => {
              const active = themeMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setThemeMode(id)}
                  className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-all active:scale-95"
                  style={{
                    background: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* Custom Theme Editor */}
          {themeMode === THEME_MODES.CUSTOM && (
            <div
              className="mt-4 space-y-4 border-t pt-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {/* Quick Curated Presets */}
              <div>
                <p
                  className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Quick Swatches
                </p>
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyCustomPreset(preset.palette)}
                      className="glass-panel inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-transform active:scale-95"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-white/25"
                        style={{
                          background: `linear-gradient(135deg, ${preset.palette.accent}, ${preset.palette.glow})`,
                        }}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4 Individual Color Pickers */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {CUSTOM_COLOR_FIELDS.map(({ key, label, hint }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--bg-surface-hover)',
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {label}
                      </p>
                      <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {hint}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className="font-mono text-[11px] uppercase"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {customTheme[key]}
                      </span>
                      <input
                        type="color"
                        value={customTheme[key]}
                        onChange={(e) => updateCustomColor(key, e.target.value)}
                        aria-label={`Pick ${label} color`}
                        className="h-8 w-8 cursor-pointer overflow-hidden rounded-lg border-0 bg-transparent p-0"
                      />
                    </div>
                  </label>
                ))}
              </div>

              {/* Live Preview + Reset */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Text & glass contrast auto-adjusts based on background brightness.
                </p>
                <button
                  type="button"
                  onClick={resetCustomTheme}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    background: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Custom
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 2. Audio & Playback Preferences */}
        <section className="glass-panel-strong rounded-3xl p-5">
          <div className="mb-3.5 flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Audio & Playback
            </h2>
          </div>

          <div className="space-y-4">
            {/* Playback Speed */}
            <div>
              <p className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Playback Speed
              </p>
              <div className="grid grid-cols-4 gap-2">
                {PLAYBACK_RATES.map((rate) => {
                  const active = playbackRate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className="rounded-xl py-2 text-xs font-semibold tabular-nums transition-all active:scale-95"
                      style={{
                        background: active ? 'var(--accent)' : 'var(--bg-surface-hover)',
                        color: active ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      {rate}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Smooth Volume Fade Toggle */}
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-3" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface-hover)' }}>
              <div>
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Smooth Fade on Play / Pause
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Gently ramps volume in and out for a softer Mehfil transition.
                </p>
              </div>
              <input
                type="checkbox"
                checked={fadeEnabled}
                onChange={(e) => setFadeEnabled(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </label>

            {/* Clear Recently Played */}
            <button
              type="button"
              onClick={clearRecentHistory}
              disabled={recentTracks.length === 0}
              className="glass-panel w-full rounded-2xl py-2 text-xs font-semibold transition-opacity disabled:opacity-40"
              style={{ color: 'var(--text-secondary)' }}
            >
              Clear Recently Played History ({recentTracks.length})
            </button>
          </div>
        </section>

        {/* 3. Offline Storage Indicator */}
        <section className="glass-panel-strong rounded-3xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5" style={{ color: 'var(--accent)' }} />
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Offline Storage
              </h2>
            </div>
            <span className="text-xs font-semibold text-emerald-500">
              {downloadedCount} track{downloadedCount === 1 ? '' : 's'} cached
            </span>
          </div>

          {storageInfo.supported ? (
            <>
              <div
                className="h-2.5 w-full overflow-hidden rounded-full"
                style={{ background: 'var(--bg-surface-hover)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(usagePercent, storageInfo.usage > 0 ? 2 : 0)}%`,
                    background: 'var(--accent)',
                  }}
                />
              </div>
              <div
                className="mt-2 flex justify-between text-xs tabular-nums"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>Used: {formatBytes(storageInfo.usage)}</span>
                <span>Quota: {formatBytes(storageInfo.quota)}</span>
              </div>
            </>
          ) : (
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Storage estimate API is not available in this browser.
            </p>
          )}

          <button
            type="button"
            onClick={handleClearDownloads}
            disabled={downloadedCount === 0}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-400 transition-colors hover:bg-rose-500/20 disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            Clear All Offline Downloads
          </button>
          <p className="mt-2 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Removes cached audio files only — your playlists & track links stay safe.
          </p>
        </section>

        {/* 3. Backup & Restore (JSON) */}
        <section className="glass-panel-strong rounded-3xl p-5">
          <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
            Backup Playlists (JSON)
          </h2>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Exports lightweight playlist links and track metadata only (no audio blobs).
          </p>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-transform active:scale-95"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)' }}
            >
              <Download className="h-4 w-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="glass-panel flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-transform active:scale-95"
              style={{ color: 'var(--text-primary)' }}
            >
              <Upload className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              Import JSON
            </button>
          </div>
        </section>

        {/* 4. Desktop Keyboard Shortcuts */}
        <section className="glass-panel-strong rounded-3xl p-5">
          <div className="mb-3 flex items-center gap-2">
            <Keyboard className="h-5 w-5" style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Keyboard Shortcuts (Desktop)
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            {[
              ['Space', 'Play / Pause'],
              ['← / →', 'Seek ±5s'],
              ['N / P', 'Next / Prev'],
              ['M', 'Mute / Unmute'],
              ['L', 'Toggle Favorite'],
            ].map(([key, action]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 rounded-xl px-3 py-2"
                style={{ background: 'var(--bg-surface-hover)' }}
              >
                <kbd
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                  style={{ background: 'var(--bg-primary)', color: 'var(--accent)' }}
                >
                  {key}
                </kbd>
                <span style={{ color: 'var(--text-secondary)' }}>{action}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
