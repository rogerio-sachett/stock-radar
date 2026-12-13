import { useMemo, useState } from 'react';
import {
  Activity,
  CandlestickChart,
  CheckCircle2,
  Folder,
  Menu,
  Pencil,
  Plus,
  RefreshCw,
  SearchX,
  Trash2,
} from 'lucide-react';
import { MARKET_CATEGORIES } from '../data/assets';
import { getT } from '../i18n/translations';
import {
  AssetCategory,
  AssetItem,
  CategoryFilter,
  LangMode,
  ThemeMode,
  Watchlist,
} from '../types';
import {
  formatChange,
  formatPrice,
  generateSeries,
  getCategoryShortLabel,
} from '../utils/quotes';
import { MenuPanel } from './MenuPanel';
import { AddAssetModal, ListModal } from './Modals';
import { PWAInstallButton } from './PWAInstallButton';
import { Sparkline } from './Sparkline';

interface DashboardViewProps {
  assets: AssetItem[];
  watchlists: Watchlist[];
  activeListId: string;
  activeCategory: CategoryFilter;
  expandedTicker: string | null;
  theme: ThemeMode;
  lang: LangMode;
  syncTime: string;
  isLiveSync: boolean;
  isRefreshing: boolean;
  onSetTheme: (mode: ThemeMode) => void;
  onSetLang: (lang: LangMode) => void;
  onResetAll: () => void;
  onSelectList: (id: string) => void;
  onSelectCategory: (cat: CategoryFilter) => void;
  onToggleExpand: (ticker: string) => void;
  onRefreshQuotes: () => void;
  onOpenChart: (ticker: string) => void;
  onOpenCatalog: () => void;
  onAddQuickAsset: (ticker: string, category: AssetCategory, name: string) => void;
  onRemoveAsset: (ticker: string) => void;
  onSaveList: (name: string, tickers: string[], existingId: string | null) => void;
  onDeleteList: (id: string) => void;
}

