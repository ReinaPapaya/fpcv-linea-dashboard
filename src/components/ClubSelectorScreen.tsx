import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { ClubSummary } from '../services/teams';
import { TeamShield } from './TeamShield';

interface ClubSelectorScreenProps {
  clubs: ClubSummary[];
  onSelectClub: (club: string) => void;
}

export const ClubSelectorScreen: React.FC<ClubSelectorScreenProps> = ({
  clubs,
  onSelectClub,
}) => {
  return (
    <section
      aria-labelledby="club-onboarding-title"
      className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <div className="border-b border-slate-100 pb-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
          FPCV · RFEP Hockey Línea
        </p>
        <h1
          id="club-onboarding-title"
          className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
        >
          Elige tu club para empezar
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Descargaremos únicamente las competiciones autonómicas y nacionales en las que participa tu club. Tu elección quedará guardada en este dispositivo.
        </p>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {clubs.map((item) => (
          <li key={item.club}>
            <button
              type="button"
              onClick={() => onSelectClub(item.club)}
              className="flex min-h-[64px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-left transition-colors hover:border-slate-900 hover:bg-white focus-visible:border-slate-900 focus-visible:outline-none"
            >
              <TeamShield
                src={item.escudo}
                name={item.club}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {item.club}
                </p>
                {item.localidad && (
                  <p className="truncate text-xs text-slate-500">
                    {item.localidad}
                  </p>
                )}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
