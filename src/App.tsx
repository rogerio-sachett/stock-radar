import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ASSETS,
  DEFAULT_CHART_STATE,
  DEFAULT_WATCHLISTS,
  SOURCE_MAP,
  STORAGE_KEYS,
} from './data/assets';
import { CatalogView } from './components/CatalogView';
import { ChartView } from './components/ChartView';
import { DashboardView } from './components/DashboardView';
import { ConnectionStatusModal } from './components/Modals';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  AssetCategory,
  AssetItem,
  CatalogItem,
  ChartState,
  LangMode,
  ThemeMode,
  ViewRoute,
  Watchlist,
} from './types';
import { setOrientationMode, syncStatusBarTheme } from './utils/androidBridge';
import { fetchLiveQuotes } from './utils/quotes';
import {
  APP_DATA_VERSION,
  clearBackupSnapshot,
  loadBackupSnapshot,
  migrateChartState,
  saveBackupSnapshot,
} from './utils/storage';

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function sortAssetsAlpha(list: AssetItem[]): AssetItem[] {
  return [...list].sort((a, b) =>
    a.ticker.localeCompare(b.ticker, undefined, { sensitivity: 'base' })
  );
}

export default function App() {
  const [route, setRoute] = useState<ViewRoute>('dashboard');

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.theme);
      if (saved === 'light' || saved === 'mid' || saved === 'dark') return saved;
    } catch {}
    return 'light';
  });

  const [lang, setLang] = useState<LangMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.lang);
      if (saved === 'pt' || saved === 'en') return saved;
    } catch {}
    return 'pt';
  });

  const [assets, setAssets] = useState<AssetItem[]>(() => {
    const saved = readStoredJson<AssetItem[]>(STORAGE_KEYS.assets, []);
    return sortAssetsAlpha(
      Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_ASSETS
    );
  });

  const [watchlists, setWatchlists] = useState<Watchlist[]>(() => {
    const saved = readStoredJson<Watchlist[]>(STORAGE_KEYS.watchlists, []);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_WATCHLISTS;
  });

  const [activeListId, setActiveListId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.activeList) || 'all';
    } catch {
      return 'all';
    }
  });

  const [expandedTicker, setExpandedTicker] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.expanded);
      return saved !== null ? saved || null : 'PETR4';
    } catch {
      return 'PETR4';
    }
  });

  const [chartState, setChartState] = useState<ChartState>(() => {
    const saved = readStoredJson<Partial<ChartState>>(STORAGE_KEYS.chartState, {});
    return migrateChartState(saved, DEFAULT_CHART_STATE);
  });

  const [syncTime, setSyncTime] = useState<string>(() =>
    new Date().toTimeString().slice(0, 5)
  );
  const [isLiveSync, setIsLiveSync] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [connectionsModalOpen, setConnectionsModalOpen] = useState(false);

  // Sync theme attribute on <html> and native Android StatusBar
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'dark' ? '#0E1418' : theme === 'mid' ? '#D7E3EA' : '#780026'
      );
    }
    syncStatusBarTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {}
  }, [theme]);

  // Lock portrait by default when running natively on Android
  useEffect(() => {
    setOrientationMode('portrait');
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en-US' : 'pt-BR';
    try {
      localStorage.setItem(STORAGE_KEYS.lang, lang);
    } catch {}
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.assets, JSON.stringify(assets));
    } catch {}
  }, [assets]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.watchlists, JSON.stringify(watchlists));
    } catch {}
  }, [watchlists]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activeList, activeListId);
    } catch {}
  }, [activeListId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.expanded, expandedTicker || '');
    } catch {}
  }, [expandedTicker]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.chartState, JSON.stringify(chartState));
    } catch {}
  }, [chartState]);

  // Preserve previous user data when upgrading from an older version & mirror state to IndexedDB
  const hasCheckedUpgradeRef = useRef(false);
  useEffect(() => {
    let active = true;
    const restoreOrRecordUpgrade = async () => {
      if (hasCheckedUpgradeRef.current) return;
      hasCheckedUpgradeRef.current = true;

      let hadLocalAssets = false;
      try {
        hadLocalAssets = Boolean(localStorage.getItem(STORAGE_KEYS.assets));
      } catch {}

      if (!hadLocalAssets) {
        const backup = await loadBackupSnapshot();
        if (!active || !backup) return;
        try {
          if (backup[STORAGE_KEYS.assets]) {
            const parsedAssets = JSON.parse(backup[STORAGE_KEYS.assets]) as AssetItem[];
            if (Array.isArray(parsedAssets) && parsedAssets.length > 0) {
              setAssets(sortAssetsAlpha(parsedAssets));
              localStorage.setItem(STORAGE_KEYS.assets, backup[STORAGE_KEYS.assets]);
            }
          }
          if (backup[STORAGE_KEYS.watchlists]) {
            const parsedLists = JSON.parse(backup[STORAGE_KEYS.watchlists]) as Watchlist[];
            if (Array.isArray(parsedLists) && parsedLists.length > 0) {
              setWatchlists(parsedLists);
              localStorage.setItem(STORAGE_KEYS.watchlists, backup[STORAGE_KEYS.watchlists]);
            }
          }
          if (backup[STORAGE_KEYS.chartState]) {
            const parsedChart = JSON.parse(backup[STORAGE_KEYS.chartState]) as Partial<ChartState>;
            setChartState(migrateChartState(parsedChart, DEFAULT_CHART_STATE));
            localStorage.setItem(STORAGE_KEYS.chartState, backup[STORAGE_KEYS.chartState]);
          }
          const savedTheme = backup[STORAGE_KEYS.theme];
          if (savedTheme === 'light' || savedTheme === 'mid' || savedTheme === 'dark') {
            setTheme(savedTheme);
            localStorage.setItem(STORAGE_KEYS.theme, savedTheme);
          }
          const savedLang = backup[STORAGE_KEYS.lang];
          if (savedLang === 'pt' || savedLang === 'en') {
            setLang(savedLang);
            localStorage.setItem(STORAGE_KEYS.lang, savedLang);
          }
          if (backup[STORAGE_KEYS.activeList]) {
            setActiveListId(backup[STORAGE_KEYS.activeList]);
            localStorage.setItem(STORAGE_KEYS.activeList, backup[STORAGE_KEYS.activeList]);
          }
          if (backup[STORAGE_KEYS.expanded] !== undefined) {
            setExpandedTicker(backup[STORAGE_KEYS.expanded] || null);
            localStorage.setItem(STORAGE_KEYS.expanded, backup[STORAGE_KEYS.expanded]);
          }
        } catch {}
      }

      try {
        localStorage.setItem(STORAGE_KEYS.appVersion, String(APP_DATA_VERSION));
      } catch {}
    };

    restoreOrRecordUpgrade();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveBackupSnapshot({
      [STORAGE_KEYS.appVersion]: String(APP_DATA_VERSION),
      [STORAGE_KEYS.theme]: theme,
      [STORAGE_KEYS.lang]: lang,
      [STORAGE_KEYS.assets]: JSON.stringify(assets),
      [STORAGE_KEYS.watchlists]: JSON.stringify(watchlists),
      [STORAGE_KEYS.activeList]: activeListId,
      [STORAGE_KEYS.expanded]: expandedTicker || '',
      [STORAGE_KEYS.chartState]: JSON.stringify(chartState),
    });
  }, [theme, lang, assets, watchlists, activeListId, expandedTicker, chartState]);

  const assetsRef = useRef<AssetItem[]>(assets);
  assetsRef.current = assets;

  const handleRefreshQuotes = useCallback(async (isManual: boolean) => {
    setIsRefreshing(true);
    try {
      const snapshot = assetsRef.current;
      const result = await fetchLiveQuotes(snapshot, isManual);
      if (result.updatedCount > 0) {
        const byTicker = new Map(result.assets.map((a) => [a.ticker, a]));
        setAssets((prev) => prev.map((a) => byTicker.get(a.ticker) ?? a));
      }
      setSyncTime(result.timestamp);
      setIsLiveSync(result.updatedCount > 0);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const handleSyncAssetQuote = useCallback(
    (
      ticker: string,
      patch: { price: number; change?: number; source?: string }
    ) => {
      setAssets((prev) =>
        prev.map((a) =>
          a.ticker === ticker
            ? {
                ...a,
                price: patch.price,
                change:
                  typeof patch.change === 'number' ? patch.change : a.change,
                source: patch.source || a.source,
              }
            : a
        )
      );
    },
    []
  );

  // Initial background quote fetch
  useEffect(() => {
    let active = true;
    fetchLiveQuotes(assetsRef.current, false).then((result) => {
      if (!active) return;
      if (result.updatedCount > 0) {
        const byTicker = new Map(result.assets.map((a) => [a.ticker, a]));
        setAssets((prev) => prev.map((a) => byTicker.get(a.ticker) ?? a));
        setIsLiveSync(true);
      }
      setSyncTime(result.timestamp);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleResetAll = () => {
    try {
      Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(STORAGE_KEYS.appVersion, String(APP_DATA_VERSION));
    } catch {}
    clearBackupSnapshot();
    setAssets(sortAssetsAlpha(DEFAULT_ASSETS));
    setWatchlists(DEFAULT_WATCHLISTS);
    setActiveListId('all');
    setExpandedTicker('PETR4');
    setChartState(DEFAULT_CHART_STATE);
    setTheme('light');
    setLang('pt');
  };

  const handleAddQuickAsset = (
    ticker: string,
    category: AssetCategory,
    name: string
  ) => {
    const cleanTicker = ticker.trim().toUpperCase();
    const currency: 'R$' | 'US$' | 'pts' | 'FX' =
      cleanTicker === 'WINFUT' || cleanTicker === 'DI1FUT' || cleanTicker === 'DXY'
        ? 'pts'
        : category === 'Forex'
          ? 'FX'
          : category === 'B3' ||
              category === 'Tesouro Direto' ||
              category === 'Futuros BMF'
            ? 'R$'
            : 'US$';
    const newAsset: AssetItem = {
      ticker: cleanTicker,
      name,
      category,
      source: SOURCE_MAP[category] || 'Yahoo Finance',
      currency,
      price: 0,
      change: 0,
      spark: [0, 0],
    };

    let added = false;
    setAssets((prev) => {
      if (prev.some((a) => a.ticker === cleanTicker)) return prev;
      added = true;
      return sortAssetsAlpha([newAsset, ...prev]);
    });
    setExpandedTicker(cleanTicker);

    if (added) {
      fetchLiveQuotes([newAsset], false).then((res) => {
        if (res.updatedCount > 0 && res.assets[0]) {
          const updated = res.assets[0];
          setAssets((prev) =>
            prev.map((a) => (a.ticker === cleanTicker ? updated : a))
          );
          setIsLiveSync(true);
          setSyncTime(res.timestamp);
        }
      });
    }
  };

  const handleRemoveAsset = (ticker: string) => {
    setAssets((prev) => prev.filter((a) => a.ticker !== ticker));
    if (expandedTicker === ticker) setExpandedTicker(null);
  };

  const handleToggleCatalogAsset = (item: CatalogItem) => {
    const p = item.defaultPrice;
    const newAsset: AssetItem = {
      ticker: item.ticker,
      name: item.name,
      category: item.category,
      source: item.source,
      currency: item.currency,
      price: p,
      change: item.defaultChange,
      spark: [
        +(p * 0.97).toFixed(2),
        +(p * 0.98).toFixed(2),
        +(p * 0.99).toFixed(2),
        +(p * 0.985).toFixed(2),
        p,
      ],
    };

    let wasAdded = false;
    setAssets((prev) => {
      const exists = prev.some((a) => a.ticker === item.ticker);
      if (exists) {
        return prev.filter((a) => a.ticker !== item.ticker);
      }
      wasAdded = true;
      return sortAssetsAlpha([newAsset, ...prev]);
    });

    if (wasAdded) {
      fetchLiveQuotes([newAsset], false).then((res) => {
        if (res.updatedCount > 0 && res.assets[0]) {
          const updated = res.assets[0];
          setAssets((prev) =>
            prev.map((a) => (a.ticker === item.ticker ? updated : a))
          );
          setIsLiveSync(true);
          setSyncTime(res.timestamp);
        }
      });
    }
  };

  const handleSaveList = (
    name: string,
    tickers: string[],
    existingId: string | null
  ) => {
    if (existingId === null) {
      const newId = `custom_${Date.now()}`;
      setWatchlists((prev) => [
        ...prev,
        { id: newId, namePt: name, nameEn: name, tickers },
      ]);
      setActiveListId(newId);
    } else {
      setWatchlists((prev) =>
        prev.map((w) =>
          w.id === existingId
            ? { ...w, namePt: name, nameEn: name, tickers }
            : w
        )
      );
    }
  };

  const handleDeleteList = (id: string) => {
    if (id === 'all') return;
    setWatchlists((prev) => prev.filter((w) => w.id !== id));
    if (activeListId === id) setActiveListId('all');
  };

  const handleOpenChart = (ticker: string) => {
    setChartState((prev) => ({ ...prev, currentTicker: ticker }));
    setRoute('chart');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  return (
    <>
      {route === 'catalog' ? (
        <CatalogView
          assets={assets}
          theme={theme}
          lang={lang}
          onSetTheme={setTheme}
          onSetLang={setLang}
          onOpenConnections={() => setConnectionsModalOpen(true)}
          onResetAll={handleResetAll}
          onBack={() => {
            setRoute('dashboard');
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
          onToggleCatalogAsset={handleToggleCatalogAsset}
          onAddCustomAsset={handleAddQuickAsset}
        />
      ) : route === 'chart' ? (
        <ChartView
          assets={assets}
          chartState={chartState}
          theme={theme}
          lang={lang}
          onSetTheme={setTheme}
          onSetLang={setLang}
          onOpenConnections={() => setConnectionsModalOpen(true)}
          onResetAll={handleResetAll}
          onUpdateChartState={(updater) => setChartState(updater)}
          onSyncAssetQuote={handleSyncAssetQuote}
          onBack={() => {
            setRoute('dashboard');
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
        />
      ) : (
        <DashboardView
          assets={assets}
          watchlists={watchlists}
          activeListId={activeListId}
          expandedTicker={expandedTicker}
          theme={theme}
          lang={lang}
          syncTime={syncTime}
          isLiveSync={isLiveSync}
          isRefreshing={isRefreshing}
          onSetTheme={setTheme}
          onSetLang={setLang}
          onOpenConnections={() => setConnectionsModalOpen(true)}
          onResetAll={handleResetAll}
          onSelectList={setActiveListId}
          onToggleExpand={(ticker) =>
            setExpandedTicker((prev) => (prev === ticker ? null : ticker))
          }
          onRefreshQuotes={() => handleRefreshQuotes(true)}
          onOpenChart={handleOpenChart}
          onOpenCatalog={() => {
            setRoute('catalog');
            window.scrollTo({ top: 0, behavior: 'instant' });
          }}
          onRemoveAsset={handleRemoveAsset}
          onSaveList={handleSaveList}
          onDeleteList={handleDeleteList}
        />
      )}
      <ConnectionStatusModal
        open={connectionsModalOpen}
        lang={lang}
        onClose={() => setConnectionsModalOpen(false)}
      />
      <OfflineIndicator lang={lang} />
    </>
  );
}
