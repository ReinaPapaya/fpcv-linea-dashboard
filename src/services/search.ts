import type {
  EquipoResuelto,
  FiltrosEstado,
  Liga,
  PartidoEnriquecido,
  PartidoResultado,
  TemporadaData,
  VistaTab,
} from '../types/sports';
import { extractVenueTokens, MaestroCatalog, normalizeText, type VenueCandidate } from './teams';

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
    .replace(/^\s*(?:RFEP\s*·\s*)?ll?iga\s+fpcv\b[\s\-:–]*/i, (match) =>
      /^RFEP/i.test(match) ? 'RFEP · ' : '',
    )
    .trim();
  return cleaned || nombre.trim();
}

function scoreVenueMatch(
  sedeTokens: string[],
  candidateTokens: string[],
  instalacionTokens: string[],
): number {
  if (sedeTokens.length === 0 || candidateTokens.length === 0) return 0;
  let score = 0;
  for (const st of sedeTokens) {
    if (instalacionTokens.some((it) => it === st || (st.length >= 5 && it.includes(st)))) {
      score += 2;
    } else if (candidateTokens.some((ct) => ct === st || (st.length >= 5 && ct.includes(st)))) {
      score += 1;
    }
  }
  return score;
}

function resolveVenueDetails(
  rawSede: string | undefined,
  local: EquipoResuelto,
  venues: VenueCandidate[],
): { sede: string; venueLat: number | null; venueLng: number | null; venueDireccion: string; venueClub: string } {
  const cleanRawSede =
    typeof rawSede === 'string' && rawSede.trim() && rawSede.trim() !== '--' && rawSede.trim() !== '_'
      ? rawSede.trim()
      : '';
  const localDireccion = [local.direccion, local.localidad, local.provincia].filter(Boolean).join(' · ');

  if (!cleanRawSede) {
    return {
      sede: local.instalacion || '',
      venueLat: local.latitud,
      venueLng: local.longitud,
      venueDireccion: localDireccion,
      venueClub: local.club || '',
    };
  }

  const sedeTokens = extractVenueTokens(cleanRawSede);

  // Si SIDGAD solo envía texto genérico ("Pabellón Municipal", "Pista 1"), pertenece a la sede local
  if (sedeTokens.length === 0 && local.latitud !== null && local.longitud !== null) {
    return {
      sede: cleanRawSede,
      venueLat: local.latitud,
      venueLng: local.longitud,
      venueDireccion: localDireccion,
      venueClub: local.club || '',
    };
  }

  const localInstTokens = extractVenueTokens(local.instalacion);
  const localAllTokens = extractVenueTokens(
    [local.instalacion, local.localidad, local.club, local.nombre, local.direccion].join(' '),
  );
  const localScore =
    local.latitud !== null && local.longitud !== null
      ? scoreVenueMatch(sedeTokens, localAllTokens, localInstTokens)
      : 0;

  let bestVenue: VenueCandidate | null = null;
  let bestVenueScore = 0;
  for (const v of venues) {
    const sc = scoreVenueMatch(sedeTokens, v.tokens, v.instalacionTokens);
    if (sc > bestVenueScore) {
      bestVenueScore = sc;
      bestVenue = v;
    }
  }

  if (local.latitud !== null && local.longitud !== null && localScore > 0 && localScore >= bestVenueScore) {
    return {
      sede: cleanRawSede,
      venueLat: local.latitud,
      venueLng: local.longitud,
      venueDireccion: localDireccion,
      venueClub: local.club || '',
    };
  }

  if (bestVenue && bestVenueScore > 0) {
    return {
      sede: cleanRawSede,
      venueLat: bestVenue.latitud,
      venueLng: bestVenue.longitud,
      venueDireccion: bestVenue.direccion,
      venueClub: bestVenue.club,
    };
  }

  return {
    sede: cleanRawSede,
    venueLat: null,
    venueLng: null,
    venueDireccion: '',
    venueClub: '',
  };
}

