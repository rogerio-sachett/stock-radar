import type {
  AssetCategory,
  CandlePoint,
  CatalogItem,
  ChartPeriod,
  Timeframe,
} from '../types';

export const COINGECKO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  LINK: 'chainlink',
  ADA: 'cardano',
  XRP: 'ripple',
  DOGE: 'dogecoin',
  BNB: 'binancecoin',
  AVAX: 'avalanche-2',
  DOT: 'polkadot',
  MATIC: 'matic-network',
  ARB: 'arbitrum',
  OP: 'optimism',
  LTC: 'litecoin',
};

const B3_ETFS = new Set([
  'IVVB11',
  'BOVA11',
  'SMAL11',
  'HASH11',
  'NASD11',
  'GOLD11',
  'XFIX11',
  'DIVO11',
  'MATB11',
  'FIND11',
  'SPXI11',
  'EURP11',
  'XINA11',
  'WRLD11',
]);

export interface TesouroSpec {
  tipo: string;
  vencimento?: string;
  yearMatch?: string;
}

const TESOURO_KNOWN_MAP: Record<string, TesouroSpec> = {
  SELIC29: { tipo: 'Tesouro Selic', vencimento: '01/03/2029' },
  SELIC27: { tipo: 'Tesouro Selic', vencimento: '01/03/2027' },
  SELIC31: { tipo: 'Tesouro Selic', vencimento: '01/03/2031' },
  IPCA35: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2035' },
  IPCA29: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2029' },
  IPCA45: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2045' },
  PREF27: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2027' },
  PREF28: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2028' },
  PREF31: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2031' },
  PREF32: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2032' },
};

export function sanitizeTicker(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9.=^-]{1,20}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function resolveCoinGeckoId(ticker: string): string | null {
  const upper = ticker.trim().toUpperCase();
  return COINGECKO_ID_MAP[upper] ?? null;
}

export function resolveTesouroSpec(ticker: string): TesouroSpec | null {
  const upper = ticker.trim().toUpperCase();
  if (TESOURO_KNOWN_MAP[upper]) return TESOURO_KNOWN_MAP[upper];

  const match = upper.match(/^(SELIC|IPCA|PREF)(\d{2})$/);
  if (!match) return null;

  const prefix = match[1];
  const year = `20${match[2]}`;
  if (prefix === 'SELIC') return { tipo: 'Tesouro Selic', yearMatch: year };
  if (prefix === 'IPCA') return { tipo: 'Tesouro IPCA+', yearMatch: year };
  if (prefix === 'PREF') return { tipo: 'Tesouro Prefixado', yearMatch: year };
  return null;
}

export function resolveYahooSymbol(
  ticker: string,
  category?: AssetCategory | string
): string | null {
  const upper = ticker.trim().toUpperCase();

  if (upper === 'WINFUT') return '^BVSP';
  if (upper === 'WDOFUT') return 'BRL=X';
  if (upper === 'DI1FUT') return null; // Handled by BCB SGS 4389
  if (resolveTesouroSpec(upper)) return null; // Handled by Tesouro Transparente

  if (category === 'Crypto' || COINGECKO_ID_MAP[upper]) {
    return `${upper}-USD`;
  }

  if (upper.includes('.') || upper.includes('=') || upper.startsWith('^')) {
    return upper;
  }

  if (
    category === 'B3' ||
    B3_ETFS.has(upper) ||
    /^[A-Z]{4}(3|4|5|6|11)$/.test(upper)
  ) {
    return `${upper}.SA`;
  }

  return upper;
}

export function formatCandleDate(ms: number, timeframe: Timeframe): string {
  const d = new Date(ms);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(d.getUTCFullYear()).slice(-2);
  if (timeframe === 'diario') return `${dd}/${mm}`;
  if (timeframe === 'semanal') return `${dd}/${mm}/${yy}`;
  return `${mm}/${yy}`;
}

function roundPrice(val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (val >= 100) return +val.toFixed(2);
  if (val >= 1) return +val.toFixed(2);
  return +val.toFixed(4);
}

