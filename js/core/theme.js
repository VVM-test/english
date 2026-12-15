/**
 * Theme (Light/Dark) and Question Font Scale manager.
 */

const THEME_KEY = 'vvmg_portal_theme';
const FONT_SCALE_KEY = 'vvmg_portal_font_scale';

export function getSavedTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // Ignore storage errors
  }
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.textContent = normalized === 'dark' ? 'Theme: Dark' : 'Theme: Light';
    btn.setAttribute('aria-pressed', normalized === 'dark' ? 'true' : 'false');
  });
  return normalized;
}

export function initThemeControls() {
  applyTheme(getSavedTheme());
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = getSavedTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  });
}

export function getSavedFontScale() {
  try {
    const val = parseFloat(localStorage.getItem(FONT_SCALE_KEY) || '1');
    if (Number.isFinite(val) && val >= 0.85 && val <= 1.4) return val;
  } catch {
    // Ignore
  }
  return 1;
}

export function applyFontScale(scale) {
  const clamped = Math.min(1.4, Math.max(0.85, Math.round(scale * 100) / 100));
  document.documentElement.style.setProperty('--q-font-scale', String(clamped));
  try {
    localStorage.setItem(FONT_SCALE_KEY, String(clamped));
  } catch {
    // Ignore
  }
  return clamped;
}
