import type { DatosIndex, MaestrosData, TemporadaData } from '../types/sports';
import {
  getStoredIndex,
  getStoredMaestros,
  getStoredTemporada,
  saveStoredIndex,
  saveStoredMaestros,
  saveStoredTemporada,
} from './storage';

export const DATA_BASE_URL = (import.meta.env.VITE_DATA_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/data';
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

export function isExpired(fetchedAt: number | undefined | null, ttlMs = CACHE_TTL_MS): boolean {
  if (!fetchedAt) return true;
  return Date.now() - fetchedAt >= ttlMs;
}

function resolveDataUrl(relativePath: string): string {
  if (/^https?:\/\//i.test(relativePath)) {
    return relativePath;
  }
  const clean = relativePath.replace(/^\/+/, '');
  return `${DATA_BASE_URL}/${clean}`;
}

function validateIndex(raw: unknown): raw is DatosIndex {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.temporadaActual === 'string' &&
    Array.isArray(obj.temporadas) &&
    obj.temporadas.length > 0 &&
    Boolean(obj.maestros && typeof (obj.maestros as Record<string, unknown>).ruta === 'string')
  );
}

function validateMaestros(raw: unknown): raw is MaestrosData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return typeof obj.version === 'number' && Array.isArray(obj.equipos) && obj.equipos.length > 0;
}

function validateTemporada(raw: unknown): raw is TemporadaData {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.temporada === 'string' &&
    Array.isArray(obj.ligas) &&
    Array.isArray(obj.partidos)
  );
}

