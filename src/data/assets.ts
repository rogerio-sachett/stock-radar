import { AssetCategory, AssetItem, CatalogItem, ChartState, Watchlist } from '../types';

export const STORAGE_KEYS = {
  theme: 'radarativos_theme',
  lang: 'radarativos_lang',
  assets: 'radarativos_list',
  watchlists: 'radarativos_watchlists',
  activeList: 'radarativos_active_list',
  activeCategory: 'radarativos_active_cat',
  expanded: 'radarativos_expanded',
  chartState: 'radarativos_chart_state',
} as const;

export const MARKET_CATEGORIES: AssetCategory[] = [
  'B3',
  'USA',
  'ETFs',
  'ETFs Irlandeses',
  'Crypto',
  'Tesouro Direto',
  'Futuros BMF',
  'Commodities USA',
];

export const SOURCE_MAP: Record<AssetCategory, string> = {
  B3: 'Yahoo Finance',
  USA: 'Yahoo Finance',
  ETFs: 'Yahoo Finance',
  'ETFs Irlandeses': 'Yahoo Finance',
  Crypto: 'CoinGecko',
  'Tesouro Direto': 'Tesouro Transparente',
  'Futuros BMF': 'Yahoo Finance / BCB',
  'Commodities USA': 'Yahoo Finance',
};

export const SOURCE_BANNERS: Record<'pt' | 'en', Record<AssetCategory, string>> = {
  pt: {
    B3: 'Fonte ativa: Yahoo Finance (.SA B3 tempo real & histórico)',
    USA: 'Fonte ativa: Yahoo Finance (NYSE / NASDAQ)',
    ETFs: 'Fonte ativa: Yahoo Finance (EUA & B3 .SA)',
    'ETFs Irlandeses': 'Fonte ativa: Yahoo Finance (LSE / UCITS .L)',
    Crypto: 'Fonte ativa: CoinGecko & Yahoo Finance (-USD)',
    'Tesouro Direto': 'Fonte ativa: Tesouro Transparente (Dados Abertos)',
    'Futuros BMF': 'Fonte ativa: Yahoo Finance (^BVSP / BRL=X) & BCB CDI',
    'Commodities USA': 'Fonte ativa: Yahoo Finance (COMEX / NYMEX / CBOT)',
  },
  en: {
    B3: 'Active source: Yahoo Finance (.SA B3 live & historical)',
    USA: 'Active source: Yahoo Finance (NYSE / NASDAQ)',
    ETFs: 'Active source: Yahoo Finance (US & B3 .SA)',
    'ETFs Irlandeses': 'Active source: Yahoo Finance (LSE / UCITS .L)',
    Crypto: 'Active source: CoinGecko & Yahoo Finance (-USD)',
    'Tesouro Direto': 'Active source: Tesouro Transparente (Open Data)',
    'Futuros BMF': 'Active source: Yahoo Finance (^BVSP / BRL=X) & BCB CDI',
    'Commodities USA': 'Active source: Yahoo Finance (COMEX / NYMEX / CBOT)',
  },
};

