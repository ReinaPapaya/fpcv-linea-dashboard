import type {
  EquipoMaestro,
  EquipoResuelto,
  FuentePortal,
  MaestrosData,
  PartidoRaw,
} from '../types/sports';

export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_VENUE_WORDS = new Set([
  'pabellon',
  'pavello',
  'polideportivo',
  'poliesportiu',
  'complejo',
  'complex',
  'instalaciones',
  'instalacions',
  'deportivas',
  'esportives',
  'deportivo',
  'esportiu',
  'municipal',
  'municipales',
  'pista',
  'pistas',
  'camp',
  'campo',
  'hoquei',
  'hockey',
  'patines',
  'patinaje',
  'patinatge',
  'linea',
  'linia',
  'club',
  'ciudad',
  'ciutat',
  'central',
  'cubierta',
  'cubierto',
  'centro',
  'centre',
  'del',
  'las',
  'los',
  'plana',
  'mar',
  'santa',
  'maria',
]);

const VENUE_SYNONYMS: Record<string, string> = {
  castello: 'castellon',
  elx: 'elche',
  orpesa: 'oropesa',
  sagunt: 'sagunto',
  zorrotza: 'zorroza',
  vilareal: 'vilareal',
};

export function extractVenueTokens(value: string | null | undefined): string[] {
  if (!value) return [];
  const norm = normalizeText(value)
    .replace(/vila-real/g, 'vilareal')
    .replace(/['’\-/,.;:()]+/g, ' ');

  const tokens: string[] = [];
  for (const rawWord of norm.split(/\s+/)) {
    const mapped = VENUE_SYNONYMS[rawWord] ?? rawWord;
    if (mapped.length < 3 || /^\d+$/.test(mapped)) continue;
    if (GENERIC_VENUE_WORDS.has(mapped)) continue;
    tokens.push(mapped);
  }
  return [...new Set(tokens)];
}

function buildSearchText(e: EquipoMaestro): string {
  const parts = [
    e.nombre,
    e.club,
    e.name_short ?? '',
    e.localidad,
    e.provincia,
    ...(e.alias ?? []),
    ...(e.fuentes?.fpcv?.aliases ?? []),
    ...(e.fuentes?.rfep?.aliases ?? []),
  ];
  return normalizeText(parts.join(' '));
}

function toResolved(e: EquipoMaestro): EquipoResuelto {
  return {
    id: e.id,
    nombre: e.nombre,
    club: e.club || e.nombre,
    escudo: e.escudo || '',
    localidad: e.localidad || '',
    provincia: e.provincia || '',
    instalacion: e.instalacion || '',
    direccion: e.direccion || '',
    latitud: typeof e.latitud === 'number' ? e.latitud : null,
    longitud: typeof e.longitud === 'number' ? e.longitud : null,
    name_short: e.name_short || '',
    activo: Boolean(e.activo),
    isOrphan: false,
    searchText: buildSearchText(e),
  };
}

export interface VenueCandidate {
  club: string;
  instalacion: string;
  direccion: string;
  localidad: string;
  latitud: number;
  longitud: number;
  instalacionTokens: string[];
  tokens: string[];
}

export interface ClubSummary {
  club: string;
  escudo: string;
  localidad: string;
  instalacion: string;
}

export interface MaestroCatalog {
  equipos: EquipoResuelto[];
  byId: Map<string, EquipoResuelto>;
  bySidgadId: Map<string, EquipoResuelto>;
  bySourceTeamId: Map<string, EquipoResuelto>;
  bySourceAlias: Map<string, EquipoResuelto>;
  venues: VenueCandidate[];
  resolve: (
    rawId: string | null | undefined,
    fallbackLogo?: string,
    fallbackName?: string,
    fuente?: FuentePortal,
  ) => EquipoResuelto;
}

export function buildMaestroCatalog(maestros: MaestrosData | null): MaestroCatalog {
  const byId = new Map<string, EquipoResuelto>();
  const bySidgadId = new Map<string, EquipoResuelto>();
  const bySourceTeamId = new Map<string, EquipoResuelto>();
  const bySourceAlias = new Map<string, EquipoResuelto>();
  const venuesMap = new Map<string, VenueCandidate>();
  const equipos: EquipoResuelto[] = [];

  if (maestros) {
    for (const raw of maestros.equipos) {
      const resolved = toResolved(raw);
      equipos.push(resolved);
      byId.set(raw.id, resolved);

      if (raw.teamId_actual) {
        const sid = String(raw.teamId_actual);
        bySidgadId.set(sid, resolved);
        bySourceTeamId.set(`fpcv:${sid}`, resolved);
      }
      for (const tid of raw.teamIds_historicos ?? []) {
        const sid = String(tid);
        bySidgadId.set(sid, resolved);
        bySourceTeamId.set(`fpcv:${sid}`, resolved);
      }

      for (const fuente of ['fpcv', 'rfep'] as const) {
        const cfg = raw.fuentes?.[fuente];
        if (!cfg) continue;
        for (const tid of cfg.teamIds ?? []) {
          const cleanId = String(tid).trim();
          if (cleanId) {
            bySourceTeamId.set(`${fuente}:${cleanId}`, resolved);
            bySidgadId.set(cleanId, resolved);
          }
        }
        for (const alias of cfg.aliases ?? []) {
          const norm = normalizeText(alias);
          if (norm && !bySourceAlias.has(`${fuente}:${norm}`)) {
            bySourceAlias.set(`${fuente}:${norm}`, resolved);
          }
          if (norm && !bySourceAlias.has(norm)) {
            bySourceAlias.set(norm, resolved);
          }
        }
      }

      const normNombre = normalizeText(raw.nombre);
      if (normNombre && !bySourceAlias.has(normNombre)) {
        bySourceAlias.set(normNombre, resolved);
      }

      if (typeof raw.latitud === 'number' && typeof raw.longitud === 'number') {
        const venueKey = `${raw.latitud.toFixed(5)},${raw.longitud.toFixed(5)}`;
        if (!venuesMap.has(venueKey)) {
          const instalacionTokens = extractVenueTokens(raw.instalacion);
          const tokens = extractVenueTokens(
            [raw.instalacion, raw.localidad, raw.club, raw.nombre, raw.direccion].join(' '),
          );
          venuesMap.set(venueKey, {
            club: raw.club || raw.nombre,
            instalacion: raw.instalacion || '',
            direccion: raw.direccion || '',
            localidad: raw.localidad || '',
            latitud: raw.latitud,
            longitud: raw.longitud,
            instalacionTokens,
            tokens,
          });
        }
      }
    }
  }

  const resolve = (
    rawId: string | null | undefined,
    fallbackLogo?: string,
    fallbackName?: string,
    fuente?: FuentePortal,
  ): EquipoResuelto => {
    if (!rawId) {
      return {
        id: '__descanso__',
        nombre: 'Descansa',
        club: 'Descansa',
        escudo: '',
        localidad: '',
        provincia: '',
        instalacion: '',
        direccion: '',
        latitud: null,
        longitud: null,
        name_short: '',
        activo: false,
        isOrphan: true,
        searchText: 'descansa',
      };
    }

    const rawStr = String(rawId).trim();
    const unprefixed = rawStr.replace(/^(?:fpcv|rfep):/i, '');
    const effectiveSource =
      fuente ??
      (rawStr.toLowerCase().startsWith('rfep:')
        ? 'rfep'
        : rawStr.toLowerCase().startsWith('fpcv:')
          ? 'fpcv'
          : undefined);

    const direct =
      byId.get(rawStr) ??
      (effectiveSource ? bySourceTeamId.get(`${effectiveSource}:${unprefixed}`) : undefined) ??
      (!effectiveSource ? bySidgadId.get(unprefixed) : undefined);

    if (direct) return direct;

    const normFallback = normalizeText(fallbackName);
    if (normFallback) {
      const byAlias =
        (effectiveSource ? bySourceAlias.get(`${effectiveSource}:${normFallback}`) : undefined) ??
        bySourceAlias.get(normFallback);
      if (byAlias) return byAlias;
    }

    const cleanName =
      (fallbackName && fallbackName.trim()) ||
      unprefixed.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

    return {
      id: rawStr,
      nombre: cleanName,
      club: cleanName,
      escudo: fallbackLogo || '',
      localidad: '',
      provincia: '',
      instalacion: '',
      direccion: '',
      latitud: null,
      longitud: null,
      name_short: '',
      activo: true,
      isOrphan: true,
      searchText: normalizeText(cleanName),
    };
  };

  return {
    equipos,
    byId,
    bySidgadId,
    bySourceTeamId,
    bySourceAlias,
    venues: [...venuesMap.values()],
    resolve,
  };
}

export function getActiveClubs(catalog: MaestroCatalog): ClubSummary[] {
  const map = new Map<string, ClubSummary>();
  for (const eq of catalog.equipos) {
    if (!eq.activo || !eq.club) continue;
    const existing = map.get(eq.club);
    if (!existing) {
      map.set(eq.club, {
        club: eq.club,
        escudo: eq.escudo,
        localidad: eq.localidad,
        instalacion: eq.instalacion,
      });
    } else {
      if (!existing.escudo && eq.escudo) existing.escudo = eq.escudo;
      if (!existing.localidad && eq.localidad) existing.localidad = eq.localidad;
      if (!existing.instalacion && eq.instalacion) existing.instalacion = eq.instalacion;
    }
  }
  return [...map.values()].sort((a, b) => a.club.localeCompare(b.club, 'es'));
}

export function getClubsAndTeamsForSeason(
  catalog: MaestroCatalog,
  partidos: PartidoRaw[],
  incluirHistoricos: boolean,
): { clubs: string[]; equipos: EquipoResuelto[] } {
  const participatingIds = new Set<string>();
  for (const p of partidos) {
    if (p.localId) participatingIds.add(catalog.resolve(p.localId, p.localLogo, p.localNombre, p.fuente).id);
    if (p.visitanteId) {
      participatingIds.add(catalog.resolve(p.visitanteId, p.visitanteLogo, p.visitanteNombre, p.fuente).id);
    }
  }

  const filteredTeams = catalog.equipos.filter((eq) => {
    if (!eq.activo && !incluirHistoricos) return false;
    if (incluirHistoricos) return true;
    return eq.activo || participatingIds.has(eq.id);
  });

  const sortedTeams = [...filteredTeams].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const clubSet = new Set<string>();
  for (const eq of sortedTeams) {
    if (eq.activo && eq.club) clubSet.add(eq.club);
  }
  const clubs = [...clubSet].sort((a, b) => a.localeCompare(b, 'es'));

  return { clubs, equipos: sortedTeams };
}
