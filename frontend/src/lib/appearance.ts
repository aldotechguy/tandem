export type ColorMode = 'light' | 'dark';

const MODE_KEY = 'tandem:color-mode';

export function getSavedColorMode(): ColorMode {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

export function applyColorMode(mode: ColorMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-mode', mode);
    document.documentElement.classList.toggle('dark', mode === 'dark');
  }
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

export function toggleColorMode(current: ColorMode): ColorMode {
  const next: ColorMode = current === 'light' ? 'dark' : 'light';
  applyColorMode(next);
  return next;
}
