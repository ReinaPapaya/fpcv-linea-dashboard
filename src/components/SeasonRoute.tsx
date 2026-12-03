import React, { useState } from 'react';
import {
  CalendarX2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Home,
  MapPin,
  Plane,
} from 'lucide-react';
import {
  formatResultado,
  formatRouteAsPlainText,
  getStopMapsUrl,
  type RouteMonthGroup,
} from '../services/search';
import type { FiltrosEstado, PartidoEnriquecido } from '../types/sports';
import { TeamShield } from './TeamShield';

interface SeasonRouteProps {
  months: RouteMonthGroup[];
  totalPartidos: number;
  clubs: string[];
  filtros: FiltrosEstado;
  onSelectClub: (club: string) => void;
  onSelectPartido: (partido: PartidoEnriquecido) => void;
  onResetFilters: () => void;
}

export const SeasonRoute: React.FC<SeasonRouteProps> = ({
  months,
  totalPartidos,
  clubs,
  filtros,
  onSelectClub,
  onSelectPartido,
  onResetFilters,
}) => {
  const [expandedStops, setExpandedStops] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const totalStops = months.reduce((acc, m) => acc + m.stops.length, 0);

  const toggleStop = (key: string) => {
    setExpandedStops((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyRoute = async () => {
    const text = formatRouteAsPlainText(months, filtros.club || undefined);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silencioso
    }
  };

  const hasEntityFocus = Boolean(filtros.club || (filtros.modo === 'equipo' && filtros.equipoId));

  if (totalPartidos === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <CalendarX2 className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
        <h3 className="font-display mt-3 text-xl font-bold text-slate-900">
          Sin paradas para estos filtros
        </h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
          No hay encuentros registrados en la temporada con los filtros actuales.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
        >
          Restablecer filtros
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Selector rápido de club si todavía no se ha elegido uno para la ruta */}
      {!hasEntityFocus && clubs.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Elige un club para ver su ruta personal
              </p>
              <p className="text-xs text-slate-500">
                Verás cada fin de semana contra qué rival juega, si es en casa o fuera y su pista.
              </p>
            </div>
            <div className="sm:w-64 shrink-0">
              <label htmlFor="route-club-picker" className="sr-only">
                Elegir club para la ruta
              </label>
              <select
                id="route-club-picker"
                value={filtros.club}
                onChange={(e) => onSelectClub(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              >
                <option value="">Todos los enfrentamientos</option>
                {clubs.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Resumen de ruta y copiar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">{totalStops}</span>{' '}
          {totalStops === 1 ? 'parada' : 'paradas'}{' '}
          <span aria-hidden="true">·</span>{' '}
          <span className="tabular-nums">{totalPartidos}</span>{' '}
          {totalPartidos === 1 ? 'partido' : 'partidos'}
          {filtros.club ? (
            <>
              {' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-medium text-slate-800">{filtros.club}</span>
            </>
          ) : null}
        </p>

        <button
          type="button"
          onClick={() => void handleCopyRoute()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span>Copiado</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>Copiar ruta</span>
            </>
          )}
        </button>
      </div>

      {/* Línea temporal agrupada por mes */}
      <div className="space-y-7">
        {months.map((month) => (
          <section key={month.monthKey} aria-label={month.monthTitle}>
            <header className="mb-3 flex items-baseline justify-between border-b-2 border-slate-900 pb-1.5">
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-900">
                {month.monthTitle}
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {month.stops.length} {month.stops.length === 1 ? 'fecha' : 'fechas'}
              </span>
            </header>

            <div className="relative ml-2 border-l-2 border-slate-200 pl-4 space-y-3">
              {month.stops.map((stop) => {
                const isExpanded = Boolean(expandedStops[stop.key]);
                const playedCount = stop.partidos.filter((p) => p.tieneResultado).length;
                const stopMapsUrl = getStopMapsUrl(stop);

                return (
                  <div key={stop.key} className="relative">
                    {/* Nodo de la ruta */}
                    <span
                      aria-hidden="true"
                      className={`absolute -left-[22px] top-6 h-2.5 w-2.5 rounded-full ring-4 ring-slate-50 ${
                        stop.isNextUpcoming
                          ? 'bg-red-600'
                          : stop.isAllPlayed
                            ? 'bg-slate-400'
                            : 'bg-slate-900'
                      }`}
                    />

                    <article
                      className={`overflow-hidden rounded-2xl border bg-white transition-colors ${
                        stop.isNextUpcoming
                          ? 'border-red-300 shadow-xs'
                          : 'border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStop(stop.key)}
                        aria-expanded={isExpanded}
                        className="flex min-h-[72px] w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-slate-50/70 sm:px-4"
                      >
                        {/* Bloque fecha estilo federación */}
                        <div className="w-14 shrink-0 border-r border-slate-100 pr-2.5 text-center">
                          <span className="block text-base font-bold leading-tight text-slate-900 tabular-nums">
                            {stop.dayLabel}
                          </span>
                          {stop.monthShort ? (
                            <span className="mt-0.5 block text-[10px] font-semibold tracking-wider text-slate-400">
                              {stop.monthShort}
                            </span>
                          ) : null}
                        </div>

                        {/* Escudo(s) */}
                        <div className="shrink-0">
                          {stop.condicion ? (
                            <TeamShield
                              src={stop.rivalEscudo}
                              name={stop.title}
                              shortName={stop.rivalShortName}
                              size="md"
                            />
                          ) : (
                            <div className="flex items-center -space-x-2">
                              <TeamShield
                                src={stop.homeEscudo}
                                name={stop.title}
                                size="sm"
                              />
                              <TeamShield
                                src={stop.awayEscudo}
                                name={stop.title}
                                size="sm"
                              />
                            </div>
                          )}
                        </div>

                        {/* Datos principales de la parada */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                            <span className="font-semibold text-slate-400 tabular-nums">
                              {stop.jornadaLabel ?? `Parada ${stop.stopNumber}`}
                            </span>

                            {stop.condicion && (() => {
                              const isHomeVenue =
                                stop.venueOverride === 'home' ||
                                (!stop.venueOverride && stop.condicion === 'Local');
                              const isAwayVenue =
                                stop.venueOverride === 'away' ||
                                (!stop.venueOverride && stop.condicion === 'Visitante');
                              const label =
                                stop.venueOverride === 'home'
                                  ? 'En casa (sede)'
                                  : stop.venueOverride === 'away'
                                    ? 'Sede externa'
                                    : stop.condicion === 'Local'
                                      ? 'En casa'
                                      : stop.condicion === 'Visitante'
                                        ? 'Fuera'
                                        : 'Club';

                              return (
                                <>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold ${
                                      isHomeVenue
                                        ? 'text-slate-900'
                                        : isAwayVenue
                                          ? 'text-red-600'
                                          : 'text-slate-700'
                                    }`}
                                  >
                                    {isHomeVenue ? (
                                      <Home className="h-3 w-3" aria-hidden="true" />
                                    ) : (
                                      <Plane className="h-3 w-3" aria-hidden="true" />
                                    )}
                                    <span>{label}</span>
                                  </span>
                                </>
                              );
                            })()}

                            {stop.isNextUpcoming && (
                              <>
                                <span className="text-slate-300" aria-hidden="true">·</span>
                                <span className="font-bold text-red-600">Próxima</span>
                              </>
                            )}
                          </div>

                          <h3 className="mt-0.5 truncate text-sm font-bold text-slate-900 sm:text-[15px]">
                            {stop.condicion ? `vs ${stop.title}` : stop.title}
                          </h3>

                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            <span className="font-medium text-slate-700 tabular-nums">
                              {stop.partidos.length}{' '}
                              {stop.partidos.length === 1 ? 'partido' : 'partidos'}
                            </span>
                            {playedCount > 0 && playedCount < stop.partidos.length ? (
                              <span> ({playedCount} jug.)</span>
                            ) : stop.isAllPlayed ? (
                              <span> · Completada</span>
                            ) : null}
                            {stop.sede ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{stop.sede}</span>
                              </>
                            ) : null}
                          </p>
                        </div>

                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {/* Lista de partidos de esta parada */}
                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50/50">
                          {stopMapsUrl && (
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 text-xs">
                              <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-600">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                                <span className="truncate">{stop.sede || 'Pabellón'}</span>
                              </span>
                              <a
                                href={stopMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex shrink-0 items-center gap-1 font-semibold text-red-600 hover:text-red-700"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </div>
                          )}

                          <ul className="divide-y divide-slate-100">
                            {stop.partidos.map((p) => {
                              const score = formatResultado(p.resultado);
                              return (
                                <li key={p.id}>
                                  <button
                                    type="button"
                                    onClick={() => onSelectPartido(p)}
                                    className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white"
                                  >
                                    <span
                                      className={`w-12 shrink-0 text-xs font-semibold tabular-nums ${
                                        p.hora ? 'text-slate-900' : 'text-slate-400'
                                      }`}
                                    >
                                      {p.hora ?? 'Sin hora'}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-[11px] font-semibold text-slate-500">
                                        {p.ligaNombre}
                                      </p>
                                      <p className="truncate text-xs font-medium text-slate-900 sm:text-sm">
                                        {p.local.nombre} – {p.visitante.nombre}
                                      </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      {score ? (
                                        <span className="font-display text-base font-bold text-slate-900 tabular-nums">
                                          {score}
                                        </span>
                                      ) : null}
                                      <ChevronRight className="h-4 w-4 text-slate-300" aria-hidden="true" />
                                    </div>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </article>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
