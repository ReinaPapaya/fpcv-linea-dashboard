import React, { useEffect } from 'react';
import { Calendar, Clock, ExternalLink, MapPin, X } from 'lucide-react';
import { formatResultado, formatSpanishDayHeader, getVenueMapsUrl } from '../services/search';
import type { PartidoEnriquecido } from '../types/sports';
import { TeamShield } from './TeamShield';

interface MatchDetailModalProps {
  partido: PartidoEnriquecido | null;
  onClose: () => void;
}

export const MatchDetailModal: React.FC<MatchDetailModalProps> = ({ partido, onClose }) => {
  useEffect(() => {
    if (!partido) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [partido, onClose]);

  if (!partido) return null;

  const resultadoTxt = formatResultado(partido.resultado);
  const mapsUrl = getVenueMapsUrl(partido);
  const isConcentratedVenue = Boolean(
    partido.venueClub && partido.local.club && partido.venueClub !== partido.local.club,
  );
  const showEstado =
    partido.estado &&
    partido.estado.toLowerCase() !== 'pendiente' &&
    partido.estado.toLowerCase() !== 'jugado';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-detail-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-5 pb-7 text-slate-900 shadow-2xl sm:rounded-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden="true" />

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide text-red-600">
              {partido.ligaNombre}
              {partido.jornada ? ` · Jornada ${partido.jornada}` : ''}
            </p>
            <h2 id="match-detail-title" className="font-display mt-0.5 text-2xl font-bold text-slate-900">
              Ficha del partido
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Equipos y marcador */}
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-col items-center text-center">
            <TeamShield
              src={partido.local.escudo}
              name={partido.local.nombre}
              shortName={partido.local.name_short}
              size="lg"
            />
            <p className="mt-2 text-sm font-semibold leading-snug text-slate-900">
              {partido.local.nombre}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {isConcentratedVenue ? 'Local (en acta)' : 'Local'}
            </p>
            {partido.local.localidad && (
              <p className="text-[11px] text-slate-400">
                Club de {partido.local.localidad}
              </p>
            )}
          </div>

          <div className="flex flex-col items-center justify-center px-2 text-center">
            {resultadoTxt ? (
              <span className="font-display text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {resultadoTxt}
              </span>
            ) : (
              <span className="font-display text-2xl font-bold text-slate-400">
                VS
              </span>
            )}
            {showEstado && (
              <span className="mt-1 text-xs font-medium capitalize text-amber-700">
                {partido.estado}
              </span>
            )}
          </div>

          <div className="flex flex-col items-center text-center">
            <TeamShield
              src={partido.visitante.escudo}
              name={partido.visitante.nombre}
              shortName={partido.visitante.name_short}
              size="lg"
            />
            <p className="mt-2 text-sm font-semibold leading-snug text-slate-900">
              {partido.visitante.nombre}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {isConcentratedVenue ? 'Visitante (en acta)' : 'Visitante'}
            </p>
            {partido.visitante.localidad && (
              <p className="text-[11px] text-slate-400">
                Club de {partido.visitante.localidad}
              </p>
            )}
          </div>
        </div>

        {/* Metadatos limpios */}
        <dl className="mt-5 divide-y divide-slate-100 text-sm">
          <div className="flex items-center gap-3 py-3">
            <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dt className="sr-only">Fecha</dt>
            <dd className="font-medium text-slate-800">{formatSpanishDayHeader(partido.fecha)}</dd>
          </div>

          <div className="flex items-center gap-3 py-3">
            <Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <dt className="sr-only">Hora</dt>
            <dd className="font-medium text-slate-800 tabular-nums">
              {partido.hora ? `${partido.hora} h` : 'Sin hora confirmada'}
            </dd>
          </div>

          {(partido.sede || partido.venueDireccion || mapsUrl) && (
            <div className="flex items-start gap-3 py-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <dt className="sr-only">Instalación</dt>
              <dd className="min-w-0 flex-1 text-slate-700">
                {partido.sede ? (
                  <span className="font-medium text-slate-900">{partido.sede}</span>
                ) : (
                  <span>Pista por confirmar</span>
                )}
                {partido.venueDireccion && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {partido.venueDireccion}
                  </p>
                )}
                {isConcentratedVenue && (
                  <p className="mt-1 text-xs font-medium text-amber-700">
                    Sede concentrada oficial: el encuentro se disputa en esta pista aunque figure otro club como local en el acta.
                  </p>
                )}
                {mapsUrl && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs">
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-red-600 hover:text-red-700"
                    >
                      <span>Abrir en Google Maps</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                    {partido.venueLat !== null && partido.venueLng !== null && (
                      <span className="text-slate-400 tabular-nums">
                        {partido.venueLat.toFixed(5)}, {partido.venueLng.toFixed(5)}
                      </span>
                    )}
                  </div>
                )}
              </dd>
            </div>
          )}
        </dl>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full min-h-[44px] rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
        >
          Cerrar
        </button>
      </div>
    </div>
  );
};
