import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarRange, RefreshCw, Trophy } from 'lucide-react';
import { ClubSelectorScreen } from './components/ClubSelectorScreen';
import { FilterPanel } from './components/FilterPanel';
import { MatchAgenda } from './components/MatchAgenda';
import { MatchDetailModal } from './components/MatchDetailModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SeasonRoute } from './components/SeasonRoute';
import { useSportsData } from './hooks/useSportsData';
import {
  buildSeasonRoute,
  enrichMatches,
  filterAndSortMatches,
  formatLigaDisplayName,
  groupMatchesForAgenda,
} from './services/search';
import {
  buildMaestroCatalog,
  getActiveClubs,
  getClubsAndTeamsForSeason,
} from './services/teams';
import type { FiltrosEstado, PartidoEnriquecido, VistaTab } from './types/sports';

const PREFS_STORAGE_KEY = 'fpcv_preferencias_v1';

const INITIAL_FILTERS: FiltrosEstado = {
  busqueda: '',
  modo: 'club',
  club: '',
  equipoId: '',
  ligaIds: [],
  condicion: 'todos',
  plazo: 'semana_y_proximos',
  fechaDesde: '',
  fechaHasta: '',
  incluirHistoricos: false,
};

function loadSavedPreferences(): { vista: VistaTab; filtros: FiltrosEstado } {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { vista: 'proximos', filtros: INITIAL_FILTERS };
    const parsed = JSON.parse(raw) as {
      vista?: unknown;
      filtros?: Record<string, unknown>;
    };

    const vista: VistaTab =
      parsed.vista === 'proximos' || parsed.vista === 'resultados' || parsed.vista === 'calendarios'
        ? parsed.vista
        : 'proximos';

    const f = parsed.filtros ?? {};
    const legacyLigaId = typeof f.ligaId === 'string' && f.ligaId ? [f.ligaId] : [];
    const ligaIds = Array.isArray(f.ligaIds)
      ? f.ligaIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
      : legacyLigaId;

    const filtros: FiltrosEstado = {
      busqueda: typeof f.busqueda === 'string' ? f.busqueda : '',
      modo: f.modo === 'equipo' ? 'equipo' : 'club',
      club: typeof f.club === 'string' ? f.club : '',
      equipoId: typeof f.equipoId === 'string' ? f.equipoId : '',
      ligaIds,
      condicion:
        f.condicion === 'local' || f.condicion === 'visitante' ? f.condicion : 'todos',
      plazo:
        f.plazo === 'esta_semana' || f.plazo === 'toda' || f.plazo === 'personalizado'
          ? f.plazo
          : 'semana_y_proximos',
      fechaDesde: typeof f.fechaDesde === 'string' ? f.fechaDesde : '',
      fechaHasta: typeof f.fechaHasta === 'string' ? f.fechaHasta : '',
      incluirHistoricos: Boolean(f.incluirHistoricos),
    };

    return { vista, filtros };
  } catch {
    return { vista: 'proximos', filtros: INITIAL_FILTERS };
  }
}

