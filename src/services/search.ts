import type {
  FiltrosEstado,
  Liga,
  PartidoEnriquecido,
  PartidoResultado,
  TemporadaData,
  VistaTab,
} from '../types/sports';
import { MaestroCatalog, normalizeText } from './teams';

export function formatLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekBoundsISO(referenceDate = new Date()): { monday: string; sunday: string } {
  const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const day = d.getDay(); // 0 = Sunday, 1 = Monday ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    monday: formatLocalDateISO(monday),
    sunday: formatLocalDateISO(sunday),
  };
}

export function hasMatchResult(resultado: PartidoResultado | undefined): boolean {
  if (resultado === null || resultado === undefined) return false;
  if (typeof resultado === 'string') return resultado.trim().length > 0;
  if (typeof resultado === 'object') {
    return typeof resultado.local === 'number' && typeof resultado.visitante === 'number';
  }
  return false;
}

export function formatResultado(resultado: PartidoResultado | undefined): string {
  if (resultado === null || resultado === undefined) return '';
  if (typeof resultado === 'string') return resultado.trim();
  if (typeof resultado === 'object' && typeof resultado.local === 'number' && typeof resultado.visitante === 'number') {
    const base = `${resultado.local} – ${resultado.visitante}`;
    if (typeof resultado.nota === 'string' && resultado.nota.trim()) {
      return `${base} (${resultado.nota.trim()})`;
    }
    return base;
  }
  return '';
}

export function formatLigaDisplayName(nombre: string): string {
  const cleaned = nombre
    .replace(/^\s*ll?iga\s+fpcv\b[\s\-:–]*/i, '')
    .trim();
  return cleaned || nombre.trim();
}

export function enrichMatches(temporada: TemporadaData | null, catalog: MaestroCatalog): PartidoEnriquecido[] {
  if (!temporada) return [];

  const ligaMap = new Map<string, Liga>();
  for (const liga of temporada.ligas) {
    ligaMap.set(liga.id, liga);
  }

  return temporada.partidos.map((raw) => {
    const local = catalog.resolve(raw.localId, raw.localLogo, raw.localNombre);
    const visitante = catalog.resolve(raw.visitanteId, raw.visitanteLogo, raw.visitanteNombre);
    const rawLigaNombre = ligaMap.get(raw.ligaId)?.nombre || raw.ligaId;
    const ligaNombre = formatLigaDisplayName(rawLigaNombre);
    const horaClean = typeof raw.hora === 'string' && raw.hora.trim() ? raw.hora.trim() : null;
    const sede = (typeof raw.sede === 'string' && raw.sede.trim()) || local.instalacion || '';

    return {
      raw,
      id: raw.id,
      fecha: raw.fecha || null,
      hora: horaClean,
      ligaId: raw.ligaId,
      ligaNombre,
      local,
      visitante,
      resultado: raw.resultado ?? null,
      estado: typeof raw.estado === 'string' ? raw.estado : '',
      jornada: raw.jornada,
      sede,
      tieneResultado: hasMatchResult(raw.resultado),
    };
  });
}

function compareTimeAsc(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return 1; // "Sin hora" siempre al final del día
  if (!b) return -1;
  return a.localeCompare(b);
}

export function filterAndSortMatches(
  partidos: PartidoEnriquecido[],
  filtros: FiltrosEstado,
  vista: VistaTab,
  referenceDate = new Date(),
): PartidoEnriquecido[] {
  const { monday, sunday } = getWeekBoundsISO(referenceDate);
  const query = normalizeText(filtros.busqueda);

  const filtered = partidos.filter((p) => {
    // 1. Vista principal (Próximos vs Resultados vs Calendarios)
    if (vista === 'proximos') {
      if (p.tieneResultado) return false;
    } else if (vista === 'resultados') {
      if (!p.tieneResultado) return false;
    }

    // 2. Liga / categoría
    if (filtros.ligaId && p.ligaId !== filtros.ligaId) {
      return false;
    }

    // 3. Familia (Club) o Equipo específico + Condición (Local / Visitante)
    const activeClub = filtros.club;
    const activeTeamId = filtros.modo === 'equipo' ? filtros.equipoId : '';

    if (activeTeamId) {
      const isHome = p.local.id === activeTeamId;
      const isAway = p.visitante.id === activeTeamId;
      if (filtros.condicion === 'local' && !isHome) return false;
      if (filtros.condicion === 'visitante' && !isAway) return false;
      if (filtros.condicion === 'todos' && !isHome && !isAway) return false;
    } else if (activeClub) {
      const isHomeClub = p.local.club === activeClub;
      const isAwayClub = p.visitante.club === activeClub;
      if (filtros.condicion === 'local' && !isHomeClub) return false;
      if (filtros.condicion === 'visitante' && !isAwayClub) return false;
      if (filtros.condicion === 'todos' && !isHomeClub && !isAwayClub) return false;
    } else if (filtros.condicion !== 'todos') {
      // Sin club/equipo seleccionado, condición solo aplica si hay texto de búsqueda; si no, muestra ambos
      if (query) {
        const matchLocal = p.local.searchText.includes(query);
        const matchAway = p.visitante.searchText.includes(query);
        if (filtros.condicion === 'local' && !matchLocal) return false;
        if (filtros.condicion === 'visitante' && !matchAway) return false;
      }
    }

    // 4. Búsqueda libre (nombre, name_short, club, localidad, liga)
    if (query) {
      const matchesHome = p.local.searchText.includes(query);
      const matchesAway = p.visitante.searchText.includes(query);
      const matchesLiga = normalizeText(p.ligaNombre).includes(query);
      if (!matchesHome && !matchesAway && !matchesLiga) return false;
    }

    // 5. Plazo temporal / Fechas
    if (vista === 'proximos') {
      if (filtros.plazo === 'semana_y_proximos') {
        if (p.fecha && p.fecha < monday) return false;
      } else if (filtros.plazo === 'esta_semana') {
        if (!p.fecha || p.fecha < monday || p.fecha > sunday) return false;
      }
    }

    if (filtros.plazo === 'personalizado' || vista !== 'proximos') {
      if (filtros.fechaDesde && p.fecha && p.fecha < filtros.fechaDesde) return false;
      if (filtros.fechaHasta && p.fecha && p.fecha > filtros.fechaHasta) return false;
    }

    return true;
  });

  // Ordenación
  return [...filtered].sort((a, b) => {
    const dateA = a.fecha || '9999-99-99';
    const dateB = b.fecha || '9999-99-99';
    if (dateA !== dateB) {
      return vista === 'resultados' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB);
    }
    const timeCmp = compareTimeAsc(a.hora, b.hora);
    if (timeCmp !== 0) return timeCmp;
    return a.ligaNombre.localeCompare(b.ligaNombre, 'es');
  });
}

