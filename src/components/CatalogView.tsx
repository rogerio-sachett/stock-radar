import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Menu, Plus, Search } from 'lucide-react';
import { CATALOG_ITEMS, MARKET_CATEGORIES, SOURCE_BANNERS } from '../data/assets';
import { getT } from '../i18n/translations';
import { AssetCategory, AssetItem, CatalogItem, LangMode, ThemeMode } from '../types';
import { searchMarketAssets } from '../utils/quotes';
import {
  isTesouroQuery,
  searchTesouroCatalog,
  TESOURO_CATALOG_SEED,
} from '../utils/marketDataShared';
import { MenuPanel } from './MenuPanel';

interface CatalogViewProps {
  assets: AssetItem[];
  theme: ThemeMode;
  lang: LangMode;
  onSetTheme: (mode: ThemeMode) => void;
  onSetLang: (lang: LangMode) => void;
  onOpenConnections?: () => void;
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
  onOpenConnections,
  onResetAll,
  onBack,
  onToggleCatalogAsset,
  onAddCustomAsset,
}: CatalogViewProps) {
  const [selectedCat, setSelectedCat] = useState<AssetCategory>('B3');
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<CatalogItem[]>([]);
  const [isSearchingMarket, setIsSearchingMarket] = useState(false);

  const t = getT(lang);
  const addedTickers = useMemo(() => new Set(assets.map((a) => a.ticker)), [assets]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemoteResults([]);
      setIsSearchingMarket(false);
      return;
    }

    let active = true;
    setIsSearchingMarket(true);
    const timer = setTimeout(() => {
      searchMarketAssets(q)
        .then((items) => {
          if (active) setRemoteResults(items);
        })
        .finally(() => {
          if (active) setIsSearchingMarket(false);
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const combinedCatalog = useMemo(() => {
    const byTicker = new Map<string, CatalogItem>();
    for (const item of CATALOG_ITEMS) {
      byTicker.set(item.ticker, item);
    }
    for (const seed of TESOURO_CATALOG_SEED) {
      if (!byTicker.has(seed.ticker)) {
        byTicker.set(seed.ticker, seed);
      }
    }
    for (const a of assets) {
      if (!byTicker.has(a.ticker)) {
        byTicker.set(a.ticker, {
          ticker: a.ticker,
          name: a.name,
          category: a.category,
          source: a.source,
          defaultPrice: a.price,
          defaultChange: a.change,
          currency: a.currency,
        });
      }
    }
    for (const r of remoteResults) {
      // Prefer live remote price/name metadata when available
      byTicker.set(r.ticker, r);
    }
    return Array.from(byTicker.values());
  }, [assets, remoteResults]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim();
    if (!q) {
      return combinedCatalog
        .filter((item) => item.category === selectedCat)
        .sort((a, b) =>
          a.ticker.localeCompare(b.ticker, undefined, { sensitivity: 'base' })
        );
    }

    const qLower = q.toLowerCase();
    const seen = new Set<string>();
    const results: CatalogItem[] = [];

    // 1. Prioritize live remote search results (Yahoo + Tesouro Transparente)
    for (const r of remoteResults) {
      if (!seen.has(r.ticker)) {
        seen.add(r.ticker);
        results.push(r);
      }
    }

    // 2. Instant local Tesouro smart token matches (handles e.g. "IPCA+ 2023", "RENDA+ 2060")
    if (selectedCat === 'Tesouro Direto' || isTesouroQuery(q)) {
      const localTesouro = searchTesouroCatalog(combinedCatalog, q);
      for (const item of localTesouro) {
        if (!seen.has(item.ticker)) {
          seen.add(item.ticker);
          results.push(item);
        }
      }
    }

    // 3. Direct substring matches across all local items
    for (const item of combinedCatalog) {
      if (seen.has(item.ticker)) continue;
      if (
        item.ticker.toLowerCase().includes(qLower) ||
        item.name.toLowerCase().includes(qLower)
      ) {
        seen.add(item.ticker);
        results.push(item);
      }
    }

    return results;
  }, [combinedCatalog, remoteResults, query, selectedCat]);

  const cleanQueryTicker = query.trim().toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
      <div className="max-w-5xl mx-auto">
        {/* Task Flow Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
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
            onOpenConnections={
              onOpenConnections
                ? () => {
                    setMenuOpen(false);
                    onOpenConnections();
                  }
                : undefined
            }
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)] tracking-wide">
                {t.cadSectionResults}
              </span>
              {isSearchingMarket && (
                <span className="text-[11px] text-[var(--ra-secondary)] font-medium">
                  {t.searchingMarket}
                </span>
              )}
            </div>

            {filteredCatalog.length === 0 ? (
              <div className="rounded-2xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] p-6 text-center flex flex-col items-center gap-3">
                <p className="text-sm text-[var(--ra-on-surface-variant)]">{t.cadEmpty}</p>
                {cleanQueryTicker && (
                  <button
                    type="button"
                    onClick={() => {
                      onAddCustomAsset(cleanQueryTicker, selectedCat, cleanQueryTicker);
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
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-t border-[var(--ra-outline-variant)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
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