function formatLastUpdated(ts: number | null): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function App() {
  const [initialPrefs] = useState(loadSavedPreferences);
  const [vista, setVista] = useState<VistaTab>(initialPrefs.vista);
  const [filtros, setFiltros] = useState<FiltrosEstado>(initialPrefs.filtros);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedPartido, setSelectedPartido] = useState<PartidoEnriquecido | null>(null);

  const {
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
    retryInitial,
    selectTemporada,
    manualRefresh,
  } = useSportsData(filtros.club);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ vista, filtros }),
      );
    } catch {
      // Ignorar si el almacenamiento está restringido
    }
  }, [vista, filtros]);

  const catalog = useMemo(() => buildMaestroCatalog(maestros), [maestros]);
  const activeClubSummaries = useMemo(() => getActiveClubs(catalog), [catalog]);

  const { clubs, equipos } = useMemo(
    () =>
      getClubsAndTeamsForSeason(
        catalog,
        temporada?.partidos ?? [],
        filtros.incluirHistoricos,
      ),
    [catalog, temporada, filtros.incluirHistoricos],
  );

  const partidosEnriquecidos = useMemo(
    () => enrichMatches(temporada, catalog),
    [temporada, catalog],
  );

  const partidosFiltrados = useMemo(
    () => filterAndSortMatches(partidosEnriquecidos, filtros, vista),
    [partidosEnriquecidos, filtros, vista],
  );

  const agendaGroups = useMemo(
    () => groupMatchesForAgenda(partidosFiltrados, filtros),
    [partidosFiltrados, filtros],
  );

  const routeMonths = useMemo(
    () => buildSeasonRoute(partidosFiltrados, filtros),
    [partidosFiltrados, filtros],
  );

  const ligasOrdenadas = useMemo(() => {
    const list = (temporada?.ligas ?? []).map((liga) => ({
      ...liga,
      nombre: formatLigaDisplayName(liga.nombre),
    }));
    return list.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [temporada]);

  const updateFilters = (patch: Partial<FiltrosEstado>) => {
    setFiltros((prev) => ({ ...prev, ...patch }));
  };

  const handleSelectClub = (club: string) => {
    setFiltros((prev) => ({
      ...prev,
      club,
      modo: 'club',
      equipoId: '',
      ligaIds: [],
    }));
  };

  const resetSecondaryFilters = () => {
    setFiltros((prev) => ({
      ...INITIAL_FILTERS,
      club: prev.club,
    }));
  };

  const hasActiveFilters = Boolean(
    filtros.busqueda ||
      filtros.equipoId ||
      filtros.ligaIds.length > 0 ||
      filtros.condicion !== 'todos' ||
      (vista === 'proximos' && filtros.plazo !== 'semana_y_proximos') ||
      (vista === 'resultados' && (filtros.fechaDesde || filtros.fechaHasta)),
  );

  const handleSelectTemporada = (nextId: string) => {
    setFiltros((prev) => ({ ...prev, equipoId: '', ligaIds: [] }));
    void selectTemporada(nextId);
  };

  const activeSeasonMeta = index?.temporadas.find((t) => t.id === temporadaId);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar compacta: 3 zonas limpias */}
      <header className="sticky top-0 z-30 h-14 border-b border-slate-800 bg-slate-900 text-white">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Zona 1: Wordmark de una sola línea */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setVista('proximos');
              resetSecondaryFilters();
            }}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            FPCV Línea
          </a>

          {/* Zona 2: Navegación en escritorio */}
          <nav
            aria-label="Secciones principales"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {(
              [
                { id: 'proximos', label: 'Próximos' },
                { id: 'resultados', label: 'Resultados' },
                { id: 'calendarios', label: 'Calendarios' },
              ] as { id: VistaTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setVista(tab.id)}
                className={`relative py-4 text-sm transition-colors whitespace-nowrap shrink-0 ${
                  vista === tab.id
                    ? 'font-semibold text-white after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-red-500'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Zona 3: Selector de temporada + Actualizar + Instalar */}
          <div className="flex items-center gap-2 shrink-0">
            {index && index.temporadas.length > 0 && (
              <>
                <label htmlFor="season-select" className="sr-only">
                  Temporada
                </label>
                <select
                  id="season-select"
                  value={temporadaId}
                  onChange={(e) => handleSelectTemporada(e.target.value)}
                  className="h-9 max-w-[132px] rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs font-medium text-slate-100 focus:border-slate-500 focus:outline-none sm:max-w-none sm:px-2.5"
                >
                  {index.temporadas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => void manualRefresh()}
              disabled={refreshing || seasonLoading}
              aria-label="Actualizar datos ahora"
              className="inline-flex h-9 min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing || seasonLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Actualizar</span>
            </button>

            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Navegación móvil bajo la barra superior (deja libre la esquina inferior derecha) */}
      {filtros.club && (
        <nav
          aria-label="Navegación móvil"
          className="sticky top-14 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
        >
          <div className="mx-auto grid h-11 max-w-6xl grid-cols-3 px-2">
            {(
              [
                { id: 'proximos', label: 'Próximos', Icon: CalendarDays },
                { id: 'resultados', label: 'Resultados', Icon: Trophy },
                { id: 'calendarios', label: 'Calendarios', Icon: CalendarRange },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = vista === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVista(id)}
                  className={`relative flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'text-slate-900 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-red-600'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-red-600' : 'text-slate-400'}`} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <OfflineIndicator />

      {/* Aviso puntual tras sincronización */}
      {notice && (
        <div
          role="status"
          className={`border-b px-4 py-2 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : notice.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-slate-100 text-slate-800'
          }`}
        >
          <div className="mx-auto max-w-6xl">{notice.text}</div>
        </div>
      )}

      {/* Contenido principal */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-10 sm:px-6">
        {initialLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <RefreshCw className="mx-auto h-7 w-7 animate-spin text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              Cargando catálogo de clubes…
            </p>
          </div>
        ) : blockingError ? (
          <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-slate-900">
              No se han podido descargar los datos
            </h1>
            <p className="mt-2 text-sm text-slate-600">{blockingError}</p>
            <button
              type="button"
              onClick={() => void retryInitial()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Reintentar
            </button>
          </div>
        ) : !filtros.club ? (
          <ClubSelectorScreen
            clubs={activeClubSummaries}
            onSelectClub={handleSelectClub}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[310px_1fr] lg:items-start">
            {/* Columna izquierda: Filtros */}
            <div className="lg:sticky lg:top-20">
              <FilterPanel
                filtros={filtros}
                vista={vista}
                clubs={clubs}
                equipos={equipos}
                ligas={ligasOrdenadas}
                hasActiveFilters={hasActiveFilters}
                mobileExpanded={mobileFiltersOpen}
                onToggleMobileExpanded={() => setMobileFiltersOpen((v) => !v)}
                onChange={updateFilters}
                onSelectClub={handleSelectClub}
                onReset={resetSecondaryFilters}
              />
            </div>

            {/* Columna derecha: Agenda o Ruta de temporada */}
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {vista === 'proximos'
                    ? 'Próximos partidos'
                    : vista === 'resultados'
                      ? 'Resultados'
                      : 'Ruta de temporada'}
                </h1>
                <p className="text-xs text-slate-500">
                  {activeSeasonMeta?.nombre || temporada?.temporada}
                  {activeSeasonMeta?.cerrada ? ' · Cerrada' : ''}
                  {lastUpdatedAt ? ` · Act. ${formatLastUpdated(lastUpdatedAt)}` : ''}
                </p>
              </div>

              {seasonLoading && !temporada ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                  <RefreshCw className="mx-auto h-7 w-7 animate-spin text-slate-400" aria-hidden="true" />
                  <p className="mt-3 text-sm font-medium text-slate-700">
                    Descargando competiciones FPCV y RFEP de {filtros.club}…
                  </p>
                </div>
              ) : vista === 'calendarios' ? (
                <SeasonRoute
                  months={routeMonths}
                  totalPartidos={partidosFiltrados.length}
                  clubs={clubs}
                  filtros={filtros}
                  onSelectClub={handleSelectClub}
                  onSelectPartido={setSelectedPartido}
                  onResetFilters={resetSecondaryFilters}
                />
              ) : (
                <MatchAgenda
                  groups={agendaGroups}
                  totalPartidos={partidosFiltrados.length}
                  vista={vista}
                  filtros={filtros}
                  onSelectPartido={setSelectedPartido}
                  onResetFilters={resetSecondaryFilters}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Pie discreto evitando la esquina inferior derecha */}
      <footer className="border-t border-slate-200 bg-white py-4 text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 pr-20 sm:flex-row sm:items-center sm:justify-between sm:px-6 md:pr-24">
          <span>FPCV · RFEP Hockey Línea · Consulta offline de calendarios y resultados</span>
          {temporada?.generado ? (
            <span>Datos generados: {temporada.generado.slice(0, 16).replace('T', ' ')}</span>
          ) : null}
        </div>
      </footer>

      <MatchDetailModal
        partido={selectedPartido}
        onClose={() => setSelectedPartido(null)}
      />
    </div>
  );
}
