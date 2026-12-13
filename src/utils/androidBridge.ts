import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar, Style } from '@capacitor/status-bar';
import { ThemeMode } from '../types';

const STATUS_BAR_COLORS: Record<ThemeMode, string> = {
  light: '#FAF7F5',
  mid: '#D7E3EA',
  dark: '#0E1418',
};

export async function syncStatusBarTheme(theme: ThemeMode): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setBackgroundColor({ color: STATUS_BAR_COLORS[theme] });
    await StatusBar.setStyle({
      style: theme === 'dark' ? Style.Dark : Style.Light,
    });
  } catch {
    // Ignore when StatusBar plugin is unavailable
  }
}

export async function setOrientationMode(
  mode: 'portrait' | 'landscape'
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ScreenOrientation.lock({
        orientation: mode === 'landscape' ? 'landscape' : 'portrait',
      });
      return;
    } catch {
      // Fallback below
    }
  }

  try {
    const orientationApi = screen.orientation as unknown as {
      lock?: (orientation: string) => Promise<void>;
      unlock?: () => void;
    };
    if (mode === 'landscape' && orientationApi?.lock) {
      await orientationApi.lock('landscape');
    } else if (mode === 'portrait' && orientationApi?.unlock) {
      orientationApi.unlock();
    }
  } catch {
    // Browser may disallow orientation lock outside fullscreen
  }
}