export function parseYahooChartPayload(
  payload: unknown,
  timeframe: Timeframe
): {
  candles: CandlePoint[];
  price: number;
  change: number | null;
  spark: number[];
} | null {
  const root = payload as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        meta?: {
          regularMarketPrice?: number;
          previousClose?: number;
          chartPreviousClose?: number;
        };
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
    };
  };

  const result = root?.chart?.result?.[0];
  if (!result) return null;

  const timestamps = result.timestamp ?? [];
  const q = result.indicators?.quote?.[0];
  const opens = q?.open ?? [];
  const highs = q?.high ?? [];
  const lows = q?.low ?? [];
  const closes = q?.close ?? [];
  const volumes = q?.volume ?? [];

  const candles: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const closeRaw = closes[i];
    if (typeof closeRaw !== 'number' || !Number.isFinite(closeRaw) || closeRaw <= 0) {
      continue;
    }
    const openRaw =
      typeof opens[i] === 'number' && Number.isFinite(opens[i]) && (opens[i] as number) > 0
        ? (opens[i] as number)
        : closeRaw;
    const highRaw =
      typeof highs[i] === 'number' && Number.isFinite(highs[i]) && (highs[i] as number) > 0
        ? (highs[i] as number)
        : Math.max(openRaw, closeRaw);
    const lowRaw =
      typeof lows[i] === 'number' && Number.isFinite(lows[i]) && (lows[i] as number) > 0
        ? (lows[i] as number)
        : Math.min(openRaw, closeRaw);
    const volRaw =
      typeof volumes[i] === 'number' && Number.isFinite(volumes[i])
        ? Math.max(0, Math.round(volumes[i] as number))
        : 0;

    candles.push({
      open: roundPrice(openRaw),
      high: roundPrice(Math.max(highRaw, openRaw, closeRaw)),
      low: roundPrice(Math.min(lowRaw, openRaw, closeRaw)),
      close: roundPrice(closeRaw),
      volume: volRaw,
      label: formatCandleDate(timestamps[i] * 1000, timeframe),
    });
  }

  if (candles.length === 0) return null;

  const meta = result.meta;
  const latestCandleClose = candles[candles.length - 1].close;
  const price =
    typeof meta?.regularMarketPrice === 'number' &&
    Number.isFinite(meta.regularMarketPrice) &&
    meta.regularMarketPrice > 0
      ? roundPrice(meta.regularMarketPrice)
      : latestCandleClose;

  let change: number | null = null;
  if (timeframe === 'diario') {
    const prevBarClose =
      typeof meta?.previousClose === 'number' && meta.previousClose > 0
        ? meta.previousClose
        : candles.length >= 2
          ? candles[candles.length - 2].close
          : null;
    if (prevBarClose && prevBarClose > 0) {
      change = +(((price - prevBarClose) / prevBarClose) * 100).toFixed(2);
    }
  }

  const spark = candles.slice(-14).map((c) => c.close);
  return { candles, price, change, spark };
}

function getBucketKey(ms: number, timeframe: Timeframe): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');

  if (timeframe === 'diario') {
    return `${yyyy}-${mm}-${dd}`;
  }
  if (timeframe === 'mensal') {
    return `${yyyy}-${mm}`;
  }
  // ISO week start (Monday)
  const day = d.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  const monday = new Date(Date.UTC(yyyy, d.getUTCMonth(), d.getUTCDate() + diff));
  const wy = monday.getUTCFullYear();
  const wm = String(monday.getUTCMonth() + 1).padStart(2, '0');
  const wd = String(monday.getUTCDate()).padStart(2, '0');
  return `${wy}-${wm}-${wd}`;
}

export function parseCoinGeckoOhlc(
  ohlcRaw: unknown,
  marketChartRaw: unknown,
  timeframe: Timeframe
): CandlePoint[] {
  if (!Array.isArray(ohlcRaw)) return [];

  const volumeByBucket = new Map<string, number>();
  const chartObj = marketChartRaw as { total_volumes?: Array<[number, number]> } | null;
  if (Array.isArray(chartObj?.total_volumes)) {
    for (const entry of chartObj.total_volumes) {
      if (Array.isArray(entry) && entry.length >= 2 && Number.isFinite(entry[1])) {
        const key = getBucketKey(entry[0], timeframe);
        volumeByBucket.set(key, Math.round(entry[1]));
      }
    }
  }

  const buckets = new Map<
    string,
    {
      ts: number;
      open: number;
      high: number;
      low: number;
      close: number;
    }
  >();

  for (const row of ohlcRaw) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const [ts, open, high, low, close] = row as [number, number, number, number, number];
    if (!Number.isFinite(ts) || !Number.isFinite(close) || close <= 0) continue;

    const key = getBucketKey(ts, timeframe);
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, { ts, open, high, low, close });
    } else {
      existing.high = Math.max(existing.high, high);
      existing.low = Math.min(existing.low, low);
      existing.close = close;
      existing.ts = ts;
    }
  }

  const candles: CandlePoint[] = [];
  for (const [key, b] of buckets.entries()) {
    candles.push({
      open: roundPrice(b.open),
      high: roundPrice(b.high),
      low: roundPrice(b.low),
      close: roundPrice(b.close),
      volume: volumeByBucket.get(key) ?? 0,
      label: formatCandleDate(b.ts, timeframe),
    });
  }
  return candles;
}

