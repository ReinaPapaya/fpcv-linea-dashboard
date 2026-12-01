import React, { useState } from 'react';
import { CalendarX2, Check, ChevronRight, Copy } from 'lucide-react';
import { type AgendaGroup, formatAgendaAsPlainText, formatResultado } from '../services/search';
import type { FiltrosEstado, PartidoEnriquecido, VistaTab } from '../types/sports';
import { TeamShield } from './TeamShield';

interface MatchAgendaProps {
  groups: AgendaGroup[];
  totalPartidos: number;
  vista: VistaTab;
  filtros: FiltrosEstado;
  onSelectPartido: (partido: PartidoEnriquecido) => void;
  onResetFilters: () => void;
}

export const MatchAgenda: React.FC<MatchAgendaProps> = ({
  groups,
  totalPartidos,
  vista,
  filtros,
  onSelectPartido,
  onResetFilters,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyAgenda = async () => {
    const text = formatAgendaAsPlainText(groups);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silencioso si el portapapeles no está disponible
    }
  };

  if (totalPartidos === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <CalendarX2 className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
        <h3 className="font-display mt-3 text-xl font-bold text-slate-900">
          Sin partidos para estos filtros
        </h3>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
          {vista === 'proximos'
            ? 'No hay encuentros programados en el plazo seleccionado.'
            : 'No hay encuentros registrados que coincidan con tu búsqueda.'}
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
        >
          Ver todos los partidos
        </button>
      </div>
    );
  }

  const focusLabel =
    filtros.modo === 'equipo' && filtros.equipoId
      ? groups[0]?.partidos.find(
          (p) => p.local.id === filtros.equipoId || p.visitante.id === filtros.equipoId,
        )?.local.id === filtros.equipoId
        ? groups[0]?.partidos.find((p) => p.local.id === filtros.equipoId)?.local.nombre
        : groups[0]?.partidos.find((p) => p.visitante.id === filtros.equipoId)?.visitante.nombre
      : filtros.club;

  return (
    <div className="space-y-5">
      {/* Cabecera de resumen y acción de copiar texto */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <p className="text-sm text-slate-600">
          <span className="font-semibold text-slate-900 tabular-nums">{totalPartidos}</span>{' '}
          {totalPartidos === 1 ? 'partido' : 'partidos'}
          {focusLabel ? (
            <>
              {' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-medium text-slate-800">{focusLabel}</span>
            </>
          ) : null}
        </p>

        <button
          type="button"
          onClick={() => void handleCopyAgenda()}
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
              <span>Copiar agenda</span>
            </>
          )}
        </button>
      </div>

      {/* Bloques agrupados por fecha (+ condición cuando hay familia/equipo) */}
      <div className="space-y-5">
        {groups.map((group) => (
          <section
            key={group.key}
            aria-label={group.titulo}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
          >
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/80 px-4 py-3 sm:px-5">
              <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {group.titulo}
              </h2>
              <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
                {group.partidos.length} {group.partidos.length === 1 ? 'partido' : 'partidos'}
              </span>
            </header>

            <ul className="divide-y divide-slate-100">
              {group.partidos.map((p) => {
                const scoreText = formatResultado(p.resultado);
                const highlightHome =
                  (filtros.modo === 'equipo' && filtros.equipoId === p.local.id) ||
                  Boolean(filtros.club && p.local.club === filtros.club);
                const highlightAway =
                  (filtros.modo === 'equipo' && filtros.equipoId === p.visitante.id) ||
                  Boolean(filtros.club && p.visitante.club === filtros.club);

                const showEstado =
                  p.estado &&
                  p.estado.toLowerCase() !== 'pendiente' &&
                  p.estado.toLowerCase() !== 'jugado';

                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onSelectPartido(p)}
                      className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/90 focus-visible:bg-slate-50 focus-visible:outline-none sm:gap-4 sm:px-5"
                    >
                      {/* Columna hora */}
                      <div className="w-16 shrink-0">
                        <span
                          className={`block text-sm font-semibold tabular-nums ${
                            p.hora ? 'text-slate-900' : 'text-slate-400 font-medium text-xs'
                          }`}
                        >
                          {p.hora ?? 'Sin hora'}
                        </span>
                      </div>

                      {/* Contenido principal */}
                      <div className="min-w-0 flex-1">
                        {/* Kicker limpio sin píldoras */}
                        <p className="truncate text-xs text-slate-500">
                          <span className="font-semibold text-slate-700">{p.ligaNombre}</span>
                          {p.sede ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{p.sede}</span>
                            </>
                          ) : null}
                          {showEstado ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-medium capitalize text-amber-700">{p.estado}</span>
                            </>
                          ) : null}
                        </p>

                        {/* Enfrentamiento con escudos */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-[15px]">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <TeamShield
                              src={p.local.escudo}
                              name={p.local.nombre}
                              shortName={p.local.name_short}
                              size="sm"
                            />
                            <span
                              className={`truncate ${
                                highlightHome ? 'font-bold text-slate-950' : 'font-medium text-slate-800'
                              }`}
                            >
                              {p.local.nombre}
                            </span>
                          </span>

                          <span className="text-slate-400" aria-hidden="true">
                            –
                          </span>

                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <TeamShield
                              src={p.visitante.escudo}
                              name={p.visitante.nombre}
                              shortName={p.visitante.name_short}
                              size="sm"
                            />
                            <span
                              className={`truncate ${
                                highlightAway ? 'font-bold text-slate-950' : 'font-medium text-slate-800'
                              }`}
                            >
                              {p.visitante.nombre}
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* Resultado o flecha */}
                      <div className="flex shrink-0 items-center gap-2">
                        {scoreText ? (
                          <span className="font-display text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                            {scoreText}
                          </span>
                        ) : null}
                        <ChevronRight className="h-4 w-4 text-slate-300" aria-hidden="true" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};