export function getVenueMapsUrl(partido: PartidoEnriquecido): string | null {
  if (partido.venueLat !== null && partido.venueLng !== null) {
    return `https://maps.google.com/?q=${partido.venueLat},${partido.venueLng}`;
  }
  const queryParts = [partido.sede, partido.venueDireccion || partido.local.localidad]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  if (queryParts.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryParts.join(', '))}`;
}

export function enrichMatches(temporada: TemporadaData | null, catalog: MaestroCatalog): PartidoEnriquecido[] {
  if (!temporada) return [];

  const ligaMap = new Map<string, Liga>();
  for (const liga of temporada.ligas) {
    ligaMap.set(liga.id, liga);
  }

  return temporada.partidos.map((raw) => {
    const ligaMeta = ligaMap.get(raw.ligaId);
    const fuente = raw.fuente ?? ligaMeta?.fuente;
    const local = catalog.resolve(raw.localId, raw.localLogo, raw.localNombre, fuente);
    const visitante = catalog.resolve(raw.visitanteId, raw.visitanteLogo, raw.visitanteNombre, fuente);
    const rawLigaNombre = ligaMeta?.nombre || raw.ligaId;
    const ligaNombre = formatLigaDisplayName(rawLigaNombre);
    const horaClean = typeof raw.hora === 'string' && raw.hora.trim() ? raw.hora.trim() : null;
    const venue = resolveVenueDetails(raw.sede, local, catalog.venues);

    return {
      raw,
      id: raw.id,
      fecha: raw.fecha || null,
      hora: horaClean,
      ligaId: raw.ligaId,
      ligaNombre,
      fuente,
      local,
      visitante,
      resultado: raw.resultado ?? null,
      estado: typeof raw.estado === 'string' ? raw.estado : '',
      jornada: raw.jornada,
      sede: venue.sede,
      venueLat: venue.venueLat,
      venueLng: venue.venueLng,
      venueDireccion: venue.venueDireccion,
      venueClub: venue.venueClub,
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

    // 2. Ligas / categorías (selección múltiple)
    if (filtros.ligaIds.length > 0 && !filtros.ligaIds.includes(p.ligaId)) {
      return false;
    }

    // 3. Club o Equipo específico + Condición (Local / Visitante)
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

    // 5. Plazo temporal / Fechas (Calendarios siempre muestra temporada completa desde el inicio)
    if (vista === 'proximos') {
      if (filtros.plazo === 'semana_y_proximos') {
        if (p.fecha && p.fecha < monday) return false;
      } else if (filtros.plazo === 'esta_semana') {
        if (!p.fecha || p.fecha < monday || p.fecha > sunday) return false;
      }
      if (filtros.plazo === 'personalizado') {
        if (filtros.fechaDesde && p.fecha && p.fecha < filtros.fechaDesde) return false;
        if (filtros.fechaHasta && p.fecha && p.fecha > filtros.fechaHasta) return false;
      }
    } else if (vista === 'resultados') {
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

      const hasCoords = p.venueLat !== null && p.venueLng !== null;
      const mapsUrl = getVenueMapsUrl(p);
      if (p.sede || mapsUrl) {
        const parts: string[] = [];
        if (p.sede) parts.push(`Pabellón: ${p.sede}`);
        if (hasCoords && p.venueLat !== null && p.venueLng !== null) {
          parts.push(`Coords: ${p.venueLat.toFixed(6)}, ${p.venueLng.toFixed(6)}`);
        }
        if (mapsUrl) parts.push(mapsUrl);
        lines.push(`  ${parts.join(' · ')}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export interface RouteStop {
  key: string;
  stopNumber: number;
  monthKey: string;
  monthTitle: string;
  dayLabel: string;
  monthShort: string;
  dateRangeText: string;
  jornadaLabel: string | null;
  condicion: 'Local' | 'Visitante' | 'Local / Visitante' | null;
  venueOverride?: 'home' | 'away' | null;
  title: string;
  rivalEscudo: string;
  rivalShortName: string;
  homeEscudo: string;
  awayEscudo: string;
  sede: string;
  latitud: number | null;
  longitud: number | null;
  isAllPlayed: boolean;
  isNextUpcoming: boolean;
  partidos: PartidoEnriquecido[];
}

export interface RouteMonthGroup {
  monthKey: string;
  monthTitle: string;
  stops: RouteStop[];
}

const SHORT_MONTHS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

function getWeekMondayISO(fechaISO: string | null): string {
  if (!fechaISO) return 'sin-fecha';
  const [y, m, d] = fechaISO.split('-').map(Number);
  if (!y || !m || !d) return 'sin-fecha';
  return getWeekBoundsISO(new Date(y, m - 1, d)).monday;
}

