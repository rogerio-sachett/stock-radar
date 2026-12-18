import type {
  AssetCategory,
  CandlePoint,
  CatalogItem,
  ChartPeriod,
  TesouroMetric,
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
  SELIC26: { tipo: 'Tesouro Selic', vencimento: '01/03/2026' },
  SELIC27: { tipo: 'Tesouro Selic', vencimento: '01/03/2027' },
  SELIC28: { tipo: 'Tesouro Selic', vencimento: '01/03/2028' },
  SELIC29: { tipo: 'Tesouro Selic', vencimento: '01/03/2029' },
  SELIC31: { tipo: 'Tesouro Selic', vencimento: '01/03/2031' },
  IPCA26: { tipo: 'Tesouro IPCA+', vencimento: '15/08/2026' },
  IPCA29: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2029' },
  IPCA32: { tipo: 'Tesouro IPCA+', vencimento: '15/08/2032' },
  IPCA35: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2035' },
  IPCA40: { tipo: 'Tesouro IPCA+', vencimento: '15/08/2040' },
  IPCA45: { tipo: 'Tesouro IPCA+', vencimento: '15/05/2045' },
  IPCA50: { tipo: 'Tesouro IPCA+', vencimento: '15/08/2050' },
  PREF26: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2026' },
  PREF27: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2027' },
  PREF28: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2028' },
  PREF29: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2029' },
  PREF31: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2031' },
  PREF32: { tipo: 'Tesouro Prefixado', vencimento: '01/01/2032' },
};

