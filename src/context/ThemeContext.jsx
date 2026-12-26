/**
 * ThemeContext — Manages Light, Dark, and Custom themes across UnpaidMehfil.
 *
 * How it works:
 * - Persists `themeMode` ('dark' | 'light' | 'custom') and `customTheme` palette
 *   in localStorage so the user's choice survives reloads and offline launches.
 * - Sets `data-theme` on `<html>` for Dark/Light defaults.
 * - In Custom mode, computes accessible text, border, and glass alpha tokens
 *   from the chosen background luminance so any user palette remains legible.
 * - Updates `<meta name="theme-color">` so mobile/iOS status bars match.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CUSTOM_THEME,
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  STORAGE_KEYS,
  THEME_MODES,
} from '../constants/appConstants.js';
import {
  getContrastTextColor,
  hexToRgba,
  isLightColor,
  isValidHex,
  safeJsonParse,
} from '../utils/helpers.js';

const ThemeContext = createContext(null);

// List of CSS variables written dynamically in Custom mode (cleared on Dark/Light)
const CUSTOM_CSS_VAR_KEYS = [
  '--bg-primary',
  '--bg-surface',
  '--bg-surface-strong',
  '--bg-surface-hover',
  '--bg-nav',
  '--border-subtle',
  '--border-strong',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--accent-soft',
  '--accent-text',
  '--glow-secondary',
  '--glow-secondary-soft',
  '--glow-accent-soft',
  '--shadow-color',
];

/**
 * Loads the saved theme mode safely from localStorage.
 * @returns {string} One of THEME_MODES values.
 */
