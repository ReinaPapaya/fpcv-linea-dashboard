import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadSeasonFromCacheOrNetwork,
  readLocalBundle,
  syncMetadataOnly,
  syncRemoteData,
} from '../services/sync';
import type { DatosIndex, MaestrosData, TemporadaData } from '../types/sports';

export interface SyncNotice {
  type: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export function useSportsData(selectedClub: string) {
  const [index, setIndex] = useState<DatosIndex | null>(null);
  const [maestros, setMaestros] = useState<MaestrosData | null>(null);
  const [temporada, setTemporada] = useState<TemporadaData | null>(null);
  const [temporadaId, setTemporadaId] = useState<string>('');
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  const [initialLoading, setInitialLoading] = useState(true);
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [blockingError, setBlockingError] = useState<string | null>(null);
  const [notice, setNotice] = useState<SyncNotice | null>(null);

  const noticeTimeoutRef = useRef<number | null>(null);
  const activeClubRef = useRef<string>(selectedClub);
  activeClubRef.current = selectedClub;

  const showNotice = useCallback((next: SyncNotice) => {
    setNotice(next);
    if (noticeTimeoutRef.current) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setNotice(null);
    }, 4000);
  }, []);

  const bootstrapForClub = useCallback(
    async (club: string, preferredTemporadaId?: string) => {
      setBlockingError(null);
      const cleanClub = club.trim();
      const local = await readLocalBundle(preferredTemporadaId, cleanClub);

      // Si tenemos índice y maestros locales, pintamos al instante (con o sin club elegido)
      if (local.index && local.maestros) {
        if (activeClubRef.current.trim() !== cleanClub) return;

        setIndex(local.index);
        setMaestros(local.maestros);
        setTemporadaId(local.temporadaId || local.index.temporadaActual);
        setTemporada(local.temporada);
        setLastUpdatedAt(local.lastUpdatedAt);
        setInitialLoading(false);

        if (!cleanClub) {
          setSeasonLoading(false);
          if (local.needsMetadataRefresh && navigator.onLine) {
            try {
              const meta = await syncMetadataOnly(false);
              if (activeClubRef.current.trim() === cleanClub) {
                setIndex(meta.index);
                setMaestros(meta.maestros);
              }
            } catch {
              // Conservamos maestros locales
            }
          }
          return;
        }

        // Si hay club elegido y falta caché local o caducó (>6h)
        if (local.needsSeasonRefresh || local.needsMetadataRefresh) {
          if (!navigator.onLine) {
            setSeasonLoading(false);
            return;
          }

          if (!local.temporada) {
            setSeasonLoading(true);
          } else {
            setRefreshing(true);
          }

          try {
            const synced = await syncRemoteData({
              club: cleanClub,
              temporadaId: local.temporadaId || local.index.temporadaActual,
              force: false,
            });
            if (activeClubRef.current.trim() !== cleanClub) return;

            setIndex(synced.index);
            setMaestros(synced.maestros);
            setTemporada(synced.temporada);
            setTemporadaId(synced.temporadaId);
            setLastUpdatedAt(synced.updatedAt);

            if (local.temporada && synced.changed) {
              showNotice({ type: 'success', text: `Calendario de ${cleanClub} actualizado` });
            }
          } catch (err) {
            if (!local.temporada && activeClubRef.current.trim() === cleanClub) {
              const msg =
                err instanceof Error
                  ? err.message
                  : `No se pudieron descargar los partidos de ${cleanClub}.`;
              showNotice({ type: 'warning', text: msg });
            }
          } finally {
            setSeasonLoading(false);
            setRefreshing(false);
          }
        } else {
          setSeasonLoading(false);
        }
        return;
      }

      // Primera visita sin maestros locales: descargamos maestros + (si hay club) temporada
      setInitialLoading(true);
      try {
        const synced = await syncRemoteData({
          club: cleanClub || undefined,
          temporadaId: preferredTemporadaId,
          force: false,
        });
        if (activeClubRef.current.trim() !== cleanClub) return;

        setIndex(synced.index);
        setMaestros(synced.maestros);
        setTemporada(synced.temporada);
        setTemporadaId(synced.temporadaId);
        setLastUpdatedAt(synced.updatedAt);
      } catch (err) {
        if (activeClubRef.current.trim() !== cleanClub) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'No se han podido descargar los datos iniciales.';
        setBlockingError(msg);
      } finally {
        setInitialLoading(false);
        setSeasonLoading(false);
      }
    },
    [showNotice],
  );

  useEffect(() => {
    void bootstrapForClub(selectedClub, temporadaId || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClub]);

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, []);

  const selectTemporada = useCallback(
    async (nextId: string) => {
      if (!index || nextId === temporadaId) return;
      const cleanClub = selectedClub.trim();
      if (!cleanClub) {
        setTemporadaId(nextId);
        return;
      }
      setRefreshing(true);
      try {
        const result = await loadSeasonFromCacheOrNetwork(nextId, cleanClub, index, false);
        if (activeClubRef.current.trim() !== cleanClub) return;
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
    [index, temporadaId, selectedClub, showNotice],
  );

  const manualRefresh = useCallback(async () => {
    if (refreshing) return;
    const cleanClub = selectedClub.trim();
    setRefreshing(true);
    try {
      const synced = await syncRemoteData({
        club: cleanClub || undefined,
        temporadaId: temporadaId || undefined,
        force: true,
      });
      if (activeClubRef.current.trim() !== cleanClub) return;

      setIndex(synced.index);
      setMaestros(synced.maestros);
      setTemporada(synced.temporada);
      setTemporadaId(synced.temporadaId);
      setLastUpdatedAt(synced.updatedAt);

      if (cleanClub) {
        showNotice({
          type: 'success',
          text: synced.changed ? `Datos de ${cleanClub} actualizados` : 'Ya tienes los últimos datos',
        });
      } else {
        showNotice({ type: 'success', text: 'Catálogo de clubes actualizado' });
      }
    } catch {
      if (!temporada && cleanClub) {
        showNotice({
          type: 'warning',
          text: 'No se pudo conectar para descargar el calendario.',
        });
      } else {
        showNotice({
          type: 'warning',
          text: 'Sin conexión o error de red. Se mantienen los datos guardados.',
        });
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, selectedClub, temporadaId, temporada, showNotice]);

  return {
    index,
    maestros,
    temporada,
    temporadaId,
    lastUpdatedAt,
    initialLoading,
    seasonLoading,
    refreshing,
    blockingError,
    notice,
    retryInitial: () => bootstrapForClub(selectedClub, temporadaId || undefined),
    selectTemporada,
    manualRefresh,
  };
}