export function sanitizeTicker(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ').toUpperCase();
  if (!/^[A-Z0-9.=^+\- ]{1,32}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function resolveCoinGeckoId(ticker: string): string | null {
  const upper = ticker.trim().toUpperCase();
  return COINGECKO_ID_MAP[upper] ?? null;
}

export function resolveTesouroSpec(ticker: string): TesouroSpec | null {
  const upper = ticker.trim().replace(/\s+/g, ' ').toUpperCase();
  if (TESOURO_KNOWN_MAP[upper]) return TESOURO_KNOWN_MAP[upper];

  // Compact canonical codes: SELIC29, IPCA35, IPCAJ45, PREF27, PREFJ31, RENDA64, EDUCA35, IGPM31
  const compactMatch = upper.match(
    /^(SELIC|IPCAJ|IPCA|PREFJ|PREF|RENDA|EDUCA|IGPM)(\d{2}|\d{4})$/
  );
  if (compactMatch) {
    const prefix = compactMatch[1];
    const yrRaw = compactMatch[2];
    const year = yrRaw.length === 4 ? yrRaw : `20${yrRaw}`;
    if (prefix === 'SELIC') return { tipo: 'Tesouro Selic', yearMatch: year };
    if (prefix === 'IPCA') return { tipo: 'Tesouro IPCA+', yearMatch: year };
    if (prefix === 'IPCAJ') {
      return { tipo: 'Tesouro IPCA+ com Juros Semestrais', yearMatch: year };
    }
    if (prefix === 'PREF') return { tipo: 'Tesouro Prefixado', yearMatch: year };
    if (prefix === 'PREFJ') {
      return { tipo: 'Tesouro Prefixado com Juros Semestrais', yearMatch: year };
    }
    if (prefix === 'RENDA') {
      return { tipo: 'Tesouro Renda+ Aposentadoria Extra', yearMatch: year };
    }
    if (prefix === 'EDUCA') return { tipo: 'Tesouro Educa+', yearMatch: year };
    if (prefix === 'IGPM') {
      return { tipo: 'Tesouro IGPM+ com Juros Semestrais', yearMatch: year };
    }
  }

  // Human-readable inputs: "IPCA+ 2032", "TESOURO IPCA+ 2035", "IPCA+ JUROS 2045", "RENDA+ 2060"
  const yearMatch = upper.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const year = yearMatch[1];
    const hasJuros = upper.includes('JUROS') || upper.includes('SEMEST');
    if (upper.includes('SELIC')) return { tipo: 'Tesouro Selic', yearMatch: year };
    if (upper.includes('IPCA')) {
      return {
        tipo: hasJuros ? 'Tesouro IPCA+ com Juros Semestrais' : 'Tesouro IPCA+',
        yearMatch: year,
      };
    }
    if (upper.includes('PREFIX') || upper.includes('PREF')) {
      return {
        tipo: hasJuros
          ? 'Tesouro Prefixado com Juros Semestrais'
          : 'Tesouro Prefixado',
        yearMatch: year,
      };
    }
    if (upper.includes('RENDA')) {
      return { tipo: 'Tesouro Renda+ Aposentadoria Extra', yearMatch: year };
    }
    if (upper.includes('EDUCA')) return { tipo: 'Tesouro Educa+', yearMatch: year };
    if (upper.includes('IGPM')) {
      return { tipo: 'Tesouro IGPM+ com Juros Semestrais', yearMatch: year };
    }
  }

  return null;
}

const CURRENCY_PAIR_RE =
  /^(EUR|USD|GBP|JPY|CHF|AUD|CAD|NZD|BRL|CNY|MXN|ARS|CLP|TRY|ZAR|SEK|NOK){2}$/;

export function isForexTicker(
  ticker: string,
  category?: AssetCategory | string
): boolean {
  const upper = ticker.trim().toUpperCase();
  if (category === 'Forex') return true;
  if (upper === 'DXY' || upper === 'DX-Y.NYB' || upper.endsWith('=X')) {
    return true;
  }
  return CURRENCY_PAIR_RE.test(upper);
}

export function resolveYahooSymbol(
  ticker: string,
  category?: AssetCategory | string
): string | null {
  const upper = ticker.trim().toUpperCase();

  if (upper === 'WINFUT') return '^BVSP';
  if (upper === 'WDOFUT') return 'BRL=X';
  if (upper === 'DXY') return 'DX-Y.NYB';
  if (upper === 'DI1FUT') return null; // Handled by BCB SGS 4389
  if (resolveTesouroSpec(upper)) return null; // Handled by Tesouro Transparente

  if (category === 'Crypto' || COINGECKO_ID_MAP[upper]) {
    return `${upper}-USD`;
  }

  if (upper.endsWith('=X')) {
    return upper;
  }

  if (category === 'Forex' || CURRENCY_PAIR_RE.test(upper)) {
    return `${upper}=X`;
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

function roundPrice(val: number, isFx = false): number {
  if (!Number.isFinite(val)) return 0;
  if (isFx && val < 20) return +val.toFixed(4);
  if (val >= 100) return +val.toFixed(2);
  if (val >= 1) return +val.toFixed(2);
  return +val.toFixed(4);
}

export function parseYahooChartPayload(
  payload: unknown,
  timeframe: Timeframe,
  isFx = false
): {
  candles: CandlePoint[];
  price: number;
  change: number | null;
  spark: number[];
  granularity?: string;
} | null {
  const root = payload as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        meta?: {
          regularMarketPrice?: number;
          previousClose?: number;
          chartPreviousClose?: number;
          dataGranularity?: string;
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
      open: roundPrice(openRaw, isFx),
      high: roundPrice(Math.max(highRaw, openRaw, closeRaw), isFx),
      low: roundPrice(Math.min(lowRaw, openRaw, closeRaw), isFx),
      close: roundPrice(closeRaw, isFx),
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
      ? roundPrice(meta.regularMarketPrice, isFx)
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
  return {
    candles,
    price,
    change,
    spark,
    granularity: meta?.dataGranularity,
  };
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
  taxaCompra: number;
  taxaVenda: number;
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

    const taxaCompra = parseBrNum(parts[3]);
    const taxaVenda = parseBrNum(parts[4]);
    const puCompra = parseBrNum(parts[5]);
    const puVenda = parseBrNum(parts[6]);
    const puBase = parseBrNum(parts[7]) || puVenda || puCompra;
    if (puBase <= 0) continue;

    rows.push({
      tipo,
      vencimento,
      dataBase,
      ts,
      taxaCompra,
      taxaVenda,
      puCompra,
      puVenda,
      puBase,
    });
  }
  return rows;
}

export function periodToYahooRange(period: ChartPeriod): string {
  if (period === '1y') return '1y';
  if (period === '5y') return '5y';
  if (period === 'max') return 'max';
  return '6mo';
}

export function timeframeToYahooInterval(timeframe: Timeframe): '1d' | '1wk' | '1mo' {
  if (timeframe === 'semanal') return '1wk';
  if (timeframe === 'mensal') return '1mo';
  return '1d';
}

export function buildYahooChartUrl(
  yahooSym: string,
  timeframe: Timeframe,
  period: ChartPeriod = '6m',
  rangeOverride?: string
): string {
  const interval = timeframeToYahooInterval(timeframe);
  const base = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    yahooSym
  )}`;
  if (rangeOverride) {
    return `${base}?range=${encodeURIComponent(rangeOverride)}&interval=${interval}`;
  }
  if (period === 'max') {
    // Yahoo Finance silently downgrades range=max to 1mo/3mo when interval is 1d/1wk.
    // Using period1=0&period2=now preserves the requested daily/weekly candle granularity.
    const nowSec = Math.floor(Date.now() / 1000);
    return `${base}?period1=0&period2=${nowSec}&interval=${interval}`;
  }
  return `${base}?range=${periodToYahooRange(period)}&interval=${interval}`;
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
    if (
      !['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'FUTURE', 'INDEX', 'CURRENCY'].includes(
        type
      )
    ) {
      continue;
    }

    let category: AssetCategory = 'USA';
    let ticker = rawSym;
    let currency: 'R$' | 'US$' | 'pts' | 'FX' = 'US$';
    let defaultName = q.shortname || q.longname || rawSym;

    if (
      type === 'CURRENCY' ||
      rawSym.endsWith('=X') ||
      rawSym === 'DX-Y.NYB'
    ) {
      category = 'Forex';
      if (rawSym === 'BRL=X') {
        ticker = 'USDBRL';
        defaultName = q.shortname || q.longname || 'USD / BRL';
        currency = 'FX';
      } else if (rawSym === 'DX-Y.NYB') {
        ticker = 'DXY';
        defaultName = q.shortname || q.longname || 'US Dollar Index';
        currency = 'pts';
      } else {
        ticker = rawSym.replace(/=X$/, '');
        currency = 'FX';
      }
    } else if (rawSym.endsWith('.SA') || q.exchange === 'SAO') {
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
      name: defaultName || ticker,
      category,
      source:
        category === 'Crypto'
          ? 'CoinGecko'
          : category === 'Forex'
            ? 'Yahoo Finance (FX)'
            : 'Yahoo Finance',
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
  period: ChartPeriod = '6m',
  metric: TesouroMetric = 'preco'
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

  const isRate = metric === 'taxa';
  const mainVal = (r: TesouroRow) =>
    isRate
      ? r.taxaCompra !== 0 || r.taxaVenda === 0
        ? r.taxaCompra
        : r.taxaVenda
      : r.puBase;
  const highVal = (r: TesouroRow, base: number) =>
    isRate
      ? Math.max(base, r.taxaVenda || base, r.taxaCompra || base)
      : r.puCompra || base;
  const lowVal = (r: TesouroRow, base: number) =>
    isRate
      ? Math.min(base, r.taxaCompra || base, r.taxaVenda || base)
      : r.puVenda || base;
  const fmt = (v: number) => (isRate ? +v.toFixed(2) : roundPrice(v));

  const dailyLatest = deduped[deduped.length - 1];
  const dailyPrev = deduped.length >= 2 ? deduped[deduped.length - 2] : dailyLatest;
  const latestVal = mainVal(dailyLatest);
  const prevVal = mainVal(dailyPrev);
  const change =
    prevVal > 0
      ? +(((latestVal - prevVal) / prevVal) * 100).toFixed(2)
      : 0;

  const dailyLimit =
    period === '6m' ? 130 : period === '1y' ? 255 : period === '5y' ? 1260 : deduped.length;

  let candles: CandlePoint[] = [];
  if (timeframe === 'diario') {
    const slice = deduped.slice(-dailyLimit);
    candles = slice.map((r, idx) => {
      const prev = idx > 0 ? mainVal(slice[idx - 1]) : mainVal(r);
      const close = fmt(mainVal(r));
      const open = fmt(prev);
      const high = fmt(Math.max(open, close, highVal(r, close)));
      const low = fmt(Math.min(open, close, lowVal(r, close)));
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
      const prevLast =
        idx > 0
          ? mainVal(grouped[idx - 1][grouped[idx - 1].length - 1])
          : mainVal(first);
      const open = fmt(prevLast);
      const close = fmt(mainVal(last));
      const allHighs = items.map((x) => {
        const v = mainVal(x);
        return Math.max(v, highVal(x, v));
      });
      const allLows = items.map((x) => {
        const v = mainVal(x);
        return Math.min(v, lowVal(x, v));
      });
      return {
        open,
        high: fmt(Math.max(open, close, ...allHighs)),
        low: fmt(Math.min(open, close, ...allLows)),
        close,
        volume: 0,
        label: formatCandleDate(last.ts, timeframe),
      };
    });
  }

  return {
    candles,
    price: fmt(latestVal),
    change,
    spark: deduped.slice(-14).map((r) => fmt(mainVal(r))),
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

export function formatTesouroTicker(tipo: string, vencimento: string): string {
  const yearMatch = vencimento.match(/(\d{4})$/);
  const yy = yearMatch ? yearMatch[1].slice(-2) : '00';
  if (tipo === 'Tesouro Selic') return `SELIC${yy}`;
  if (tipo === 'Tesouro Prefixado') return `PREF${yy}`;
  if (tipo === 'Tesouro Prefixado com Juros Semestrais') return `PREFJ${yy}`;
  if (tipo === 'Tesouro IPCA+') return `IPCA${yy}`;
  if (tipo === 'Tesouro IPCA+ com Juros Semestrais') return `IPCAJ${yy}`;
  if (tipo === 'Tesouro Renda+ Aposentadoria Extra') return `RENDA${yy}`;
  if (tipo === 'Tesouro Educa+') return `EDUCA${yy}`;
  if (tipo === 'Tesouro IGPM+ com Juros Semestrais') return `IGPM${yy}`;
  return `TD${yy}`;
}

export function formatTesouroDisplayName(tipo: string, vencimento: string): string {
  const yearMatch = vencimento.match(/(\d{4})$/);
  const year = yearMatch ? yearMatch[1] : vencimento;
  const shortTipo = tipo.replace(' Aposentadoria Extra', '');
  return `${shortTipo} ${year} (${vencimento})`;
}

const TESOURO_SEED_PAIRS: Array<[string, string, number]> = [
  ['Tesouro Selic', '01/03/2027', 20497.79],
  ['Tesouro Selic', '01/03/2028', 20487.38],
  ['Tesouro Selic', '01/03/2029', 20472.51],
  ['Tesouro Selic', '01/03/2031', 20398.55],
  ['Tesouro IPCA+', '15/05/2029', 4050.11],
  ['Tesouro IPCA+', '15/08/2032', 3158.99],
  ['Tesouro IPCA+', '15/05/2035', 2594.04],
  ['Tesouro IPCA+', '15/08/2040', 1842.42],
  ['Tesouro IPCA+', '15/05/2045', 1332.29],
  ['Tesouro IPCA+', '15/08/2050', 919.04],
  ['Tesouro IPCA+ com Juros Semestrais', '15/08/2030', 4678.65],
  ['Tesouro IPCA+ com Juros Semestrais', '15/08/2032', 4551.71],
  ['Tesouro IPCA+ com Juros Semestrais', '15/05/2035', 4374.42],
  ['Tesouro IPCA+ com Juros Semestrais', '15/05/2037', 4337.69],
  ['Tesouro IPCA+ com Juros Semestrais', '15/08/2040', 4363.76],
  ['Tesouro IPCA+ com Juros Semestrais', '15/05/2045', 4216.77],
  ['Tesouro IPCA+ com Juros Semestrais', '15/08/2050', 4212.37],
  ['Tesouro IPCA+ com Juros Semestrais', '15/05/2055', 4107.99],
  ['Tesouro IPCA+ com Juros Semestrais', '15/08/2060', 4132.96],
  ['Tesouro Prefixado', '01/01/2027', 993.41],
  ['Tesouro Prefixado', '01/01/2028', 873.42],
  ['Tesouro Prefixado', '01/01/2029', 766.95],
  ['Tesouro Prefixado', '01/01/2031', 584.13],
  ['Tesouro Prefixado', '01/01/2032', 508.09],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2027', 1041.86],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2029', 982.71],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2031', 924.08],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2033', 876.92],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2035', 843.02],
  ['Tesouro Prefixado com Juros Semestrais', '01/01/2037', 819.98],
  ['Tesouro IGPM+ com Juros Semestrais', '01/01/2031', 8217.6],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2049', 2065.58],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2054', 1464.87],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2059', 1041.55],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2064', 735.32],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2069', 517.57],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2074', 363.96],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2079', 254.72],
  ['Tesouro Renda+ Aposentadoria Extra', '15/12/2084', 179.47],
  ['Tesouro Educa+', '15/12/2030', 3421.57],
  ['Tesouro Educa+', '15/12/2031', 4030.27],
  ['Tesouro Educa+', '15/12/2032', 3735.59],
  ['Tesouro Educa+', '15/12/2033', 3464.44],
  ['Tesouro Educa+', '15/12/2034', 3215.05],
  ['Tesouro Educa+', '15/12/2035', 2985.08],
  ['Tesouro Educa+', '15/12/2036', 2778.31],
  ['Tesouro Educa+', '15/12/2037', 2593.04],
  ['Tesouro Educa+', '15/12/2038', 2422.79],
  ['Tesouro Educa+', '15/12/2039', 2267.95],
  ['Tesouro Educa+', '15/12/2040', 2124.88],
  ['Tesouro Educa+', '15/12/2041', 1990.7],
  ['Tesouro Educa+', '15/12/2042', 1864.44],
  ['Tesouro Educa+', '15/12/2043', 1742.67],
  ['Tesouro Educa+', '15/12/2044', 1629.58],
  ['Tesouro Educa+', '15/12/2045', 1519.89],
  ['Tesouro Educa+', '15/12/2046', 1419.96],
  ['Tesouro Educa+', '15/12/2047', 1324.7],
  ['Tesouro Educa+', '15/12/2048', 1235.83],
];

export const TESOURO_CATALOG_SEED: CatalogItem[] = TESOURO_SEED_PAIRS.map(
  ([tipo, vencimento, defaultPrice]) => ({
    ticker: formatTesouroTicker(tipo, vencimento),
    name: formatTesouroDisplayName(tipo, vencimento),
    category: 'Tesouro Direto',
    source: 'Tesouro Transparente',
    defaultPrice,
    defaultChange: 0.05,
    currency: 'R$',
  })
);

export function extractTesouroCatalog(allRows: TesouroRow[]): CatalogItem[] {
  if (allRows.length === 0) return TESOURO_CATALOG_SEED;

  let maxTs = 0;
  const byBond = new Map<
    string,
    { latest: TesouroRow; prev: TesouroRow | null }
  >();

  for (const row of allRows) {
    if (row.ts > maxTs) maxTs = row.ts;
    const key = `${row.tipo}|${row.vencimento}`;
    const existing = byBond.get(key);
    if (!existing) {
      byBond.set(key, { latest: row, prev: null });
    } else if (row.ts > existing.latest.ts) {
      existing.prev = existing.latest;
      existing.latest = row;
    } else if (
      row.ts < existing.latest.ts &&
      (!existing.prev || row.ts > existing.prev.ts)
    ) {
      existing.prev = row;
    }
  }

  const activeThreshold = maxTs - 60 * 24 * 60 * 60 * 1000;
  const entries = Array.from(byBond.values()).sort((a, b) => {
    const aActive = a.latest.ts >= activeThreshold ? 1 : 0;
    const bActive = b.latest.ts >= activeThreshold ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return parseBrDate(a.latest.vencimento) - parseBrDate(b.latest.vencimento);
  });

  const seenTickers = new Set<string>();
  const items: CatalogItem[] = [];

  for (const { latest, prev } of entries) {
    const ticker = formatTesouroTicker(latest.tipo, latest.vencimento);
    if (seenTickers.has(ticker)) continue;
    seenTickers.add(ticker);

    const isMatured = latest.ts < activeThreshold;
    const chg =
      prev && prev.puBase > 0
        ? +(((latest.puBase - prev.puBase) / prev.puBase) * 100).toFixed(2)
        : 0;
    const baseName = formatTesouroDisplayName(latest.tipo, latest.vencimento);

    items.push({
      ticker,
      name: isMatured ? `${baseName} · vencido` : baseName,
      category: 'Tesouro Direto',
      source: 'Tesouro Transparente',
      defaultPrice: roundPrice(latest.puBase),
      defaultChange: chg,
      currency: 'R$',
    });
  }

  return items;
}

function normalizeSearchStr(val: string): string {
  return val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function sameDigits(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return a.split('').sort().join('') === b.split('').sort().join('');
}

export function isTesouroQuery(query: string): boolean {
  const n = normalizeSearchStr(query);
  return /\b(tesouro|ipca|selic|pref|prefixado|renda|educa|igpm|ntnb|ltn|lft)\b/.test(
    n
  ) || /^(ipca|selic|pref|renda|educa|igpm)/.test(n);
}

export function searchTesouroCatalog(
  catalog: CatalogItem[],
  query: string
): CatalogItem[] {
  const normQ = normalizeSearchStr(query.trim());
  if (!normQ) return catalog.filter((c) => c.category === 'Tesouro Direto');

  const rawTokens = normQ
    .replace(/[+/._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (rawTokens.length === 0) return [];

  const tesouroItems = catalog.filter((c) => c.category === 'Tesouro Direto');
  const fullMatches: Array<{ item: CatalogItem; score: number }> = [];
  const partialMatches: Array<{ item: CatalogItem; score: number }> = [];

  for (const item of tesouroItems) {
    const hay = normalizeSearchStr(`${item.ticker} ${item.name}`);
    const hayClean = hay.replace(/[+/._()-]+/g, ' ');
    const isMatured = hay.includes('vencido');
    const yearMatch = item.name.match(/\b(20\d{2})\b/);
    const itemYear = yearMatch ? yearMatch[1] : '';

    let matchedCount = 0;
    let score = isMatured ? 0 : 30;

    for (const tok of rawTokens) {
      if (hay.includes(tok) || hayClean.includes(tok)) {
        matchedCount++;
        score += tok.length >= 4 ? 120 : 80;
        if (item.ticker.toLowerCase().includes(tok)) score += 35;
      } else if (/^\d{4}$/.test(tok) && itemYear) {
        if (sameDigits(tok, itemYear)) {
          score += 55; // Catch transposed digits like 2023 <-> 2032
        } else {
          const diff = Math.abs(Number(tok) - Number(itemYear));
          if (diff <= 6) score += Math.max(5, 30 - diff * 4);
        }
      }
    }

    if (!normQ.includes('juros') && !hay.includes('juros')) {
      score += 15;
    }

    if (matchedCount === rawTokens.length) {
      fullMatches.push({ item, score });
    } else if (matchedCount > 0) {
      partialMatches.push({ item, score });
    }
  }

  if (fullMatches.length > 0) {
    return fullMatches
      .sort((a, b) => b.score - a.score)
      .slice(0, 25)
      .map((x) => x.item);
  }

  return partialMatches
    .sort((a, b) => b.score - a.score)
    .slice(0, 20)
    .map((x) => x.item);
}