function parseBrDate(brDate: string): number {
  const [dd, mm, yyyy] = brDate.split('/').map(Number);
  if (!dd || !mm || !yyyy) return 0;
  return Date.UTC(yyyy, mm - 1, dd);
}

function parseBrNum(raw: string): number {
  const n = Number(raw.trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export interface TesouroRow {
  tipo: string;
  vencimento: string;
  dataBase: string;
  ts: number;
  puCompra: number;
  puVenda: number;
  puBase: number;
}

export function indexTesouroCsv(csvText: string): TesouroRow[] {
  const lines = csvText.split(/\r?\n/);
  const rows: TesouroRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const parts = line.split(';');
    if (parts.length < 8) continue;

    const tipo = parts[0].trim();
    const vencimento = parts[1].trim();
    const dataBase = parts[2].trim();
    const ts = parseBrDate(dataBase);
    if (!ts) continue;

    const puCompra = parseBrNum(parts[5]);
    const puVenda = parseBrNum(parts[6]);
    const puBase = parseBrNum(parts[7]) || puVenda || puCompra;
    if (puBase <= 0) continue;

    rows.push({ tipo, vencimento, dataBase, ts, puCompra, puVenda, puBase });
  }
  return rows;
}

export function periodToYahooRange(period: ChartPeriod): string {
  if (period === '1y') return '1y';
  if (period === '5y') return '5y';
  if (period === 'max') return 'max';
  return '6mo';
}

export function parseYahooSearchQuotes(payload: unknown): CatalogItem[] {
  const root = payload as {
    quotes?: Array<{
      symbol?: string;
      shortname?: string;
      longname?: string;
      exchange?: string;
      quoteType?: string;
    }>;
  };
  if (!Array.isArray(root?.quotes)) return [];

  const seen = new Set<string>();
  const items: CatalogItem[] = [];

  for (const q of root.quotes) {
    const rawSym = q.symbol?.trim().toUpperCase();
    if (!rawSym || rawSym.length > 20) continue;
    const type = (q.quoteType || '').toUpperCase();
    if (!['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'FUTURE', 'INDEX'].includes(type)) {
      continue;
    }

    let category: AssetCategory = 'USA';
    let ticker = rawSym;
    let currency: 'R$' | 'US$' | 'pts' = 'US$';

    if (rawSym.endsWith('.SA') || q.exchange === 'SAO') {
      ticker = rawSym.replace(/\.SA$/, '');
      category = /^[A-Z]{4}11$/.test(ticker) && type === 'ETF' ? 'ETFs' : 'B3';
      currency = 'R$';
    } else if (rawSym.endsWith('.L')) {
      category = 'ETFs Irlandeses';
      currency = 'US$';
    } else if (type === 'CRYPTOCURRENCY') {
      ticker = rawSym.replace(/-USD$/, '');
      category = 'Crypto';
      currency = 'US$';
    } else if (type === 'ETF') {
      category = 'ETFs';
      currency = 'US$';
    } else if (type === 'FUTURE') {
      category = 'Commodities USA';
      currency = 'US$';
    }

    if (seen.has(ticker)) continue;
    seen.add(ticker);

    items.push({
      ticker,
      name: q.shortname || q.longname || ticker,
      category,
      source: category === 'Crypto' ? 'CoinGecko' : 'Yahoo Finance',
      defaultPrice: 0,
      defaultChange: 0,
      currency,
    });
  }

  return items;
}

export function buildTesouroSeries(
  allRows: TesouroRow[],
  spec: TesouroSpec,
  timeframe: Timeframe,
  period: ChartPeriod = '6m'
): {
  candles: CandlePoint[];
  price: number;
  change: number;
  spark: number[];
} | null {
  const matched = allRows.filter((r) => {
    if (r.tipo !== spec.tipo) return false;
    if (spec.vencimento) return r.vencimento === spec.vencimento;
    if (spec.yearMatch) return r.vencimento.endsWith(`/${spec.yearMatch}`);
    return false;
  });

  if (matched.length === 0) return null;

  // Sort oldest -> newest
  matched.sort((a, b) => a.ts - b.ts);

  // Deduplicate by Data Base
  const deduped: TesouroRow[] = [];
  let lastTs = -1;
  for (const r of matched) {
    if (r.ts !== lastTs) {
      deduped.push(r);
      lastTs = r.ts;
    }
  }

  const dailyLatest = deduped[deduped.length - 1];
  const dailyPrev = deduped.length >= 2 ? deduped[deduped.length - 2] : dailyLatest;
  const change =
    dailyPrev.puBase > 0
      ? +(((dailyLatest.puBase - dailyPrev.puBase) / dailyPrev.puBase) * 100).toFixed(2)
      : 0;

  const dailyLimit =
    period === '6m' ? 130 : period === '1y' ? 255 : period === '5y' ? 1260 : deduped.length;

  let candles: CandlePoint[] = [];
  if (timeframe === 'diario') {
    const slice = deduped.slice(-dailyLimit);
    candles = slice.map((r, idx) => {
      const prevPu = idx > 0 ? slice[idx - 1].puBase : r.puBase;
      const close = roundPrice(r.puBase);
      const open = roundPrice(prevPu);
      const high = roundPrice(Math.max(open, close, r.puCompra || close));
      const low = roundPrice(Math.min(open, close, r.puVenda || close));
      return {
        open,
        high,
        low,
        close,
        volume: 0,
        label: formatCandleDate(r.ts, 'diario'),
      };
    });
  } else {
    const bucketSource = deduped.slice(-dailyLimit);
    const buckets = new Map<string, TesouroRow[]>();
    for (const r of bucketSource) {
      const key = getBucketKey(r.ts, timeframe);
      const list = buckets.get(key) ?? [];
      list.push(r);
      buckets.set(key, list);
    }
    const grouped = Array.from(buckets.values());
    candles = grouped.map((items, idx) => {
      const first = items[0];
      const last = items[items.length - 1];
      const prevLast = idx > 0 ? grouped[idx - 1][grouped[idx - 1].length - 1].puBase : first.puBase;
      const open = roundPrice(prevLast);
      const close = roundPrice(last.puBase);
      const allHighs = items.map((x) => Math.max(x.puBase, x.puCompra || x.puBase));
      const allLows = items.map((x) => Math.min(x.puBase, x.puVenda || x.puBase));
      return {
        open,
        high: roundPrice(Math.max(open, close, ...allHighs)),
        low: roundPrice(Math.min(open, close, ...allLows)),
        close,
        volume: 0,
        label: formatCandleDate(last.ts, timeframe),
      };
    });
  }

  return {
    candles,
    price: roundPrice(dailyLatest.puBase),
    change,
    spark: deduped.slice(-14).map((r) => roundPrice(r.puBase)),
  };
}

export function buildBcbSeries(
  rows: Array<{ data: string; valor: string }>,
  timeframe: Timeframe
): {
  candles: CandlePoint[];
  price: number;
  change: number;
  spark: number[];
} | null {
  const parsed = rows
    .map((r) => ({
      ts: parseBrDate(r.data),
      val: Number(String(r.valor).replace(',', '.')),
    }))
    .filter((r) => r.ts > 0 && Number.isFinite(r.val) && r.val > 0)
    .sort((a, b) => a.ts - b.ts);

  if (parsed.length === 0) return null;

  const latest = parsed[parsed.length - 1];
  const prev = parsed.length >= 2 ? parsed[parsed.length - 2] : latest;
  const change = prev.val > 0 ? +(((latest.val - prev.val) / prev.val) * 100).toFixed(2) : 0;

  let candles: CandlePoint[] = [];
  if (timeframe === 'diario') {
    const slice = parsed.slice(-60);
    candles = slice.map((r, idx) => {
      const open = roundPrice(idx > 0 ? slice[idx - 1].val : r.val);
      const close = roundPrice(r.val);
      return {
        open,
        high: Math.max(open, close),
        low: Math.min(open, close),
        close,
        volume: 0,
        label: formatCandleDate(r.ts, 'diario'),
      };
    });
  } else {
    const buckets = new Map<string, typeof parsed>();
    for (const r of parsed) {
      const key = getBucketKey(r.ts, timeframe);
      const list = buckets.get(key) ?? [];
      list.push(r);
      buckets.set(key, list);
    }
    const grouped = Array.from(buckets.values()).slice(-60);
    candles = grouped.map((items, idx) => {
      const prevClose = idx > 0 ? grouped[idx - 1][grouped[idx - 1].length - 1].val : items[0].val;
      const open = roundPrice(prevClose);
      const close = roundPrice(items[items.length - 1].val);
      const vals = items.map((x) => roundPrice(x.val));
      return {
        open,
        high: Math.max(open, close, ...vals),
        low: Math.min(open, close, ...vals),
        close,
        volume: 0,
        label: formatCandleDate(items[items.length - 1].ts, timeframe),
      };
    });
  }

  return {
    candles,
    price: roundPrice(latest.val),
    change,
    spark: parsed.slice(-14).map((r) => roundPrice(r.val)),
  };
}
