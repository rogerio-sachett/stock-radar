import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CandlestickChart,
  ChevronsRight,
  Layers,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Plus,
  Ruler,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { getT } from '../i18n/translations';
import {
  AssetItem,
  CandlePoint,
  ChartDrawing,
  ChartPeriod,
  ChartState,
  ChartTool,
  ChartType,
  DrawingPoint,
  LangMode,
  TesouroMetric,
  ThemeMode,
  Timeframe,
} from '../types';
import { setOrientationMode } from '../utils/androidBridge';
import { resolveTesouroSpec } from '../utils/marketDataShared';
import {
  fetchHistoricalSeries,
  formatAxisPrice,
  formatChange,
  formatPrice,
  generateSeries,
  getCachedHistoricalSeries,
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
  onOpenConnections?: () => void;
  onResetAll: () => void;
  onUpdateChartState: (updater: (prev: ChartState) => ChartState) => void;
  onSyncAssetQuote?: (
    ticker: string,
    patch: { price: number; change?: number; source?: string }
  ) => void;
  onBack: () => void;
}

type DrawingKind = 'tendencia' | 'regua' | 'fibonacci';

interface EditingState {
  kind: DrawingKind;
  id: string;
  endpoint: 'p1' | 'p2';
  startX: number;
  startY: number;
  moved: boolean;
  stickyMove: boolean;
}

interface LiveEditPoint {
  kind: DrawingKind;
  id: string;
  endpoint: 'p1' | 'p2';
  point: DrawingPoint;
}

interface AxisDragState {
  axis: 'price' | 'time';
  pointerId: number;
  startX: number;
  startY: number;
  startCount: number;
  startPriceZoom: number;
  moved: boolean;
}

const PERIOD_WINDOW_COUNTS: Record<Timeframe, Record<ChartPeriod, number>> = {
  diario: { '6m': 130, '1y': 252, '5y': 1260, max: 5000 },
  semanal: { '6m': 26, '1y': 52, '5y': 260, max: 2000 },
  mensal: { '6m': 6, '1y': 12, '5y': 60, max: 1000 },
};

