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

const PERIOD_DEFAULT_COUNT: Record<ChartPeriod, number> = {
  '6m': 140,
  '1y': 270,
  '5y': 1400,
  max: 5000,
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
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isRealHistory, setIsRealHistory] = useState(false);
  const [historySource, setHistorySource] = useState<string>('');
  const [historyPrice, setHistoryPrice] = useState<number | null>(null);
  const [historyChange, setHistoryChange] = useState<number | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draftPressRef = useRef<{ x: number; y: number; isTouch: boolean } | null>(
    null
  );
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartCountRef = useRef<number>(chartState.visibleCount);
  const visibleCountRef = useRef<number>(chartState.visibleCount);
  const maxCandlesRef = useRef<number>(140);
  const onSyncQuoteRef = useRef(onSyncAssetQuote);
  onSyncQuoteRef.current = onSyncAssetQuote;

  const t = getT(lang);
  const activePeriod: ChartPeriod = chartState.period || '6m';

  const currentAsset = useMemo(() => {
    return (
      assets.find((a) => a.ticker === chartState.currentTicker) ||
      assets[0] || {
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
  }, [assets, chartState.currentTicker]);

  const isTesouro =
    currentAsset.category === 'Tesouro Direto' ||
    resolveTesouroSpec(currentAsset.ticker) !== null;
  const tesouroMetric: TesouroMetric =
    isTesouro && chartState.tesouroMetric === 'taxa' ? 'taxa' : 'preco';
  const displayCurrency: 'R$' | 'US$' | 'pts' | '%' =
    isTesouro && tesouroMetric === 'taxa' ? '%' : currentAsset.currency;
  const drawingKey =
    isTesouro && tesouroMetric === 'taxa'
      ? `${currentAsset.ticker}::taxa`
      : currentAsset.ticker;

  useEffect(() => {
    visibleCountRef.current = chartState.visibleCount;
  }, [chartState.visibleCount]);

  // Clear transient drawing state when switching ticker or Tesouro metric
  useEffect(() => {
    setDraftStart(null);
    setLiveCursor(null);
    setEditingState(null);
    setLiveEditPoint(null);
    setSelectedDrawing(null);
    setHoveredIdx(null);
  }, [currentAsset.ticker, tesouroMetric]);

  // Fetch real historical OHLCV whenever ticker, timeframe, period, or Tesouro metric changes
  useEffect(() => {
    let active = true;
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

  const series = useMemo(() => {
    if (rawCandles.length > 0) {
      const minKeep = Math.min(rawCandles.length, 4);
      const count = Math.min(
        rawCandles.length,
        Math.max(minKeep, chartState.visibleCount)
      );
      return rawCandles.slice(rawCandles.length - count);
    }
    return generateSeries(
      currentAsset.price,
      chartState.timeframe,
      Math.min(60, chartState.visibleCount)
    );
  }, [rawCandles, currentAsset.price, chartState.timeframe, chartState.visibleCount]);

  maxCandlesRef.current = rawCandles.length > 0 ? rawCandles.length : 60;

  const setRangeCount = (nextCount: number) => {
    const maxForTf = Math.max(4, maxCandlesRef.current);
    const minForTf = Math.min(8, maxForTf);
    const clamped = Math.min(maxForTf, Math.max(minForTf, Math.round(nextCount)));
    if (clamped !== visibleCountRef.current) {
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
    onUpdateChartState((prev) => ({
      ...prev,
      period,
      visibleCount: PERIOD_DEFAULT_COUNT[period],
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

  const lastCandle = series[series.length - 1];
  const inspectedCandle =
    hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;
  const displayHeadlinePrice =
    isTesouro && tesouroMetric === 'taxa'
      ? historyPrice ?? lastCandle.close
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
  const plotRight = W - padRight;
  const priceBottom = chartState.showVolume ? H - 54 : H - padY;
  const priceHeight = Math.max(60, priceBottom - padY);

  const allHigh = Math.max(...series.map((d) => d.high));
  const allLow = Math.min(...series.map((d) => d.low));
  const useLinearScale = allLow <= 0;

  const linPad = Math.max(0.05, (allHigh - allLow) * 0.08);
  const linHigh = allHigh + linPad;
  const linLow = allLow - linPad;
  const linRange = linHigh - linLow || 0.1;

  const rawLogHigh = Math.log(Math.max(0.0001, allHigh));
  const rawLogLow = Math.log(Math.max(0.0001, allLow));
  const isFlat = rawLogHigh - rawLogLow < 0.0001;
  const logHigh = isFlat ? rawLogHigh + 0.005 : rawLogHigh;
  const logLow = isFlat ? rawLogLow - 0.005 : rawLogLow;
  const logRange = logHigh - logLow || 0.01;

  const yOf = (val: number) =>
    useLinearScale
      ? padY + ((linHigh - val) / linRange) * priceHeight
      : padY + ((logHigh - Math.log(Math.max(0.0001, val))) / logRange) * priceHeight;
  const xOf = (idx: number) =>
    padX + (idx / Math.max(1, series.length - 1)) * plotW;

  const xOfPoint = (pt: DrawingPoint) => {
    const idx = series.length - 1 - pt.offsetFromEnd;
    return Math.min(plotRight, Math.max(padX, xOf(idx)));
  };
  const yOfPoint = (pt: DrawingPoint) => {
    return Math.min(priceBottom, Math.max(padY, yOf(pt.price)));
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
    const offsetFromEnd = Math.max(0, series.length - 1 - idx);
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
    const idx = Math.max(0, Math.min(series.length - 1, series.length - 1 - pt.offsetFromEnd));
    setHoveredIdx(idx);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToDrawingPoint(e.clientX, e.clientY);
    setLiveCursor(pt);
    const idx = Math.max(0, Math.min(series.length - 1, series.length - 1 - pt.offsetFromEnd));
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
  const volTop = H - 44;
  const volH = 38;
  const stepV = plotW / Math.max(1, series.length);
  const barW = Math.max(1, stepV * 0.62);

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
              <text
                x={rightX - 3}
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
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  pinchStartDistRef.current = Math.hypot(dx, dy);
                  pinchStartCountRef.current = chartState.visibleCount;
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
                }
              }}
              onTouchEnd={(e) => {
                if (e.touches.length < 2) pinchStartDistRef.current = null;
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
                className="w-full h-full overflow-visible cursor-crosshair"
                onPointerDown={handleSvgPointerDown}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
              >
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
                {chartState.chartType === 'linha' ? (
                  <g pointerEvents="none">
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
                  <g pointerEvents="none">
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
                    const vBottom = chartState.showVolume ? H - 6 : priceBottom;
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
                      </g>
                    );
                  })()}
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
