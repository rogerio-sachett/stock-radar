export type ThemeMode = 'light' | 'mid' | 'dark';
export type LangMode = 'pt' | 'en';
export type ViewRoute = 'dashboard' | 'catalog' | 'chart';

export type AssetCategory =
  | 'B3'
  | 'USA'
  | 'ETFs'
  | 'ETFs Irlandeses'
  | 'Crypto'
  | 'Tesouro Direto'
  | 'Futuros BMF'
  | 'Commodities USA';

export type CategoryFilter = 'Todos' | AssetCategory;

export interface AssetItem {
  ticker: string;
  name: string;
  category: AssetCategory;
  source: string;
  currency: 'R$' | 'US$' | 'pts';
  price: number;
  change: number;
  spark: number[];
}

export interface CatalogItem {
  ticker: string;
  name: string;
  category: AssetCategory;
  source: string;
  defaultPrice: number;
  defaultChange: number;
  currency: 'R$' | 'US$' | 'pts';
}

export interface Watchlist {
  id: string;
  namePt: string;
  nameEn: string;
  tickers: string[] | null;
}

export type ChartType = 'linha' | 'candle';
export type Timeframe = 'diario' | 'semanal' | 'mensal';
export type ChartTool = 'fibonacci' | 'regua' | 'tendencia' | null;

export interface ChartState {
  currentTicker: string;
  chartType: ChartType;
  timeframe: Timeframe;
  activeTool: ChartTool;
  showVolume: boolean;
  visibleCount: number;
  trendByTicker: Record<string, [number, number]>;
  rulerByTicker: Record<string, [number, number]>;
  fibByTicker: Record<string, [number, number]>;
}

export interface CandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  label: string;
}
