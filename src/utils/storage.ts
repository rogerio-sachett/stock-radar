import { ChartDrawing, ChartState } from '../types';

export const APP_DATA_VERSION = 4;

const IDB_NAME = 'radarativos_persist_db';
const IDB_STORE = 'backup_state';
const IDB_KEY = 'snapshot_v1';

export type PersistSnapshot = Record<string, string>;

function openPersistDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveBackupSnapshot(snapshot: PersistSnapshot): Promise<void> {
  const db = await openPersistDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(snapshot, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore backup write errors
  } finally {
    db.close();
  }
}

export async function loadBackupSnapshot(): Promise<PersistSnapshot | null> {
  const db = await openPersistDb();
  if (!db) return null;
  try {
    return await new Promise<PersistSnapshot | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val && typeof val === 'object' ? (val as PersistSnapshot) : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function clearBackupSnapshot(): Promise<void> {
  const db = await openPersistDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  } finally {
    db.close();
  }
}

function migrateLegacySingleDrawings(
  legacy?: Record<string, [number, number]>
): Record<string, ChartDrawing[]> {
  if (!legacy || typeof legacy !== 'object') return {};
  const out: Record<string, ChartDrawing[]> = {};
  for (const [ticker, pair] of Object.entries(legacy)) {
    if (Array.isArray(pair) && pair.length >= 2) {
      out[ticker] = [
        {
          id: `migrated_${ticker}_${Date.now()}`,
          p1: { offsetFromEnd: 20, price: Number(pair[0]) || 0 },
          p2: { offsetFromEnd: 0, price: Number(pair[1]) || 0 },
        },
      ];
    }
  }
  return out;
}

export function migrateChartState(
  saved: Partial<ChartState> | null | undefined,
  defaults: ChartState
): ChartState {
  if (!saved || typeof saved !== 'object') {
    return defaults;
  }

  const migratedTrends =
    saved.trendsByTicker && Object.keys(saved.trendsByTicker).length > 0
      ? saved.trendsByTicker
      : migrateLegacySingleDrawings(saved.trendByTicker);
  const migratedRulers =
    saved.rulersByTicker && Object.keys(saved.rulersByTicker).length > 0
      ? saved.rulersByTicker
      : migrateLegacySingleDrawings(saved.rulerByTicker);
  const migratedFibs =
    saved.fibsByTicker && Object.keys(saved.fibsByTicker).length > 0
      ? saved.fibsByTicker
      : migrateLegacySingleDrawings(saved.fibByTicker);

  return {
    ...defaults,
    ...saved,
    schemaVersion: 3,
    chartType: saved.chartType === 'linha' ? 'linha' : 'candle',
    timeframe:
      saved.timeframe === 'semanal' || saved.timeframe === 'mensal'
        ? saved.timeframe
        : 'diario',
    period:
      saved.period === '1y' || saved.period === '5y' || saved.period === 'max'
        ? saved.period
        : '6m',
    tesouroMetric: saved.tesouroMetric === 'taxa' ? 'taxa' : 'preco',
    trendsByTicker: migratedTrends,
    rulersByTicker: migratedRulers,
    fibsByTicker: migratedFibs,
  };
}
