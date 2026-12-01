import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadSeasonFromCacheOrNetwork,
  readLocalBundle,
  syncRemoteData,
} from '../services/sync';
import type { DatosIndex, MaestrosData, TemporadaData } from '../types/sports';

export interface SyncNotice {
  type: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export function useSportsData() {
  const [index, setIndex] = useState<DatosIndex | null>(null);
  const [maestros, setMaestros] = useState<MaestrosData | null>(null);
  const [temporada, setTemporada] = useState<TemporadaData | null>(null);
  const [temporadaId, setTemporadaId] = useState<string>('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [blockingError, setBlockingError] = useState<string | null>(null);
  const [notice, setNotice] = useState<SyncNotice | null>(null);

  const noticeTimeoutRef = useRef<number | null>(null);

  const showNotice = useCallback((next: SyncNotice) => {
    setNotice(next);
    if (noticeTimeoutRef.current) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 4000);
  }, []);

  const bootstrap = useCallback(async () => {
    setBlockingError(null);
    const local = await readLocalBundle();

    if (local.index && local.maestros && local.temporada && local.temporadaId) {
      setIndex(local.index);
      setMaestros(local.maestros);
      setTemporada(local.temporada);
      setTemporadaId(local.temporadaId);
      setLastUpdatedAt(local.lastUpdatedAt);
      setInitialLoading(false);

      if (local.needsBackgroundRefresh && navigator.onLine) {
        setRefreshing(true);
        try {
          const synced = await syncRemoteData({
            temporadaId: local.temporadaId,
            force: false,
          });
          setIndex(synced.index);
          setMaestros(synced.maestros);
          setTemporada(synced.temporada);
          setTemporadaId(synced.temporadaId);
          setLastUpdatedAt(synced.updatedAt);
          if (synced.changed) {
            showNotice({ type: 'success', text: 'Calendario actualizado' });
          }
        } catch {
          // Si falla la actualización en segundo plano, conservamos intactos los datos locales
        } finally {
          setRefreshing(false);
        }
      }
      return;
    }

    // No hay datos locales completos: descargamos antes de mostrar el calendario
    setInitialLoading(true);
    try {
      const synced = await syncRemoteData({ force: false });
      setIndex(synced.index);
      setMaestros(synced.maestros);
      setTemporada(synced.temporada);
      setTemporadaId(synced.temporadaId);
      setLastUpdatedAt(synced.updatedAt);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se han podido descargar los datos iniciales.';
      setBlockingError(msg);
    } finally {
      setInitialLoading(false);
    }
  }, [showNotice]);

  useEffect(() => {
    void bootstrap();
    return () => {
      if (noticeTimeoutRef.current) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, [bootstrap]);

  const selectTemporada = useCallback(
    async (nextId: string) => {
      if (!index || nextId === temporadaId) return;
      setRefreshing(true);
      try {
        const result = await loadSeasonFromCacheOrNetwork(nextId, index, false);
        setTemporadaId(nextId);
        setTemporada(result.temporada);
        setLastUpdatedAt(result.updatedAt);
      } catch {
        showNotice({
          type: 'warning',
          text: `No se pudo cargar la temporada ${nextId} sin conexión.`,
        });
      } finally {
        setRefreshing(false);
      }
    },
    [index, temporadaId, showNotice],
  );

  const manualRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const synced = await syncRemoteData({
        temporadaId: temporadaId || undefined,
        force: true,
        currentIndex: index,
        currentMaestros: maestros,
        currentTemporada: temporada,
      });
      setIndex(synced.index);
      setMaestros(synced.maestros);
      setTemporada(synced.temporada);
      setTemporadaId(synced.temporadaId);
      setLastUpdatedAt(synced.updatedAt);
      showNotice({
        type: 'success',
        text: synced.changed ? 'Datos actualizados' : 'Ya tienes los últimos datos',
      });
    } catch {
      if (!temporada) {
        setBlockingError('No se pudo conectar para descargar el calendario.');
      } else {
        showNotice({
          type: 'warning',
          text: 'Sin conexión o error de red. Se mantienen los datos guardados.',
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, temporadaId, index, maestros, temporada, showNotice]);

  return {
    index,
    maestros,
    temporada,
    temporadaId,
    lastUpdatedAt,
    initialLoading,
    refreshing,
    blockingError,
    notice,
    retryInitial: bootstrap,
    selectTemporada,
    manualRefresh,
  };
}
