import type { EquipoMaestro, EquipoResuelto, MaestrosData, PartidoRaw } from '../types/sports';

export function normalizeText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSearchText(e: EquipoMaestro): string {
  const parts = [
    e.nombre,
    e.club,
    e.name_short ?? '',
    e.localidad,
    e.provincia,
    ...(e.alias ?? []),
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
    name_short: e.name_short || '',
    activo: Boolean(e.activo),
    isOrphan: false,
    searchText: buildSearchText(e),
  };
}

export interface MaestroCatalog {
  equipos: EquipoResuelto[];
  byId: Map<string, EquipoResuelto>;
  bySidgadId: Map<string, EquipoResuelto>;
  resolve: (rawId: string | null | undefined, fallbackLogo?: string, fallbackName?: string) => EquipoResuelto;
}

export function buildMaestroCatalog(maestros: MaestrosData | null): MaestroCatalog {
  const byId = new Map<string, EquipoResuelto>();
  const bySidgadId = new Map<string, EquipoResuelto>();
  const equipos: EquipoResuelto[] = [];

  if (maestros) {
    for (const raw of maestros.equipos) {
      const resolved = toResolved(raw);
      equipos.push(resolved);
      byId.set(raw.id, resolved);

      if (raw.teamId_actual) {
        bySidgadId.set(String(raw.teamId_actual), resolved);
      }
      for (const tid of raw.teamIds_historicos ?? []) {
        bySidgadId.set(String(tid), resolved);
      }
    }
  }

  const resolve = (
    rawId: string | null | undefined,
    fallbackLogo?: string,
    fallbackName?: string,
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
        name_short: '',
        activo: false,
        isOrphan: true,
        searchText: 'descansa',
      };
    }

    const direct = byId.get(rawId) ?? bySidgadId.get(String(rawId));
    if (direct) return direct;

    const cleanName =
      (fallbackName && fallbackName.trim()) ||
      rawId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      id: rawId,
      nombre: cleanName,
      club: cleanName,
      escudo: fallbackLogo || '',
      localidad: '',
      provincia: '',
      instalacion: '',
      direccion: '',
      name_short: '',
      activo: true,
      isOrphan: true,
      searchText: normalizeText(cleanName),
    };
  };

  return { equipos, byId, bySidgadId, resolve };
}

export function getClubsAndTeamsForSeason(
  catalog: MaestroCatalog,
  partidos: PartidoRaw[],
  incluirHistoricos: boolean,
): { clubs: string[]; equipos: EquipoResuelto[] } {
  const participatingIds = new Set<string>();
  for (const p of partidos) {
    if (p.localId) participatingIds.add(catalog.resolve(p.localId).id);
    if (p.visitanteId) participatingIds.add(catalog.resolve(p.visitanteId).id);
  }

  const filteredTeams = catalog.equipos.filter((eq) => {
    if (incluirHistoricos) return true;
    return eq.activo || participatingIds.has(eq.id);
  });

  const sortedTeams = [...filteredTeams].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const clubSet = new Set<string>();
  for (const eq of sortedTeams) {
    if (eq.club) clubSet.add(eq.club);
  }
  const clubs = [...clubSet].sort((a, b) => a.localeCompare(b, 'es'));

  return { clubs, equipos: sortedTeams };
}
