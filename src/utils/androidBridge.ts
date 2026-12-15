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
  const hex = STATUS_BAR_COLORS[theme];
  const isDark = theme === 'dark';

  try {
    const win = window as unknown as {
      RadarAtivosSystem?: { setSystemBars?: (color: string, dark: boolean) => void };
    };
    win.RadarAtivosSystem?.setSystemBars?.(hex, isDark);
  } catch {
    // Ignore native system bar bridge errors
  }

  try {
    await StatusBar.setBackgroundColor({ color: hex });
    await StatusBar.setStyle({
      style: isDark ? Style.Dark : Style.Light,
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