export function DashboardView({
  assets,
  watchlists,
  activeListId,
  activeCategory,
  expandedTicker,
  theme,
  lang,
  syncTime,
  isLiveSync,
  isRefreshing,
  onSetTheme,
  onSetLang,
  onResetAll,
  onSelectList,
  onSelectCategory,
  onToggleExpand,
  onRefreshQuotes,
  onOpenChart,
  onOpenCatalog,
  onAddQuickAsset,
  onRemoveAsset,
  onSaveList,
  onDeleteList,
}: DashboardViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [listModalState, setListModalState] = useState<{
    open: boolean;
    editing: Watchlist | null;
  }>({ open: false, editing: null });

  const t = getT(lang);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === activeListId) || watchlists[0],
    [watchlists, activeListId]
  );

  const assetsInList = useMemo(() => {
    if (!activeWatchlist || !activeWatchlist.tickers) return assets;
    return assets.filter((a) => activeWatchlist.tickers!.includes(a.ticker));
  }, [assets, activeWatchlist]);

  const filteredAssets = useMemo(() => {
    if (activeCategory === 'Todos') return assetsInList;
    return assetsInList.filter((a) => a.category === activeCategory);
  }, [assetsInList, activeCategory]);

  const previewAsset = useMemo(() => {
    if (expandedTicker) {
      const found = filteredAssets.find((a) => a.ticker === expandedTicker);
      if (found) return found;
    }
    return filteredAssets[0] || assets[0] || null;
  }, [expandedTicker, filteredAssets, assets]);

  const previewSeries = useMemo(() => {
    if (!previewAsset) return [];
    return generateSeries(previewAsset.price, 'diario', 24);
  }, [previewAsset]);

  const categoriesList: { key: CategoryFilter; label: string }[] = [
    { key: 'Todos', label: t.allCat },
    ...MARKET_CATEGORIES.map((c) => ({
      key: c,
      label: c === 'ETFs Irlandeses' ? t.irishShort : c,
    })),
  ];

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-24">
      <div className="max-w-6xl mx-auto">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 pt-3 pb-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 rounded-xl bg-[var(--ra-primary)] flex items-center justify-center text-[var(--ra-on-primary)] shrink-0">
                <Activity className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-semibold tracking-tight text-[var(--ra-on-surface)] leading-tight whitespace-nowrap">
                  RadarAtivos
                </h1>
                <p className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                  {assetsInList.length} {t.assetsWord} · 8 {t.marketsWord}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton lang={lang} />
              <button
                type="button"
                onClick={onOpenCatalog}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2 text-xs font-medium text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.catalogBtn}</span>
              </button>
              <button
                type="button"
                onClick={onRefreshQuotes}
                aria-label={t.syncRefresh}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ra-secondary)]"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="hamburger-menu"
                aria-label="Menu"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ra-secondary)]"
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
            onResetAll={() => {
              onResetAll();
              setMenuOpen(false);
            }}
          />

          {/* Named Watchlists Strip */}
          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {watchlists.map((wl) => {
              const active = wl.id === activeListId;
              const label = lang === 'en' ? wl.nameEn || wl.namePt : wl.namePt;
              return (
                <button
                  key={wl.id}
                  type="button"
                  onClick={() => onSelectList(wl.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)]'
                      : 'bg-[var(--ra-surface-container)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                  }`}
                >
                  <Folder className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}

            {activeListId !== 'all' && activeWatchlist && (
              <button
                type="button"
                onClick={() => setListModalState({ open: true, editing: activeWatchlist })}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] px-2.5 py-1.5 text-xs font-medium text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.manageList}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setListModalState({ open: true, editing: null })}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--ra-outline-variant)] px-2.5 py-1.5 text-xs font-medium text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.newList}</span>
            </button>
          </div>

          {/* Sync & Free Data Sources Strip */}
          <div className="mt-2.5 flex items-center justify-between text-xs text-[var(--ra-on-surface-variant)]">
            <span className="inline-flex items-center gap-1.5 truncate">
              <CheckCircle2
                className="w-3.5 h-3.5 text-[var(--ra-secondary)] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">
                brapi.dev · Yahoo · CoinGecko ({isLiveSync ? t.liveTag : t.cacheTag})
              </span>
            </span>
            <span className="font-mono tabular-nums text-xs text-[var(--ra-on-surface-variant)] shrink-0">
              {syncTime}
            </span>
          </div>

          {/* Market Category Filter Controls */}
          <nav
            aria-label="Filtrar por mercado"
            className="mt-2.5 -mx-4 px-4 lg:mx-0 lg:px-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          >
            {categoriesList.map(({ key, label }) => {
              const active = activeCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectCategory(key)}
                  className={`shrink-0 inline-flex items-center justify-center rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)]'
                      : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Main Content Grid */}
        <main className="px-4 lg:px-6 pt-4 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Watchlist Column */}
          <section className="lg:col-span-7 flex flex-col gap-2.5">
            <div className="flex items-center justify-between px-2 text-[11px] font-medium text-[var(--ra-on-surface-variant)] tracking-wide">
              <span>{t.colLeft}</span>
              <span>{t.colRight}</span>
            </div>

            {filteredAssets.length === 0 ? (
              <div className="rounded-2xl bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] p-8 text-center flex flex-col items-center gap-2">
                <SearchX
                  className="w-7 h-7 text-[var(--ra-on-surface-variant)]"
                  aria-hidden="true"
                />
                <p className="text-sm font-semibold text-[var(--ra-on-surface)]">{t.emptyTitle}</p>
                <p className="text-xs text-[var(--ra-on-surface-variant)]">{t.emptySub}</p>
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ra-primary)] px-4 py-2 text-xs font-medium text-[var(--ra-on-primary)]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.addBtn}</span>
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--ra-outline-variant)] rounded-2xl bg-[var(--ra-surface-lowest)] border border-[var(--ra-outline-variant)] overflow-hidden">
                {filteredAssets.map((asset) => {
                  const isUp = asset.change >= 0;
                  const isExpanded = expandedTicker === asset.ticker;
                  return (
                    <li key={asset.ticker}>
                      <button
                        type="button"
                        onClick={() => onToggleExpand(asset.ticker)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--ra-surface-low)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ra-secondary)]"
                      >
                        <div className="min-w-0 flex flex-col">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--ra-on-surface)]">
                              {asset.ticker}
                            </span>
                            <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                              · {getCategoryShortLabel(asset.category, lang)}
                            </span>
                          </div>
                          <span className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                            {asset.name} · {asset.source}
                          </span>
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-1">
                          <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-on-surface)]">
                            {formatPrice(asset.currency, asset.price)}
                          </span>
                          <span
                            className={`font-mono tabular-nums text-xs font-medium rounded-md px-2 py-0.5 ${
                              isUp
                                ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                                : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
                            }`}
                          >
                            {formatChange(asset.change)}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-3 pt-2 bg-[var(--ra-surface-low)] border-t border-[var(--ra-outline-variant)] flex items-center justify-between gap-3">
                          <div className="w-36 shrink-0">
                            <Sparkline points={asset.spark} isUp={isUp} />
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onRemoveAsset(asset.ticker)}
                              aria-label={`${t.removeAsset} ${asset.ticker}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-loss)] hover:border-[var(--ra-loss)] transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenChart(asset.ticker)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ra-secondary)] px-3.5 py-2 text-[var(--ra-on-secondary)] text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                            >
                              <CandlestickChart className="w-4 h-4" aria-hidden="true" />
                              <span>{t.chartBtn}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Desktop Quick Preview Pane */}
          {previewAsset && (
            <aside className="hidden lg:flex lg:col-span-5 sticky top-36 flex-col gap-3 rounded-2xl bg-[var(--ra-surface-lowest)] border border-[var(--ra-outline-variant)] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                    {t.previewTitle}
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <h2 className="font-display text-2xl font-bold text-[var(--ra-on-surface)]">
                      {previewAsset.ticker}
                    </h2>
                    <span className="text-xs text-[var(--ra-on-surface-variant)]">
                      {previewAsset.name}
                    </span>
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums text-xs font-medium rounded-md px-2.5 py-1 ${
                    previewAsset.change >= 0
                      ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                      : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
                  }`}
                >
                  {formatChange(previewAsset.change)}
                </span>
              </div>

              <p className="font-display tabular-nums text-3xl font-bold text-[var(--ra-on-surface)]">
                {formatPrice(previewAsset.currency, previewAsset.price)}
              </p>

              <div className="rounded-xl bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] p-4">
                <Sparkline
                  points={previewSeries.map((p) => p.close)}
                  isUp={previewAsset.change >= 0}
                  className="w-full h-36"
                />
              </div>

              {previewSeries.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-[var(--ra-surface-low)] p-3">
                    <span className="block text-[11px] text-[var(--ra-on-surface-variant)]">
                      {t.high} (24p)
                    </span>
                    <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-gain)]">
                      {formatPrice(
                        previewAsset.currency,
                        Math.max(...previewSeries.map((c) => c.high))
                      )}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[var(--ra-surface-low)] p-3">
                    <span className="block text-[11px] text-[var(--ra-on-surface-variant)]">
                      {t.low} (24p)
                    </span>
                    <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-loss)]">
                      {formatPrice(
                        previewAsset.currency,
                        Math.min(...previewSeries.map((c) => c.low))
                      )}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => onOpenChart(previewAsset.ticker)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--ra-secondary)] py-3 text-sm font-medium text-[var(--ra-on-secondary)] hover:opacity-90 transition-opacity"
              >
                <CandlestickChart className="w-4 h-4" aria-hidden="true" />
                <span>{t.previewOpenFull}</span>
              </button>
            </aside>
          )}
        </main>
      </div>

      {/* Floating Action Button (+ Novo ativo) */}
      <div className="fixed bottom-5 right-5 z-30">
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--ra-primary)] px-5 py-3.5 text-[var(--ra-on-primary)] shadow-lg hover:opacity-95 transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--ra-primary)]"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span className="text-sm font-medium">{t.addBtn}</span>
        </button>
      </div>

      <AddAssetModal
        open={addModalOpen}
        lang={lang}
        onClose={() => setAddModalOpen(false)}
        onAdd={onAddQuickAsset}
        onOpenCatalog={onOpenCatalog}
      />

      <ListModal
        open={listModalState.open}
        lang={lang}
        editingList={listModalState.editing}
        assets={assets}
        onClose={() => setListModalState({ open: false, editing: null })}
        onSave={onSaveList}
        onDelete={onDeleteList}
      />
    </div>
  );
}
