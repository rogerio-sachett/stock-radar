import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AssetCategory,
  CandlePoint,
  ChartPeriod,
  TesouroMetric,
  Timeframe,
} from './src/types.ts';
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
  periodToYahooRange,
  resolveCoinGeckoId,
  resolveTesouroSpec,
  resolveYahooSymbol,
  sanitizeTicker,
  searchTesouroCatalog,
  TESOURO_CATALOG_SEED,
  timeframeToYahooInterval,
  type TesouroRow,
  type TesouroSpec,
} from './src/utils/marketDataShared.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const USER_AGENT = 'Mozilla/5.0 (compatible; RadarAtivos/1.0)';

const TESOURO_CSV_URL =
  'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv';
const BCB_CDI_LATEST_URL =
  'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/20?formato=json';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = getCached<T>(key);
  if (hit !== null) return hit;

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const promise = (async () => {
    try {
      const value = await loader();
      memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 7000
): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYahooChart(
  yahooSym: string,
  timeframe: Timeframe,
  period: ChartPeriod = '6m',
  isFx = false
): Promise<{
  candles: CandlePoint[];
  price: number;
  change: number | null;
  spark: number[];
}> {
  const range = periodToYahooRange(period);
  const interval = timeframeToYahooInterval(timeframe);
  const resolvedFx =
    isFx || yahooSym.endsWith('=X') || yahooSym === 'DX-Y.NYB';

  return cachedFetch(
    `yahoo:${yahooSym}:${timeframe}:${range}:${resolvedFx ? 'fx' : 'std'}`,
    timeframe === 'diario' && period === '6m' ? 30_000 : 120_000,
    async () => {
      const url = buildYahooChartUrl(yahooSym, timeframe, period);
      const json = await fetchJsonWithTimeout(url, 12_000);
      let parsed = parseYahooChartPayload(json, timeframe, resolvedFx);
      if (
        parsed &&
        parsed.granularity &&
        parsed.granularity !== interval &&
        period === 'max'
      ) {
        const fallbackUrl = buildYahooChartUrl(yahooSym, timeframe, period, '10y');
        const fallbackJson = await fetchJsonWithTimeout(fallbackUrl, 10_000);
        const fallbackParsed = parseYahooChartPayload(
          fallbackJson,
          timeframe,
          resolvedFx
        );
        if (fallbackParsed && fallbackParsed.candles.length > 0) {
          parsed = fallbackParsed;
        }
      }
      if (!parsed) {
        throw new Error(`No Yahoo data for ${yahooSym}`);
      }
      return parsed;
    }
  );
}

async function fetchCoinGeckoPrices(
  ids: string[]
): Promise<Record<string, { usd?: number; usd_24h_change?: number }>> {
  const unique = Array.from(new Set(ids)).sort();
  if (unique.length === 0) return {};

  return cachedFetch(`cg:simple:${unique.join(',')}`, 30_000, async () => {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
      unique.join(',')
    )}&vs_currencies=usd&include_24hr_change=true`;
    const json = await fetchJsonWithTimeout(url);
    return (json ?? {}) as Record<
      string,
      { usd?: number; usd_24h_change?: number }
    >;
  });
}

async function fetchCoinGeckoOhlcCandles(
  cgId: string,
  timeframe: Timeframe
): Promise<CandlePoint[]> {
  const days = timeframe === 'diario' ? 30 : 365;
  return cachedFetch(`cg:ohlc:${cgId}:${timeframe}`, 90_000, async () => {
    const ohlcUrl = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(
      cgId
    )}/ohlc?vs_currency=usd&days=${days}`;
    const chartUrl = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(
      cgId
    )}/market_chart?vs_currency=usd&days=${days}`;
    const [ohlcRaw, chartRaw] = await Promise.all([
      fetchJsonWithTimeout(ohlcUrl),
      fetchJsonWithTimeout(chartUrl).catch(() => null),
    ]);
    return parseCoinGeckoOhlc(ohlcRaw, chartRaw, timeframe);
  });
}

async function fetchTesouroRecentRows(): Promise<TesouroRow[]> {
  return cachedFetch('tesouro:recent', 15 * 60_000, async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    try {
      const res = await fetch(TESOURO_CSV_URL, {
        signal: ctrl.signal,
        headers: { 'User-Agent': USER_AGENT },
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`Tesouro HTTP ${res.status}`);
      }
      if (!res.body) {
        return indexTesouroCsv(await res.text());
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let bytes = 0;
      let text = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          text += dec.decode(value, { stream: true });
          if (bytes >= 1_800_000) {
            ctrl.abort();
            break;
          }
        }
      } catch {
        // Expected abort once 1.8MB sample is buffered
      }
      text += dec.decode();
      return indexTesouroCsv(text);
    } finally {
      clearTimeout(timer);
    }
  });
}

async function fetchTesouroRows(): Promise<TesouroRow[]> {
  return cachedFetch('tesouro:csv', 60 * 60_000, async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45_000);
    try {
      const res = await fetch(TESOURO_CSV_URL, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': USER_AGENT,
        },
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`Tesouro HTTP ${res.status}`);
      }
      const csvText = await res.text();
      return indexTesouroCsv(csvText);
    } finally {
      clearTimeout(timer);
    }
  });
}

async function getTesouroSeriesBestEffort(
  spec: TesouroSpec,
  timeframe: Timeframe,
  period: ChartPeriod = '6m',
  metric: TesouroMetric = 'preco'
) {
  const cachedFull = getCached<TesouroRow[]>('tesouro:csv');
  if (cachedFull) {
    return buildTesouroSeries(cachedFull, spec, timeframe, period, metric);
  }

  if (period !== '5y' && period !== 'max') {
    const recentRows = await fetchTesouroRecentRows();
    const recentSeries = buildTesouroSeries(
      recentRows,
      spec,
      timeframe,
      period,
      metric
    );
    if (recentSeries && recentSeries.candles.length > 0) {
      return recentSeries;
    }
  }

  const fullRows = await fetchTesouroRows();
  return buildTesouroSeries(fullRows, spec, timeframe, period, metric);
}

async function fetchBcbCdiRows(): Promise<Array<{ data: string; valor: string }>> {
  return cachedFetch('bcb:cdi4389', 10 * 60_000, async () => {
    const latest = await fetchJsonWithTimeout(BCB_CDI_LATEST_URL, 6000);
    if (!Array.isArray(latest)) throw new Error('Invalid BCB response');
    return latest as Array<{ data: string; valor: string }>;
  });
}

interface QuoteResult {
  price: number;
  change: number;
  spark: number[];
  source: string;
  live: boolean;
}

async function getLiveQuoteForAsset(
  ticker: string,
  category?: AssetCategory | string,
  cgMap?: Record<string, { usd?: number; usd_24h_change?: number }>
): Promise<QuoteResult | null> {
  // 1. Tesouro Direto
  const tesouroSpec = resolveTesouroSpec(ticker);
  if (tesouroSpec || category === 'Tesouro Direto') {
    if (!tesouroSpec) return null;
    try {
      const series = await getTesouroSeriesBestEffort(tesouroSpec, 'diario', '6m');
      if (series) {
        return {
          price: series.price,
          change: series.change,
          spark: series.spark,
          source: 'Tesouro Transparente',
          live: true,
        };
      }
    } catch {
      return null;
    }
  }

  // 2. BCB CDI (DI1FUT)
  if (ticker === 'DI1FUT') {
    try {
      const rows = await fetchBcbCdiRows();
      const series = buildBcbSeries(rows, 'diario');
      if (series) {
        return {
          price: series.price,
          change: series.change,
          spark: series.spark,
          source: 'BCB SGS (CDI)',
          live: true,
        };
      }
    } catch {
      return null;
    }
  }

  // 3. Crypto (Yahoo ${ticker}-USD + CoinGecko spot when available)
  const cgId = resolveCoinGeckoId(ticker);
  if (cgId || category === 'Crypto') {
    const yahooSym = resolveYahooSymbol(ticker, 'Crypto');
    let spark: number[] = [];
    let yahooPrice: number | null = null;
    let yahooChange: number | null = null;

    if (yahooSym) {
      try {
        const y = await fetchYahooChart(yahooSym, 'diario');
        spark = y.spark;
        yahooPrice = y.price;
        yahooChange = y.change;
      } catch {
        // Ignore if Yahoo crypto fails; CoinGecko can still answer
      }
    }

    const cg = cgId && cgMap ? cgMap[cgId] : undefined;
    const price =
      typeof cg?.usd === 'number' && cg.usd > 0 ? +cg.usd.toFixed(2) : yahooPrice;
    const change =
      typeof cg?.usd_24h_change === 'number'
        ? +cg.usd_24h_change.toFixed(2)
        : yahooChange ?? 0;

    if (price && price > 0) {
      return {
        price,
        change,
        spark: spark.length >= 2 ? spark : [price, price],
        source: cg?.usd ? 'CoinGecko' : `Yahoo Finance (${yahooSym})`,
        live: true,
      };
    }
    return null;
  }

  // 4. Yahoo Finance (B3, USA, ETFs, IE ETFs, Commodities, Forex, WINFUT ^BVSP, WDOFUT BRL=X)
  const yahooSym = resolveYahooSymbol(ticker, category);
  if (!yahooSym) return null;

  try {
    const isFx = isForexTicker(ticker, category);
    const parsed = await fetchYahooChart(yahooSym, 'diario', '6m', isFx);
    const sourceLabel =
      ticker === 'WINFUT'
        ? 'Yahoo Finance (^BVSP)'
        : ticker === 'WDOFUT'
          ? 'Yahoo Finance (BRL=X)'
          : category === 'Forex' || isFx
            ? 'Yahoo Finance (FX)'
            : 'Yahoo Finance';
    return {
      price: parsed.price,
      change: parsed.change ?? 0,
      spark: parsed.spark,
      source: sourceLabel,
      live: true,
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/sources-status', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const checkSource = async (
      id: string,
      name: string,
      markets: string,
      probe: () => Promise<void>
    ) => {
      const start = Date.now();
      try {
        await probe();
        return {
          id,
          name,
          markets,
          ok: true,
          latencyMs: Date.now() - start,
        };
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

    const results = await Promise.all([
      checkSource(
        'yahoo',
        'Yahoo Finance',
        'B3 (.SA), EUA, ETFs, Irlandeses, Commodities, Forex, WINFUT/WDOFUT',
        async () => {
          const json = (await fetchJsonWithTimeout(
            'https://query1.finance.yahoo.com/v8/finance/chart/PETR4.SA?range=5d&interval=1d',
            6000
          )) as { chart?: { result?: unknown[] } };
          if (!json?.chart?.result?.[0]) throw new Error('Resposta vazia');
        }
      ),
      checkSource(
        'coingecko',
        'CoinGecko API v3',
        'Criptomoedas (BTC, ETH, SOL, LINK)',
        async () => {
          const json = (await fetchJsonWithTimeout(
            'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
            6000
          )) as { bitcoin?: { usd?: number } };
          if (!json?.bitcoin?.usd) throw new Error('Resposta inválida');
        }
      ),
      checkSource(
        'tesouro',
        'Tesouro Transparente',
        'Tesouro Direto (Selic, IPCA+, Prefixado)',
        async () => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 8000);
          try {
            const r = await fetch(TESOURO_CSV_URL, {
              signal: ctrl.signal,
              headers: {
                'User-Agent': USER_AGENT,
                Range: 'bytes=0-1024',
              },
            });
            if (!r.ok && r.status !== 206) {
              throw new Error(`HTTP ${r.status}`);
            }
          } finally {
            clearTimeout(timer);
          }
        }
      ),
      checkSource(
        'bcb',
        'Banco Central SGS',
        'Taxa DI / CDI (DI1FUT)',
        async () => {
          const json = await fetchJsonWithTimeout(
            'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json',
            6000
          );
          if (!Array.isArray(json) || json.length === 0) {
            throw new Error('Série indisponível');
          }
        }
      ),
    ]);

    res.json({
      checkedAt: new Date().toTimeString().slice(0, 5),
      sources: results,
    });
  });

  app.get('/api/quotes', async (req, res) => {
    const rawItems = typeof req.query.items === 'string' ? req.query.items : '';
    const rawSymbols =
      typeof req.query.symbols === 'string' ? req.query.symbols : '';

    const pairs: Array<{ ticker: string; category?: string }> = [];

    if (rawItems) {
      for (const token of rawItems.split(',').slice(0, 40)) {
        const [symPart, catPart] = token.split(':');
        const ticker = sanitizeTicker(symPart || '');
        if (ticker) {
          pairs.push({ ticker, category: catPart?.trim() });
        }
      }
    } else if (rawSymbols) {
      for (const symPart of rawSymbols.split(',').slice(0, 40)) {
        const ticker = sanitizeTicker(symPart || '');
        if (ticker) pairs.push({ ticker });
      }
    }

    if (pairs.length === 0) {
      res.status(400).json({ error: 'No valid tickers supplied' });
      return;
    }

    const cgIds = pairs
      .map((p) => resolveCoinGeckoId(p.ticker))
      .filter((id): id is string => Boolean(id));

    let cgMap: Record<string, { usd?: number; usd_24h_change?: number }> = {};
    if (cgIds.length > 0) {
      try {
        cgMap = await fetchCoinGeckoPrices(cgIds);
      } catch {
        cgMap = {};
      }
    }

    const settled = await Promise.allSettled(
      pairs.map(async (p) => {
        const quote = await getLiveQuoteForAsset(p.ticker, p.category, cgMap);
        return { ticker: p.ticker, quote };
      })
    );

    const quotes: Record<string, QuoteResult> = {};
    let updatedCount = 0;
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value.quote) {
        quotes[item.value.ticker] = item.value.quote;
        updatedCount++;
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotes,
      updatedCount,
      timestamp: new Date().toTimeString().slice(0, 5),
    });
  });

  app.get('/api/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (rawQ.length < 2 || rawQ.length > 50) {
      res.json({ items: [] });
      return;
    }

    try {
      const tesouroPromise = (async () => {
        try {
          const cachedFull = getCached<TesouroRow[]>('tesouro:csv');
          const rows = cachedFull
            ? cachedFull
            : isTesouroQuery(rawQ)
              ? await fetchTesouroRecentRows().catch(() => [])
              : getCached<TesouroRow[]>('tesouro:recent') ?? [];
          const dynamicCatalog =
            rows.length > 0 ? extractTesouroCatalog(rows) : TESOURO_CATALOG_SEED;
          const mergedTesouro = [...dynamicCatalog];
          const seen = new Set(mergedTesouro.map((i) => i.ticker));
          for (const seed of TESOURO_CATALOG_SEED) {
            if (!seen.has(seed.ticker)) mergedTesouro.push(seed);
          }
          return searchTesouroCatalog(mergedTesouro, rawQ);
        } catch {
          return searchTesouroCatalog(TESOURO_CATALOG_SEED, rawQ);
        }
      })();

      const yahooPromise = cachedFetch(`search:y:${rawQ.toUpperCase()}`, 120_000, async () => {
        try {
          const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
            rawQ
          )}&quotesCount=12&newsCount=0`;
          const json = await fetchJsonWithTimeout(url, 5500);
          return parseYahooSearchQuotes(json);
        } catch {
          return [];
        }
      });

      const [tesouroItems, yahooItems] = await Promise.all([
        tesouroPromise,
        yahooPromise,
      ]);

      const combined = isTesouroQuery(rawQ)
        ? [...tesouroItems, ...yahooItems]
        : [...yahooItems, ...tesouroItems];

      const deduped = [];
      const seenTickers = new Set<string>();
      for (const item of combined) {
        if (seenTickers.has(item.ticker)) continue;
        seenTickers.add(item.ticker);
        deduped.push(item);
        if (deduped.length >= 25) break;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: deduped });
    } catch {
      res.json({ items: searchTesouroCatalog(TESOURO_CATALOG_SEED, rawQ) });
    }
  });

  app.get('/api/history', async (req, res) => {
    const rawSymbol =
      typeof req.query.symbol === 'string' ? req.query.symbol : '';
    const ticker = sanitizeTicker(rawSymbol);
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const tfParam =
      typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : 'diario';
    const periodParam =
      typeof req.query.period === 'string' ? req.query.period.trim() : '6m';

    if (!ticker) {
      res.status(400).json({ error: 'Invalid symbol' });
      return;
    }
    if (tfParam !== 'diario' && tfParam !== 'semanal' && tfParam !== 'mensal') {
      res.status(400).json({ error: 'Invalid timeframe' });
      return;
    }
    if (
      periodParam !== '6m' &&
      periodParam !== '1y' &&
      periodParam !== '5y' &&
      periodParam !== 'max'
    ) {
      res.status(400).json({ error: 'Invalid period' });
      return;
    }
    const timeframe: Timeframe = tfParam;
    const period: ChartPeriod = periodParam;
    const metricParam =
      typeof req.query.metric === 'string' ? req.query.metric.trim() : 'preco';
    const metric: TesouroMetric = metricParam === 'taxa' ? 'taxa' : 'preco';

    res.setHeader('Cache-Control', 'no-store');

    try {
      // 1. Tesouro Direto
      const tesouroSpec = resolveTesouroSpec(ticker);
      if (tesouroSpec || category === 'Tesouro Direto') {
        if (!tesouroSpec) {
          res.status(404).json({ error: 'Unknown Tesouro Direto bond' });
          return;
        }
        const series = await getTesouroSeriesBestEffort(
          tesouroSpec,
          timeframe,
          period,
          metric
        );
        if (!series || series.candles.length === 0) {
          res.status(404).json({ error: 'No Tesouro Direto history available' });
          return;
        }
        res.json({
          symbol: ticker,
          timeframe,
          period,
          metric,
          candles: series.candles,
          price: series.price,
          change: series.change,
          source: 'Tesouro Transparente',
          isRealData: true,
        });
        return;
      }

      // 2. BCB CDI (DI1FUT)
      if (ticker === 'DI1FUT') {
        const rows = await fetchBcbCdiRows();
        const series = buildBcbSeries(rows, timeframe);
        if (!series || series.candles.length === 0) {
          res.status(404).json({ error: 'No BCB CDI history available' });
          return;
        }
        res.json({
          symbol: ticker,
          timeframe,
          period,
          candles: series.candles,
          price: series.price,
          change: series.change,
          source: 'BCB SGS (CDI)',
          isRealData: true,
        });
        return;
      }

      // 3. Crypto (Yahoo ${ticker}-USD primary for full OHLCV + CoinGecko fallback)
      const cgId = resolveCoinGeckoId(ticker);
      if (cgId || category === 'Crypto') {
        const yahooSym = resolveYahooSymbol(ticker, 'Crypto');
        if (yahooSym) {
          try {
            const parsed = await fetchYahooChart(yahooSym, timeframe, period);
            if (parsed.candles.length > 0) {
              res.json({
                symbol: ticker,
                timeframe,
                period,
                candles: parsed.candles,
                price: parsed.price,
                change: parsed.change,
                source: `Yahoo Finance (${yahooSym})`,
                isRealData: true,
              });
              return;
            }
          } catch {
            // Fall through to CoinGecko OHLC
          }
        }
        if (cgId) {
          const candles = await fetchCoinGeckoOhlcCandles(cgId, timeframe);
          if (candles.length > 0) {
            const last = candles[candles.length - 1];
            res.json({
              symbol: ticker,
              timeframe,
              period,
              candles,
              price: last.close,
              change: null,
              source: 'CoinGecko',
              isRealData: true,
            });
            return;
          }
        }
        res.status(502).json({ error: 'Failed to load crypto history' });
        return;
      }

      // 4. Yahoo Finance (B3, USA, ETFs, IE ETFs, Commodities, Forex, WINFUT, WDOFUT)
      const yahooSym = resolveYahooSymbol(ticker, category);
      if (!yahooSym) {
        res.status(404).json({ error: 'Unsupported symbol' });
        return;
      }

      const isFx = isForexTicker(ticker, category);
      const parsed = await fetchYahooChart(yahooSym, timeframe, period, isFx);
      const sourceLabel =
        ticker === 'WINFUT'
          ? 'Yahoo Finance (^BVSP)'
          : ticker === 'WDOFUT'
            ? 'Yahoo Finance (BRL=X)'
            : category === 'Forex' || isFx
              ? 'Yahoo Finance (FX)'
              : 'Yahoo Finance';

      res.json({
        symbol: ticker,
        timeframe,
        period,
        candles: parsed.candles,
        price: parsed.price,
        change: parsed.change,
        source: sourceLabel,
        isRealData: true,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Upstream fetch error',
      });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RadarAtivos server listening on http://0.0.0.0:${PORT}`);
    // Pre-warm full Tesouro Transparente catalog in background so search & 5y/max history are instant
    fetchTesouroRows().catch(() => {});
  });
}

startServer();