export function ChartView({
  assets,
  chartState,
  theme,
  lang,
  onSetTheme,
  onSetLang,
  onOpenConnections,
  onResetAll,
  onUpdateChartState,
  onSyncAssetQuote,
  onBack,
}: ChartViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [draftStart, setDraftStart] = useState<DrawingPoint | null>(null);
  const [liveCursor, setLiveCursor] = useState<DrawingPoint | null>(null);
  const [editingState, setEditingState] = useState<EditingState | null>(null);
  const [liveEditPoint, setLiveEditPoint] = useState<LiveEditPoint | null>(null);
  const [selectedDrawing, setSelectedDrawing] = useState<{
    kind: DrawingKind;
    id: string;
  } | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({
    w: 540,
    h: 256,
  });
  const [rawCandles, setRawCandles] = useState<CandlePoint[]>([]);
  const [panOffset, setPanOffset] = useState(0);
  const [priceZoom, setPriceZoom] = useState(1);
  const [activeAxisDrag, setActiveAxisDrag] = useState<'price' | 'time' | null>(
    null
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isRealHistory, setIsRealHistory] = useState(false);
  const [historySource, setHistorySource] = useState<string>('');
  const [historyPrice, setHistoryPrice] = useState<number | null>(null);
  const [historyChange, setHistoryChange] = useState<number | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draftPressRef = useRef<{
    x: number;
    y: number;
    isTouch: boolean;
    time: number;
  } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartCountRef = useRef<number>(chartState.visibleCount);
  const panStartMidXRef = useRef<number | null>(null);
  const panStartOffsetRef = useRef<number>(0);
  const panOffsetRef = useRef<number>(0);
  const isTwoFingerGestureRef = useRef<boolean>(false);
  const visibleCountRef = useRef<number>(chartState.visibleCount);
  const maxCandlesRef = useRef<number>(140);
  const plotWRef = useRef<number>(460);
  const priceHeightRef = useRef<number>(180);
  const priceZoomRef = useRef<number>(1);
  const axisDragRef = useRef<AxisDragState | null>(null);
  const lastAxisTapRef = useRef<{
    axis: 'price' | 'time';
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const onSyncQuoteRef = useRef(onSyncAssetQuote);
  onSyncQuoteRef.current = onSyncAssetQuote;

  const t = getT(lang);
  const activePeriod: ChartPeriod = chartState.period || '6m';

  const sortedAssets = useMemo(
    () =>
      [...assets].sort((a, b) =>
        a.ticker.localeCompare(b.ticker, undefined, { sensitivity: 'base' })
      ),
    [assets]
  );

  const currentAsset = useMemo(() => {
    return (
      sortedAssets.find((a) => a.ticker === chartState.currentTicker) ||
      sortedAssets[0] || {
        ticker: 'PETR4',
        name: 'Petrobras PN',
        category: 'B3' as const,
        source: 'Yahoo Finance',
        currency: 'R$' as const,
        price: 38.42,
        change: 1.84,
        spark: [37, 38.42],
      }
    );
  }, [sortedAssets, chartState.currentTicker]);

  const isTesouro =
    currentAsset.category === 'Tesouro Direto' ||
    resolveTesouroSpec(currentAsset.ticker) !== null;
  const tesouroMetric: TesouroMetric =
    isTesouro && chartState.tesouroMetric === 'taxa' ? 'taxa' : 'preco';
  const displayCurrency: 'R$' | 'US$' | 'pts' | 'FX' | '%' =
    isTesouro && tesouroMetric === 'taxa' ? '%' : currentAsset.currency;
  const drawingKey =
    isTesouro && tesouroMetric === 'taxa'
      ? `${currentAsset.ticker}::taxa`
      : currentAsset.ticker;

  useEffect(() => {
    visibleCountRef.current = chartState.visibleCount;
  }, [chartState.visibleCount]);

  useEffect(() => {
    panOffsetRef.current = panOffset;
  }, [panOffset]);

  useEffect(() => {
    priceZoomRef.current = priceZoom;
  }, [priceZoom]);

  // Clear transient drawing & price-scale zoom state when switching ticker or Tesouro metric
  useEffect(() => {
    setDraftStart(null);
    setLiveCursor(null);
    setEditingState(null);
    setLiveEditPoint(null);
    setSelectedDrawing(null);
    setHoveredIdx(null);
    priceZoomRef.current = 1;
    setPriceZoom(1);
  }, [currentAsset.ticker, tesouroMetric]);

  // Fetch real historical OHLCV and upgrade buffer to 'max' in background so 2-finger pan can travel back in time immediately
  useEffect(() => {
    let active = true;
    panOffsetRef.current = 0;
    setPanOffset(0);

    const loadFullBufferInBackground = (currentLen: number) => {
      if (activePeriod === 'max' || currentAsset.ticker === 'DI1FUT') return;
      const maxCached = getCachedHistoricalSeries(
        currentAsset.ticker,
        chartState.timeframe,
        'max',
        tesouroMetric
      );
      if (maxCached && maxCached.candles.length > currentLen) {
        setRawCandles(maxCached.candles);
        return;
      }
      fetchHistoricalSeries(
        currentAsset,
        chartState.timeframe,
        'max',
        false,
        tesouroMetric
      ).then((bgRes) => {
        if (!active) return;
        if (bgRes.isRealData && bgRes.candles.length > currentLen) {
          setRawCandles(bgRes.candles);
        }
      });
    };

    const cachedMax =
      activePeriod !== 'max'
        ? getCachedHistoricalSeries(
            currentAsset.ticker,
            chartState.timeframe,
            'max',
            tesouroMetric
          )
        : null;
    if (cachedMax) {
      setRawCandles(cachedMax.candles);
      setIsRealHistory(cachedMax.isRealData);
      setHistorySource(cachedMax.source);
      setHistoryPrice(cachedMax.price);
      setHistoryChange(cachedMax.change);
      setIsLoadingHistory(false);
      return;
    }

    const cached = getCachedHistoricalSeries(
      currentAsset.ticker,
      chartState.timeframe,
      activePeriod,
      tesouroMetric
    );
    if (cached) {
      setRawCandles(cached.candles);
      setIsRealHistory(cached.isRealData);
      setHistorySource(cached.source);
      setHistoryPrice(cached.price);
      setHistoryChange(cached.change);
      setIsLoadingHistory(false);
      loadFullBufferInBackground(cached.candles.length);
      return;
    }

    setIsLoadingHistory(true);
    fetchHistoricalSeries(
      currentAsset,
      chartState.timeframe,
      activePeriod,
      false,
      tesouroMetric
    ).then((res) => {
      if (!active) return;
      setRawCandles(res.candles);
      setIsRealHistory(res.isRealData);
      setHistorySource(res.source);
      setHistoryPrice(res.price);
      setHistoryChange(res.change);
      setIsLoadingHistory(false);
      if (
        tesouroMetric === 'preco' &&
        res.isRealData &&
        res.price > 0
      ) {
        onSyncQuoteRef.current?.(currentAsset.ticker, {
          price: res.price,
          change: res.change ?? undefined,
          source: res.source,
        });
      }
      if (res.isRealData) {
        loadFullBufferInBackground(res.candles.length);
      }
    });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentAsset.ticker,
    currentAsset.category,
    chartState.timeframe,
    activePeriod,
    tesouroMetric,
  ]);

  const totalCandles = rawCandles.length > 0 ? rawCandles.length : 60;
  const minKeep = Math.min(totalCandles, 4);
  const effectiveVisibleCount = Math.min(
    totalCandles,
    Math.max(minKeep, chartState.visibleCount)
  );
  const maxPan = Math.max(0, totalCandles - effectiveVisibleCount);
  const clampedPan = Math.min(maxPan, Math.max(0, Math.round(panOffset)));

  const series = useMemo(() => {
    if (rawCandles.length > 0) {
      const endIdx = rawCandles.length - clampedPan;
      const startIdx = Math.max(0, endIdx - effectiveVisibleCount);
      return rawCandles.slice(startIdx, endIdx);
    }
    return generateSeries(
      currentAsset.price,
      chartState.timeframe,
      Math.min(60, chartState.visibleCount)
    );
  }, [
    rawCandles,
    clampedPan,
    effectiveVisibleCount,
    currentAsset.price,
    chartState.timeframe,
    chartState.visibleCount,
  ]);

  maxCandlesRef.current = totalCandles;

  const setRangeCount = (nextCount: number) => {
    const maxForTf = Math.max(4, maxCandlesRef.current);
    const minForTf = Math.min(8, maxForTf);
    const clamped = Math.min(maxForTf, Math.max(minForTf, Math.round(nextCount)));
    if (clamped !== visibleCountRef.current) {
      visibleCountRef.current = clamped;
      onUpdateChartState((prev) => ({ ...prev, visibleCount: clamped }));
    }
  };

  const setPanOffsetClamped = (next: number) => {
    const maxAllowed = Math.max(
      0,
      maxCandlesRef.current -
        Math.min(maxCandlesRef.current, Math.max(4, visibleCountRef.current))
    );
    const clamped = Math.min(maxAllowed, Math.max(0, Math.round(next)));
    if (clamped !== panOffsetRef.current) {
      panOffsetRef.current = clamped;
      setPanOffset(clamped);
    }
  };

  const resetPriceScale = () => {
    priceZoomRef.current = 1;
    setPriceZoom(1);
  };

  const resetTimeScale = () => {
    const defaultCount = PERIOD_WINDOW_COUNTS[chartState.timeframe][activePeriod];
    const maxForTf = Math.max(4, maxCandlesRef.current);
    const minForTf = Math.min(8, maxForTf);
    const targetCount = Math.min(
      maxForTf,
      Math.max(minForTf, Math.round(defaultCount))
    );
    panOffsetRef.current = 0;
    setPanOffset(0);
    visibleCountRef.current = targetCount;
    onUpdateChartState((prev) => ({ ...prev, visibleCount: targetCount }));
  };

  const handleAxisPointerDown = (
    axis: 'price' | 'time',
    e: React.PointerEvent<SVGRectElement>
  ) => {
    if (isTwoFingerGestureRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.stopPropagation();
    setHoveredIdx(null);
    setLiveCursor(null);
    setDraftStart(null);
    draftPressRef.current = null;

    axisDragRef.current = {
      axis,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCount: Math.min(maxCandlesRef.current, visibleCountRef.current),
      startPriceZoom: priceZoomRef.current,
      moved: false,
    };
    setActiveAxisDrag(axis);

    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
  };

  const handleAxisPointerMove = (e: React.PointerEvent<SVGRectElement>) => {
    const drag = axisDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || isTwoFingerGestureRef.current) {
      return;
    }

    e.stopPropagation();
    const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (!drag.moved && dist < 5) {
      return;
    }
    drag.moved = true;

    if (drag.axis === 'time') {
      const dx = e.clientX - drag.startX;
      const factor = Math.exp(-dx / Math.max(120, plotWRef.current * 0.45));
      setRangeCount(drag.startCount * factor);
    } else {
      const dy = e.clientY - drag.startY;
      const factor = Math.exp(dy / Math.max(90, priceHeightRef.current * 0.45));
      const nextZoom = Math.min(5, Math.max(0.2, drag.startPriceZoom * factor));
      priceZoomRef.current = nextZoom;
      setPriceZoom(nextZoom);
    }
  };

  const handleAxisPointerUp = (e: React.PointerEvent<SVGRectElement>) => {
    const drag = axisDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (!drag.moved) {
      const now = Date.now();
      const prevTap = lastAxisTapRef.current;
      if (
        prevTap &&
        prevTap.axis === drag.axis &&
        now - prevTap.time < 420 &&
        Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 40
      ) {
        if (drag.axis === 'price') {
          resetPriceScale();
        } else {
          resetTimeScale();
        }
        lastAxisTapRef.current = null;
      } else {
        lastAxisTapRef.current = {
          axis: drag.axis,
          time: now,
          x: e.clientX,
          y: e.clientY,
        };
      }
    }

    axisDragRef.current = null;
    setActiveAxisDrag(null);
  };

  const handleAxisPointerCancel = (e: React.PointerEvent<SVGRectElement>) => {
    if (axisDragRef.current?.pointerId === e.pointerId) {
      e.stopPropagation();
      axisDragRef.current = null;
      setActiveAxisDrag(null);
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
      const step = Math.max(4, Math.round(visibleCountRef.current * 0.12));
      setRangeCount(visibleCountRef.current + (e.deltaY > 0 ? step : -step));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      setOrientationMode('portrait');
    };
  }, []);

  // Sync external fullscreen exit (Android back gesture / ESC) back to portrait
  useEffect(() => {
    if (!isMaximized) return;

    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsMaximized(false);
        setOrientationMode('portrait');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMaximized(false);
        setOrientationMode('portrait');
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMaximized]);

  // Keyboard Delete/Backspace removes the selected trend line or ruler
  useEffect(() => {
    if (!selectedDrawing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelectedDrawing();
      } else if (e.key === 'Escape') {
        setDraftStart(null);
        setEditingState(null);
        setLiveEditPoint(null);
        setSelectedDrawing(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDrawing, currentAsset.ticker]);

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
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
        await setOrientationMode('portrait');
      }
    } catch {
      // Safe fallback in sandboxed iframe
    }
  };

  const handlePeriodSelect = (period: ChartPeriod) => {
    setDraftStart(null);
    setEditingState(null);
    setLiveEditPoint(null);
    setHoveredIdx(null);
    panOffsetRef.current = 0;
    setPanOffset(0);
    priceZoomRef.current = 1;
    setPriceZoom(1);
    onUpdateChartState((prev) => ({
      ...prev,
      period,
      visibleCount: PERIOD_WINDOW_COUNTS[prev.timeframe][period],
    }));
  };

  const handleToolToggle = (tool: Exclude<ChartTool, null>) => {
    setDraftStart(null);
    setEditingState(null);
    setLiveEditPoint(null);
    onUpdateChartState((prev) => ({
      ...prev,
      activeTool: prev.activeTool === tool ? null : tool,
    }));
  };

  const handleTesouroMetricChange = (metric: TesouroMetric) => {
    if (metric === tesouroMetric) return;
    onUpdateChartState((prev) => ({
      ...prev,
      tesouroMetric: metric,
    }));
  };

  const handleDeleteSelectedDrawing = () => {
    if (!selectedDrawing) return;
    const { kind, id } = selectedDrawing;
    setSelectedDrawing(null);
    onUpdateChartState((prev) => {
      if (kind === 'tendencia') {
        const list = prev.trendsByTicker[drawingKey] || [];
        return {
          ...prev,
          trendsByTicker: {
            ...prev.trendsByTicker,
            [drawingKey]: list.filter((d) => d.id !== id),
          },
        };
      }
      if (kind === 'fibonacci') {
        const list = prev.fibsByTicker?.[drawingKey] || [];
        return {
          ...prev,
          fibsByTicker: {
            ...prev.fibsByTicker,
            [drawingKey]: list.filter((d) => d.id !== id),
          },
        };
      }
      const list = prev.rulersByTicker[drawingKey] || [];
      return {
        ...prev,
        rulersByTicker: {
          ...prev.rulersByTicker,
          [drawingKey]: list.filter((d) => d.id !== id),
        },
      };
    });
  };

  const handleClearTools = () => {
    setDraftStart(null);
    setEditingState(null);
    setLiveEditPoint(null);
    setSelectedDrawing(null);
    onUpdateChartState((prev) => {
      const nextFibs = { ...(prev.fibsByTicker || {}) };
      const nextTrends = { ...prev.trendsByTicker };
      const nextRulers = { ...prev.rulersByTicker };
      delete nextFibs[drawingKey];
      delete nextTrends[drawingKey];
      delete nextRulers[drawingKey];
      return {
        ...prev,
        activeTool: null,
        fibsByTicker: nextFibs,
        trendsByTicker: nextTrends,
        rulersByTicker: nextRulers,
      };
    });
  };

  // Drawings arrays with live editing override applied for 60fps feedback
  const savedTrends = chartState.trendsByTicker?.[drawingKey] || [];
  const savedRulers = chartState.rulersByTicker?.[drawingKey] || [];
  const savedFibs = chartState.fibsByTicker?.[drawingKey] || [];

  const trends: ChartDrawing[] = useMemo(
    () =>
      savedTrends.map((d) =>
        liveEditPoint &&
        liveEditPoint.kind === 'tendencia' &&
        liveEditPoint.id === d.id
          ? { ...d, [liveEditPoint.endpoint]: liveEditPoint.point }
          : d
      ),
    [savedTrends, liveEditPoint]
  );

  const rulers: ChartDrawing[] = useMemo(
    () =>
      savedRulers.map((d) =>
        liveEditPoint &&
        liveEditPoint.kind === 'regua' &&
        liveEditPoint.id === d.id
          ? { ...d, [liveEditPoint.endpoint]: liveEditPoint.point }
          : d
      ),
    [savedRulers, liveEditPoint]
  );

  const fibs: ChartDrawing[] = useMemo(
    () =>
      savedFibs.map((d) =>
        liveEditPoint &&
        liveEditPoint.kind === 'fibonacci' &&
        liveEditPoint.id === d.id
          ? { ...d, [liveEditPoint.endpoint]: liveEditPoint.point }
          : d
      ),
    [savedFibs, liveEditPoint]
  );

  const latestCandle =
    rawCandles.length > 0 ? rawCandles[rawCandles.length - 1] : series[series.length - 1];
  const lastCandle = series[series.length - 1];
  const inspectedCandle =
    hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;
  const displayHeadlinePrice =
    isTesouro && tesouroMetric === 'taxa'
      ? historyPrice ?? latestCandle.close
      : currentAsset.price;
  const displayHeadlineChange =
    isTesouro && tesouroMetric === 'taxa'
      ? historyChange ?? 0
      : currentAsset.change;
  const isUp = displayHeadlineChange >= 0;

  // Chart SVG dimensions & Y-scale math (logarithmic for positive series, linear when <= 0 such as low Selic spreads)
  const W = Math.max(280, containerSize.w);
  const H = Math.max(200, containerSize.h);
  const padX = 10;
  const padRight = 64;
  const padY = 16;
  const plotW = W - padX - padRight;
  plotWRef.current = plotW;
  const plotRight = W - padRight;
  const timelineH = 26;
  const timelineTop = H - timelineH;
  const volH = 34;
  const volTop = timelineTop - 4 - volH;
  const priceBottom = chartState.showVolume ? volTop - 10 : timelineTop - 6;
  const priceHeight = Math.max(60, priceBottom - padY);
  priceHeightRef.current = priceHeight;

  const allHigh = Math.max(...series.map((d) => d.high));
  const allLow = Math.min(...series.map((d) => d.low));
  const useLinearScale = allLow <= 0;

  const linPad = Math.max(0.05, (allHigh - allLow) * 0.08);
  const baseLinHigh = allHigh + linPad;
  const baseLinLow = allLow - linPad;
  const baseLinMid = (baseLinHigh + baseLinLow) / 2;
  const baseLinHalf = ((baseLinHigh - baseLinLow) / 2) * priceZoom;
  const linHigh = baseLinMid + baseLinHalf;
  const linLow = baseLinMid - baseLinHalf;
  const linRange = linHigh - linLow || 0.1;

  const rawLogHigh = Math.log(Math.max(0.0001, allHigh));
  const rawLogLow = Math.log(Math.max(0.0001, allLow));
  const isFlat = rawLogHigh - rawLogLow < 0.0001;
  const baseLogHigh = isFlat ? rawLogHigh + 0.005 : rawLogHigh;
  const baseLogLow = isFlat ? rawLogLow - 0.005 : rawLogLow;
  const baseLogMid = (baseLogHigh + baseLogLow) / 2;
  const baseLogHalf = ((baseLogHigh - baseLogLow) / 2) * priceZoom;
  const logHigh = baseLogMid + baseLogHalf;
  const logLow = baseLogMid - baseLogHalf;
  const logRange = logHigh - logLow || 0.01;

  const yOf = (val: number) =>
    useLinearScale
      ? padY + ((linHigh - val) / linRange) * priceHeight
      : padY + ((logHigh - Math.log(Math.max(0.0001, val))) / logRange) * priceHeight;
  const xOf = (idx: number) =>
    padX + (idx / Math.max(1, series.length - 1)) * plotW;

  const xOfPoint = (pt: DrawingPoint) => {
    const idx = series.length - 1 - (pt.offsetFromEnd - clampedPan);
    return xOf(idx);
  };
  const yOfPoint = (pt: DrawingPoint) => {
    return yOf(pt.price);
  };

  const clientToSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { svgX: padX, svgY: padY };
    const rect = svg.getBoundingClientRect();
    const svgX = ((clientX - rect.left) / Math.max(1, rect.width)) * W;
    const svgY = ((clientY - rect.top) / Math.max(1, rect.height)) * H;
    return { svgX, svgY };
  };

  const clientToDrawingPoint = (clientX: number, clientY: number): DrawingPoint => {
    const { svgX, svgY } = clientToSvgCoords(clientX, clientY);
    const clampedX = Math.min(plotRight, Math.max(padX, svgX));
    const clampedY = Math.min(priceBottom, Math.max(padY, svgY));
    const idx = Math.round(
      ((clampedX - padX) / Math.max(1, plotW)) * Math.max(1, series.length - 1)
    );
    const offsetFromEnd = Math.max(0, series.length - 1 - idx + clampedPan);
    const ratio = (clampedY - padY) / Math.max(1, priceHeight);
    const rawPrice = useLinearScale
      ? linHigh - ratio * linRange
      : Math.exp(logHigh - ratio * logRange);
    const price = allHigh < 20 ? +rawPrice.toFixed(4) : +rawPrice.toFixed(2);
    return { offsetFromEnd, price };
  };

  const commitDrawing = (
    kind: DrawingKind,
    p1: DrawingPoint,
    p2: DrawingPoint
  ) => {
    const id = `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nextDrawing: ChartDrawing = { id, p1, p2 };
    setSelectedDrawing({ kind, id });
    onUpdateChartState((prev) => {
      if (kind === 'tendencia') {
        const list = prev.trendsByTicker?.[drawingKey] || [];
        return {
          ...prev,
          trendsByTicker: {
            ...prev.trendsByTicker,
            [drawingKey]: [...list, nextDrawing],
          },
        };
      }
      if (kind === 'fibonacci') {
        const list = prev.fibsByTicker?.[drawingKey] || [];
        return {
          ...prev,
          fibsByTicker: {
            ...prev.fibsByTicker,
            [drawingKey]: [...list, nextDrawing],
          },
        };
      }
      const list = prev.rulersByTicker?.[drawingKey] || [];
      return {
        ...prev,
        rulersByTicker: {
          ...prev.rulersByTicker,
          [drawingKey]: [...list, nextDrawing],
        },
      };
    });
  };

  const commitEndpointEdit = (edit: LiveEditPoint) => {
    onUpdateChartState((prev) => {
      if (edit.kind === 'tendencia') {
        const list = prev.trendsByTicker?.[drawingKey] || [];
        return {
          ...prev,
          trendsByTicker: {
            ...prev.trendsByTicker,
            [drawingKey]: list.map((d) =>
              d.id === edit.id ? { ...d, [edit.endpoint]: edit.point } : d
            ),
          },
        };
      }
      if (edit.kind === 'fibonacci') {
        const list = prev.fibsByTicker?.[drawingKey] || [];
        return {
          ...prev,
          fibsByTicker: {
            ...prev.fibsByTicker,
            [drawingKey]: list.map((d) =>
              d.id === edit.id ? { ...d, [edit.endpoint]: edit.point } : d
            ),
          },
        };
      }
      const list = prev.rulersByTicker?.[drawingKey] || [];
      return {
        ...prev,
        rulersByTicker: {
          ...prev.rulersByTicker,
          [drawingKey]: list.map((d) =>
            d.id === edit.id ? { ...d, [edit.endpoint]: edit.point } : d
          ),
        },
      };
    });
  };

  const handleEndpointPointerDown = (
    kind: DrawingKind,
    id: string,
    endpoint: 'p1' | 'p2',
    e: React.PointerEvent
  ) => {
    // If finishing a 2-click new drawing or dropping a sticky endpoint, let the chart handler handle it
    if (draftStart !== null || editingState?.stickyMove) {
      return;
    }
    e.stopPropagation();

    const targetDrawing =
      kind === 'tendencia'
        ? savedTrends.find((d) => d.id === id)
        : kind === 'fibonacci'
          ? savedFibs.find((d) => d.id === id)
          : savedRulers.find((d) => d.id === id);
    if (!targetDrawing) return;

    setSelectedDrawing({ kind, id });
    setEditingState({
      kind,
      id,
      endpoint,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      stickyMove: false,
    });
    setLiveEditPoint({
      kind,
      id,
      endpoint,
      point: targetDrawing[endpoint],
    });
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isTwoFingerGestureRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pt = clientToDrawingPoint(e.clientX, e.clientY);
    setLiveCursor(pt);

    // 1. Finish sticky click-move-click endpoint edit
    if (editingState?.stickyMove) {
      commitEndpointEdit({
        kind: editingState.kind,
        id: editingState.id,
        endpoint: editingState.endpoint,
        point: pt,
      });
      setEditingState(null);
      setLiveEditPoint(null);
      return;
    }

    const tool = chartState.activeTool;

    // 2. Fibonacci, Trend Line, or Ruler creation (click 1 -> live move -> click 2)
    if (tool === 'tendencia' || tool === 'regua' || tool === 'fibonacci') {
      if (draftStart === null) {
        setDraftStart(pt);
        draftPressRef.current = {
          x: e.clientX,
          y: e.clientY,
          isTouch: e.pointerType === 'touch',
          time: Date.now(),
        };
      } else {
        commitDrawing(tool, draftStart, pt);
        setDraftStart(null);
        draftPressRef.current = null;
      }
      return;
    }

    // 3. Inspect mode when no tool is active
    setSelectedDrawing(null);
    const idx = Math.max(
      0,
      Math.min(series.length - 1, series.length - 1 - (pt.offsetFromEnd - clampedPan))
    );
    setHoveredIdx(idx);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isTwoFingerGestureRef.current) return;
    const pt = clientToDrawingPoint(e.clientX, e.clientY);
    setLiveCursor(pt);
    const idx = Math.max(
      0,
      Math.min(series.length - 1, series.length - 1 - (pt.offsetFromEnd - clampedPan))
    );
    setHoveredIdx(idx);

    if (editingState) {
      const moved =
        editingState.moved ||
        Math.hypot(e.clientX - editingState.startX, e.clientY - editingState.startY) > 4;
      if (moved !== editingState.moved) {
        setEditingState({ ...editingState, moved });
      }
      setLiveEditPoint({
        kind: editingState.kind,
        id: editingState.id,
        endpoint: editingState.endpoint,
        point: pt,
      });
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isTwoFingerGestureRef.current) return;
    const pt = clientToDrawingPoint(e.clientX, e.clientY);

    if (editingState) {
      if (editingState.moved) {
        commitEndpointEdit({
          kind: editingState.kind,
          id: editingState.id,
          endpoint: editingState.endpoint,
          point: pt,
        });
        setEditingState(null);
        setLiveEditPoint(null);
      } else if (!editingState.stickyMove) {
        // Clicked endpoint once without dragging -> allow moving freely then clicking to drop
        setEditingState({ ...editingState, stickyMove: true });
      }
      return;
    }

    // Touch swipe-to-create convenience (drag finger > 14px from draftStart)
    if (
      draftStart &&
      draftPressRef.current?.isTouch &&
      (chartState.activeTool === 'tendencia' ||
        chartState.activeTool === 'regua' ||
        chartState.activeTool === 'fibonacci')
    ) {
      const dist = Math.hypot(
        e.clientX - draftPressRef.current.x,
        e.clientY - draftPressRef.current.y
      );
      if (dist > 14) {
        commitDrawing(chartState.activeTool, draftStart, pt);
        setDraftStart(null);
        draftPressRef.current = null;
      }
    }
  };

  const fibLevels = [
    { pct: 0, label: '0%', color: 'var(--ra-primary)' },
    { pct: 0.236, label: '23.6%', color: 'var(--ra-secondary)' },
    { pct: 0.382, label: '38.2%', color: 'var(--ra-secondary)' },
    { pct: 0.5, label: '50.0%', color: 'var(--ra-primary)' },
    { pct: 0.618, label: '61.8%', color: 'var(--ra-secondary)' },
    { pct: 1, label: '100%', color: 'var(--ra-primary)' },
  ];

  const maxVol = Math.max(...series.map((d) => d.volume)) || 1;
  const stepV = plotW / Math.max(1, series.length);
  const barW = Math.max(1, stepV * 0.62);

  // Compute readable, collision-free timeline ticks scaled to plot width
  const timelineTicks = useMemo(() => {
    const n = series.length;
    if (n === 0) return [];
    if (n === 1) {
      return [
        {
          idx: 0,
          x: padX,
          label: series[0].label,
          anchor: 'start' as const,
        },
      ];
    }

    const desiredCount = Math.max(4, Math.min(9, Math.floor(plotW / 76)));
    const estimateHalfWidth = (label: string) => label.length * 6.4 + 12;

    const firstLabel = series[0].label;
    const lastLabel = series[n - 1].label;
    const firstX = xOf(0);
    const lastX = xOf(n - 1);
    const firstW = estimateHalfWidth(firstLabel);
    const lastW = estimateHalfWidth(lastLabel);

    const occupied: Array<{ left: number; right: number }> = [];
    const chosen: Array<{
      idx: number;
      x: number;
      label: string;
      anchor: 'start' | 'middle' | 'end';
    }> = [];

    // Always place start and end boundary dates if they don't collide
    occupied.push({ left: firstX, right: firstX + firstW });
    chosen.push({ idx: 0, x: firstX, label: firstLabel, anchor: 'start' });

    if (lastX - lastW > firstX + firstW + 10) {
      occupied.push({ left: lastX - lastW, right: lastX });
      chosen.push({
        idx: n - 1,
        x: lastX,
        label: lastLabel,
        anchor: 'end',
      });
    }

    // Fill evenly distributed interior dates that clear existing labels
    const interiorSlots = Math.max(2, desiredCount - 1);
    for (let k = 1; k < interiorSlots; k++) {
      const idx = Math.round((k / interiorSlots) * (n - 1));
      if (idx <= 0 || idx >= n - 1) continue;
      const label = series[idx]?.label;
      if (!label) continue;
      const x = xOf(idx);
      const halfW = estimateHalfWidth(label) / 2;
      const left = x - halfW;
      const right = x + halfW;
      const overlaps = occupied.some(
        (box) => left < box.right + 10 && right > box.left - 10
      );
      if (!overlaps) {
        occupied.push({ left, right });
        chosen.push({ idx, x, label, anchor: 'middle' });
      }
    }

    return chosen.sort((a, b) => a.idx - b.idx);
  }, [series, plotW, padX]);

  const linePts = series
    .map((d, i) => `${xOf(i).toFixed(1)},${yOf(d.close).toFixed(1)}`)
    .join(' ');
  const areaPts = `${padX},${priceBottom} ${linePts} ${plotRight},${priceBottom}`;

  // Active ruler stats for header pill (selected ruler, live draft ruler, or latest ruler)
  const activeRulerForHeader: { p1: DrawingPoint; p2: DrawingPoint } | null =
    chartState.activeTool === 'regua' && draftStart && liveCursor
      ? { p1: draftStart, p2: liveCursor }
      : selectedDrawing?.kind === 'regua'
        ? rulers.find((r) => r.id === selectedDrawing.id) || null
        : rulers.length > 0
          ? rulers[rulers.length - 1]
          : null;

  const headerRulerPct = activeRulerForHeader
    ? ((activeRulerForHeader.p2.price - activeRulerForHeader.p1.price) /
        Math.max(0.0001, activeRulerForHeader.p1.price)) *
      100
    : 0;
  const headerRulerPeriods = activeRulerForHeader
    ? Math.abs(
        activeRulerForHeader.p2.offsetFromEnd -
          activeRulerForHeader.p1.offsetFromEnd
      )
    : 0;

  const toolHintText = editingState
    ? t.movingEndpointHint
    : draftStart !== null
      ? t.pendingSecondPoint
      : chartState.activeTool
        ? t.hints[chartState.activeTool]
        : t.hints.none;

  const renderFibGraphic = (
    key: string,
    p1: DrawingPoint,
    p2: DrawingPoint,
    isPreview: boolean,
    isSelected: boolean
  ) => {
    const x1 = xOfPoint(p1);
    const y1 = yOfPoint(p1);
    const x2 = xOfPoint(p2);
    const y2 = yOfPoint(p2);
    const leftX = Math.min(x1, x2);
    const rightX = Math.max(leftX + 24, Math.max(x1, x2));
    const topY = Math.min(y1, y2);
    const boxH = Math.max(12, Math.abs(y2 - y1));
    const anchorStroke = isSelected ? 'var(--ra-secondary)' : 'var(--ra-primary)';

    return (
      <g key={key}>
        {!isPreview && (
          <>
            <rect
              x={leftX}
              y={topY}
              width={rightX - leftX}
              height={boxH}
              fill="transparent"
              className="cursor-pointer"
              onPointerDown={(e) => {
                if (draftStart !== null || editingState?.stickyMove) return;
                e.stopPropagation();
                setSelectedDrawing({ kind: 'fibonacci', id: key });
              }}
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="transparent"
              strokeWidth="14"
              className="cursor-pointer"
              onPointerDown={(e) => {
                if (draftStart !== null || editingState?.stickyMove) return;
                e.stopPropagation();
                setSelectedDrawing({ kind: 'fibonacci', id: key });
              }}
            />
          </>
        )}

        {/* Diagonal anchor reference line */}
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={anchorStroke}
          strokeWidth={isSelected ? '1.1' : '0.85'}
          strokeDasharray="3 3"
          opacity={isSelected ? '0.85' : '0.55'}
          pointerEvents="none"
        />

        {/* Horizontal retracement levels between p1 and p2 */}
        {fibLevels.map((f) => {
          const val = p2.price + f.pct * (p1.price - p2.price);
          const fy = yOf(val);
          const labelAnchorX = Math.min(plotRight, rightX);
          const wideEnough = rightX - leftX >= 96;
          return (
            <g key={f.label} pointerEvents="none">
              <line
                x1={leftX}
                y1={fy}
                x2={rightX}
                y2={fy}
                stroke={f.color}
                strokeWidth={isSelected ? '1.1' : '0.85'}
                strokeDasharray={isPreview ? '4 2' : '4 3'}
                opacity={isSelected ? '0.92' : '0.72'}
              />
              {labelAnchorX > padX + 20 && (
                <text
                  x={labelAnchorX - 3}
                  y={fy - 2.5}
                  textAnchor="end"
                  fill={f.color}
                  fontSize="9"
                  fontWeight={isSelected ? '600' : '500'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {wideEnough
                    ? `${f.label} · ${formatAxisPrice(displayCurrency, val)}`
                    : f.label}
                </text>
              )}
            </g>
          );
        })}

        {!isPreview && (
          <>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('fibonacci', key, 'p1', e)
              }
            >
              <circle cx={x1} cy={y1} r="12" fill="transparent" />
              <circle
                cx={x1}
                cy={y1}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={anchorStroke}
                strokeWidth="1.4"
              />
            </g>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('fibonacci', key, 'p2', e)
              }
            >
              <circle cx={x2} cy={y2} r="12" fill="transparent" />
              <circle
                cx={x2}
                cy={y2}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={anchorStroke}
                strokeWidth="1.4"
              />
            </g>
          </>
        )}
        {isPreview && (
          <>
            <circle cx={x1} cy={y1} r="3.2" fill={anchorStroke} pointerEvents="none" />
            <circle cx={x2} cy={y2} r="3.2" fill={anchorStroke} pointerEvents="none" />
          </>
        )}
      </g>
    );
  };

  const renderRulerGraphic = (
    key: string,
    p1: DrawingPoint,
    p2: DrawingPoint,
    isPreview: boolean,
    isSelected: boolean
  ) => {
    const x1 = xOfPoint(p1);
    const y1 = yOfPoint(p1);
    const x2 = xOfPoint(p2);
    const y2 = yOfPoint(p2);
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.max(2, Math.abs(x2 - x1));
    const rh = Math.max(2, Math.abs(y2 - y1));
    const pct = ((p2.price - p1.price) / Math.max(0.0001, p1.price)) * 100;
    const periods = Math.abs(p2.offsetFromEnd - p1.offsetFromEnd);
    const rulerUp = pct >= 0;
    const stroke = rulerUp ? 'var(--ra-gain)' : 'var(--ra-loss)';
    const fill = rulerUp
      ? isSelected
        ? 'rgba(15, 118, 110, 0.22)'
        : 'rgba(15, 118, 110, 0.13)'
      : isSelected
        ? 'rgba(185, 28, 28, 0.22)'
        : 'rgba(185, 28, 28, 0.13)';
    const labelText = `${rulerUp ? '+' : ''}${pct.toFixed(2).replace('.', ',')}% · ${periods}p`;
    const labelX = Math.min(plotRight - 46, Math.max(padX + 4, (x1 + x2) / 2));
    const labelY = Math.max(padY + 12, ry - 5);

    return (
      <g key={key}>
        <rect
          x={rx}
          y={ry}
          width={rw}
          height={rh}
          fill={fill}
          stroke={stroke}
          strokeDasharray={isPreview ? '4 2' : '3 2'}
          strokeWidth={isSelected ? '1.15' : '0.85'}
          onPointerDown={(e) => {
            if (isPreview || draftStart !== null || editingState?.stickyMove) return;
            e.stopPropagation();
            setSelectedDrawing({ kind: 'regua', id: key });
          }}
          className={isPreview ? 'pointer-events-none' : 'cursor-pointer'}
        />
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={stroke}
          strokeWidth={isSelected ? '1.35' : '0.95'}
          strokeDasharray={isPreview ? '4 2' : undefined}
          pointerEvents="none"
        />
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          fill={stroke}
          fontSize="10"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
          pointerEvents="none"
        >
          {labelText}
        </text>
        {!isPreview && (
          <>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('regua', key, 'p1', e)
              }
            >
              <circle cx={x1} cy={y1} r="12" fill="transparent" />
              <circle
                cx={x1}
                cy={y1}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={stroke}
                strokeWidth="1.3"
              />
            </g>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('regua', key, 'p2', e)
              }
            >
              <circle cx={x2} cy={y2} r="12" fill="transparent" />
              <circle
                cx={x2}
                cy={y2}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={stroke}
                strokeWidth="1.3"
              />
            </g>
          </>
        )}
        {isPreview && (
          <>
            <circle cx={x1} cy={y1} r="3.2" fill={stroke} pointerEvents="none" />
            <circle cx={x2} cy={y2} r="3.2" fill={stroke} pointerEvents="none" />
          </>
        )}
      </g>
    );
  };

  const renderTrendGraphic = (
    key: string,
    p1: DrawingPoint,
    p2: DrawingPoint,
    isPreview: boolean,
    isSelected: boolean
  ) => {
    const x1 = xOfPoint(p1);
    const y1 = yOfPoint(p1);
    const x2 = xOfPoint(p2);
    const y2 = yOfPoint(p2);
    const stroke = isSelected ? 'var(--ra-secondary)' : 'var(--ra-primary)';

    return (
      <g key={key}>
        {/* Invisible wider hit line for easy selection */}
        {!isPreview && (
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth="14"
            className="cursor-pointer"
            onPointerDown={(e) => {
              if (draftStart !== null || editingState?.stickyMove) return;
              e.stopPropagation();
              setSelectedDrawing({ kind: 'tendencia', id: key });
            }}
          />
        )}
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={stroke}
          strokeWidth={isSelected ? '1.5' : '1.05'}
          strokeDasharray={isPreview ? '5 3' : undefined}
          pointerEvents="none"
        />
        {!isPreview && (
          <>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('tendencia', key, 'p1', e)
              }
            >
              <circle cx={x1} cy={y1} r="12" fill="transparent" />
              <circle
                cx={x1}
                cy={y1}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={stroke}
                strokeWidth="1.4"
              />
            </g>
            <g
              className="cursor-grab active:cursor-grabbing"
              onPointerDown={(e) =>
                handleEndpointPointerDown('tendencia', key, 'p2', e)
              }
            >
              <circle cx={x2} cy={y2} r="12" fill="transparent" />
              <circle
                cx={x2}
                cy={y2}
                r={isSelected ? '4.2' : '3.2'}
                fill="var(--ra-surface-lowest)"
                stroke={stroke}
                strokeWidth="1.4"
              />
            </g>
          </>
        )}
        {isPreview && (
          <>
            <circle cx={x1} cy={y1} r="3.2" fill={stroke} pointerEvents="none" />
            <circle cx={x2} cy={y2} r="3.2" fill={stroke} pointerEvents="none" />
          </>
        )}
      </g>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--ra-surface)] text-[var(--ra-on-surface)] pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
      <div className="max-w-5xl mx-auto">
        {/* Contextual Header */}
        <header className="sticky top-0 z-20 bg-[var(--ra-surface)]/95 backdrop-blur-sm border-b border-[var(--ra-outline-variant)] px-4 lg:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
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
                  {currentAsset.name} · {historySource || currentAsset.source}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Selecionar ativo"
                value={currentAsset.ticker}
                onChange={(e) => {
                  setHoveredIdx(null);
                  onUpdateChartState((prev) => ({
                    ...prev,
                    currentTicker: e.target.value,
                  }));
                }}
                className="rounded-lg border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-low)] px-2.5 py-1.5 font-mono text-xs text-[var(--ra-on-surface)] focus:border-[var(--ra-secondary)] focus:outline-none"
              >
                {sortedAssets.map((a) => (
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
            onOpenConnections={
              onOpenConnections
                ? () => {
                    setMenuOpen(false);
                    onOpenConnections();
                  }
                : undefined
            }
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
                {formatPrice(displayCurrency, displayHeadlinePrice)}
              </p>
              <p className="font-mono tabular-nums text-xs text-[var(--ra-on-surface-variant)] mt-1">
                {inspectedCandle
                  ? `${inspectedCandle.label} · F: ${formatPrice(displayCurrency, inspectedCandle.close)}${
                      inspectedCandle.volume > 0
                        ? ` · Vol: ${inspectedCandle.volume.toLocaleString('pt-BR')}`
                        : ''
                    }`
                  : isLoadingHistory
                    ? t.loadingChart
                    : `${t.readoutDefault} · ${isRealHistory ? t.realDataTag : t.offlineFallbackTag}`}
              </p>
            </div>
            <span
              className={`font-mono tabular-nums text-sm font-medium rounded-lg px-3 py-1 ${
                isUp
                  ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                  : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
              }`}
            >
              {formatChange(displayHeadlineChange)}
            </span>
          </section>

          {/* Tesouro Direto Metric Switcher (Bond Value vs Interest Rate) */}
          {isTesouro && (
            <section
              aria-label="Métrica do Tesouro Direto"
              className="flex items-center justify-between gap-2"
            >
              <div
                role="tablist"
                aria-label="Alternar valor do título e taxa de juros"
                className="grid grid-cols-2 w-full sm:w-auto rounded-xl bg-[var(--ra-surface-container)] p-1"
              >
                {(
                  [
                    { id: 'preco', label: t.tesouroMetricPrice },
                    { id: 'taxa', label: t.tesouroMetricRate },
                  ] as { id: TesouroMetric; label: string }[]
                ).map(({ id, label }) => {
                  const active = tesouroMetric === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => handleTesouroMetricChange(id)}
                      className={`rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)] shadow-sm'
                          : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Chart Type, Granularity & Quick Period Selector */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div
              role="tablist"
              aria-label="Tipo de gráfico"
              className="grid grid-cols-2 rounded-xl bg-[var(--ra-surface-container)] p-1"
            >
              {(
                [
                  { id: 'candle', label: t.candle, Icon: CandlestickChart },
                  { id: 'linha', label: t.linha, Icon: TrendingUp },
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
              aria-label="Seleção rápida de período"
              className="grid grid-cols-4 rounded-xl bg-[var(--ra-surface-container)] p-1"
            >
              {(['6m', '1y', '5y', 'max'] as ChartPeriod[]).map((p) => {
                const active = activePeriod === p;
                return (
                  <button
                    key={p}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => handlePeriodSelect(p)}
                    className={`rounded-lg py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--ra-primary)] text-[var(--ra-on-primary)] shadow-sm'
                        : 'text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]'
                    }`}
                  >
                    {t.periods[p]}
                  </button>
                );
              })}
            </div>

            <div
              role="tablist"
              aria-label="Tempo gráfico"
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
                    onClick={() => {
                      panOffsetRef.current = 0;
                      setPanOffset(0);
                      onUpdateChartState((prev) => ({
                        ...prev,
                        timeframe: id,
                        visibleCount: PERIOD_WINDOW_COUNTS[id][prev.period || '6m'],
                      }));
                    }}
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
                <span>
                  {t.fibonacci}
                  {fibs.length > 0 ? ` (${fibs.length})` : ''}
                </span>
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
                <span>
                  {t.regua}
                  {rulers.length > 0 ? ` (${rulers.length})` : ''}
                </span>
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
                <span>
                  {t.tendencia}
                  {trends.length > 0 ? ` (${trends.length})` : ''}
                </span>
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

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedDrawing && (
                <button
                  type="button"
                  onClick={handleDeleteSelectedDrawing}
                  aria-label={t.deleteSelectedDrawing}
                  title={t.deleteSelectedDrawing}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)] hover:opacity-90 transition-opacity"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={handleClearTools}
                aria-label={t.clearTools}
                title={t.clearTools}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ra-surface-low)] border border-[var(--ra-outline-variant)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)] hover:bg-[var(--ra-surface-container)] transition-colors"
              >
                <Layers className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Chart Canvas Card */}
          <article
            className={
              isMaximized
                ? 'fixed inset-0 z-[100] bg-[var(--ra-surface-lowest)] pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))] flex flex-col gap-2.5'
                : 'rounded-2xl bg-[var(--ra-surface-lowest)] p-4 border border-[var(--ra-outline-variant)] flex flex-col gap-2.5'
            }
          >
            <div className="relative z-30 shrink-0 flex items-center justify-between gap-2 text-xs text-[var(--ra-on-surface-variant)]">
              <div className="flex items-center gap-2 min-w-0">
                {isMaximized && (
                  <span className="font-mono text-xs font-semibold text-[var(--ra-on-surface)] shrink-0">
                    {currentAsset.ticker}
                  </span>
                )}
                <span className="text-[var(--ra-secondary)] font-medium truncate">
                  {toolHintText}
                </span>
              </div>

              <div className="shrink-0 flex items-center gap-1.5">
                {activeRulerForHeader && (
                  <span
                    className={`font-mono tabular-nums text-[11px] font-medium rounded-md px-2 py-0.5 ${
                      headerRulerPct >= 0
                        ? 'bg-[var(--ra-gain-container)] text-[var(--ra-on-gain-container)]'
                        : 'bg-[var(--ra-loss-container)] text-[var(--ra-on-loss-container)]'
                    }`}
                  >
                    {`${headerRulerPct >= 0 ? '+' : ''}${headerRulerPct
                      .toFixed(2)
                      .replace('.', ',')}% · ${headerRulerPeriods}p`}
                  </span>
                )}
                <span className="hidden sm:inline-block font-mono text-[11px] font-medium rounded-md bg-[var(--ra-surface-container)] px-2 py-0.5 text-[var(--ra-on-surface-variant)]">
                  {useLinearScale ? 'LIN' : 'LOG'}
                </span>

                <div
                  className="inline-flex items-center rounded-lg bg-[var(--ra-surface-container)] p-0.5 gap-1"
                  aria-label="Alcance de tempo"
                >
                  <button
                    type="button"
                    aria-label="Diminuir range"
                    onClick={() =>
                      setRangeCount(
                        chartState.visibleCount -
                          Math.max(4, Math.round(series.length * 0.2))
                      )
                    }
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]"
                  >
                    <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] font-medium text-[var(--ra-on-surface)] px-1">
                    {series.length}p
                  </span>
                  <button
                    type="button"
                    aria-label="Aumentar range"
                    onClick={() =>
                      setRangeCount(
                        chartState.visibleCount +
                          Math.max(4, Math.round(series.length * 0.2))
                      )
                    }
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)]"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {clampedPan > 0 && (
                  <button
                    type="button"
                    aria-label={t.jumpToLatest}
                    title={t.jumpToLatest}
                    onClick={() => {
                      panOffsetRef.current = 0;
                      setPanOffset(0);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ra-secondary)] text-[var(--ra-on-secondary)] hover:opacity-90 transition-opacity touch-manipulation"
                  >
                    <ChevronsRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={isMaximized}
                  aria-label={isMaximized ? t.exitMaximize : t.maximizeChart}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={handleToggleMaximize}
                  className={
                    isMaximized
                      ? 'inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[var(--ra-primary)] px-3.5 py-2 text-xs font-medium text-[var(--ra-on-primary)] shadow-sm touch-manipulation active:scale-95 transition'
                      : 'inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ra-surface-container)] text-[var(--ra-on-surface-variant)] hover:text-[var(--ra-on-surface)] touch-manipulation'
                  }
                >
                  {isMaximized ? (
                    <>
                      <Minimize2 className="w-4 h-4" aria-hidden="true" />
                      <span>{t.exitMaximize}</span>
                    </>
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Interactive SVG Container */}
            <div
              ref={chartContainerRef}
              className={`w-full relative overflow-hidden select-none touch-none cursor-crosshair ${
                isMaximized ? 'flex-1 min-h-0' : 'h-64 sm:h-72 lg:h-80'
              }`}
              onTouchStart={(e) => {
                if (e.touches.length === 2) {
                  isTwoFingerGestureRef.current = true;
                  axisDragRef.current = null;
                  setActiveAxisDrag(null);
                  if (
                    draftStart &&
                    draftPressRef.current?.isTouch &&
                    Date.now() - draftPressRef.current.time < 300
                  ) {
                    setDraftStart(null);
                    draftPressRef.current = null;
                  }
                  setEditingState(null);
                  setLiveEditPoint(null);
                  setHoveredIdx(null);
                  setLiveCursor(null);

                  const t0 = e.touches[0];
                  const t1 = e.touches[1];
                  pinchStartDistRef.current = Math.hypot(
                    t0.clientX - t1.clientX,
                    t0.clientY - t1.clientY
                  );
                  pinchStartCountRef.current = Math.min(
                    maxCandlesRef.current,
                    visibleCountRef.current
                  );
                  panStartMidXRef.current = (t0.clientX + t1.clientX) / 2;
                  panStartOffsetRef.current = panOffsetRef.current;
                }
              }}
              onTouchMove={(e) => {
                if (
                  e.touches.length === 2 &&
                  pinchStartDistRef.current !== null &&
                  panStartMidXRef.current !== null
                ) {
                  const t0 = e.touches[0];
                  const t1 = e.touches[1];
                  const dist = Math.hypot(
                    t0.clientX - t1.clientX,
                    t0.clientY - t1.clientY
                  );
                  const midX = (t0.clientX + t1.clientX) / 2;

                  let targetCount = pinchStartCountRef.current;
                  if (dist > 10 && Math.abs(dist - pinchStartDistRef.current) > 12) {
                    const ratio = pinchStartDistRef.current / dist;
                    targetCount = Math.round(pinchStartCountRef.current * ratio);
                    setRangeCount(targetCount);
                  }

                  const clampedCount = Math.min(
                    maxCandlesRef.current,
                    Math.max(Math.min(maxCandlesRef.current, 4), targetCount)
                  );
                  const pxPerCandle = Math.max(
                    2,
                    plotWRef.current / Math.max(1, clampedCount)
                  );
                  const dx = midX - panStartMidXRef.current;
                  const deltaCandles = dx / pxPerCandle;
                  setPanOffsetClamped(panStartOffsetRef.current + deltaCandles);
                }
              }}
              onTouchEnd={(e) => {
                if (e.touches.length < 2) {
                  pinchStartDistRef.current = null;
                  panStartMidXRef.current = null;
                }
                if (e.touches.length === 0) {
                  isTwoFingerGestureRef.current = false;
                }
              }}
              onTouchCancel={(e) => {
                if (e.touches.length < 2) {
                  pinchStartDistRef.current = null;
                  panStartMidXRef.current = null;
                }
                if (e.touches.length === 0) {
                  isTwoFingerGestureRef.current = false;
                }
              }}
              onPointerLeave={(e) => {
                if (e.pointerType !== 'touch') {
                  setHoveredIdx(null);
                  setLiveCursor(null);
                }
              }}
              onMouseLeave={() => {
                setHoveredIdx(null);
                setLiveCursor(null);
              }}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-full overflow-hidden cursor-crosshair"
                onPointerDown={handleSvgPointerDown}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
              >
                <defs>
                  <clipPath id="chart-plot-clip">
                    <rect x={0} y={0} width={plotRight} height={timelineTop} />
                  </clipPath>
                  <clipPath id="chart-price-clip">
                    <rect x={0} y={0} width={plotRight} height={priceBottom + 2} />
                  </clipPath>
                </defs>
                {/* Vertical Timeline Gridlines */}
                {timelineTicks.map((tick) => (
                  <line
                    key={`vgrid-${tick.idx}`}
                    x1={tick.x}
                    y1={padY}
                    x2={tick.x}
                    y2={timelineTop}
                    stroke="var(--ra-grid)"
                    strokeDasharray="3 3"
                    strokeWidth="0.9"
                    opacity="0.7"
                    pointerEvents="none"
                  />
                ))}
                {/* Price Gridlines */}
                {[0, 1, 2, 3].map((g) => {
                  const gy = padY + (g / 3) * priceHeight;
                  const axisVal = useLinearScale
                    ? linHigh - (g / 3) * linRange
                    : Math.exp(logHigh - (g / 3) * logRange);
                  return (
                    <g key={g} pointerEvents="none">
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
                        {formatAxisPrice(displayCurrency, axisVal)}
                      </text>
                    </g>
                  );
                })}

                {/* Volume Histogram Band */}
                {chartState.showVolume && (
                  <g pointerEvents="none">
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

                {/* Price Series: Candle (default) or Line */}
                <g clipPath="url(#chart-price-clip)" pointerEvents="none">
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
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={linePts}
                      />
                    </g>
                  ) : (
                    <g>
                      {series.map((d, i) => {
                        const step = plotW / Math.max(1, series.length);
                        const candleW = Math.max(1.2, step * 0.6);
                        const cx = padX + step * i + step / 2;
                        const up = d.close >= d.open;
                        const color = up ? 'var(--ra-gain)' : 'var(--ra-loss)';
                        const yHigh = yOf(d.high);
                        const yLow = yOf(d.low);
                        const yTop = yOf(Math.max(d.open, d.close));
                        const yBot = yOf(Math.min(d.open, d.close));
                        const bodyH = Math.max(1.5, yBot - yTop);
                        return (
                          <g key={i}>
                            <line
                              x1={cx}
                              y1={yHigh}
                              x2={cx}
                              y2={yLow}
                              stroke={color}
                              strokeWidth={step < 4 ? '1' : '1.4'}
                            />
                            <rect
                              x={cx - candleW / 2}
                              y={yTop}
                              width={candleW}
                              height={bodyH}
                              rx={candleW < 3 ? '0.5' : '1.2'}
                              fill={color}
                            />
                          </g>
                        );
                      })}
                    </g>
                  )}
                </g>

                <g clipPath="url(#chart-plot-clip)">
                  {/* Multiple Fibonacci Retracements (Always visible and editable) */}
                  {fibs.map((fb) =>
                    renderFibGraphic(
                      fb.id,
                      fb.p1,
                      fb.p2,
                      false,
                      selectedDrawing?.kind === 'fibonacci' &&
                        selectedDrawing.id === fb.id
                    )
                  )}

                  {/* Live Fibonacci Creation Preview */}
                  {chartState.activeTool === 'fibonacci' &&
                    draftStart &&
                    liveCursor &&
                    renderFibGraphic('draft-fib', draftStart, liveCursor, true, true)}

                  {/* Multiple Rulers (Always visible and editable) */}
                  {rulers.map((r) =>
                    renderRulerGraphic(
                      r.id,
                      r.p1,
                      r.p2,
                      false,
                      selectedDrawing?.kind === 'regua' && selectedDrawing.id === r.id
                    )
                  )}

                  {/* Live Ruler Creation Preview */}
                  {chartState.activeTool === 'regua' &&
                    draftStart &&
                    liveCursor &&
                    renderRulerGraphic('draft-ruler', draftStart, liveCursor, true, true)}

                  {/* Multiple Trend Lines (Always visible and editable) */}
                  {trends.map((tr) =>
                    renderTrendGraphic(
                      tr.id,
                      tr.p1,
                      tr.p2,
                      false,
                      selectedDrawing?.kind === 'tendencia' &&
                        selectedDrawing.id === tr.id
                    )
                  )}

                  {/* Live Trend Line Creation Preview */}
                  {chartState.activeTool === 'tendencia' &&
                    draftStart &&
                    liveCursor &&
                    renderTrendGraphic(
                      'draft-trend',
                      draftStart,
                      liveCursor,
                      true,
                      true
                    )}
                </g>

                {/* Readable Bottom Timeline Axis */}
                <g pointerEvents="none">
                  <line
                    x1={0}
                    y1={timelineTop}
                    x2={plotRight}
                    y2={timelineTop}
                    stroke="var(--ra-outline-variant)"
                    strokeWidth="1"
                  />
                  {timelineTicks.map((tick) => (
                    <g key={`xtick-${tick.idx}`}>
                      <line
                        x1={tick.x}
                        y1={timelineTop}
                        x2={tick.x}
                        y2={timelineTop + 4}
                        stroke="var(--ra-on-surface-variant)"
                        strokeWidth="1"
                        opacity="0.6"
                      />
                      <text
                        x={tick.x}
                        y={timelineTop + 16}
                        textAnchor={tick.anchor}
                        fill="var(--ra-on-surface-variant)"
                        fontSize="10.5"
                        fontWeight="500"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {tick.label}
                      </text>
                    </g>
                  ))}
                </g>

                {/* Full Horizontal & Vertical Crosshair */}
                {hoveredIdx !== null &&
                  series[hoveredIdx] &&
                  (() => {
                    const cx = xOf(hoveredIdx);
                    const cursorPrice = liveCursor
                      ? liveCursor.price
                      : series[hoveredIdx].close;
                    const cy = liveCursor
                      ? yOfPoint(liveCursor)
                      : yOf(series[hoveredIdx].close);
                    const vBottom = timelineTop;
                    const dateLabel = series[hoveredIdx].label;
                    const datePillW = Math.max(54, dateLabel.length * 6.8 + 14);
                    const datePillX = Math.max(
                      2,
                      Math.min(plotRight - datePillW, cx - datePillW / 2)
                    );
                    return (
                      <g pointerEvents="none">
                        {/* Vertical line spanning full chart height */}
                        <line
                          x1={cx}
                          y1={0}
                          x2={cx}
                          y2={vBottom}
                          stroke="var(--ra-on-surface-variant)"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                          opacity="0.7"
                        />
                        {/* Horizontal line spanning full chart width */}
                        <line
                          x1={0}
                          y1={cy}
                          x2={plotRight}
                          y2={cy}
                          stroke="var(--ra-on-surface-variant)"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                          opacity="0.7"
                        />
                        {/* Crosshair center dot */}
                        <circle
                          cx={cx}
                          cy={cy}
                          r="2.8"
                          fill="var(--ra-secondary)"
                        />
                        {/* Right-axis price pill */}
                        <rect
                          x={plotRight + 2}
                          y={cy - 9}
                          width={padRight - 4}
                          height={18}
                          rx="4"
                          fill="var(--ra-secondary)"
                        />
                        <text
                          x={W - 4}
                          y={cy + 3.5}
                          textAnchor="end"
                          fill="var(--ra-on-secondary)"
                          fontSize="9.5"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {formatAxisPrice(displayCurrency, cursorPrice)}
                        </text>
                        {/* Bottom-axis active date pill */}
                        <rect
                          x={datePillX}
                          y={timelineTop + 2}
                          width={datePillW}
                          height={18}
                          rx="4"
                          fill="var(--ra-secondary)"
                        />
                        <text
                          x={datePillX + datePillW / 2}
                          y={timelineTop + 14}
                          textAnchor="middle"
                          fill="var(--ra-on-secondary)"
                          fontSize="9.5"
                          fontWeight="600"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {dateLabel}
                        </text>
                      </g>
                    );
                  })()}

                {/* Interactive Scale Hit Regions: Drag to Expand/Contract, Double-Tap to Reset */}
                <g>
                  {/* Price Scale (Right Axis) */}
                  <line
                    x1={plotRight}
                    y1={0}
                    x2={plotRight}
                    y2={timelineTop}
                    stroke={
                      activeAxisDrag === 'price' || Math.abs(priceZoom - 1) > 0.02
                        ? 'var(--ra-secondary)'
                        : 'transparent'
                    }
                    strokeWidth="1.2"
                    opacity="0.7"
                    pointerEvents="none"
                  />
                  <rect
                    x={plotRight}
                    y={0}
                    width={padRight}
                    height={timelineTop}
                    fill={
                      activeAxisDrag === 'price'
                        ? 'rgba(120, 0, 38, 0.08)'
                        : 'transparent'
                    }
                    className="cursor-ns-resize touch-none"
                    onPointerDown={(e) => handleAxisPointerDown('price', e)}
                    onPointerMove={handleAxisPointerMove}
                    onPointerUp={handleAxisPointerUp}
                    onPointerCancel={handleAxisPointerCancel}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      resetPriceScale();
                    }}
                  />

                  {/* Time Scale (Bottom Axis) */}
                  <rect
                    x={0}
                    y={timelineTop - 14}
                    width={plotRight}
                    height={timelineH + 14}
                    fill={
                      activeAxisDrag === 'time'
                        ? 'rgba(120, 0, 38, 0.08)'
                        : 'transparent'
                    }
                    className="cursor-ew-resize touch-none"
                    onPointerDown={(e) => handleAxisPointerDown('time', e)}
                    onPointerMove={handleAxisPointerMove}
                    onPointerUp={handleAxisPointerUp}
                    onPointerCancel={handleAxisPointerCancel}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      resetTimeScale();
                    }}
                  />
                </g>
              </svg>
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
                {formatPrice(
                  displayCurrency,
                  (inspectedCandle ?? lastCandle).open
                )}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.close}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-on-surface)]">
                {formatPrice(
                  displayCurrency,
                  (inspectedCandle ?? lastCandle).close
                )}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.high}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-gain)]">
                {formatPrice(
                  displayCurrency,
                  inspectedCandle
                    ? inspectedCandle.high
                    : Math.max(...series.map((c) => c.high))
                )}
              </span>
            </div>
            <div className="rounded-xl bg-[var(--ra-surface-low)] p-3.5 flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[var(--ra-on-surface-variant)]">
                {t.low}
              </span>
              <span className="font-mono tabular-nums text-sm font-medium text-[var(--ra-loss)]">
                {formatPrice(
                  displayCurrency,
                  inspectedCandle
                    ? inspectedCandle.low
                    : Math.min(...series.map((c) => c.low))
                )}
              </span>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
