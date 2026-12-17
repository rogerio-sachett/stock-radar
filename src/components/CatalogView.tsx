import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Menu, Plus, Search, X } from 'lucide-react';
import {
  CATALOG_ITEMS,
  MARKET_CATEGORIES,
  SOURCE_BANNERS,
} from '../data/assets';
import { getT } from '../i18n/translations';
import {
  AssetCategory,
  AssetItem,
  CatalogItem,
  CategoryFilter,
  LangMode,
  ThemeMode,
} from '../types';
import {
  isForexTicker,
  isTesouroQuery,
  resolveTesouroSpec,
  searchTesouroCatalog,
  TESOURO_CATALOG_SEED,
} from '../utils/marketDataShared';
import { getCategoryShortLabel, searchMarketAssets } from '../utils/quotes';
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

function inferCategoryFromQuery(ticker: string): AssetCategory {
  if (resolveTesouroSpec(ticker)) return 'Tesouro Direto';
  if (isForexTicker(ticker)) return 'Forex';
  if (ticker.endsWith('.L')) return 'ETFs Irlandeses';
  if (ticker.endsWith('=F')) return 'Commodities USA';
  if (/^[A-Z]{4}(3|4|5|6)$/.test(ticker)) return 'B3';
  if (/^[A-Z]{4}11$/.test(ticker)) return 'ETFs';
  return 'USA';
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
  const [selectedCat, setSelectedCat] = useState<CategoryFilter>('Todos');
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<CatalogItem[]>([]);
  const [isSearchingMarket, setIsSearchingMarket] = useState(false);
  const [customCategory, setCustomCategory] = useState<AssetCategory>('B3');

  const t = getT(lang);
  const addedTickers = useMemo(
    () => new Set(assets.map((a) => a.ticker)),
    [assets]
  );

  const filterTabs: { key: CategoryFilter; label: string }[] = useMemo(
    () => [
      { key: 'Todos', label: t.allCat },
      ...MARKET_CATEGORIES.map((cat) => ({
        key: cat,
        label: cat === 'ETFs Irlandeses' ? t.irishShort : cat,
      })),
    ],
    [t.allCat, t.irishShort]
  );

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
    }, 280);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (selectedCat !== 'Todos') {
      setCustomCategory(selectedCat);
    } else if (query.trim().length >= 2) {
      setCustomCategory(inferCategoryFromQuery(query.trim().toUpperCase()));
    }
  }, [selectedCat, query]);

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
      byTicker.set(r.ticker, r);
    }
    return Array.from(byTicker.values());
  }, [assets, remoteResults]);

  const filteredCatalog = useMemo(() => {
    const matchesCat = (item: CatalogItem) =>
      selectedCat === 'Todos' || item.category === selectedCat;

    const q = query.trim();
    if (!q) {
      return combinedCatalog
        .filter(matchesCat)
        .sort((a, b) =>
          a.ticker.localeCompare(b.ticker, undefined, { sensitivity: 'base' })
        );
    }

    const qLower = q.toLowerCase();
    const seen = new Set<string>();
    const results: CatalogItem[] = [];

    // 1. Prioritize live remote search results (Yahoo + Tesouro Transparente)
    for (const r of remoteResults) {
      if (!matchesCat(r)) continue;
      if (!seen.has(r.ticker)) {
        seen.add(r.ticker);
        results.push(r);
      }
    }

    // 2. Instant local Tesouro smart token matches (handles e.g. "IPCA+ 2023", "RENDA+ 2060")
    if (
      selectedCat === 'Todos' ||
      selectedCat === 'Tesouro Direto' ||
      isTesouroQuery(q)
    ) {
      const localTesouro = searchTesouroCatalog(combinedCatalog, q);
      for (const item of localTesouro) {
        if (!matchesCat(item)) continue;
        if (!seen.has(item.ticker)) {
          seen.add(item.ticker);
          results.push(item);
        }
      }
    }

    // 3. Direct substring matches across local catalog items
    const localDirect = combinedCatalog
      .filter(
        (item) =>
          matchesCat(item) &&
          !seen.has(item.ticker) &&
          (item.ticker.toLowerCase().includes(qLower) ||
            item.name.toLowerCase().includes(qLower))
      )
      .sort((a, b) => {
        const aExact = a.ticker.toLowerCase().startsWith(qLower) ? 0 : 1;
        const bExact = b.ticker.toLowerCase().startsWith(qLower) ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.ticker.localeCompare(b.ticker, undefined, {
          sensitivity: 'base',
        });
      });

    for (const item of localDirect) {
      seen.add(item.ticker);
      results.push(item);
    }

    return results;
  }, [combinedCatalog, remoteResults, query, selectedCat]);

  const cleanQueryTicker = query.trim().toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="max-w-4xl mx-auto">
        {/* Sticky TradingView-style Search Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex flex-col gap-3">
          {/* Top Navigation Row */}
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
                <h1 className="font-headline text-lg font-semibold text-[var(--ra-on-surface)] truncate">
                  {t.cadTitle}
                </h1>
                <p className="text-[11px] text-[var(--ra-on-surface-variant)] truncate">
                  {t.cadSub}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex h-10 items-center justify-center rounded-xl bg-[var(--ra-primary)] px-4 text-xs font-semibold text-[var(--ra-on-primary)] hover:opacity-95 transition-opacity whitespace-nowrap"
              >
                {t.cadDone}
              </button>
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

          {/* Search Input (TradingView style) */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--ra-on-surface-variant)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.cadSearch}
              className="w-full rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] pl-10 pr-10 py-3 text-sm text-[var(--ra-on-surface)] placeholder:text-[var(--ra-on-surface-variant)] focus:border-[var(--ra-secondary)] focus:outline-none"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-low)] transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Asset Class Filter Row (Todos + 9 classes including Forex) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {filterTabs.map(({ key, label }) => {
              const active = selectedCat === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCat(key)}
                  className={`shrink-0 inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)]'
                      : 'bg-[var(--ra-surface-container)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {selectedCat !== 'Todos' && (
            <p className="text-[11px] text-[var(--ra-secondary)] font-medium truncate">
              {SOURCE_BANNERS[lang][selectedCat]}
            </p>
          )}
        </header>

        {/* Results Stream */}
        <main className="px-4 lg:px-6 pt-3 flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)] tracking-wide">
              {t.cadSectionResults} ({filteredCatalog.length})
            </span>
            {isSearchingMarket && (
              <span className="text-[11px] text-[var(--ra-secondary)] font-medium">
                {t.searchingMarket}
              </span>
            )}
          </div>

          {filteredCatalog.length === 0 ? (
            <div className="rounded-2xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] p-6 text-center flex flex-col items-center gap-3">
              <p className="text-sm text-[var(--ra-on-surface-variant)]">
                {t.cadEmpty}
              </p>
              {cleanQueryTicker && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedCat === 'Todos' && (
                    <select
                      value={customCategory}
                      onChange={(e) =>
                        setCustomCategory(e.target.value as AssetCategory)
                      }
                      aria-label={t.cadSectionMarket}
                      className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2.5 text-xs font-medium text-[var(--ra-on-surface)] focus:border-[var(--ra-secondary)] focus:outline-none"
                    >
                      {MARKET_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat === 'ETFs Irlandeses' ? t.irishShort : cat}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onAddCustomAsset(
                        cleanQueryTicker,
                        customCategory,
                        cleanQueryTicker
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ra-primary)] px-4 py-2.5 text-xs font-medium text-[var(--ra-on-primary)]"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {t.cadQuickAdd}: {cleanQueryTicker} ({customCategory})
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[var(--ra-outline-variant)] rounded-2xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] overflow-hidden">
              {filteredCatalog.map((item) => {
                const added = addedTickers.has(item.ticker);
                const catLabel = getCategoryShortLabel(item.category, lang);

                return (
                  <li key={`${item.ticker}-${item.category}`}>
                    <button
                      type="button"
                      onClick={() => onToggleCatalogAsset(item)}
                      aria-label={`${added ? t.removeAsset : t.cadAdd} ${item.ticker}`}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ra-surface-low)] active:bg-[var(--ra-surface-container)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ra-secondary)]"
                    >
                      {/* Left: Symbol, Category & Name/Source matching DashboardView */}
                      <div className="min-w-0 flex flex-col flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--ra-on-surface)]">
                            {item.ticker}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                            · {catLabel}
                          </span>
                        </div>
                        <span className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                          {item.name} · {item.source}
                        </span>
                      </div>

                      {/* Right: Dashboard-style Add / In-list Action Control */}
                      <span
                        className={`shrink-0 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors ${
                          added
                            ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                            : 'border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)]'
                        }`}
                      >
                        {added ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.cadAdded}</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.cadAdd}</span>
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </main>
      </div>
    </div>
  );
}