export const DEFAULT_ASSETS: AssetItem[] = [
  { ticker: 'PETR4', name: 'Petrobras PN', category: 'B3', source: 'brapi.dev', currency: 'R$', price: 38.42, change: 1.84, spark: [36.9, 37.2, 37.0, 37.6, 38.1, 38.42] },
  { ticker: 'VALE3', name: 'Vale ON', category: 'B3', source: 'brapi.dev', currency: 'R$', price: 59.15, change: -0.62, spark: [59.8, 59.9, 59.4, 59.5, 59.2, 59.15] },
  { ticker: 'ITUB4', name: 'Itaú Unibanco PN', category: 'B3', source: 'brapi.dev', currency: 'R$', price: 34.78, change: 0.93, spark: [34.1, 34.3, 34.2, 34.5, 34.6, 34.78] },
  { ticker: 'NVDA', name: 'NVIDIA Corp', category: 'USA', source: 'Yahoo Finance', currency: 'US$', price: 142.60, change: 2.41, spark: [137.2, 138.8, 139.4, 141.0, 141.8, 142.6] },
  { ticker: 'AAPL', name: 'Apple Inc', category: 'USA', source: 'Yahoo Finance', currency: 'US$', price: 246.85, change: 0.54, spark: [244.5, 245.1, 244.9, 246.0, 246.4, 246.85] },
  { ticker: 'IVVB11', name: 'iShares S&P 500 B3', category: 'ETFs', source: 'brapi.dev', currency: 'R$', price: 368.90, change: 1.12, spark: [363.2, 364.8, 365.5, 367.0, 368.1, 368.9] },
  { ticker: 'QQQ', name: 'Invesco QQQ Trust', category: 'ETFs', source: 'Yahoo Finance', currency: 'US$', price: 524.30, change: -0.35, spark: [526.8, 526.1, 525.4, 525.9, 524.7, 524.3] },
  { ticker: 'VWRA.L', name: 'Vanguard FTSE All-World', category: 'ETFs Irlandeses', source: 'Yahoo Finance', currency: 'US$', price: 148.20, change: 0.78, spark: [146.5, 146.9, 147.1, 147.6, 147.9, 148.2] },
  { ticker: 'CSPX.L', name: 'iShares Core S&P 500 UCITS', category: 'ETFs Irlandeses', source: 'Yahoo Finance', currency: 'US$', price: 618.40, change: 0.91, spark: [612.0, 613.5, 614.8, 616.2, 617.5, 618.4] },
  { ticker: 'BTC', name: 'Bitcoin', category: 'Crypto', source: 'CoinGecko', currency: 'US$', price: 98450.00, change: 3.26, spark: [94200, 95100, 95800, 96900, 97600, 98450] },
  { ticker: 'ETH', name: 'Ethereum', category: 'Crypto', source: 'CoinGecko', currency: 'US$', price: 3842.10, change: -1.18, spark: [3910, 3895, 3880, 3860, 3855, 3842.1] },
  { ticker: 'SELIC29', name: 'Tesouro Selic 2029', category: 'Tesouro Direto', source: 'Tesouro Transparente', currency: 'R$', price: 15842.10, change: 0.04, spark: [15810, 15818, 15824, 15830, 15836, 15842.1] },
  { ticker: 'IPCA35', name: 'Tesouro IPCA+ 2035', category: 'Tesouro Direto', source: 'Tesouro Transparente', currency: 'R$', price: 2318.45, change: 0.31, spark: [2302, 2306, 2309, 2312, 2315, 2318.45] },
  { ticker: 'WINFUT', name: 'Mini Índice Ibovespa', category: 'Futuros BMF', source: 'B3 / Investing', currency: 'pts', price: 128450, change: 0.88, spark: [126900, 127200, 127550, 127900, 128150, 128450] },
  { ticker: 'WDOFUT', name: 'Mini Dólar Comercial', category: 'Futuros BMF', source: 'B3 / Investing', currency: 'R$', price: 5.98, change: -0.42, spark: [6.04, 6.02, 6.01, 6.00, 5.99, 5.98] },
  { ticker: 'GC=F', name: 'Ouro Futuros (COMEX)', category: 'Commodities USA', source: 'Yahoo Finance', currency: 'US$', price: 2675.40, change: 0.65, spark: [2648, 2654, 2660, 2666, 2671, 2675.4] },
  { ticker: 'CL=F', name: 'Petróleo WTI (NYMEX)', category: 'Commodities USA', source: 'Yahoo Finance', currency: 'US$', price: 71.28, change: -1.12, spark: [72.4, 72.1, 71.9, 71.7, 71.5, 71.28] },
];

