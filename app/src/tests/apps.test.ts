import { describe, expect, it } from 'vitest';
import { playerLabel } from '$lib/apps';

describe('playerLabel', () => {
  it('tidies a Windows program name and hides a store id', () => {
    expect(playerLabel('chrome.exe')).toBe('Chrome');
    expect(playerLabel('Spotify.exe')).toBe('Spotify');
    expect(playerLabel('SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify')).toBe('');
  });

  it('shows a phone app label and hides a package name', () => {
    expect(playerLabel('YouTube Music')).toBe('YouTube Music');
    expect(playerLabel('com.spotify.music')).toBe('');
    expect(playerLabel('')).toBe('');
  });
});