export interface AgendaGroup {
  key: string;
  fecha: string | null;
  condicionLabel: string | null;
  titulo: string;
  partidos: PartidoEnriquecido[];
}

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function formatSpanishDayHeader(fechaISO: string | null, showYearIfDifferent = true): string {
  if (!fechaISO) return 'Fecha por confirmar';
  const [yStr, mStr, dStr] = fechaISO.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d) return fechaISO;

  const dt = new Date(y, m - 1, d);
  const weekday = WEEKDAYS[dt.getDay()];
  const monthName = MONTHS[m - 1];
  const currentYear = new Date().getFullYear();
  const yearSuffix = showYearIfDifferent && y !== currentYear ? ` de ${y}` : '';
  return `${weekday}, ${d} de ${monthName}${yearSuffix}`;
}

function resolveSideForFocus(
  p: PartidoEnriquecido,
  club: string,
  teamId: string,
): 'Local' | 'Visitante' | 'Local / Visitante' | null {
  if (teamId) {
    const isH = p.local.id === teamId;
    const isA = p.visitante.id === teamId;
    if (isH && isA) return 'Local / Visitante';
    if (isH) return 'Local';
    if (isA) return 'Visitante';
    return null;
  }
  if (club) {
    const isH = p.local.club === club;
    const isA = p.visitante.club === club;
    if (isH && isA) return 'Local / Visitante';
    if (isH) return 'Local';
    if (isA) return 'Visitante';
    return null;
  }
  return null;
}

export function groupMatchesForAgenda(
  partidos: PartidoEnriquecido[],
  filtros: FiltrosEstado,
): AgendaGroup[] {
  const activeClub = filtros.club;
  const activeTeamId = filtros.modo === 'equipo' ? filtros.equipoId : '';
  const hasEntityFocus = Boolean(activeClub || activeTeamId);

  const groupsMap = new Map<string, AgendaGroup>();

  for (const p of partidos) {
    const sideLabel = hasEntityFocus ? resolveSideForFocus(p, activeClub, activeTeamId) : null;
    const dateKey = p.fecha || 'sin-fecha';
    const key = sideLabel ? `${dateKey}__${sideLabel}` : dateKey;

    let group = groupsMap.get(key);
    if (!group) {
      const dateHeader = formatSpanishDayHeader(p.fecha);
      group = {
        key,
        fecha: p.fecha,
        condicionLabel: sideLabel,
        titulo: sideLabel ? `${dateHeader} · ${sideLabel}` : dateHeader,
        partidos: [],
      };
      groupsMap.set(key, group);
    }
    group.partidos.push(p);
  }

  return [...groupsMap.values()];
}

export function formatAgendaAsPlainText(groups: AgendaGroup[]): string {
  const lines: string[] = [];

  for (const group of groups) {
    lines.push(group.titulo);
    for (const p of group.partidos) {
      const hora = p.hora ?? 'Sin hora';
      const score = formatResultado(p.resultado);
      const vsPart = score
        ? `${p.local.nombre.toUpperCase()} (${score}) ${p.visitante.nombre.toUpperCase()}`
        : `${p.local.nombre.toUpperCase()} – ${p.visitante.nombre.toUpperCase()}`;
      lines.push(`${hora} — ${p.ligaNombre.toUpperCase()}: ${vsPart}.`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