function formatStopDates(fechas: string[]): {
  monthKey: string;
  monthTitle: string;
  dayLabel: string;
  monthShort: string;
  dateRangeText: string;
} {
  const valid = [...new Set(fechas)].sort();
  if (valid.length === 0) {
    return {
      monthKey: 'sin-fecha',
      monthTitle: 'Fecha por confirmar',
      dayLabel: 'S/F',
      monthShort: '',
      dateRangeText: 'Fecha por confirmar',
    };
  }

  const first = valid[0];
  const last = valid[valid.length - 1];
  const [y1, m1, d1] = first.split('-').map(Number);
  const [y2, m2, d2] = last.split('-').map(Number);

  const monthName1 = MONTHS[m1 - 1] || '';
  const monthTitle = `${monthName1.charAt(0).toUpperCase()}${monthName1.slice(1)} ${y1}`;
  const monthKey = `${y1}-${String(m1).padStart(2, '0')}`;
  const monthShort = SHORT_MONTHS[m1 - 1] || '';

  if (first === last) {
    return {
      monthKey,
      monthTitle,
      dayLabel: String(d1),
      monthShort,
      dateRangeText: `${d1} ${monthName1.slice(0, 3)} ${y1}`,
    };
  }

  if (y1 === y2 && m1 === m2) {
    return {
      monthKey,
      monthTitle,
      dayLabel: `${d1}–${d2}`,
      monthShort,
      dateRangeText: `${d1}–${d2} ${monthName1.slice(0, 3)} ${y1}`,
    };
  }

  const monthName2 = MONTHS[m2 - 1] || '';
  return {
    monthKey,
    monthTitle,
    dayLabel: `${d1}/${m1}–${d2}/${m2}`,
    monthShort,
    dateRangeText: `${d1} ${monthName1.slice(0, 3)} – ${d2} ${monthName2.slice(0, 3)} ${y2}`,
  };
}

