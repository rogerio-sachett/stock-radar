import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AssetCategory,
  CandlePoint,
  ChartPeriod,
  Timeframe,
} from './src/types.ts';
import {
  buildBcbSeries,
  buildTesouroSeries,
  indexTesouroCsv,
  parseCoinGeckoOhlc,
  parseYahooChartPayload,
  parseYahooSearchQuotes,
  periodToYahooRange,
  resolveCoinGeckoId,
  resolveTesouroSpec,
  resolveYahooSymbol,
  sanitizeTicker,
  type TesouroRow,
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
  period: ChartPeriod = '6m'
): Promise<{
  candles: CandlePoint[];
  price: number;
  change: number | null;
  spark: number[];
}> {
  const range = periodToYahooRange(period);
  const interval =
    timeframe === 'diario' ? '1d' : timeframe === 'semanal' ? '1wk' : '1mo';

  return cachedFetch(
    `yahoo:${yahooSym}:${timeframe}:${range}`,
    timeframe === 'diario' && period === '6m' ? 30_000 : 120_000,
    async () => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        yahooSym
      )}?range=${range}&interval=${interval}`;
      const json = await fetchJsonWithTimeout(url, 10_000);
      const parsed = parseYahooChartPayload(json, timeframe);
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

async function fetchTesouroRows(): Promise<TesouroRow[]> {
  return cachedFetch('tesouro:csv', 15 * 60_000, async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await fetch(TESOURO_CSV_URL, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Range: 'bytes=0-262144',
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
      const rows = await fetchTesouroRows();
      const series = buildTesouroSeries(rows, tesouroSpec, 'diario');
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

  // 4. Yahoo Finance (B3, USA, ETFs, IE ETFs, Commodities, WINFUT ^BVSP, WDOFUT BRL=X)
  const yahooSym = resolveYahooSymbol(ticker, category);
  if (!yahooSym) return null;

  try {
    const parsed = await fetchYahooChart(yahooSym, 'diario');
    const sourceLabel =
      ticker === 'WINFUT'
        ? 'Yahoo Finance (^BVSP)'
        : ticker === 'WDOFUT'
          ? 'Yahoo Finance (BRL=X)'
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
        'B3 (.SA), EUA, ETFs, Irlandeses, Commodities, WINFUT/WDOFUT',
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
    if (rawQ.length < 2 || rawQ.length > 40) {
      res.json({ items: [] });
      return;
    }

    try {
      const items = await cachedFetch(`search:${rawQ.toUpperCase()}`, 120_000, async () => {
        const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
          rawQ
        )}&quotesCount=12&newsCount=0`;
        const json = await fetchJsonWithTimeout(url, 6000);
        return parseYahooSearchQuotes(json);
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items });
    } catch {
      res.json({ items: [] });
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

    res.setHeader('Cache-Control', 'no-store');

    try {
      // 1. Tesouro Direto
      const tesouroSpec = resolveTesouroSpec(ticker);
      if (tesouroSpec || category === 'Tesouro Direto') {
        if (!tesouroSpec) {
          res.status(404).json({ error: 'Unknown Tesouro Direto bond' });
          return;
        }
        const rows = await fetchTesouroRows();
        const series = buildTesouroSeries(rows, tesouroSpec, timeframe, period);
        if (!series || series.candles.length === 0) {
          res.status(404).json({ error: 'No Tesouro Direto history available' });
          return;
        }
        res.json({
          symbol: ticker,
          timeframe,
          period,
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

      // 4. Yahoo Finance (B3, USA, ETFs, IE ETFs, Commodities, WINFUT, WDOFUT)
      const yahooSym = resolveYahooSymbol(ticker, category);
      if (!yahooSym) {
        res.status(404).json({ error: 'Unsupported symbol' });
        return;
      }

      const parsed = await fetchYahooChart(yahooSym, timeframe, period);
      const sourceLabel =
        ticker === 'WINFUT'
          ? 'Yahoo Finance (^BVSP)'
          : ticker === 'WDOFUT'
            ? 'Yahoo Finance (BRL=X)'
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RadarAtivos server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
