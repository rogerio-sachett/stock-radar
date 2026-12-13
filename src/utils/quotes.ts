import { AssetCategory, AssetItem, CandlePoint, Timeframe } from '../types';

export function formatPrice(currency: 'R$' | 'US$' | 'pts', val: number): string {
  if (currency === 'pts') {
    return val.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' pts';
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

export function formatAxisPrice(currency: 'R$' | 'US$' | 'pts', val: number): string {
  if (currency === 'pts') return Math.round(val).toLocaleString('pt-BR');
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

async function fetchWithTimeout(url: string, ms = 3500): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

const COINGECKO_MAP: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  LINK: 'chainlink',
};

export async function fetchLiveQuotes(
  currentAssets: AssetItem[],
  isManual: boolean
): Promise<{ assets: AssetItem[]; updatedCount: number; timestamp: string }> {
  let nextAssets = [...currentAssets];
  let updatedCount = 0;

  const b3Tickers = nextAssets
    .filter((a) => a.category === 'B3' || a.ticker === 'IVVB11' || a.ticker === 'BOVA11')
    .map((a) => a.ticker);
  const yahooTickers = nextAssets
    .filter(
      (a) =>
        ['USA', 'ETFs', 'ETFs Irlandeses', 'Commodities USA'].includes(a.category) &&
        a.ticker !== 'IVVB11' &&
        a.ticker !== 'BOVA11'
    )
    .map((a) => a.ticker);

  // 1. CoinGecko (CORS-enabled free API)
  try {
    const ids = nextAssets
      .filter((a) => COINGECKO_MAP[a.ticker])
      .map((a) => COINGECKO_MAP[a.ticker])
      .join(',');
    if (ids) {
      const res = await fetchWithTimeout(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`
      );
      if (res.ok) {
        const data = await res.json();
        nextAssets = nextAssets.map((a) => {
          const id = COINGECKO_MAP[a.ticker];
          if (id && data[id] && typeof data[id].usd === 'number') {
            updatedCount++;
            const p = +data[id].usd.toFixed(2);
            const c =
              typeof data[id].usd_24h_change === 'number'
                ? +data[id].usd_24h_change.toFixed(2)
                : a.change;
            return { ...a, price: p, change: c, spark: [...a.spark.slice(1), p] };
          }
          return a;
        });
      }
    }
  } catch {
    // Graceful fallback to cache
  }

  // 2. brapi.dev (B3 free API)
  try {
    if (b3Tickers.length > 0) {
      const res = await fetchWithTimeout(
        `https://brapi.dev/api/quote/${encodeURIComponent(b3Tickers.slice(0, 6).join(','))}?fundamental=false`
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.results)) {
          const bySym = Object.fromEntries(
            data.results.map((r: { symbol: string }) => [r.symbol, r])
          );
          nextAssets = nextAssets.map((a) => {
            const q = bySym[a.ticker] as
              | { regularMarketPrice?: number; regularMarketChangePercent?: number }
              | undefined;
            if (q && typeof q.regularMarketPrice === 'number') {
              updatedCount++;
              const p = +q.regularMarketPrice.toFixed(2);
              const c =
                typeof q.regularMarketChangePercent === 'number'
                  ? +q.regularMarketChangePercent.toFixed(2)
                  : a.change;
              return { ...a, price: p, change: c, spark: [...a.spark.slice(1), p] };
            }
            return a;
          });
        }
      }
    }
  } catch {
    // Graceful fallback to cache
  }

  // 3. Yahoo Finance v8 chart (may be blocked by CORS in browser; silent fallback)
  try {
    if (yahooTickers.length > 0) {
      const yResults = await Promise.allSettled(
        yahooTickers.slice(0, 6).map((sym) =>
          fetchWithTimeout(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`,
            2500
          ).then((r) => (r.ok ? r.json() : null))
        )
      );
      yResults.forEach((res, idx) => {
        if (
          res.status === 'fulfilled' &&
          res.value?.chart?.result?.[0]?.meta &&
          typeof res.value.chart.result[0].meta.regularMarketPrice === 'number'
        ) {
          const meta = res.value.chart.result[0].meta;
          const sym = yahooTickers[idx];
          updatedCount++;
          const p = +meta.regularMarketPrice.toFixed(2);
          const prev = meta.chartPreviousClose || p;
          const c = prev ? +(((p - prev) / prev) * 100).toFixed(2) : 0;
          nextAssets = nextAssets.map((a) =>
            a.ticker === sym
              ? { ...a, price: p, change: c, spark: [...a.spark.slice(1), p] }
              : a
          );
        }
      });
    }
  } catch {
    // Graceful fallback to cache
  }

  if (updatedCount === 0 && isManual) {
    nextAssets = nextAssets.map((a) => {
      const delta = (Math.random() - 0.48) * 0.4;
      const newPrice = Math.max(0.01, +(a.price * (1 + delta / 100)).toFixed(2));
      const newChange = +(a.change + delta).toFixed(2);
      return {
        ...a,
        price: newPrice,
        change: newChange,
        spark: [...a.spark.slice(1), newPrice],
      };
    });
  }

  const now = new Date();
  const timestamp = now.toTimeString().slice(0, 5);
  return { assets: nextAssets, updatedCount, timestamp };
}
