import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  AssetCategory,
  AssetItem,
  CandlePoint,
  CatalogItem,
  ChartPeriod,
  TesouroMetric,
  Timeframe,
} from '../types';
import {
  buildBcbSeries,
  buildTesouroSeries,
  buildYahooChartUrl,
  extractTesouroCatalog,
  indexTesouroCsv,
  isForexTicker,
  isTesouroQuery,
  parseCoinGeckoOhlc,
  parseYahooChartPayload,
  parseYahooSearchQuotes,
  resolveCoinGeckoId,
  resolveTesouroSpec,
  resolveYahooSymbol,
  searchTesouroCatalog,
  TESOURO_CATALOG_SEED,
  timeframeToYahooInterval,
  type TesouroRow,
} from './marketDataShared';

export function formatPrice(
  currency: 'R$' | 'US$' | 'pts' | 'FX' | '%',
  val: number
): string {
  if (currency === 'pts') {
    return val.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' pts';
  }
  if (currency === 'FX') {
    const decimals = Math.abs(val) < 20 ? 4 : 2;
    return val.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  if (currency === '%') {
    return (
      val.toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + '% a.a.'
    );
  }
  return (
    currency +
    ' ' +
    val.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function formatAxisPrice(
  currency: 'R$' | 'US$' | 'pts' | 'FX' | '%',
  val: number
): string {
  if (currency === 'pts') {
    return val >= 100
      ? Math.round(val).toLocaleString('pt-BR')
      : val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (currency === 'FX') {
    const decimals = Math.abs(val) < 20 ? 4 : 2;
    return val.toLocaleString('pt-BR', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }
  if (currency === '%') {
    return (
      val.toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + '%'
    );
  }
  if (val >= 1000) return Math.round(val).toLocaleString('pt-BR');
  return val.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatChange(chg: number): string {
  const sign = chg >= 0 ? '+' : '';
  return sign + chg.toFixed(2).replace('.', ',') + '%';
}

export function getCategoryShortLabel(category: AssetCategory, lang: 'pt' | 'en'): string {
  if (category === 'ETFs Irlandeses') {
    return 'IE ETF';
  }
  if (lang === 'en' && category === 'Tesouro Direto') return 'Treasury';
  if (lang === 'en' && category === 'Futuros BMF') return 'BMF Futures';
  return category;
}

export function generateSeries(base: number, tf: Timeframe, visibleCount: number): CandlePoint[] {
  const total = tf === 'diario' ? 60 : tf === 'semanal' ? 48 : 36;
  const volPct = tf === 'diario' ? 0.015 : tf === 'semanal' ? 0.032 : 0.055;
  const candles: CandlePoint[] = [];
  let prevClose = base * (1 - volPct * 3.1);

  for (let i = 0; i < total; i++) {
    const seed = Math.sin((i + 1) * 1.7 + base) * 0.5 + Math.cos((i + 2) * 0.9) * 0.5;
    const open = Math.max(0.01, prevClose);
    const close =
      i === total - 1
        ? base
        : Math.max(0.01, +(open * (1 + seed * volPct)).toFixed(2));
    const high = Math.max(
      0.01,
      +(Math.max(open, close) * (1 + Math.abs(seed) * volPct * 0.65)).toFixed(2)
    );
    const low = Math.max(
      0.01,
      +(Math.min(open, close) * (1 - Math.abs(seed) * volPct * 0.65)).toFixed(2)
    );
    const volume = Math.round(
      1000 * (0.6 + Math.abs(seed) * 1.4 + (i % 5 === 0 ? 0.45 : 0))
    );
    const label =
      tf === 'diario'
        ? `D-${total - i}`
        : tf === 'semanal'
          ? `S-${total - i}`
          : `M-${total - i}`;
    candles.push({
      open,
      high,
      low,
      close,
      volume,
      label: i === total - 1 ? 'Hoje' : label,
    });
    prevClose = close;
  }

  const count = Math.min(total, Math.max(8, visibleCount));
  return candles.slice(total - count);
}

async function fetchWithTimeout(url: string, ms = 8000): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
  } finally {
    clearTimeout(id);
  }
}

async function nativeGetJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await CapacitorHttp.get({
    url,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) RadarAtivos/1.0',
      Accept: 'application/json',
      ...headers,
    },
    connectTimeout: 8000,
    readTimeout: 8000,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}

async function nativeGetText(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 15000
): Promise<string> {
  const res = await CapacitorHttp.get({
    url,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13) RadarAtivos/1.0',
      ...headers,
    },
    connectTimeout: 15000,
    readTimeout: timeoutMs,
  });
  if (res.status < 200 || (res.status >= 300 && res.status !== 206)) {
    throw new Error(`HTTP ${res.status}`);
  }
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

const TESOURO_CSV_URL =
  'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv';
const BCB_CDI_LATEST_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/20?formato=json';

let nativeTesouroCache: { rows: TesouroRow[]; expiresAt: number } | null = null;
async function getNativeTesouroRows(): Promise<TesouroRow[]> {
  if (nativeTesouroCache && Date.now() < nativeTesouroCache.expiresAt) {
    return nativeTesouroCache.rows;
  }
  const csv = await nativeGetText(TESOURO_CSV_URL, {}, 45_000);
  const rows = indexTesouroCsv(csv);
  nativeTesouroCache = { rows, expiresAt: Date.now() + 60 * 60_000 };
  return rows;
}

export interface HistoricalSeriesResult {
  candles: CandlePoint[];
  price: number;
  change: number | null;
  source: string;
  isRealData: boolean;
}

interface HistoryCacheEntry {
  data: HistoricalSeriesResult;
  expiresAt: number;
}
const clientHistoryCache = new Map<string, HistoryCacheEntry>();

export function getCachedHistoricalSeries(
  ticker: string,
  timeframe: Timeframe,
  period: ChartPeriod = '6m',
  metric: TesouroMetric = 'preco'
): HistoricalSeriesResult | null {
  const key = `${ticker}:${timeframe}:${period}:${metric}`;
  const entry = clientHistoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    clientHistoryCache.delete(key);
    return null;
  }
  return entry.data;
}

async function fetchNativeHistoricalSeries(
  asset: AssetItem,
  timeframe: Timeframe,
  period: ChartPeriod,
  metric: TesouroMetric = 'preco'
): Promise<HistoricalSeriesResult | null> {
  const tesouroSpec = resolveTesouroSpec(asset.ticker);
  if (tesouroSpec || asset.category === 'Tesouro Direto') {
    if (!tesouroSpec) return null;
    const rows = await getNativeTesouroRows();
    const parsed = buildTesouroSeries(rows, tesouroSpec, timeframe, period, metric);
    if (!parsed || parsed.candles.length === 0) return null;
    return {
      candles: parsed.candles,
      price: parsed.price,
      change: parsed.change,
      source: 'Tesouro Transparente',
      isRealData: true,
    };
  }

  if (asset.ticker === 'DI1FUT') {
    const data = await nativeGetJson(BCB_CDI_LATEST_URL);
    if (!Array.isArray(data)) return null;
    const parsed = buildBcbSeries(
      data as Array<{ data: string; valor: string }>,
      timeframe
    );
    if (!parsed || parsed.candles.length === 0) return null;
    return {
      candles: parsed.candles,
      price: parsed.price,
      change: parsed.change,
      source: 'BCB SGS (CDI)',
      isRealData: true,
    };
  }

  const yahooSym = resolveYahooSymbol(asset.ticker, asset.category);
  if (!yahooSym) return null;

  const interval = timeframeToYahooInterval(timeframe);
  const url = buildYahooChartUrl(yahooSym, timeframe, period);

  const isFx = isForexTicker(asset.ticker, asset.category);
  const json = await nativeGetJson(url);
  let parsed = parseYahooChartPayload(json, timeframe, isFx);
  if (
    parsed &&
    parsed.granularity &&
    parsed.granularity !== interval &&
    period === 'max'
  ) {
    const fallbackUrl = buildYahooChartUrl(yahooSym, timeframe, period, '10y');
    const fallbackJson = await nativeGetJson(fallbackUrl);
    const fallbackParsed = parseYahooChartPayload(fallbackJson, timeframe, isFx);
    if (fallbackParsed && fallbackParsed.candles.length > 0) {
      parsed = fallbackParsed;
    }
  }
  if (!parsed || parsed.candles.length === 0) return null;

  const sourceLabel =
    asset.ticker === 'WINFUT'
      ? 'Yahoo Finance (^BVSP)'
      : asset.ticker === 'WDOFUT'
        ? 'Yahoo Finance (BRL=X)'
        : asset.category === 'Forex'
          ? 'Yahoo Finance (FX)'
          : asset.category === 'Crypto'
            ? `Yahoo Finance (${yahooSym})`
            : 'Yahoo Finance';

  return {
    candles: parsed.candles,
    price: parsed.price,
    change: parsed.change,
    source: sourceLabel,
    isRealData: true,
  };
}

export async function fetchHistoricalSeries(
  asset: AssetItem,
  timeframe: Timeframe,
  period: ChartPeriod = '6m',
  forceRefresh = false,
  metric: TesouroMetric = 'preco'
): Promise<HistoricalSeriesResult> {
  const key = `${asset.ticker}:${timeframe}:${period}:${metric}`;
  if (!forceRefresh) {
    const cached = getCachedHistoricalSeries(asset.ticker, timeframe, period, metric);
    if (cached) return cached;
  }

  try {
    if (Capacitor.isNativePlatform()) {
      const nativeResult = await fetchNativeHistoricalSeries(
        asset,
        timeframe,
        period,
        metric
      );
      if (nativeResult && nativeResult.candles.length > 0) {
        clientHistoryCache.set(key, {
          data: nativeResult,
          expiresAt: Date.now() + 60_000,
        });
        return nativeResult;
      }
    } else {
      const url = `/api/history?symbol=${encodeURIComponent(
        asset.ticker
      )}&category=${encodeURIComponent(
        asset.category
      )}&timeframe=${encodeURIComponent(timeframe)}&period=${encodeURIComponent(
        period
      )}&metric=${encodeURIComponent(metric)}`;
      const res = await fetchWithTimeout(url, 22_000);
      if (res.ok) {
        const json = (await res.json()) as {
          candles?: CandlePoint[];
          price?: number;
          change?: number | null;
          source?: string;
          isRealData?: boolean;
        };
        if (Array.isArray(json.candles) && json.candles.length > 0) {
          const result: HistoricalSeriesResult = {
            candles: json.candles,
            price:
              typeof json.price === 'number' && Number.isFinite(json.price)
                ? json.price
                : json.candles[json.candles.length - 1].close,
            change: typeof json.change === 'number' ? json.change : null,
            source: json.source || asset.source,
            isRealData: Boolean(json.isRealData ?? true),
          };
          clientHistoryCache.set(key, {
            data: result,
            expiresAt: Date.now() + 60_000,
          });
          return result;
        }
      }
    }
  } catch {
    // Graceful fallback when offline or API unreachable
  }

  // Fallback to browser CoinGecko CORS spot/ohlc for crypto if backend proxy is unavailable
  const cgId = resolveCoinGeckoId(asset.ticker);
  if (cgId && !Capacitor.isNativePlatform()) {
    try {
      const days = timeframe === 'diario' ? 30 : 365;
      const res = await fetchWithTimeout(
        `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(
          cgId
        )}/ohlc?vs_currency=usd&days=${days}`,
        6000
      );
      if (res.ok) {
        const raw = (await res.json()) as Array<[number, number, number, number, number]>;
        if (Array.isArray(raw) && raw.length > 0) {
          const candles = parseCoinGeckoOhlc(raw, null, timeframe);
          if (candles.length > 0) {
            const result: HistoricalSeriesResult = {
              candles,
              price: candles[candles.length - 1].close,
              change: null,
              source: 'CoinGecko',
              isRealData: true,
            };
            clientHistoryCache.set(key, {
              data: result,
              expiresAt: Date.now() + 60_000,
            });
            return result;
          }
        }
      }
    } catch {
      // Fallback below
    }
  }

  return {
    candles: generateSeries(asset.price, timeframe, 60),
    price: asset.price,
    change: asset.change,
    source: asset.source,
    isRealData: false,
  };
}

interface QuotePatch {
  price: number;
  change: number;
  spark: number[];
  source: string;
}

async function fetchQuotesNative(
  currentAssets: AssetItem[]
): Promise<{ quotes: Record<string, QuotePatch>; updatedCount: number }> {
  const quotes: Record<string, QuotePatch> = {};
  let updatedCount = 0;

  // 1. CoinGecko batch for known crypto tickers
  const cgIds = currentAssets
    .map((a) => resolveCoinGeckoId(a.ticker))
    .filter((id): id is string => Boolean(id));
  let cgMap: Record<string, { usd?: number; usd_24h_change?: number }> = {};
  if (cgIds.length > 0) {
    try {
      const unique = Array.from(new Set(cgIds));
      cgMap = (await nativeGetJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
          unique.join(',')
        )}&vs_currencies=usd&include_24hr_change=true`
      )) as Record<string, { usd?: number; usd_24h_change?: number }>;
    } catch {
      cgMap = {};
    }
  }

  // 2. Parallel per-asset fetch via CapacitorHttp (no WebView CORS!)
  const settled = await Promise.allSettled(
    currentAssets.map(async (asset) => {
      // Tesouro Direto
      const tesouroSpec = resolveTesouroSpec(asset.ticker);
      if (tesouroSpec || asset.category === 'Tesouro Direto') {
        if (!tesouroSpec) return null;
        const rows = await getNativeTesouroRows();
        const parsed = buildTesouroSeries(rows, tesouroSpec, 'diario');
        if (!parsed) return null;
        return {
          ticker: asset.ticker,
          patch: {
            price: parsed.price,
            change: parsed.change,
            spark: parsed.spark,
            source: 'Tesouro Transparente',
          },
        };
      }

      // BCB CDI (DI1FUT)
      if (asset.ticker === 'DI1FUT') {
        const data = await nativeGetJson(BCB_CDI_LATEST_URL);
        if (!Array.isArray(data)) return null;
        const parsed = buildBcbSeries(
          data as Array<{ data: string; valor: string }>,
          'diario'
        );
        if (!parsed) return null;
        return {
          ticker: asset.ticker,
          patch: {
            price: parsed.price,
            change: parsed.change,
            spark: parsed.spark,
            source: 'BCB SGS (CDI)',
          },
        };
      }

      // Crypto / Yahoo Finance
      const yahooSym = resolveYahooSymbol(asset.ticker, asset.category);
      let spark = asset.spark;
      let yPrice: number | null = null;
      let yChange: number | null = null;

      if (yahooSym) {
        try {
          const json = await nativeGetJson(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
              yahooSym
            )}?range=1mo&interval=1d`
          );
          const parsed = parseYahooChartPayload(
            json,
            'diario',
            isForexTicker(asset.ticker, asset.category)
          );
          if (parsed) {
            yPrice = parsed.price;
            yChange = parsed.change;
            if (parsed.spark.length >= 2) spark = parsed.spark;
          }
        } catch {
          // Ignore if Yahoo fails
        }
      }

      const cgId = resolveCoinGeckoId(asset.ticker);
      const cg = cgId ? cgMap[cgId] : undefined;
      if (cg && typeof cg.usd === 'number' && cg.usd > 0) {
        return {
          ticker: asset.ticker,
          patch: {
            price: +cg.usd.toFixed(2),
            change:
              typeof cg.usd_24h_change === 'number'
                ? +cg.usd_24h_change.toFixed(2)
                : yChange ?? asset.change,
            spark,
            source: 'CoinGecko',
          },
        };
      }

      if (yPrice !== null && yPrice > 0) {
        const sourceLabel =
          asset.ticker === 'WINFUT'
            ? 'Yahoo Finance (^BVSP)'
            : asset.ticker === 'WDOFUT'
              ? 'Yahoo Finance (BRL=X)'
              : asset.category === 'Forex'
                ? 'Yahoo Finance (FX)'
                : 'Yahoo Finance';
        return {
          ticker: asset.ticker,
          patch: {
            price: yPrice,
            change: yChange ?? asset.change,
            spark,
            source: sourceLabel,
          },
        };
      }

      return null;
    })
  );

  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value) {
      quotes[res.value.ticker] = res.value.patch;
      updatedCount++;
    }
  }

  return { quotes, updatedCount };
}