async function fetchValidatedJson<T>(
  relativePath: string,
  validator: (raw: unknown) => raw is T,
  forceBypassCache: boolean,
): Promise<T> {
  const baseUrl = resolveDataUrl(relativePath);
  const url = forceBypassCache
    ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}t=${Date.now()}`
    : baseUrl;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} al descargar ${relativePath}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error(`Respuesta HTML inesperada en ${relativePath}`);
    }

    const parsed: unknown = await response.json();
    if (!validator(parsed)) {
      throw new Error(`Estructura JSON inválida en ${relativePath}`);
    }
    return parsed;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export interface LoadInitialResult {
  index: DatosIndex | null;
  maestros: MaestrosData | null;
  temporada: TemporadaData | null;
  temporadaId: string | null;
  lastUpdatedAt: number | null;
  needsBackgroundRefresh: boolean;
}

export async function readLocalBundle(preferredTemporadaId?: string): Promise<LoadInitialResult> {
  const [storedIndex, storedMaestros] = await Promise.all([
    getStoredIndex(),
    getStoredMaestros(),
  ]);

  if (!storedIndex || !storedMaestros) {
    return {
      index: storedIndex?.data ?? null,
      maestros: storedMaestros?.data ?? null,
      temporada: null,
      temporadaId: null,
      lastUpdatedAt: null,
      needsBackgroundRefresh: true,
    };
  }

  const targetId =
    preferredTemporadaId && storedIndex.data.temporadas.some((t) => t.id === preferredTemporadaId)
      ? preferredTemporadaId
      : storedIndex.data.temporadaActual;

  const storedSeason = await getStoredTemporada(targetId);
  const seasonMeta = storedIndex.data.temporadas.find((t) => t.id === targetId);
  const isClosed = Boolean(seasonMeta?.cerrada);

  const needsBackgroundRefresh =
    isExpired(storedIndex.fetchedAt) ||
    isExpired(storedMaestros.fetchedAt) ||
    (!storedSeason) ||
    (!isClosed && isExpired(storedSeason.fetchedAt));

  return {
    index: storedIndex.data,
    maestros: storedMaestros.data,
    temporada: storedSeason?.data ?? null,
    temporadaId: targetId,
    lastUpdatedAt: storedSeason?.fetchedAt ?? storedMaestros.fetchedAt,
    needsBackgroundRefresh,
  };
}

export interface SyncOutcome {
  index: DatosIndex;
  maestros: MaestrosData;
  temporada: TemporadaData;
  temporadaId: string;
  updatedAt: number;
  changed: boolean;
}

export async function syncRemoteData(options: {
  temporadaId?: string;
  force?: boolean;
  currentIndex?: DatosIndex | null;
  currentMaestros?: MaestrosData | null;
  currentTemporada?: TemporadaData | null;
}): Promise<SyncOutcome> {
  const force = Boolean(options.force);
  const now = Date.now();

  // 1. Descargar y validar índice (si falla y ya tenemos uno en caché cuando no es manual, no rompe nada)
  const freshIndex = await fetchValidatedJson('datos-index.json', validateIndex, force);
  await saveStoredIndex(freshIndex, now);

  // 2. Descargar maestros (si cambió versión, no existe o es forzado/caducado)
  const storedMaestros = await getStoredMaestros();
  const shouldFetchMaestros =
    force ||
    !storedMaestros ||
    storedMaestros.data.version !== freshIndex.maestros.version ||
    isExpired(storedMaestros.fetchedAt);

  let finalMaestros: MaestrosData;
  if (shouldFetchMaestros) {
    finalMaestros = await fetchValidatedJson(freshIndex.maestros.ruta, validateMaestros, force);
    await saveStoredMaestros(finalMaestros, now);
  } else {
    finalMaestros = storedMaestros.data;
  }

  // 3. Resolver temporada objetivo
  const targetId =
    options.temporadaId && freshIndex.temporadas.some((t) => t.id === options.temporadaId)
      ? options.temporadaId
      : freshIndex.temporadaActual;

  const seasonMeta = freshIndex.temporadas.find((t) => t.id === targetId);
  if (!seasonMeta) {
    throw new Error(`Temporada ${targetId} no registrada en datos-index.json`);
  }

  const storedSeason = await getStoredTemporada(targetId);
  const isClosed = Boolean(seasonMeta.cerrada);
  const indexSaysNewer =
    Boolean(seasonMeta.generado && storedSeason?.data.generado && seasonMeta.generado !== storedSeason.data.generado);

  const shouldFetchSeason =
    force ||
    !storedSeason ||
    indexSaysNewer ||
    (!isClosed && isExpired(storedSeason.fetchedAt));

  let finalSeason: TemporadaData;
  let updatedAt = storedSeason?.fetchedAt ?? now;
  let changed = false;

  if (shouldFetchSeason) {
    finalSeason = await fetchValidatedJson(seasonMeta.ruta, validateTemporada, force);
    changed = !storedSeason || storedSeason.data.generado !== finalSeason.generado || finalSeason.partidos.length !== storedSeason.data.partidos.length;
    await saveStoredTemporada(targetId, finalSeason, now);
    updatedAt = now;
  } else {
    finalSeason = storedSeason.data;
  }

  return {
    index: freshIndex,
    maestros: finalMaestros,
    temporada: finalSeason,
    temporadaId: targetId,
    updatedAt,
    changed,
  };
}

export async function loadSeasonFromCacheOrNetwork(
  temporadaId: string,
  index: DatosIndex,
  force = false,
): Promise<{ temporada: TemporadaData; updatedAt: number; fromNetwork: boolean }> {
  const stored = await getStoredTemporada(temporadaId);
  const meta = index.temporadas.find((t) => t.id === temporadaId);

  if (stored && !force) {
    const isClosed = Boolean(meta?.cerrada);
    if (isClosed || !isExpired(stored.fetchedAt)) {
      return { temporada: stored.data, updatedAt: stored.fetchedAt, fromNetwork: false };
    }
  }

  if (!meta) {
    if (stored) {
      return { temporada: stored.data, updatedAt: stored.fetchedAt, fromNetwork: false };
    }
    throw new Error(`Temporada ${temporadaId} no encontrada`);
  }

  try {
    const fresh = await fetchValidatedJson(meta.ruta, validateTemporada, force);
    const now = Date.now();
    await saveStoredTemporada(temporadaId, fresh, now);
    return { temporada: fresh, updatedAt: now, fromNetwork: true };
  } catch (err) {
    if (stored && !force) {
      return { temporada: stored.data, updatedAt: stored.fetchedAt, fromNetwork: false };
    }
    throw err;
  }
}