export const CATALOG_ITEMS: CatalogItem[] = [
  { ticker: 'WEGE3', name: 'WEG ON', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 54.20, defaultChange: 1.45 },
  { ticker: 'BBAS3', name: 'Banco do Brasil ON', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 26.85, defaultChange: 0.62 },
  { ticker: 'TAEE11', name: 'Taesa Unit', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 34.90, defaultChange: -0.18 },
  { ticker: 'PETR4', name: 'Petrobras PN', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 38.42, defaultChange: 1.84 },
  { ticker: 'VALE3', name: 'Vale ON', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 59.15, defaultChange: -0.62 },
  { ticker: 'ITUB4', name: 'Itaú Unibanco PN', category: 'B3', source: 'brapi.dev', currency: 'R$', defaultPrice: 34.78, defaultChange: 0.93 },
  { ticker: 'MSFT', name: 'Microsoft Corp', category: 'USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 448.10, defaultChange: 1.15 },
  { ticker: 'AMZN', name: 'Amazon.com Inc', category: 'USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 226.40, defaultChange: 1.72 },
  { ticker: 'GOOGL', name: 'Alphabet Inc', category: 'USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 191.30, defaultChange: -0.44 },
  { ticker: 'NVDA', name: 'NVIDIA Corp', category: 'USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 142.60, defaultChange: 2.41 },
  { ticker: 'AAPL', name: 'Apple Inc', category: 'USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 246.85, defaultChange: 0.54 },
  { ticker: 'VOO', name: 'Vanguard S&P 500 ETF', category: 'ETFs', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 556.80, defaultChange: 0.85 },
  { ticker: 'BOVA11', name: 'iShares Ibovespa B3', category: 'ETFs', source: 'brapi.dev', currency: 'R$', defaultPrice: 124.50, defaultChange: 0.72 },
  { ticker: 'IVVB11', name: 'iShares S&P 500 B3', category: 'ETFs', source: 'brapi.dev', currency: 'R$', defaultPrice: 368.90, defaultChange: 1.12 },
  { ticker: 'QQQ', name: 'Invesco QQQ Trust', category: 'ETFs', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 524.30, defaultChange: -0.35 },
  { ticker: 'VWRA.L', name: 'Vanguard FTSE All-World UCITS', category: 'ETFs Irlandeses', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 148.20, defaultChange: 0.78 },
  { ticker: 'EIMI.L', name: 'iShares Core EM IMI UCITS', category: 'ETFs Irlandeses', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 34.65, defaultChange: 0.42 },
  { ticker: 'CSPX.L', name: 'iShares Core S&P 500 UCITS', category: 'ETFs Irlandeses', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 618.40, defaultChange: 0.91 },
  { ticker: 'SOL', name: 'Solana', category: 'Crypto', source: 'CoinGecko', currency: 'US$', defaultPrice: 224.80, defaultChange: 4.12 },
  { ticker: 'LINK', name: 'Chainlink', category: 'Crypto', source: 'CoinGecko', currency: 'US$', defaultPrice: 28.45, defaultChange: 2.68 },
  { ticker: 'BTC', name: 'Bitcoin', category: 'Crypto', source: 'CoinGecko', currency: 'US$', defaultPrice: 98450.00, defaultChange: 3.26 },
  { ticker: 'ETH', name: 'Ethereum', category: 'Crypto', source: 'CoinGecko', currency: 'US$', defaultPrice: 3842.10, defaultChange: -1.18 },
  { ticker: 'SELIC29', name: 'Tesouro Selic 2029', category: 'Tesouro Direto', source: 'Tesouro Transparente', currency: 'R$', defaultPrice: 15842.10, defaultChange: 0.04 },
  { ticker: 'IPCA35', name: 'Tesouro IPCA+ 2035', category: 'Tesouro Direto', source: 'Tesouro Transparente', currency: 'R$', defaultPrice: 2318.45, defaultChange: 0.31 },
  { ticker: 'PREF27', name: 'Tesouro Prefixado 2027', category: 'Tesouro Direto', source: 'Tesouro Transparente', currency: 'R$', defaultPrice: 742.60, defaultChange: 0.19 },
  { ticker: 'WINFUT', name: 'Mini Índice Ibovespa', category: 'Futuros BMF', source: 'B3 / Investing', currency: 'pts', defaultPrice: 128450, defaultChange: 0.88 },
  { ticker: 'WDOFUT', name: 'Mini Dólar Comercial', category: 'Futuros BMF', source: 'B3 / Investing', currency: 'R$', defaultPrice: 5.98, defaultChange: -0.42 },
  { ticker: 'DI1FUT', name: 'Taxa DI Futuro', category: 'Futuros BMF', source: 'B3 / Investing', currency: 'pts', defaultPrice: 14.15, defaultChange: 0.21 },
  { ticker: 'GC=F', name: 'Ouro Futuros (COMEX)', category: 'Commodities USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 2675.40, defaultChange: 0.65 },
  { ticker: 'CL=F', name: 'Petróleo WTI (NYMEX)', category: 'Commodities USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 71.28, defaultChange: -1.12 },
  { ticker: 'ZC=F', name: 'Milho Futuros (CBOT)', category: 'Commodities USA', source: 'Yahoo Finance', currency: 'US$', defaultPrice: 446.25, defaultChange: 0.38 },
];

export const DEFAULT_WATCHLISTS: Watchlist[] = [
  { id: 'all', namePt: 'Todos os ativos', nameEn: 'All assets', tickers: null },
  {
    id: 'br',
    namePt: 'Carteira Brasil',
    nameEn: 'Brazil Portfolio',
    tickers: ['PETR4', 'VALE3', 'ITUB4', 'IVVB11', 'SELIC29', 'IPCA35', 'WINFUT', 'WDOFUT'],
  },
  {
    id: 'global',
    namePt: 'Global & ETFs',
    nameEn: 'Global & ETFs',
    tickers: ['NVDA', 'AAPL', 'QQQ', 'VWRA.L', 'CSPX.L', 'GC=F', 'CL=F'],
  },
  {
    id: 'trade',
    namePt: 'Cripto & Trade',
    nameEn: 'Crypto & Trade',
    tickers: ['BTC', 'ETH', 'WINFUT', 'WDOFUT', 'PETR4', 'NVDA'],
  },
];

export const DEFAULT_CHART_STATE: ChartState = {
  schemaVersion: 3,
  currentTicker: 'PETR4',
  chartType: 'candle',
  timeframe: 'diario',
  period: '6m',
  activeTool: null,
  showVolume: true,
  visibleCount: 130,
  tesouroMetric: 'preco',
  trendsByTicker: {},
  rulersByTicker: {},
  fibsByTicker: {},
};