export async function fetchLiveQuotes(
  currentAssets: AssetItem[],
  _isManual: boolean
): Promise<{ assets: AssetItem[]; updatedCount: number; timestamp: string }> {
  let quotes: Record<string, QuotePatch> = {};
  let updatedCount = 0;

  if (currentAssets.length > 0) {
    try {
      if (Capacitor.isNativePlatform()) {
        const nativeRes = await fetchQuotesNative(currentAssets);
        quotes = nativeRes.quotes;
        updatedCount = nativeRes.updatedCount;
      } else {
        const itemsParam = currentAssets
          .slice(0, 40)
          .map((a) => `${a.ticker}:${a.category}`)
          .join(',');
        const res = await fetchWithTimeout(
          `/api/quotes?items=${encodeURIComponent(itemsParam)}`,
          22_000
        );
        if (res.ok) {
          const data = (await res.json()) as {
            quotes?: Record<string, QuotePatch>;
            updatedCount?: number;
          };
          quotes = data.quotes ?? {};
          updatedCount =
            typeof data.updatedCount === 'number'
              ? data.updatedCount
              : Object.keys(quotes).length;
        }
      }
    } catch {
      // Fallback below if /api/quotes is unreachable (e.g., static host)
    }

    // Minimal CORS-safe fallback when backend is absent
    if (updatedCount === 0 && !Capacitor.isNativePlatform()) {
      try {
        const ids = currentAssets
          .map((a) => resolveCoinGeckoId(a.ticker))
          .filter((id): id is string => Boolean(id));
        if (ids.length > 0) {
          const cgRes = await fetchWithTimeout(
            `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
              Array.from(new Set(ids)).join(',')
            )}&vs_currencies=usd&include_24hr_change=true`,
            4500
          );
          if (cgRes.ok) {
            const cgData = (await cgRes.json()) as Record<
              string,
              { usd?: number; usd_24h_change?: number }
            >;
            for (const a of currentAssets) {
              const id = resolveCoinGeckoId(a.ticker);
              if (id && cgData[id]?.usd) {
                const p = +cgData[id].usd!.toFixed(2);
                quotes[a.ticker] = {
                  price: p,
                  change:
                    typeof cgData[id].usd_24h_change === 'number'
                      ? +cgData[id].usd_24h_change!.toFixed(2)
                      : a.change,
                  spark: [...a.spark.slice(1), p],
                  source: 'CoinGecko',
                };
                updatedCount++;
              }
            }
          }
        }
      } catch {
        // Ignore
      }
    }
  }

  const nextAssets = currentAssets.map((a) => {
    const q = quotes[a.ticker];
    if (!q) return a;
    return {
      ...a,
      price: q.price,
      change: q.change,
      spark: q.spark && q.spark.length >= 2 ? q.spark : [...a.spark.slice(1), q.price],
      source: q.source || a.source,
    };
  });

  const now = new Date();
  const timestamp = now.toTimeString().slice(0, 5);
  return { assets: nextAssets, updatedCount, timestamp };
}

