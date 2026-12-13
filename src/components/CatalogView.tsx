import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Menu, Plus, Search } from 'lucide-react';
import { CATALOG_ITEMS, MARKET_CATEGORIES, SOURCE_BANNERS } from '../data/assets';
import { getT } from '../i18n/translations';
import { AssetCategory, AssetItem, CatalogItem, LangMode, ThemeMode } from '../types';
import { MenuPanel } from './MenuPanel';

interface CatalogViewProps {
  assets: AssetItem[];
  theme: ThemeMode;
  lang: LangMode;
  onSetTheme: (mode: ThemeMode) => void;
  onSetLang: (lang: LangMode) => void;
  onResetAll: () => void;
  onBack: () => void;
  onToggleCatalogAsset: (item: CatalogItem) => void;
  onAddCustomAsset: (ticker: string, category: AssetCategory, name: string) => void;
}

export function CatalogView({
  assets,
  theme,
  lang,
  onSetTheme,
  onSetLang,
  onResetAll,
  onBack,
  onToggleCatalogAsset,
  onAddCustomAsset,
}: CatalogViewProps) {
  const [selectedCat, setSelectedCat] = useState<AssetCategory>('B3');
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const t = getT(lang);
  const addedTickers = useMemo(() => new Set(assets.map((a) => a.ticker)), [assets]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG_ITEMS.filter((item) => {
      const matchCat = q ? true : item.category === selectedCat;
      const matchQuery =
        !q ||
        item.ticker.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [query, selectedCat]);

  const cleanQueryTicker = query.trim().toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-24">
      <div className="max-w-5xl mx-auto">
        {/* Task Flow Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label={t.backToDash}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="font-headline text-xl font-semibold text-[var(--ra-on-surface)] truncate">
                  {t.cadTitle}
                </h1>
                <p className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                  {t.cadSub}
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="hamburger-menu"
              aria-label="Menu"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <MenuPanel
            open={menuOpen}
            theme={theme}
            lang={lang}
            onSetTheme={onSetTheme}
            onSetLang={onSetLang}
            onResetAll={() => {
              onResetAll();
              setMenuOpen(false);
            }}
          />
        </header>

        <main className="px-4 lg:px-6 pt-5 flex flex-col gap-5">
          {/* Search Bar */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--ra-on-surface-variant)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.cadSearch}
              className="w-full rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] pl-10 pr-4 py-3 text-sm text-[var(--ra-on-surface)] placeholder:text-[var(--ra-on-surface-variant)] focus:border-[var(--ra-secondary)] focus:outline-none"
            />
          </div>

          {/* Market & Free Source Category Tabs */}
          <section className="flex flex-col gap-2">
            <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)] tracking-wide">
              {t.cadSectionMarket}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {MARKET_CATEGORIES.map((cat) => {
                const active = selectedCat === cat;
                const label = cat === 'ETFs Irlandeses' ? t.irishShort : cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedCat(cat)}
                    className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)]'
                        : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[var(--ra-secondary)] font-medium">
              {SOURCE_BANNERS[lang][selectedCat]}
            </p>
          </section>

          {/* Catalog Results List */}
          <section className="flex flex-col gap-2.5">
            <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)] tracking-wide">
              {t.cadSectionResults}
            </span>

            {filteredCatalog.length === 0 ? (
              <div className="rounded-2xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] p-6 text-center flex flex-col items-center gap-3">
                <p className="text-sm text-[var(--ra-on-surface-variant)]">{t.cadEmpty}</p>
                {cleanQueryTicker && (
                  <button
                    type="button"
                    onClick={() => {
                      onAddCustomAsset(cleanQueryTicker, selectedCat, cleanQueryTicker);
                      setQuery('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ra-primary)] px-4 py-2.5 text-xs font-medium text-[var(--ra-on-primary)]"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {t.cadQuickAdd}: {cleanQueryTicker} ({selectedCat})
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredCatalog.map((item) => {
                  const added = addedTickers.has(item.ticker);
                  return (
                    <li
                      key={item.ticker}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--ra-surface-lowest)] border border-[var(--ra-outline-variant)] px-4 py-3"
                    >
                      <div className="min-w-0 flex flex-col">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--ra-on-surface)]">
                            {item.ticker}
                          </span>
                          <span className="text-[11px] text-[var(--ra-on-surface-variant)] truncate">
                            · {item.source}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                          {item.name}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleCatalogAsset(item)}
                        className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                          added
                            ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                            : 'bg-[var(--ra-surface-container)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-secondary)] hover:text-[var(--ra-on-secondary)]'
                        }`}
                      >
                        {added ? (
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{added ? t.cadAdded : t.cadAdd}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
      </div>

      {/* Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-t border-[var(--ra-outline-variant)] px-4 py-3">
        <div className="max-w-5xl mx-auto flex justify-end">
          <button
            type="button"
            onClick={onBack}
            className="w-full md:w-auto md:px-8 inline-flex items-center justify-center rounded-xl bg-[var(--ra-primary)] py-3 text-[var(--ra-on-primary)] text-sm font-medium hover:opacity-95 transition-opacity"
          >
            {t.cadDone}
          </button>
        </div>
      </div>
    </div>
  );
}
