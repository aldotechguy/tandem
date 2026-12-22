import { beforeEach, describe, expect, it } from 'vitest';
import { applyColorMode, getSavedColorMode, toggleColorMode } from './appearance';

describe('appearance color mode helpers', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-mode');
    document.documentElement.classList.remove('dark');
  });

  it('defaults to light mode and persists toggle to dark and back', () => {
    expect(getSavedColorMode()).toBe('light');

    const next = toggleColorMode('light');
    expect(next).toBe('dark');
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(getSavedColorMode()).toBe('dark');

    applyColorMode('light');
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