export interface DataSourceStatus {
  id: string;
  name: string;
  markets: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export async function checkDataSourcesStatus(): Promise<{
  checkedAt: string;
  sources: DataSourceStatus[];
}> {
  if (Capacitor.isNativePlatform()) {
    const checkNative = async (
      id: string,
      name: string,
      markets: string,
      probe: () => Promise<void>
    ): Promise<DataSourceStatus> => {
      const start = Date.now();
      try {
        await probe();
        return { id, name, markets, ok: true, latencyMs: Date.now() - start };
      } catch (err) {
        return {
          id,
          name,
          markets,
          ok: false,
          latencyMs: Date.now() - start,
          error: err instanceof Error ? err.message : 'Erro de conexão',
        };
      }
    };

    const sources = await Promise.all([
      checkNative(
        'yahoo',
        'Yahoo Finance',
        'B3 (.SA), EUA, ETFs, Irlandeses, Commodities, Forex, WINFUT/WDOFUT',
        async () => {
          const json = (await nativeGetJson(
            'https://query1.finance.yahoo.com/v8/finance/chart/PETR4.SA?range=5d&interval=1d'
          )) as { chart?: { result?: unknown[] } };
          if (!json?.chart?.result?.[0]) throw new Error('Resposta vazia');
        }
      ),
      checkNative(
        'coingecko',
        'CoinGecko API v3',
        'Criptomoedas (BTC, ETH, SOL, LINK)',
        async () => {
          const json = (await nativeGetJson(
            'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd'
          )) as { bitcoin?: { usd?: number } };
          if (!json?.bitcoin?.usd) throw new Error('Resposta inválida');
        }
      ),
      checkNative(
        'tesouro',
        'Tesouro Transparente',
        'Tesouro Direto (Selic, IPCA+, Prefixado)',
        async () => {
          const txt = await nativeGetText(TESOURO_CSV_URL, { Range: 'bytes=0-1024' });
          if (!txt) throw new Error('CSV vazio');
        }
      ),
      checkNative(
        'bcb',
        'Banco Central SGS',
        'Taxa DI / CDI (DI1FUT)',
        async () => {
          const json = await nativeGetJson(
            'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json'
          );
          if (!Array.isArray(json) || json.length === 0) {
            throw new Error('Série indisponível');
          }
        }
      ),
    ]);

    return {
      checkedAt: new Date().toTimeString().slice(0, 5),
      sources,
    };
  }

  try {
    const res = await fetchWithTimeout('/api/sources-status', 10_000);
    if (res.ok) {
      return (await res.json()) as {
        checkedAt: string;
        sources: DataSourceStatus[];
      };
    }
  } catch {
    // Fallback below if backend proxy is not running
  }

  const startCg = Date.now();
  let cgOk = false;
  try {
    const r = await fetchWithTimeout(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
      5000
    );
    cgOk = r.ok;
  } catch {
    cgOk = false;
  }

  return {
    checkedAt: new Date().toTimeString().slice(0, 5),
    sources: [
      {
        id: 'yahoo',
        name: 'Yahoo Finance',
        markets: 'B3 (.SA), EUA, ETFs, Irlandeses, Commodities, WINFUT/WDOFUT',
        ok: false,
        latencyMs: 0,
        error: 'Proxy /api offline',
      },
      {
        id: 'coingecko',
        name: 'CoinGecko API v3',
        markets: 'Criptomoedas (BTC, ETH, SOL, LINK)',
        ok: cgOk,
        latencyMs: Date.now() - startCg,
      },
      {
        id: 'tesouro',
        name: 'Tesouro Transparente',
        markets: 'Tesouro Direto (Selic, IPCA+, Prefixado)',
        ok: false,
        latencyMs: 0,
        error: 'Proxy /api offline',
      },
      {
        id: 'bcb',
        name: 'Banco Central SGS',
        markets: 'Taxa DI / CDI (DI1FUT)',
        ok: false,
        latencyMs: 0,
        error: 'Proxy /api offline',
      },
    ],
  };
}

export async function searchMarketAssets(query: string): Promise<CatalogItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    if (Capacitor.isNativePlatform()) {
      const tesouroCatalog =
        nativeTesouroCache && nativeTesouroCache.rows.length > 0
          ? extractTesouroCatalog(nativeTesouroCache.rows)
          : TESOURO_CATALOG_SEED;
      const tesouroMatches = searchTesouroCatalog(tesouroCatalog, q);

      let yahooMatches: CatalogItem[] = [];
      try {
        const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
          q
        )}&quotesCount=12&newsCount=0`;
        const json = await nativeGetJson(url);
        yahooMatches = parseYahooSearchQuotes(json);
      } catch {
        yahooMatches = [];
      }

      const combined = isTesouroQuery(q)
        ? [...tesouroMatches, ...yahooMatches]
        : [...yahooMatches, ...tesouroMatches];
      const seen = new Set<string>();
      const out: CatalogItem[] = [];
      for (const item of combined) {
        if (seen.has(item.ticker)) continue;
        seen.add(item.ticker);
        out.push(item);
        if (out.length >= 25) break;
      }
      return out;
    }

    const res = await fetchWithTimeout(
      `/api/search?q=${encodeURIComponent(q)}`,
      8000
    );
    if (!res.ok) return searchTesouroCatalog(TESOURO_CATALOG_SEED, q);
    const data = (await res.json()) as { items?: CatalogItem[] };
    const items = Array.isArray(data.items) ? data.items : [];
    return items.length > 0 ? items : searchTesouroCatalog(TESOURO_CATALOG_SEED, q);
  } catch {
    return searchTesouroCatalog(TESOURO_CATALOG_SEED, q);
  }
}