function readInitialThemeMode() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME_MODE);
    if (saved && Object.values(THEME_MODES).includes(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return THEME_MODES.DARK;
}

/**
 * Loads and validates the saved custom theme palette from localStorage.
 * @returns {{ background: string, surface: string, accent: string, glow: string }}
 */
function readInitialCustomTheme() {
  try {
    const parsed = safeJsonParse(localStorage.getItem(STORAGE_KEYS.CUSTOM_THEME), null);
    if (parsed && typeof parsed === 'object') {
      return {
        background: isValidHex(parsed.background)
          ? parsed.background
          : DEFAULT_CUSTOM_THEME.background,
        surface: isValidHex(parsed.surface) ? parsed.surface : DEFAULT_CUSTOM_THEME.surface,
        accent: isValidHex(parsed.accent) ? parsed.accent : DEFAULT_CUSTOM_THEME.accent,
        glow: isValidHex(parsed.glow) ? parsed.glow : DEFAULT_CUSTOM_THEME.glow,
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_CUSTOM_THEME };
}

export function ThemeProvider({ children }) {
  // --- State ---
  const [themeMode, setThemeModeState] = useState(readInitialThemeMode);
  const [customTheme, setCustomThemeState] = useState(readInitialCustomTheme);

  // --- Derived Active Palette ---
  const activePalette = useMemo(() => {
    if (themeMode === THEME_MODES.LIGHT) return DEFAULT_LIGHT_THEME;
    if (themeMode === THEME_MODES.CUSTOM) return customTheme;
    return DEFAULT_DARK_THEME;
  }, [themeMode, customTheme]);

  // --- Effects: sync DOM tokens, color-scheme, theme-color meta & localStorage ---
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', themeMode);

    if (themeMode === THEME_MODES.CUSTOM) {
      const lightBg = isLightColor(customTheme.background);
      const textPrimary = lightBg ? '#14131c' : '#f8f7fb';
      const textSecondary = lightBg ? '#4b485b' : '#b8b5c9';
      const textMuted = lightBg ? '#706c82' : '#837f97';
      const borderSubtle = lightBg ? 'rgba(20, 19, 28, 0.12)' : 'rgba(255, 255, 255, 0.12)';
      const borderStrong = lightBg ? 'rgba(20, 19, 28, 0.22)' : 'rgba(255, 255, 255, 0.22)';
      const hoverTint = lightBg ? 'rgba(20, 19, 28, 0.06)' : 'rgba(255, 255, 255, 0.08)';
      const shadowColor = lightBg ? 'rgba(20, 19, 28, 0.14)' : 'rgba(0, 0, 0, 0.45)';

      root.style.setProperty('--bg-primary', customTheme.background);
      root.style.setProperty('--bg-surface', hexToRgba(customTheme.surface, lightBg ? 0.78 : 0.72));
      root.style.setProperty(
        '--bg-surface-strong',
        hexToRgba(customTheme.surface, lightBg ? 0.94 : 0.9)
      );
      root.style.setProperty('--bg-surface-hover', hoverTint);
      root.style.setProperty('--bg-nav', hexToRgba(customTheme.background, 0.86));
      root.style.setProperty('--border-subtle', borderSubtle);
      root.style.setProperty('--border-strong', borderStrong);
      root.style.setProperty('--text-primary', textPrimary);
      root.style.setProperty('--text-secondary', textSecondary);
      root.style.setProperty('--text-muted', textMuted);
      root.style.setProperty('--accent', customTheme.accent);
      root.style.setProperty('--accent-soft', hexToRgba(customTheme.accent, lightBg ? 0.16 : 0.2));
      root.style.setProperty('--accent-text', getContrastTextColor(customTheme.accent));
      root.style.setProperty('--glow-secondary', customTheme.glow);
      root.style.setProperty(
        '--glow-secondary-soft',
        hexToRgba(customTheme.glow, lightBg ? 0.14 : 0.24)
      );
      root.style.setProperty(
        '--glow-accent-soft',
        hexToRgba(customTheme.accent, lightBg ? 0.14 : 0.18)
      );
      root.style.setProperty('--shadow-color', shadowColor);
      root.style.colorScheme = lightBg ? 'light' : 'dark';
    } else {
      // Clear custom inline overrides so CSS [data-theme] definitions take full control
      for (const key of CUSTOM_CSS_VAR_KEYS) {
        root.style.removeProperty(key);
      }
      root.style.colorScheme = themeMode === THEME_MODES.LIGHT ? 'light' : 'dark';
    }

    // Keep browser chrome / iOS status bar color aligned with the active background
    const metaTheme = document.getElementById('theme-color-meta');
    if (metaTheme) {
      metaTheme.setAttribute('content', activePalette.background);
    }

    try {
      localStorage.setItem(STORAGE_KEYS.THEME_MODE, themeMode);
      localStorage.setItem(STORAGE_KEYS.CUSTOM_THEME, JSON.stringify(customTheme));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [themeMode, customTheme, activePalette]);

  // --- Handlers ---

  /** Switches active theme mode ('dark', 'light', or 'custom'). */
  const setThemeMode = useCallback((mode) => {
    if (Object.values(THEME_MODES).includes(mode)) {
      setThemeModeState(mode);
    }
  }, []);

  /** Cycles quickly Dark -> Light -> Custom -> Dark (used by header quick-toggle). */
  const cycleThemeMode = useCallback(() => {
    setThemeModeState((prev) => {
      if (prev === THEME_MODES.DARK) return THEME_MODES.LIGHT;
      if (prev === THEME_MODES.LIGHT) return THEME_MODES.CUSTOM;
      return THEME_MODES.DARK;
    });
  }, []);

  /** Updates one color slot of the custom theme and activates Custom mode. */
  const updateCustomColor = useCallback((key, value) => {
    if (!['background', 'surface', 'accent', 'glow'].includes(key) || !isValidHex(value)) {
      return;
    }
    setCustomThemeState((prev) => ({ ...prev, [key]: value }));
    setThemeModeState(THEME_MODES.CUSTOM);
  }, []);

  /** Applies a full custom palette preset and activates Custom mode. */
  const applyCustomPreset = useCallback((palette) => {
    if (!palette) return;
    setCustomThemeState({
      background: isValidHex(palette.background)
        ? palette.background
        : DEFAULT_CUSTOM_THEME.background,
      surface: isValidHex(palette.surface) ? palette.surface : DEFAULT_CUSTOM_THEME.surface,
      accent: isValidHex(palette.accent) ? palette.accent : DEFAULT_CUSTOM_THEME.accent,
      glow: isValidHex(palette.glow) ? palette.glow : DEFAULT_CUSTOM_THEME.glow,
    });
    setThemeModeState(THEME_MODES.CUSTOM);
  }, []);

  /** Resets the custom palette back to defaults. */
  const resetCustomTheme = useCallback(() => {
    setCustomThemeState({ ...DEFAULT_CUSTOM_THEME });
  }, []);

  const value = useMemo(
    () => ({
      themeMode,
      customTheme,
      activePalette,
      isLightActive: isLightColor(activePalette.background),
      setThemeMode,
      cycleThemeMode,
      updateCustomColor,
      applyCustomPreset,
      resetCustomTheme,
    }),
    [
      themeMode,
      customTheme,
      activePalette,
      setThemeMode,
      cycleThemeMode,
      updateCustomColor,
      applyCustomPreset,
      resetCustomTheme,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Hook for reading and modifying the active UnpaidMehfil theme.
 * @returns {object} Theme state and setter helpers.
 */
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside a <ThemeProvider>.');
  }
  return ctx;
}
