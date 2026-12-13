import { Database, RotateCcw } from 'lucide-react';
import { getT } from '../i18n/translations';
import { LangMode, ThemeMode } from '../types';

interface MenuPanelProps {
  open: boolean;
  theme: ThemeMode;
  lang: LangMode;
  onSetTheme: (mode: ThemeMode) => void;
  onSetLang: (lang: LangMode) => void;
  onOpenConnections?: () => void;
  onResetAll: () => void;
}

export function MenuPanel({
  open,
  theme,
  lang,
  onSetTheme,
  onSetLang,
  onOpenConnections,
  onResetAll,
}: MenuPanelProps) {
  if (!open) return null;

  const t = getT(lang);
  const themes: ThemeMode[] = ['light', 'mid', 'dark'];
  const langs: LangMode[] = ['pt', 'en'];

  return (
    <div
      id="hamburger-menu"
      className="mt-3 rounded-2xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] p-3.5 shadow-md flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ra-on-surface-variant)]">
          {t.menuTheme}
        </span>
        <div
          role="group"
          aria-label={t.menuTheme}
          className="inline-flex items-center rounded-lg bg-[var(--ra-surface-container)] p-1 gap-1"
        >
          {themes.map((mode) => {
            const active = theme === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSetTheme(mode)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--ra-surface-lowest)] text-[var(--ra-on-surface)] shadow-sm'
                    : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                }`}
              >
                {t.modes[mode]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ra-on-surface-variant)]">
          {t.menuLang}
        </span>
        <div
          role="group"
          aria-label={t.menuLang}
          className="inline-flex items-center rounded-lg bg-[var(--ra-surface-container)] p-1 gap-1"
        >
          {langs.map((l) => {
            const active = lang === l;
            return (
              <button
                key={l}
                type="button"
                onClick={() => onSetLang(l)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)]'
                    : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                }`}
              >
                {l === 'pt' ? 'PT-BR' : 'EN-US'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[var(--ra-outline-variant)] pt-2.5 flex flex-wrap items-center justify-between gap-2">
        {onOpenConnections && (
          <button
            type="button"
            onClick={onOpenConnections}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-1.5 text-[11px] font-medium text-[var(--ra-secondary)] hover:bg-[var(--ra-surface-container)] transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.menuConnections}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onResetAll}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-1.5 text-[11px] font-medium text-[var(--ra-loss)] hover:bg-[var(--ra-loss-container)] hover:text-[var(--ra-on-loss-container)] transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t.menuReset}</span>
        </button>
      </div>
    </div>
  );
}
