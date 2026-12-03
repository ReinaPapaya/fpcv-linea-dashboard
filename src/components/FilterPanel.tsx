import React, { useState } from 'react';
import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type {
  CondicionFiltro,
  EquipoResuelto,
  FiltrosEstado,
  Liga,
  ModoFiltro,
  PlazoFiltro,
  VistaTab,
} from '../types/sports';

interface FilterPanelProps {
  filtros: FiltrosEstado;
  vista: VistaTab;
  clubs: string[];
  equipos: EquipoResuelto[];
  ligas: Liga[];
  hasActiveFilters: boolean;
  mobileExpanded: boolean;
  onToggleMobileExpanded: () => void;
  onChange: (patch: Partial<FiltrosEstado>) => void;
  onSelectClub: (club: string) => void;
  onReset: () => void;
}

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filtros,
  vista,
  clubs,
  equipos,
  ligas,
  hasActiveFilters,
  mobileExpanded,
  onToggleMobileExpanded,
  onChange,
  onSelectClub,
  onReset,
}) => {
  const equiposVisibles = filtros.club
    ? equipos.filter((e) => e.club === filtros.club)
    : equipos;

  const handleModoChange = (modo: ModoFiltro) => {
    if (modo === 'club') {
      onChange({ modo, equipoId: '' });
    } else {
      onChange({ modo });
    }
  };

  const [ligasExpanded, setLigasExpanded] = useState(false);

  const toggleLiga = (ligaId: string) => {
    const exists = filtros.ligaIds.includes(ligaId);
    const next = exists
      ? filtros.ligaIds.filter((id) => id !== ligaId)
      : [...filtros.ligaIds, ligaId];
    onChange({ ligaIds: next });
  };

  const selectedLeagueNames = ligas
    .filter((l) => filtros.ligaIds.includes(l.id))
    .map((l) => l.nombre);

  const ligaButtonLabel =
    filtros.ligaIds.length === 0
      ? 'Todas las ligas'
      : selectedLeagueNames.length === 1
        ? selectedLeagueNames[0]
        : `${filtros.ligaIds.length} ligas seleccionadas`;

  const activeFilterCount = [
    filtros.modo === 'equipo' ? filtros.equipoId : '',
    filtros.ligaIds.length > 0 ? 'ligas' : '',
    filtros.condicion !== 'todos' ? filtros.condicion : '',
    vista === 'proximos' && filtros.plazo !== 'semana_y_proximos' ? filtros.plazo : '',
    vista === 'resultados' && (filtros.fechaDesde || filtros.fechaHasta) ? 'dates' : '',
  ].filter(Boolean).length;

  return (
    <aside className="space-y-3" aria-label="Filtros de partidos">
      {/* Barra rápida móvil + buscador siempre visible */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filtros.busqueda}
              onChange={(e) => onChange({ busqueda: e.target.value })}
              placeholder="Buscar equipo, rival, localidad…"
              aria-label="Buscar por equipo, club rival, abreviatura o localidad"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
            {filtros.busqueda && (
              <button
                type="button"
                onClick={() => onChange({ busqueda: '' })}
                aria-label="Borrar búsqueda"
                className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleMobileExpanded}
            aria-expanded={mobileExpanded}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 lg:hidden whitespace-nowrap"
          >
            <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
          </button>
        </div>

        {/* Selector rápido de club en móvil cuando el panel completo está plegado */}
        {!mobileExpanded && (
          <div className="mt-2.5 flex items-center gap-2 lg:hidden">
            <label htmlFor="mobile-quick-club" className="sr-only">
              Club
            </label>
            <select
              id="mobile-quick-club"
              value={filtros.club}
              onChange={(e) => onSelectClub(e.target.value)}
              className="h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {clubs.map((club) => (
                <option key={club} value={club}>
                  {club}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onReset}
                aria-label="Limpiar filtros"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Cuerpo completo de filtros (siempre visible en desktop lg:, desplegable en móvil) */}
        <div className={`${mobileExpanded ? 'mt-4 block' : 'hidden'} space-y-4 lg:mt-4 lg:block`}>
          {/* Club consultado */}
          <div>
            <label htmlFor="filter-club" className="block text-xs font-semibold text-slate-500">
              Club
            </label>
            <select
              id="filter-club"
              value={filtros.club}
              onChange={(e) => onSelectClub(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
            >
              {clubs.map((club) => (
                <option key={club} value={club}>
                  {club}
                </option>
              ))}
            </select>
          </div>

          {/* Modo: Todo el club vs Equipo específico */}
          <div>
            <span className="block text-xs font-semibold text-slate-500">
              Alcance dentro del club
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleModoChange('club')}
                className={`min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filtros.modo === 'club'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todo el club
              </button>
              <button
                type="button"
                onClick={() => handleModoChange('equipo')}
                className={`min-h-[40px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  filtros.modo === 'equipo'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Equipo concreto
              </button>
            </div>
          </div>

          {/* Equipo específico (solo en modo equipo) */}
          {filtros.modo === 'equipo' && (
            <div>
              <label htmlFor="filter-equipo" className="block text-xs font-semibold text-slate-500">
                Equipo del club
              </label>
              <select
                id="filter-equipo"
                value={filtros.equipoId}
                onChange={(e) => onChange({ equipoId: e.target.value })}
                className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              >
                <option value="">Todos los equipos de {filtros.club}</option>
                {equiposVisibles.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nombre}
                  </option>
                ))}
              </select>

              <label className="mt-2 inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={filtros.incluirHistoricos}
                  onChange={(e) => onChange({ incluirHistoricos: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                />
                <span>Incluir equipos históricos sin partidos</span>
              </label>
            </div>
          )}

          {/* Ligas / Categorías (selección múltiple) */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-slate-500">
                Ligas / Categorías
              </span>
              {filtros.ligaIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChange({ ligaIds: [] })}
                  className="text-[11px] font-semibold text-red-600 hover:text-red-700"
                >
                  Todas
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setLigasExpanded((v) => !v)}
              aria-expanded={ligasExpanded}
              className="mt-1.5 flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-sm font-medium text-slate-900 transition-colors hover:bg-white focus:border-slate-900 focus:outline-none"
            >
              <span className="truncate">{ligaButtonLabel}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  ligasExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {!ligasExpanded && selectedLeagueNames.length > 1 && (
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                {selectedLeagueNames.join(' · ')}
              </p>
            )}

            {ligasExpanded && (
              <div className="mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {ligas.length === 0 ? (
                  <p className="px-3 py-2.5 text-xs text-slate-400">Sin ligas disponibles</p>
                ) : (
                  ligas.map((l) => {
                    const checked = filtros.ligaIds.includes(l.id);
                    return (
                      <label
                        key={l.id}
                        className={`flex min-h-[40px] cursor-pointer items-center gap-2.5 px-3 py-2 text-xs transition-colors ${
                          checked ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLiga(l.id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                        />
                        <span className="leading-snug">{l.nombre}</span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Condición Local / Visitante */}
          <div>
            <span className="block text-xs font-semibold text-slate-500">
              Condición
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'local', label: 'Local' },
                  { id: 'visitante', label: 'Visitante' },
                ] as { id: CondicionFiltro; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChange({ condicion: item.id })}
                  className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    filtros.condicion === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Plazo temporal */}
          {vista !== 'calendarios' && (
            <div>
              <span className="block text-xs font-semibold text-slate-500">
                Plazo de tiempo
              </span>

              {vista === 'proximos' && (
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'semana_y_proximos', label: 'Semana y próximos' },
                      { id: 'esta_semana', label: 'Solo esta semana' },
                      { id: 'toda', label: 'Toda la temporada' },
                      { id: 'personalizado', label: 'Fechas' },
                    ] as { id: PlazoFiltro; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChange({ plazo: opt.id })}
                      className={`min-h-[40px] rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        filtros.plazo === opt.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {(vista === 'resultados' || filtros.plazo === 'personalizado') && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="filter-desde" className="block text-[11px] font-medium text-slate-500">
                      Desde
                    </label>
                    <input
                      id="filter-desde"
                      type="date"
                      value={filtros.fechaDesde}
                      onChange={(e) => onChange({ fechaDesde: e.target.value })}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="filter-hasta" className="block text-[11px] font-medium text-slate-500">
                      Hasta
                    </label>
                    <input
                      id="filter-hasta"
                      type="date"
                      value={filtros.fechaHasta}
                      onChange={(e) => onChange({ fechaHasta: e.target.value })}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Limpiar filtros secundarios (conservando el club seleccionado) */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restablecer filtros</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
