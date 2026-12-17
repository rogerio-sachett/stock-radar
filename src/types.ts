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
  | 'Commodities USA'
  | 'Forex';

export type CategoryFilter = 'Todos' | AssetCategory;

export interface AssetItem {
  ticker: string;
  name: string;
  category: AssetCategory;
  source: string;
  currency: 'R$' | 'US$' | 'pts' | 'FX';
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
  currency: 'R$' | 'US$' | 'pts' | 'FX';
}

export interface Watchlist {
  id: string;
  namePt: string;
  nameEn: string;
  tickers: string[] | null;
}

export type ChartType = 'linha' | 'candle';
export type Timeframe = 'diario' | 'semanal' | 'mensal';
export type ChartPeriod = '6m' | '1y' | '5y' | 'max';
export type ChartTool = 'fibonacci' | 'regua' | 'tendencia' | null;
export type TesouroMetric = 'preco' | 'taxa';

export interface DrawingPoint {
  offsetFromEnd: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  p1: DrawingPoint;
  p2: DrawingPoint;
}

export interface ChartState {
  schemaVersion?: number;
  currentTicker: string;
  chartType: ChartType;
  timeframe: Timeframe;
  period: ChartPeriod;
  activeTool: ChartTool;
  showVolume: boolean;
  visibleCount: number;
  tesouroMetric?: TesouroMetric;
  trendsByTicker: Record<string, ChartDrawing[]>;
  rulersByTicker: Record<string, ChartDrawing[]>;
  fibsByTicker: Record<string, ChartDrawing[]>;
  fibByTicker?: Record<string, [number, number]>;
  trendByTicker?: Record<string, [number, number]>;
  rulerByTicker?: Record<string, [number, number]>;
}

export interface CandlePoint {
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  label: string;
}
