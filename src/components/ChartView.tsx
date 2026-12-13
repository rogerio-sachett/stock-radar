import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CandlestickChart,
  Layers,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Plus,
  Ruler,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { getT } from '../i18n/translations';
import {
  AssetItem,
  ChartState,
  ChartTool,
  ChartType,
  LangMode,
  ThemeMode,
  Timeframe,
} from '../types';
import { setOrientationMode } from '../utils/androidBridge';
import {
  formatAxisPrice,
  formatChange,
  formatPrice,
  generateSeries,
  getCategoryShortLabel,
} from '../utils/quotes';
import { MenuPanel } from './MenuPanel';

interface ChartViewProps {
  assets: AssetItem[];
  chartState: ChartState;
  theme: ThemeMode;
  lang: LangMode;
  onSetTheme: (mode: ThemeMode) => void;
  onSetLang: (lang: LangMode) => void;
  onResetAll: () => void;
  onUpdateChartState: (updater: (prev: ChartState) => ChartState) => void;
  onBack: () => void;
}

export function ChartView({
  assets,
  chartState,
  theme,
  lang,
  onSetTheme,
  onSetLang,
  onResetAll,
  onUpdateChartState,
  onBack,
}: ChartViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pendingPoint, setPendingPoint] = useState<number | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: 540,
    h: 256,
  });

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartCountRef = useRef<number>(chartState.visibleCount);

  const t = getT(lang);

  const currentAsset = useMemo(() => {
    return (
      assets.find((a) => a.ticker === chartState.currentTicker) ||
      assets[0] || {
        ticker: 'PETR4',
        name: 'Petrobras PN',
        category: 'B3' as const,
        source: 'brapi.dev',
        currency: 'R$' as const,
        price: 38.42,
        change: 1.84,
        spark: [37, 38.42],
      }
    );
  }, [assets, chartState.currentTicker]);

  const series = useMemo(
    () =>
      generateSeries(
        currentAsset.price,
        chartState.timeframe,
        chartState.visibleCount
      ),
    [currentAsset.price, chartState.timeframe, chartState.visibleCount]
  );

  const rulerPoints =
    chartState.rulerByTicker[currentAsset.ticker] || ([4, 18] as [number, number]);
  const trendPoints =
    chartState.trendByTicker[currentAsset.ticker] || ([2, 20] as [number, number]);
  const fibPoints = chartState.fibByTicker[currentAsset.ticker] || null;

  const setRangeCount = (nextCount: number) => {
    const maxForTf =
      chartState.timeframe === 'diario'
        ? 60
        : chartState.timeframe === 'semanal'
          ? 48
          : 36;
    const clamped = Math.min(maxForTf, Math.max(8, Math.round(nextCount)));
    if (clamped !== chartState.visibleCount) {
      onUpdateChartState((prev) => ({ ...prev, visibleCount: clamped }));
    }
  };

  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setRangeCount(chartState.visibleCount + (e.deltaY > 0 ? 4 : -4));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  });

  useEffect(() => {
    return () => {
      setOrientationMode('portrait');
    };
  }, []);

  const handleToggleMaximize = async () => {
    const next = !isMaximized;
    setIsMaximized(next);
    try {
      if (next) {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
        await setOrientationMode('landscape');
      } else {
        await setOrientationMode('portrait');
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      }
    } catch {
      // Safe fallback in sandboxed iframe
    }
  };

  const handlePointClick = (idx: number) => {
    const tool = chartState.activeTool;
    if (!tool) {
      setHoveredIdx(idx);
      return;
    }
    if (pendingPoint === null) {
      setPendingPoint(idx);
      return;
    }
    const pair: [number, number] = [pendingPoint, idx];
    setPendingPoint(null);
    onUpdateChartState((prev) => {
      if (tool === 'regua') {
        return {
          ...prev,
          rulerByTicker: { ...prev.rulerByTicker, [currentAsset.ticker]: pair },
        };
      }
      if (tool === 'tendencia') {
        return {
          ...prev,
          trendByTicker: { ...prev.trendByTicker, [currentAsset.ticker]: pair },
        };
      }
      return {
        ...prev,
        fibByTicker: { ...prev.fibByTicker, [currentAsset.ticker]: pair },
      };
    });
  };

  const handleToolToggle = (tool: Exclude<ChartTool, null>) => {
    setPendingPoint(null);
    onUpdateChartState((prev) => ({
      ...prev,
      activeTool: prev.activeTool === tool ? null : tool,
    }));
  };

  const handleClearTools = () => {
    setPendingPoint(null);
    onUpdateChartState((prev) => {
      const nextFib = { ...prev.fibByTicker };
      delete nextFib[currentAsset.ticker];
      return {
        ...prev,
        activeTool: null,
        fibByTicker: nextFib,
      };
    });
  };

  const isUp = currentAsset.change >= 0;
  const lastCandle = series[series.length - 1];
  const inspectedCandle =
    hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;

  // Chart SVG dimensions & logarithmic Y-scale math matched 1:1 to container
  const W = Math.max(280, containerSize.w);
  const H = Math.max(200, containerSize.h);
  const padX = 10;
  const padRight = 64;
  const padY = 16;
  const plotW = W - padX - padRight;
  const plotRight = W - padRight;
  const priceBottom = chartState.showVolume ? H - 54 : H - padY;
  const priceHeight = Math.max(60, priceBottom - padY);

  const allHigh = Math.max(...series.map((d) => d.high));
  const allLow = Math.min(...series.map((d) => d.low));
  const logHigh = Math.log(Math.max(0.0001, allHigh));
  const logLow = Math.log(Math.max(0.0001, allLow));
  const logRange = logHigh - logLow || 0.01;

  const yOf = (val: number) =>
    padY + ((logHigh - Math.log(Math.max(0.0001, val))) / logRange) * priceHeight;
  const xOf = (idx: number) =>
    padX + (idx / Math.max(1, series.length - 1)) * plotW;

  // Compute Ruler stats if active
  const rulerI1 = Math.min(series.length - 1, Math.max(0, rulerPoints[0]));
  const rulerI2 = Math.min(series.length - 1, Math.max(0, rulerPoints[1]));
  const rulerP1 = series[rulerI1];
  const rulerP2 = series[rulerI2];
  const rulerDiffPct =
    rulerP1 && rulerP2 ? ((rulerP2.close - rulerP1.close) / rulerP1.close) * 100 : 0;
  const rulerPeriods = Math.abs(rulerI2 - rulerI1);
  const rulerIsUp = rulerDiffPct >= 0;

  // Compute Fibonacci levels
  let fibHigh = allHigh;
  let fibLow = allLow;
  if (Array.isArray(fibPoints) && fibPoints.length === 2) {
    const f1 = Math.min(series.length - 1, Math.max(0, fibPoints[0]));
    const f2 = Math.min(series.length - 1, Math.max(0, fibPoints[1]));
    const slice = series.slice(Math.min(f1, f2), Math.max(f1, f2) + 1);
    if (slice.length > 0) {
      fibHigh = Math.max(...slice.map((s) => s.high));
      fibLow = Math.min(...slice.map((s) => s.low));
    }
  }
  const fibRange = fibHigh - fibLow || allHigh - allLow || 1;
  const fibLevels = [
    { pct: 0, label: '0%', color: 'var(--ra-primary)' },
    { pct: 0.236, label: '23.6%', color: 'var(--ra-secondary)' },
    { pct: 0.382, label: '38.2%', color: 'var(--ra-secondary)' },
    { pct: 0.5, label: '50.0%', color: 'var(--ra-primary)' },
    { pct: 0.618, label: '61.8%', color: 'var(--ra-secondary)' },
    { pct: 1, label: '100%', color: 'var(--ra-primary)' },
  ];

  const maxVol = Math.max(...series.map((d) => d.volume)) || 1;
  const volTop = H - 44;
  const volH = 38;
  const stepV = plotW / series.length;
  const barW = Math.max(2, stepV * 0.62);

  const linePts = series.map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.close).toFixed(1)}`).join(' ');
  const areaPts = `${padX},${priceBottom} ${linePts} ${plotRight},${priceBottom}`;

  const toolHintText =
    pendingPoint !== null
      ? t.pendingSecondPoint
      : chartState.activeTool
        ? t.hints[chartState.activeTool]
        : t.hints.none;

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-10">
      <div className="max-w-5xl mx-auto">
        {/* Contextual Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                aria-label={t.backToDash}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-headline text-xl font-semibold text-[var(--ra-on-surface)] truncate">
                    {currentAsset.ticker}
                  </h1>
                  <span className="text-[11px] font-medium text-[var(--ra-secondary)] whitespace-nowrap">
                    {getCategoryShortLabel(currentAsset.category, lang)}
                  </span>
                </div>
                <p className="text-xs text-[var(--ra-on-surface-variant)] truncate">
                  {currentAsset.name} · {currentAsset.source}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Selecionar ativo"
                value={currentAsset.ticker}
                onChange={(e) => {
                  setPendingPoint(null);
                  setHoveredIdx(null);
                  onUpdateChartState((prev) => ({
                    ...prev,
                    currentTicker: e.target.value,
                  }));
                }}
                className="rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-2.5 py-1.5 font-mono text-xs text-[var(--ra-on-surface)] focus:border-[var(--ra-secondary)] focus:outline-none"
              >
                {assets.map((a) => (
                  <option key={a.ticker} value={a.ticker}>
                    {a.ticker}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="hamburger-menu"
                aria-label="Menu"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ra-surface-low)] text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors shrink-0"
              >
                <Menu className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <MenuPanel
            open={menuOpen}
            theme={theme}
            lang={lang}
            onSetTheme={onSetTheme}
            onSetLang={onSetLang}
            onResetAll={() => {
              onResetAll();
              setMenuOpen(false);
            }}
          />
        </header>

        <main className="px-4 lg:px-6 pt-5 flex flex-col gap-4">
          {/* Current Quote Block */}
          <section className="flex items-start justify-between gap-4">
            <div>
              <p className="font-display tabular-nums text-3xl sm:text-4xl font-bold text-[var(--ra-on-surface)] tracking-tight">
                {formatPrice(currentAsset.currency, currentAsset.price)}
              </p>
              <p className="font-mono tabular-nums text-xs text-[var(--ra-on-surface-variant)] mt-1">
                {inspectedCandle
                  ? `${inspectedCandle.label} · F: ${formatPrice(currentAsset.currency, inspectedCandle.close)} · Vol: ${inspectedCandle.volume}`
                  : t.readoutDefault}
              </p>
            </div>
            <span
              className={`font-mono tabular-nums text-sm font-medium rounded-lg px-3 py-1 ${
                isUp
                  ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                  : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
              }`}
            >
              {formatChange(currentAsset.change)}
            </span>
          </section>

          {/* Chart Type & Timeframe Controls */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div
              role="tablist"
              aria-label="Tipo de gráfico"
              className="grid grid-cols-2 rounded-xl bg-[var(--ra-surface-container)] p-1"
            >
              {(
                [
                  { id: 'linha', label: t.linha, Icon: TrendingUp },
                  { id: 'candle', label: t.candle, Icon: CandlestickChart },
                ] as { id: ChartType; label: string; Icon: typeof TrendingUp }[]
              ).map(({ id, label, Icon }) => {
                const active = chartState.chartType === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() =>
                      onUpdateChartState((prev) => ({ ...prev, chartType: id }))
                    }
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)]'
                        : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div
              role="tablist"
              aria-label="Período do gráfico"
              className="grid grid-cols-3 rounded-xl bg-[var(--ra-surface-container)] p-1"
            >
              {(
                [
                  { id: 'diario', label: t.diario },
                  { id: 'semanal', label: t.semanal },
                  { id: 'mensal', label: t.mensal },
                ] as { id: Timeframe; label: string }[]
              ).map(({ id, label }) => {
                const active = chartState.timeframe === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() =>
                      onUpdateChartState((prev) => ({ ...prev, timeframe: id }))
                    }
                    className={`rounded-lg py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--ra-surface-lowest)] text-[var(--ra-on-surface)] shadow-sm'
                        : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Chart Tools Toolbar */}
          <section
            aria-label="Ferramentas de análise"
            className="flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                aria-pressed={chartState.activeTool === 'fibonacci'}
                onClick={() => handleToolToggle('fibonacci')}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  chartState.activeTool === 'fibonacci'
                    ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)]'
                    : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.fibonacci}</span>
              </button>

              <button
                type="button"
                aria-pressed={chartState.activeTool === 'regua'}
                onClick={() => handleToolToggle('regua')}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  chartState.activeTool === 'regua'
                    ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)]'
                    : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.regua}</span>
              </button>

              <button
                type="button"
                aria-pressed={chartState.activeTool === 'tendencia'}
                onClick={() => handleToolToggle('tendencia')}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  chartState.activeTool === 'tendencia'
                    ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)]'
                    : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.tendencia}</span>
              </button>

              <button
                type="button"
                aria-pressed={chartState.showVolume}
                onClick={() =>
                  onUpdateChartState((prev) => ({
                    ...prev,
                    showVolume: !prev.showVolume,
                  }))
                }
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  chartState.showVolume
                    ? 'bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)]'
                    : 'bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:bg-[var(--ra-surface-container)]'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.volume}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleClearTools}
              aria-label={t.clearTools}
              title={t.clearTools}
              className="shrink-0 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
            </button>
          </section>

          {/* Chart Canvas Card */}
          <article
            className={
              isMaximized
                ? 'fixed inset-0 z-50 bg-[var(--ra-surface-lowest)] p-4 flex flex-col gap-3'
                : 'rounded-2xl bg-[var(--ra-surface-lowest)] p-4 border border-[var(--ra-outline-variant)] flex flex-col gap-2.5'
            }
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--ra-on-surface-variant)]">
              <span className="text-[var(--ra-secondary)] font-medium truncate">
                {toolHintText}
              </span>

              <div className="shrink-0 flex items-center gap-1.5">
                {chartState.activeTool === 'regua' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] font-medium rounded-md px-2 py-0.5 ${
                      rulerIsUp
                        ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                        : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
                    }`}
                  >
                    {`${rulerIsUp ? '+' : ''}${rulerDiffPct.toFixed(2).replace('.', ',')}% · ${rulerPeriods}p`}
                  </span>
                )}
                <span className="font-mono text-[11px] font-medium rounded-md bg-[var(--ra-surface-container)] px-2 py-0.5 text-[var(--ra-on-surface-variant)]">
                  LOG
                </span>

                <div
                  className="inline-flex items-center rounded-lg bg-[var(--ra-surface-container)] p-0.5 gap-1"
                  aria-label="Alcance de tempo"
                >
                  <button
                    type="button"
                    aria-label="Diminuir range"
                    onClick={() => setRangeCount(chartState.visibleCount - 6)}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]"
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] font-medium text-[var(--ra-on-surface)] px-1">
                    {series.length}p
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar range"
                    onClick={() => setRangeCount(chartState.visibleCount + 6)}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  aria-pressed={isMaximized}
                  aria-label={t.maximizeChart}
                  onClick={handleToggleMaximize}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ra-surface-container)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]"
                >
                  {isMaximized ? (
                    <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Interactive SVG Container */}
            <div
              ref={chartContainerRef}
              className={`w-full relative select-none touch-none ${
                isMaximized ? 'flex-1 min-h-0' : 'h-64 sm:h-72 lg:h-80'
              }`}
              onTouchStart={(e) => {
                if (e.touches.length === 2) {
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  pinchStartDistRef.current = Math.hypot(dx, dy);
                  pinchStartCountRef.current = chartState.visibleCount;
                } else if (e.touches.length === 1 && chartContainerRef.current) {
                  const rect = chartContainerRef.current.getBoundingClientRect();
                  const relX = e.touches[0].clientX - rect.left - padX;
                  const idx = Math.min(
                    series.length - 1,
                    Math.max(0, Math.round((relX / Math.max(1, plotW)) * (series.length - 1)))
                  );
                  setHoveredIdx(idx);
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length === 2 && pinchStartDistRef.current) {
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  const dist = Math.hypot(dx, dy);
                  if (dist > 10) {
                    const ratio = pinchStartDistRef.current / dist;
                    setRangeCount(pinchStartCountRef.current * ratio);
                  }
                } else if (e.touches.length === 1 && chartContainerRef.current) {
                  const rect = chartContainerRef.current.getBoundingClientRect();
                  const relX = e.touches[0].clientX - rect.left - padX;
                  const idx = Math.min(
                    series.length - 1,
                    Math.max(0, Math.round((relX / Math.max(1, plotW)) * (series.length - 1)))
                  );
                  setHoveredIdx(idx);
                }
              }}
              onTouchEnd={(e) => {
                if (e.touches.length < 2) pinchStartDistRef.current = null;
              }}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-full overflow-visible"
              >
                {/* Logarithmic Gridlines */}
                {[0, 1, 2, 3].map((g) => {
                  const gy = padY + (g / 3) * priceHeight;
                  const axisVal = Math.exp(logHigh - (g / 3) * logRange);
                  return (
                    <g key={g}>
                      <line
                        x1={0}
                        y1={gy}
                        x2={plotRight}
                        y2={gy}
                        stroke="var(--ra-grid)"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <text
                        x={W - 2}
                        y={gy + 3}
                        textAnchor="end"
                        fill="currentColor"
                        opacity="0.72"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {formatAxisPrice(currentAsset.currency, axisVal)}
                      </text>
                    </g>
                  );
                })}

                {/* Volume Histogram Band */}
                {chartState.showVolume && (
                  <g>
                    <line
                      x1={0}
                      y1={volTop - 4}
                      x2={plotRight}
                      y2={volTop - 4}
                      stroke="var(--ra-grid)"
                      strokeWidth="0.75"
                      opacity="0.65"
                    />
                    {series.map((d, i) => {
                      const bx = padX + stepV * i + (stepV - barW) / 2;
                      const bh = Math.max(2, (d.volume / maxVol) * volH);
                      const by = volTop + (volH - bh);
                      const barColor =
                        d.close >= d.open ? 'var(--ra-gain)' : 'var(--ra-loss)';
                      return (
                        <rect
                          key={i}
                          x={bx}
                          y={by}
                          width={barW}
                          height={bh}
                          rx="1"
                          fill={barColor}
                          opacity="0.38"
                        />
                      );
                    })}
                  </g>
                )}

                {/* Price Series: Line or Candles */}
                {chartState.chartType === 'linha' ? (
                  <g>
                    <polygon
                      points={areaPts}
                      fill={
                        isUp
                          ? 'rgba(15, 118, 110, 0.12)'
                          : 'rgba(185, 28, 28, 0.12)'
                      }
                    />
                    <polyline
                      fill="none"
                      stroke={isUp ? 'var(--ra-gain)' : 'var(--ra-loss)'}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={linePts}
                    />
                  </g>
                ) : (
                  <g>
                    {series.map((d, i) => {
                      const step = plotW / series.length;
                      const candleW = Math.max(3, step * 0.56);
                      const cx = padX + step * i + step / 2;
                      const up = d.close >= d.open;
                      const color = up ? 'var(--ra-gain)' : 'var(--ra-loss)';
                      const yHigh = yOf(d.high);
                      const yLow = yOf(d.low);
                      const yTop = yOf(Math.max(d.open, d.close));
                      const yBot = yOf(Math.min(d.open, d.close));
                      const bodyH = Math.max(2, yBot - yTop);
                      return (
                        <g key={i}>
                          <line
                            x1={cx}
                            y1={yHigh}
                            x2={cx}
                            y2={yLow}
                            stroke={color}
                            strokeWidth="1.5"
                          />
                          <rect
                            x={cx - candleW / 2}
                            y={yTop}
                            width={candleW}
                            height={bodyH}
                            rx="1.5"
                            fill={color}
                          />
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Tool Overlays */}
                {chartState.activeTool === 'fibonacci' &&
                  fibLevels.map((f) => {
                    const val = fibHigh - f.pct * fibRange;
                    const fy = yOf(val);
                    return (
                      <g key={f.label}>
                        <line
                          x1={padX}
                          y1={fy}
                          x2={plotRight}
                          y2={fy}
                          stroke={f.color}
                          strokeWidth="1"
                          strokeDasharray="4 3"
                          opacity="0.75"
                        />
                        <text
                          x={plotRight - 2}
                          y={fy - 3}
                          textAnchor="end"
                          fill={f.color}
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {f.label}
                        </text>
                      </g>
                    );
                  })}

                {chartState.activeTool === 'regua' && rulerP1 && rulerP2 && (
                  <g>
                    {(() => {
                      const x1 = xOf(rulerI1);
                      const y1 = yOf(rulerP1.close);
                      const x2 = xOf(rulerI2);
                      const y2 = yOf(rulerP2.close);
                      const rx = Math.min(x1, x2);
                      const ry = Math.min(y1, y2);
                      const rw = Math.max(4, Math.abs(x2 - x1));
                      const rh = Math.max(4, Math.abs(y2 - y1));
                      const stroke = rulerIsUp ? 'var(--ra-gain)' : 'var(--ra-loss)';
                      const fill = rulerIsUp
                        ? 'rgba(15, 118, 110, 0.14)'
                        : 'rgba(185, 28, 28, 0.14)';
                      return (
                        <>
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            fill={fill}
                            stroke={stroke}
                            strokeDasharray="3 2"
                            strokeWidth="1.2"
                          />
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={stroke}
                            strokeWidth="1.5"
                          />
                          <circle cx={x1} cy={y1} r="4" fill={stroke} />
                          <circle cx={x2} cy={y2} r="4" fill={stroke} />
                        </>
                      );
                    })()}
                  </g>
                )}

                {chartState.activeTool === 'tendencia' && (
                  <g>
                    {(() => {
                      const i1 = Math.min(series.length - 1, Math.max(0, trendPoints[0]));
                      const i2 = Math.min(series.length - 1, Math.max(0, trendPoints[1]));
                      const x1 = xOf(i1);
                      const y1 = yOf(series[i1].low);
                      const x2 = xOf(i2);
                      const y2 = yOf(series[i2].high);
                      return (
                        <>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke="var(--ra-primary)"
                            strokeWidth="2"
                          />
                          <circle
                            cx={x1}
                            cy={y1}
                            r="4"
                            fill="var(--ra-surface-lowest)"
                            stroke="var(--ra-primary)"
                            strokeWidth="2"
                          />
                          <circle
                            cx={x2}
                            cy={y2}
                            r="4"
                            fill="var(--ra-surface-lowest)"
                            stroke="var(--ra-primary)"
                            strokeWidth="2"
                          />
                        </>
                      );
                    })()}
                  </g>
                )}

                {/* Pending first anchor highlight */}
                {pendingPoint !== null && series[pendingPoint] && (
                  <circle
                    cx={xOf(pendingPoint)}
                    cy={yOf(series[pendingPoint].close)}
                    r="5"
                    fill="var(--ra-secondary)"
                    stroke="var(--ra-surface-lowest)"
                    strokeWidth="2"
                  />
                )}

                {/* Crosshair Guide Line */}
                {hoveredIdx !== null && series[hoveredIdx] && (
                  <g pointerEvents="none">
                    <line
                      x1={xOf(hoveredIdx)}
                      y1={padY}
                      x2={xOf(hoveredIdx)}
                      y2={priceBottom}
                      stroke="var(--ra-on-surface-variant)"
                      strokeDasharray="2 2"
                      strokeWidth="1"
                      opacity="0.7"
                    />
                    <circle
                      cx={xOf(hoveredIdx)}
                      cy={yOf(series[hoveredIdx].close)}
                      r="4"
                      fill="var(--ra-secondary)"
                    />
                  </g>
                )}

                {/* Interactive Hitboxes */}
                {series.map((_, i) => (
                  <rect
                    key={i}
                    x={padX + stepV * i}
                    y={0}
                    width={stepV}
                    height={H}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredIdx(i)}
                    onClick={() => handlePointClick(i)}
                  />
                ))}
              </svg>
            </div>

            {/* X-Axis Labels */}
            <div className="flex items-center justify-between px-1 font-mono tabular-nums text-[11px] text-[var(--ra-on-surface-variant)]">
              <span>{series[0]?.label}</span>
              <span>{series[Math.floor(series.length / 2)]?.label}</span>
              <span>{series[series.length - 1]?.label}</span>
            </div>
          </article>

          {/* OHLC Metrics Grid */}
          <section
            aria-label="Resumo OHLC"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
          >
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.open}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-on-surface)]">
                {formatPrice(currentAsset.currency, lastCandle.open)}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.close}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-on-surface)]">
                {formatPrice(currentAsset.currency, lastCandle.close)}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.high}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-gain)]">
                {formatPrice(
                  currentAsset.currency,
                  Math.max(...series.map((c) => c.high))
                )}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.low}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-loss)]">
                {formatPrice(
                  currentAsset.currency,
                  Math.min(...series.map((c) => c.low))
                )}
              </span>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
