export const THEME_LIGHT = 'skyledger';
export const THEME_DARK = 'skyledger-dark';
export const THEME_STORAGE_KEY = 'kasledger_theme';

/**
 * Normalizes any theme candidate into one of the two supported DaisyUI theme IDs.
 * @param {unknown} value
 * @returns {'skyledger' | 'skyledger-dark'}
 */
export function normalizeTheme(value) {
  return value === THEME_DARK ? THEME_DARK : THEME_LIGHT;
}

/**
 * Resolves initial theme from persisted preference or OS preference fallback.
 * @param {unknown} storedValue
 * @param {boolean} prefersDark
 * @returns {'skyledger' | 'skyledger-dark'}
 */
export function resolveInitialTheme(storedValue, prefersDark = false) {
  if (storedValue === THEME_LIGHT || storedValue === THEME_DARK) {
    return storedValue;
  }
  return prefersDark ? THEME_DARK : THEME_LIGHT;
}

/**
 * Toggles between light and dark DaisyUI theme IDs.
 * @param {unknown} current
 * @returns {'skyledger' | 'skyledger-dark'}
 */
export function toggleThemeValue(current) {
  return current === THEME_DARK ? THEME_LIGHT : THEME_DARK;
}
