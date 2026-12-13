import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { LangMode } from '../types';

interface PWAInstallButtonProps {
  lang: LangMode;
}

export function PWAInstallButton({ lang }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isNativeApp, isIOS, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isNativeApp) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ra-secondary)] px-3 py-2 text-xs font-medium text-[var(--ra-on-secondary)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{lang === 'en' ? 'Install App' : 'Instalar App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2 text-xs font-medium text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{lang === 'en' ? 'Install' : 'Instalar'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[var(--ra-surface-lowest)] border border-[var(--ra-outline-variant)] p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-headline text-lg font-semibold text-[var(--ra-on-surface)]">
                  {lang === 'en'
                    ? 'Install on iPhone / iPad'
                    : 'Instalar no iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar"
                  className="h-8 w-8 rounded-full bg-[var(--ra-surface-low)] flex items-center justify-center text-[var(--ra-on-surface)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-2.5 text-sm text-[var(--ra-on-surface-variant)] leading-relaxed">
                {lang === 'en'
                  ? '1. Tap Share in Safari. 2. Scroll down and select Add to Home Screen.'
                  : '1. Toque no botão Compartilhar do Safari. 2. Role e toque em Adicionar à Tela de Início.'}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-[var(--ra-primary)] py-2.5 text-sm font-medium text-[var(--ra-on-primary)]"
              >
                {lang === 'en' ? 'Close' : 'Fechar'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