export function buildSeasonRoute(
  partidos: PartidoEnriquecido[],
  filtros: FiltrosEstado,
  referenceDate = new Date(),
): RouteMonthGroup[] {
  const activeClub = filtros.club;
  const activeTeamId = filtros.modo === 'equipo' ? filtros.equipoId : '';
  const hasEntityFocus = Boolean(activeClub || activeTeamId);
  const todayISO = formatLocalDateISO(referenceDate);

  interface Bucket {
    key: string;
    condicion: 'Local' | 'Visitante' | 'Local / Visitante' | null;
    title: string;
    rivalEscudo: string;
    rivalShortName: string;
    homeEscudo: string;
    awayEscudo: string;
    partidos: PartidoEnriquecido[];
  }

  const buckets = new Map<string, Bucket>();

  for (const p of partidos) {
    const weekMonday = getWeekMondayISO(p.fecha);
    const homeClub = p.local.club || p.local.nombre;
    const awayClub = p.visitante.club || p.visitante.nombre;

    if (hasEntityFocus) {
      const side = resolveSideForFocus(p, activeClub, activeTeamId);
      const rival = side === 'Visitante' ? p.local : p.visitante;
      const rivalClub = rival.club || rival.nombre;
      const key = `${weekMonday}__${side ?? 'club'}__${rivalClub}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          condicion: side,
          title: rivalClub,
          rivalEscudo: rival.escudo,
          rivalShortName: rival.name_short || rivalClub,
          homeEscudo: p.local.escudo,
          awayEscudo: p.visitante.escudo,
          partidos: [],
        };
        buckets.set(key, bucket);
      }
      bucket.partidos.push(p);
    } else {
      const key = `${weekMonday}__${homeClub}__${awayClub}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          condicion: null,
          title: `${homeClub} – ${awayClub}`,
          rivalEscudo: p.local.escudo,
          rivalShortName: p.local.name_short || homeClub,
          homeEscudo: p.local.escudo,
          awayEscudo: p.visitante.escudo,
          partidos: [],
        };
        buckets.set(key, bucket);
      }
      bucket.partidos.push(p);
    }
  }

  const allStops: RouteStop[] = [];
  let stopCounter = 1;
  let assignedNextUpcoming = false;

  for (const bucket of buckets.values()) {
    const fechas = bucket.partidos
      .map((p) => p.fecha)
      .filter((f): f is string => Boolean(f));
    const dateInfo = formatStopDates(fechas);
    const isAllPlayed = bucket.partidos.every((p) => p.tieneResultado);
    const hasUpcomingTodayOrLater = bucket.partidos.some(
      (p) => !p.tieneResultado && (!p.fecha || p.fecha >= todayISO),
    );
    const isNextUpcoming = !assignedNextUpcoming && hasUpcomingTodayOrLater;
    if (isNextUpcoming) {
      assignedNextUpcoming = true;
    }

    const firstWithVenue = bucket.partidos.find((p) => p.sede);
    const firstWithCoords = bucket.partidos.find(
      (p) => p.venueLat !== null && p.venueLng !== null,
    );
    const jornadaValues = [
      ...new Set(
        bucket.partidos
          .map((p) =>
            p.jornada !== undefined && p.jornada !== null && String(p.jornada).trim()
              ? String(p.jornada).trim()
              : '',
          )
          .filter(Boolean),
      ),
    ];

    let venueOverride: 'home' | 'away' | null = null;
    if (activeClub && bucket.condicion === 'Visitante') {
      const hostedAtOwnClub = bucket.partidos.some(
        (p) => p.venueClub && p.venueClub === activeClub,
      );
      if (hostedAtOwnClub) venueOverride = 'home';
    } else if (activeClub && bucket.condicion === 'Local') {
      const allElsewhere =
        bucket.partidos.length > 0 &&
        bucket.partidos.every((p) => p.venueClub && p.venueClub !== activeClub);
      if (allElsewhere) venueOverride = 'away';
    }

    allStops.push({
      key: bucket.key,
      stopNumber: stopCounter++,
      monthKey: dateInfo.monthKey,
      monthTitle: dateInfo.monthTitle,
      dayLabel: dateInfo.dayLabel,
      monthShort: dateInfo.monthShort,
      dateRangeText: dateInfo.dateRangeText,
      jornadaLabel: jornadaValues.length === 1 ? `Jornada ${jornadaValues[0]}` : null,
      condicion: bucket.condicion,
      venueOverride,
      title: bucket.title,
      rivalEscudo: bucket.rivalEscudo,
      rivalShortName: bucket.rivalShortName,
      homeEscudo: bucket.homeEscudo,
      awayEscudo: bucket.awayEscudo,
      sede: firstWithVenue?.sede || '',
      latitud: firstWithCoords?.venueLat ?? null,
      longitud: firstWithCoords?.venueLng ?? null,
      isAllPlayed,
      isNextUpcoming,
      partidos: bucket.partidos,
    });
  }

  const monthsMap = new Map<string, RouteMonthGroup>();
  for (const stop of allStops) {
    let group = monthsMap.get(stop.monthKey);
    if (!group) {
      group = {
        monthKey: stop.monthKey,
        monthTitle: stop.monthTitle,
        stops: [],
      };
      monthsMap.set(stop.monthKey, group);
    }
    group.stops.push(stop);
  }

  return [...monthsMap.values()];
}

export function getStopMapsUrl(stop: RouteStop): string | null {
  if (stop.latitud !== null && stop.longitud !== null) {
    return `https://maps.google.com/?q=${stop.latitud},${stop.longitud}`;
  }
  const firstWithMaps = stop.partidos.map((p) => getVenueMapsUrl(p)).find(Boolean);
  if (firstWithMaps) return firstWithMaps;
  if (stop.sede) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.sede)}`;
  }
  return null;
}

export function formatRouteAsPlainText(months: RouteMonthGroup[], clubLabel?: string): string {
  const lines: string[] = [];
  if (clubLabel) {
    lines.push(`Ruta de temporada · ${clubLabel}`);
    lines.push('');
  }

  for (const month of months) {
    lines.push(month.monthTitle.toUpperCase());
    for (const stop of month.stops) {
      const tag = stop.jornadaLabel ? `${stop.jornadaLabel} · ` : '';
      const side =
        stop.condicion === 'Local'
          ? 'En casa vs '
          : stop.condicion === 'Visitante'
            ? 'Fuera vs '
            : '';
      const venuePart = stop.sede ? ` (${stop.sede})` : '';
      const mapsUrl = getStopMapsUrl(stop);
      const coordsPart = mapsUrl ? ` · ${mapsUrl}` : '';
      lines.push(
        `- ${stop.dateRangeText} · ${tag}${side}${stop.title} [${stop.partidos.length} ${
          stop.partidos.length === 1 ? 'partido' : 'partidos'
        }]${venuePart}${coordsPart}`,
      );
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
