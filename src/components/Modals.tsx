import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { MARKET_CATEGORIES } from '../data/assets';
import { getT } from '../i18n/translations';
import {
  AssetCategory,
  AssetItem,
  CategoryFilter,
  LangMode,
  Watchlist,
} from '../types';
import {
  checkDataSourcesStatus,
  DataSourceStatus,
  getCategoryShortLabel,
} from '../utils/quotes';

interface AddAssetModalProps {
  open: boolean;
  lang: LangMode;
  onClose: () => void;
  onAdd: (ticker: string, category: AssetCategory, name: string) => void;
  onOpenCatalog: () => void;
}

export function AddAssetModal({
  open,
  lang,
  onClose,
  onAdd,
  onOpenCatalog,
}: AddAssetModalProps) {
  const [ticker, setTicker] = useState('');
  const [category, setCategory] = useState<AssetCategory>('B3');
  const [name, setName] = useState('');
  const t = getT(lang);

  useEffect(() => {
    if (open) {
      setTicker('');
      setName('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = ticker.trim().toUpperCase();
    if (!clean) return;
    onAdd(clean, category, name.trim() || clean);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[460px] rounded-t-3xl md:rounded-2xl bg-[var(--ra-surface-lowest)] p-5 pb-[max(1.75rem,calc(1rem+env(safe-area-inset-bottom)))] md:pb-5 border-t md:border border-[var(--ra-outline-variant)] shadow-xl flex flex-col gap-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="add-modal-title"
              className="font-headline text-xl font-semibold text-[var(--ra-on-surface)]"
            >
              {t.modalTitle}
            </h2>
            <p className="text-xs text-[var(--ra-on-surface-variant)] mt-0.5">{t.modalSub}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="h-9 w-9 rounded-full bg-[var(--ra-surface-low)] flex items-center justify-center text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <input
            type="text"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            placeholder={t.modalTickerPlaceholder}
            autoFocus
            className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2.5 font-mono text-sm text-[var(--ra-on-surface)] uppercase placeholder:normal-case placeholder:text-[var(--ra-on-surface-variant)] focus:border-[var(--ra-secondary)] focus:outline-none"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as AssetCategory)}
            className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2.5 text-sm text-[var(--ra-on-surface)] focus:border-[var(--ra-secondary)] focus:outline-none"
          >
            {MARKET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.modalNamePlaceholder}
          className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2.5 text-sm text-[var(--ra-on-surface)] placeholder:text-[var(--ra-on-surface-variant)] focus:border-[var(--ra-secondary)] focus:outline-none"
        />

        <button
          type="submit"
          className="w-full rounded-xl bg-[var(--ra-primary)] py-3 text-[var(--ra-on-primary)] font-medium text-sm hover:opacity-95 transition-opacity"
        >
          {t.modalSave}
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenCatalog();
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] py-2.5 text-xs font-medium text-[var(--ra-secondary)] hover:bg-[var(--ra-surface-container)] transition-colors"
        >
          <span>{t.modalOpenCatalog}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

interface ListModalProps {
  open: boolean;
  lang: LangMode;
  editingList: Watchlist | null;
  assets: AssetItem[];
  onClose: () => void;
  onSave: (name: string, tickers: string[], existingId: string | null) => void;
  onDelete: (id: string) => void;
}

export function ListModal({
  open,
  lang,
  editingList,
  assets,
  onClose,
  onSave,
  onDelete,
}: ListModalProps) {
  const t = getT(lang);
  const isNew = editingList === null;
  const [name, setName] = useState('');
  const [selectedTickers, setSelectedTickers] = useState<string[]>([]);
  const [selectedMarket, setSelectedMarket] = useState<CategoryFilter>('Todos');

  useEffect(() => {
    if (!open) return;
    setSelectedMarket('Todos');
    if (editingList) {
      setName(lang === 'en' ? editingList.nameEn || editingList.namePt : editingList.namePt);
      setSelectedTickers(editingList.tickers ? [...editingList.tickers] : []);
    } else {
      setName('');
      setSelectedTickers(['PETR4', 'NVDA', 'BTC'].filter((tk) => assets.some((a) => a.ticker === tk)));
    }
  }, [open, editingList, lang, assets]);

  const marketFilters: { key: CategoryFilter; label: string }[] = useMemo(
    () => [
      { key: 'Todos', label: t.allCat },
      ...MARKET_CATEGORIES.map((c) => ({
        key: c,
        label: c === 'ETFs Irlandeses' ? t.irishShort : c,
      })),
    ],
    [t.allCat, t.irishShort]
  );

  const visibleAssets = useMemo(() => {
    const filtered =
      selectedMarket === 'Todos'
        ? assets
        : assets.filter((a) => a.category === selectedMarket);
    return [...filtered].sort((a, b) =>
      a.ticker.localeCompare(b.ticker, undefined, { sensitivity: 'base' })
    );
  }, [assets, selectedMarket]);

  if (!open) return null;

  const toggleTicker = (ticker: string) => {
    setSelectedTickers((prev) =>
      prev.includes(ticker) ? prev.filter((item) => item !== ticker) : [...prev, ticker]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed, selectedTickers, editingList?.id ?? null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="list-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[460px] max-h-[88vh] overflow-y-auto rounded-t-3xl md:rounded-2xl bg-[var(--ra-surface-lowest)] p-5 pb-[max(1.75rem,calc(1rem+env(safe-area-inset-bottom)))] md:pb-5 border-t md:border border-[var(--ra-outline-variant)] shadow-xl flex flex-col gap-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="list-modal-title"
              className="font-headline text-xl font-semibold text-[var(--ra-on-surface)]"
            >
              {isNew ? t.listCreateTitle : t.listEditTitle}
            </h2>
            <p className="text-xs text-[var(--ra-on-surface-variant)] mt-0.5">
              {isNew ? t.listCreateSub : t.listEditSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="h-9 w-9 rounded-full bg-[var(--ra-surface-low)] flex items-center justify-center text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="list-name-input"
            className="text-xs font-medium text-[var(--ra-on-surface-variant)]"
          >
            {t.listNameLbl}
          </label>
          <input
            id="list-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.listNamePlaceholder}
            autoFocus
            className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-3 py-2.5 text-sm text-[var(--ra-on-surface)] placeholder:text-[var(--ra-on-surface-variant)] focus:border-[var(--ra-secondary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--ra-on-surface-variant)]">
            {t.listFilterExchangeLbl}
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {marketFilters.map(({ key, label }) => {
              const active = selectedMarket === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedMarket(key)}
                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 ${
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
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--ra-on-surface-variant)]">
              {t.listAssetsLbl}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[var(--ra-secondary)] font-medium">
              {selectedTickers.length}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
            {visibleAssets.map((asset) => {
              const checked = selectedTickers.includes(asset.ticker);
              return (
                <label
                  key={asset.ticker}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors ${
                    checked
                      ? 'border-[var(--ra-secondary)] bg-[var(--ra-secondary-container)]/40'
                      : 'border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTicker(asset.ticker)}
                    className="rounded text-[var(--ra-secondary)] focus:ring-0"
                  />
                  <div className="min-w-0 flex flex-col">
                    <span className="font-mono text-xs font-medium text-[var(--ra-on-surface)] truncate">
                      {asset.ticker}
                    </span>
                    <span className="text-[10px] text-[var(--ra-on-surface-variant)] truncate">
                      {getCategoryShortLabel(asset.category, lang)}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {!isNew && editingList && (
            <button
              type="button"
              onClick={() => {
                onDelete(editingList.id);
                onClose();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ra-loss-container)] px-4 py-3 text-[var(--ra-on-loss-container)] font-medium text-xs hover:opacity-90 transition-opacity shrink-0"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>{t.listDelete}</span>
            </button>
          )}
          <button
            type="submit"
            className="flex-1 rounded-xl bg-[var(--ra-primary)] py-3 text-[var(--ra-on-primary)] font-medium text-sm hover:opacity-95 transition-opacity"
          >
            {isNew ? t.listSaveCreate : t.listSaveEdit}
          </button>
        </div>
      </form>
    </div>
  );
}

interface ConnectionStatusModalProps {
  open: boolean;
  lang: LangMode;
  onClose: () => void;
}

export function ConnectionStatusModal({
  open,
  lang,
  onClose,
}: ConnectionStatusModalProps) {
  const t = getT(lang);
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [sources, setSources] = useState<DataSourceStatus[]>([]);

  const runCheck = async () => {
    setLoading(true);
    try {
      const res = await checkDataSourcesStatus();
      setSources(res.sources);
      setCheckedAt(res.checkedAt);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      runCheck();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conn-modal-title"
    >
      <div className="w-full max-w-[460px] max-h-[88vh] overflow-y-auto rounded-t-3xl md:rounded-2xl bg-[var(--ra-surface-lowest)] p-5 pb-[max(1.75rem,calc(1rem+env(safe-area-inset-bottom)))] md:pb-5 border-t md:border border-[var(--ra-outline-variant)] shadow-xl flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="conn-modal-title"
              className="font-headline text-xl font-semibold text-[var(--ra-on-surface)]"
            >
              {t.connTitle}
            </h2>
            <p className="text-xs text-[var(--ra-on-surface-variant)] mt-0.5">
              {t.connSub}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="h-9 w-9 rounded-full bg-[var(--ra-surface-low)] flex items-center justify-center text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading && sources.length === 0 ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-[var(--ra-on-surface-variant)]">
            <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
            <span>{t.connTesting}</span>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {sources.map((src) => (
              <li
                key={src.id}
                className="rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-[var(--ra-on-surface)]">
                    {src.name}
                  </span>
                  <span className="text-xs text-[var(--ra-on-surface-variant)]">
                    {src.markets}
                  </span>
                  {!src.ok && src.error && (
                    <span className="text-[11px] font-mono text-[var(--ra-loss)]">
                      {src.error}
                    </span>
                  )}
                </div>

                <div className="shrink-0 flex flex-col items-end gap-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      src.ok
                        ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                        : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
                    }`}
                  >
                    {src.ok ? (
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{src.ok ? t.connOnline : t.connOffline}</span>
                  </span>
                  {src.latencyMs > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-[var(--ra-on-surface-variant)]">
                      {src.latencyMs} ms
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <span className="font-mono tabular-nums text-[11px] text-[var(--ra-on-surface-variant)]">
            {checkedAt ? `${t.connCheckedAt}: ${checkedAt}` : ''}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={runCheck}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ra-secondary)] px-4 py-2.5 text-xs font-medium text-[var(--ra-on-secondary)] hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{loading ? t.connTesting : t.connRetest}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
