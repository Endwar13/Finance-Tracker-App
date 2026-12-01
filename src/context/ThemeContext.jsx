import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  THEME_DARK,
  THEME_LIGHT,
  THEME_STORAGE_KEY,
  normalizeTheme,
  resolveInitialTheme,
  toggleThemeValue,
} from '../utils/themeLogic.js';

const ThemeContext = createContext(null);

function getBootTheme() {
  if (typeof document !== 'undefined') {
    const domTheme = document.documentElement.getAttribute('data-theme');
    if (domTheme === THEME_LIGHT || domTheme === THEME_DARK) {
      return domTheme;
    }
  }
  try {
    const stored = typeof window !== 'undefined' ? window.localStorage.getItem(THEME_STORAGE_KEY) : null;
    const prefersDark =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
        : false;
    return resolveInitialTheme(stored, prefersDark);
  } catch {
    return THEME_LIGHT;
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getBootTheme);

  const applyTheme = useCallback((nextTheme) => {
    const normalized = normalizeTheme(nextTheme);
    setThemeState(normalized);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', normalized);
      document.documentElement.style.colorScheme = normalized === THEME_DARK ? 'dark' : 'light';
    }
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
      }
    } catch {
      // ignore storage errors in restricted contexts
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.style.colorScheme = theme === THEME_DARK ? 'dark' : 'light';
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    applyTheme(toggleThemeValue(theme));
  }, [theme, applyTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === THEME_DARK,
        setTheme: applyTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
