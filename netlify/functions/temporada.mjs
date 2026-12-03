const PORTAL_SOURCES = {
  fpcv: {
    portalUrl: 'https://www.hockeylinea.fpcv.es/',
    defaultApiBase: 'https://api.sidgad.com/fpcv/v1/hl',
    referer: 'https://www.hockeylinea.fpcv.es/',
    origin: 'https://www.hockeylinea.fpcv.es',
  },
  rfep: {
    portalUrl: 'https://www.hockeylinea.fep.es/',
    defaultApiBase: 'https://api.sidgad.com/rfep/v1/hl',
    referer: 'https://www.hockeylinea.fep.es/',
    origin: 'https://www.hockeylinea.fep.es',
  },
};

const TOKEN_URL = 'https://www.server2.sidgad.es/sg_token.php';

const BASE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Warm-instance caches
const sessionCache = new Map(); // fuente -> { apiBase, jwt, st, se, sv, expiresAt }
const leagueCache = new Map(); // `${fuente}:${idc}` -> { lastModified, games, finished, updatedAt }
let cachedMaestros = null; // { version, equipos, loadedAt }

function headersFor(fuente) {
  const src = PORTAL_SOURCES[fuente];
  return {
    'User-Agent': BASE_USER_AGENT,
    Accept: 'application/json, text/javascript, */*; q=0.01',
    'Accept-Language': 'es-ES,es;q=0.9',
    Referer: src.referer,
    Origin: src.origin,
  };
}

function normalizeText(value) {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSeasonLabel(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/\//g, '-');
}

function parseDateISO(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  return null;
}

function parseTimeHHMM(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === '--:--' || s === '--' || s === '_' || s === '00:00' || s === '00:00:00') {
    return null;
  }
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function cleanVenue(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === '--' || s === '-' || s === '_') return '';
  return s;
}

function parseResult(game) {
  const s = String(game?.result ?? '').trim();
  if (!s || s === '--' || s === '-') return null;
  const m = s.match(/^(\d+)\s*[:\-]\s*(\d+)$/);
  if (!m) return null;

  const local = Number(m[1]);
  const visitante = Number(m[2]);
  const res = { local, visitante };

  const homeBonus = Number(game?.home_bonus ?? 0);
  const awayBonus = Number(game?.away_bonus ?? 0);
  if (local === visitante && homeBonus !== awayBonus) {
    if (homeBonus > awayBonus) {
      res.ganadorDesempate = 'local';
      res.nota = 'Desempate';
    } else if (awayBonus > homeBonus) {
      res.ganadorDesempate = 'visitante';
      res.nota = 'Desempate';
    }
  }
  return res;
}

function extractJornadaLabel(rawHomeName) {
  const s = String(rawHomeName ?? '').trim();
  if (!s) return null;
  const numMatch = s.match(/jornada\s*n?\.?\s*(\d+)/i);
  if (numMatch) return numMatch[1];
  return s;
}

function todayISOInMadrid() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysISO(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function isLeagueFinished(games, cutoffISO) {
  if (!Array.isArray(games) || games.length === 0) return false;
  let hasDatedGame = false;
  for (const g of games) {
    if (!g.resultado) return false;
    if (g.fecha) {
      hasDatedGame = true;
      if (g.fecha >= cutoffISO) return false;
    }
  }
  return hasDatedGame;
}

async function getMaestros(reqUrl) {
  const now = Date.now();
  if (cachedMaestros && now - cachedMaestros.loadedAt < 300_000) {
    return cachedMaestros;
  }
  const maestrosUrl = new URL('/data/maestros.json', reqUrl);
  const res = await fetch(maestrosUrl.toString(), { signal: AbortSignal.timeout(3000) });
  if (!res.ok) {
    throw new Error(`No se pudo cargar maestros.json (HTTP ${res.status})`);
  }
  const data = await res.json();
  cachedMaestros = {
    version: data?.version ?? 1,
    equipos: Array.isArray(data?.equipos) ? data.equipos : [],
    loadedAt: now,
  };
  return cachedMaestros;
}

function collectClubMatchers(maestros, clubName) {
  const normClub = normalizeText(clubName);
  const matchingTeams = maestros.equipos.filter(
    (e) => normalizeText(e.club || e.nombre) === normClub,
  );

  const matchers = {
    fpcv: { teamIds: new Set(), clubIds: new Set(), aliases: new Set() },
    rfep: { teamIds: new Set(), clubIds: new Set(), aliases: new Set() },
  };

  if (normClub) {
    matchers.fpcv.aliases.add(normClub);
    matchers.rfep.aliases.add(normClub);
  }

  for (const eq of matchingTeams) {
    if (eq.clubId) matchers.fpcv.clubIds.add(String(eq.clubId).trim());
    if (eq.teamId_actual) matchers.fpcv.teamIds.add(String(eq.teamId_actual).trim());
    for (const tid of eq.teamIds_historicos ?? []) {
      matchers.fpcv.teamIds.add(String(tid).trim());
    }

    for (const baseName of [eq.nombre, eq.club, ...(eq.alias ?? [])]) {
      const n = normalizeText(baseName);
      if (n.length >= 3) {
        matchers.fpcv.aliases.add(n);
        matchers.rfep.aliases.add(n);
      }
    }

    for (const fuente of ['fpcv', 'rfep']) {
      const cfg = eq.fuentes?.[fuente];
      if (!cfg) continue;
      for (const cid of cfg.clubIds ?? []) matchers[fuente].clubIds.add(String(cid).trim());
      for (const tid of cfg.teamIds ?? []) matchers[fuente].teamIds.add(String(tid).trim());
      for (const alias of cfg.aliases ?? []) {
        const n = normalizeText(alias);
        if (n.length >= 3) matchers[fuente].aliases.add(n);
      }
    }
  }

  return matchers;
}

function leagueMatchesClub(leagueObj, fuente, matcher) {
  if (matcher.teamIds.size === 0 && matcher.clubIds.size === 0 && matcher.aliases.size === 0) {
    return false;
  }

  // 1. Comprobar ids_teams (cadena separada por comas)
  const rawIds = String(leagueObj?.ids_teams ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const tid of rawIds) {
    if (matcher.teamIds.has(tid)) return true;
  }

  // 2. Comprobar array teams
  const teams = Array.isArray(leagueObj?.teams) ? leagueObj.teams : [];
  for (const t of teams) {
    const tid = t?.teamId != null ? String(t.teamId).trim() : '';
    const cid = t?.clubId != null ? String(t.clubId).trim() : '';
    if (tid && matcher.teamIds.has(tid)) return true;
    if (cid && matcher.clubIds.has(cid)) return true;

    const tName = normalizeText(t?.name || t?.nombre);
    if (tName) {
      if (matcher.aliases.has(tName)) return true;
      for (const alias of matcher.aliases) {
        if (alias.length >= 5 && tName.includes(alias)) return true;
      }
    }
  }

  return false;
}

async function getSession(fuente, forceRefreshToken = false) {
  const now = Date.now();
  const existing = sessionCache.get(fuente);
  if (!forceRefreshToken && existing && existing.expiresAt > now + 120_000) {
    return existing;
  }

  const src = PORTAL_SOURCES[fuente];
  const headers = headersFor(fuente);
  let apiBase = src.defaultApiBase;
  let jwt = existing?.jwt || null;

  if (!jwt || forceRefreshToken) {
    const htmlRes = await fetch(src.portalUrl, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!htmlRes.ok) {
      throw new Error(`No se pudo cargar el portal ${fuente.toUpperCase()} (HTTP ${htmlRes.status})`);
    }
    const html = await htmlRes.text();
    const cfgMatch = html.match(/const\s+SIDGAD_API_CONFIG\s*=\s*(\{[\s\S]*?\});/);
    if (cfgMatch) {
      try {
        const cfg = JSON.parse(cfgMatch[1]);
        if (cfg?.url && cfg?.cliente && cfg?.version && cfg?.idm) {
          apiBase = `${String(cfg.url).replace(/\/+$/, '')}/${cfg.cliente}/${cfg.version}/${cfg.idm}`;
        }
        if (cfg?.token) {
          jwt = String(cfg.token);
        }
      } catch {
        // Fallback regex
      }
    }
    if (!jwt) {
      const uuidMatch = html.match(/["']([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']/i);
      jwt = uuidMatch ? uuidMatch[1] : null;
    }
  }

  if (!jwt) {
    throw new Error(`No se encontró configuración API en ${fuente.toUpperCase()}`);
  }

  const tokRes = await fetch(`${TOKEN_URL}?jwt=${encodeURIComponent(jwt)}`, {
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });
  if (!tokRes.ok) {
    throw new Error(`Error al obtener permiso ${fuente.toUpperCase()} (HTTP ${tokRes.status})`);
  }

  const tokJson = await tokRes.json();
  const st = tokJson?.t2 || tokJson?.t;
  const se = tokJson?.e;
  const sv = tokJson?.t2 ? '2' : '1';
  if (!st || !se) {
    throw new Error(`Respuesta incompleta de sg_token.php (${fuente.toUpperCase()})`);
  }

  const expiresAt = Math.min(now + 1_700_000, Number(se) * 1000);
  const nextSession = { apiBase, jwt, st: String(st), se: String(se), sv, expiresAt };
  sessionCache.set(fuente, nextSession);
  return nextSession;
}

function buildAuthParams(session) {
  return new URLSearchParams({
    jwt: session.jwt,
    st: session.st,
    se: session.se,
    sv: session.sv,
  });
}

function prefixTeamId(rawId, fuente) {
  if (rawId === null || rawId === undefined) return null;
  const s = String(rawId).trim();
  if (!s || s === '0') return null;
  return fuente === 'rfep' ? `rfep:${s}` : s;
}

function mapRawGamesToPartidos(rawGames, ligaId, fuente) {
  const partidos = [];
  let currentJornada = null;

  for (const g of rawGames) {
    const rawId = g?.idp != null ? String(g.idp).trim() : '';
    const diaRaw = String(g?.dia_partido ?? '').trim().toUpperCase();

    // Filas separadoras de jornada (e.g. idp: "0", dia_partido: "JORNADA", home_name: "JORNADA 1")
    if (rawId === '0' || diaRaw === 'JORNADA') {
      const label = extractJornadaLabel(g?.home_name);
      if (label) currentJornada = label;
      continue;
    }

    if (!rawId) continue;

    const resultado = parseResult(g);
    const partido = {
      id: fuente === 'rfep' ? `rfep_${rawId}` : rawId,
      fecha: parseDateISO(g?.dia_partido),
      hora: parseTimeHHMM(g?.hora_partido),
      ligaId,
      fuente,
      localId: prefixTeamId(g?.home_id, fuente),
      visitanteId: prefixTeamId(g?.away_id, fuente),
      resultado,
      estado: resultado ? 'jugado' : 'pendiente',
    };

    if (currentJornada) {
      partido.jornada = currentJornada;
    }

    const sede = cleanVenue(g?.pista);
    if (sede) {
      partido.sede = sede;
    }
    if (g?.home_name && String(g.home_name).trim()) {
      partido.localNombre = String(g.home_name).trim();
    }
    if (g?.away_name && String(g.away_name).trim()) {
      partido.visitanteNombre = String(g.away_name).trim();
    }
    if (g?.home_logo && String(g.home_logo).trim()) {
      partido.localLogo = String(g.home_logo).trim();
    }
    if (g?.away_logo && String(g.away_logo).trim()) {
      partido.visitanteLogo = String(g.away_logo).trim();
    }

    partidos.push(partido);
  }

  return partidos;
}

async function fetchLeagueCalendar(session, fuente, rawIdc, appLigaId, forceBypass, finishedCutoffISO) {
  const cacheKey = `${fuente}:${rawIdc}`;
  const cached = leagueCache.get(cacheKey);
  if (!forceBypass && cached?.finished && isLeagueFinished(cached.games, finishedCutoffISO)) {
    return cached.games;
  }

  const qs = buildAuthParams(session);
  qs.set('id', rawIdc);

  const headers = headersFor(fuente);
  if (!forceBypass && cached?.lastModified) {
    headers['If-Modified-Since'] = cached.lastModified;
  }

  const res = await fetch(`${session.apiBase}/calendar/?${qs.toString()}`, {
    headers,
    signal: AbortSignal.timeout(4500),
  });

  if (res.status === 304 && cached) {
    return cached.games;
  }

  if (!res.ok) {
    if (cached) return cached.games;
    throw new Error(`HTTP ${res.status} en calendar ${fuente} liga ${rawIdc}`);
  }

  const json = await res.json();
  const rawGames = Array.isArray(json?.games) ? json.games : [];
  const mapped = mapRawGamesToPartidos(rawGames, appLigaId, fuente);

  const lastModified = res.headers.get('x-last-modified') || res.headers.get('last-modified') || null;
  leagueCache.set(cacheKey, {
    lastModified,
    games: mapped,
    finished: isLeagueFinished(mapped, finishedCutoffISO),
    updatedAt: Date.now(),
  });

  return mapped;
}

async function discoverPortalLeagues(fuente, requestedSeason, clubMatcher) {
  let session = await getSession(fuente, false);
  let authQs = buildAuthParams(session);

  let [seasonsRes, leaguesRes] = await Promise.all([
    fetch(`${session.apiBase}/seasons/?${authQs.toString()}`, {
      headers: headersFor(fuente),
      signal: AbortSignal.timeout(4500),
    }),
    fetch(`${session.apiBase}/leagues/?${authQs.toString()}`, {
      headers: headersFor(fuente),
      signal: AbortSignal.timeout(4500),
    }),
  ]);

  if (seasonsRes.status === 401 || seasonsRes.status === 403 || leaguesRes.status === 401 || leaguesRes.status === 403) {
    session = await getSession(fuente, true);
    authQs = buildAuthParams(session);
    [seasonsRes, leaguesRes] = await Promise.all([
      fetch(`${session.apiBase}/seasons/?${authQs.toString()}`, {
        headers: headersFor(fuente),
        signal: AbortSignal.timeout(4500),
      }),
      fetch(`${session.apiBase}/leagues/?${authQs.toString()}`, {
        headers: headersFor(fuente),
        signal: AbortSignal.timeout(4500),
      }),
    ]);
  }

  if (!leaguesRes.ok) {
    throw new Error(`Error al consultar ligas ${fuente.toUpperCase()} (HTTP ${leaguesRes.status})`);
  }

  const seasonsJson = seasonsRes.ok ? await seasonsRes.json().catch(() => null) : null;
  const leaguesJson = await leaguesRes.json();

  const temps = Array.isArray(seasonsJson?.temps) ? seasonsJson.temps : [];
  const matchedTemp = temps.find((t) => normalizeSeasonLabel(t?.nombre_temp) === requestedSeason);
  const targetTempId = matchedTemp?.id_temp != null ? String(matchedTemp.id_temp) : null;
  const currentTempId = temps[0]?.id_temp != null ? String(temps[0].id_temp) : null;
  const isClosedSeason = Boolean(targetTempId && currentTempId && targetTempId !== currentTempId);

  const allLeagues = Array.isArray(leaguesJson?.idcs)
    ? leaguesJson.idcs
    : Array.isArray(leaguesJson?.leagues)
      ? leaguesJson.leagues
      : Array.isArray(leaguesJson)
        ? leaguesJson
        : [];
  const seasonLeagues = allLeagues.filter((item) => {
    if (targetTempId && item?.id_temp != null) {
      return String(item.id_temp) === targetTempId;
    }
    return normalizeSeasonLabel(item?.nombre_temp) === requestedSeason;
  });

  const selected = clubMatcher
    ? seasonLeagues.filter((item) => leagueMatchesClub(item, fuente, clubMatcher))
    : fuente === 'fpcv'
      ? seasonLeagues
      : [];

  return { session, isClosedSeason, rawLeagues: selected };
}

export default async function handler(req) {
  const reqUrl = new URL(req.url);
  const requestedSeason = normalizeSeasonLabel(reqUrl.searchParams.get('id') || '2026-2027');
  const requestedClub = (reqUrl.searchParams.get('club') || '').trim();
  const force = reqUrl.searchParams.get('force') === '1';

  try {
    let clubMatchers = null;
    if (requestedClub) {
      const maestros = await getMaestros(req.url);
      clubMatchers = collectClubMatchers(maestros, requestedClub);
    }

    // Si hay club elegido, descubrimos ligas en paralelo en FPCV y RFEP. Si no, solo FPCV para mantener respuesta ligera.
    const portalPromises = [
      discoverPortalLeagues('fpcv', requestedSeason, clubMatchers?.fpcv ?? null).then((res) => ({
        fuente: 'fpcv',
        ...res,
      })),
    ];

    if (requestedClub) {
      portalPromises.push(
        discoverPortalLeagues('rfep', requestedSeason, clubMatchers?.rfep ?? null)
          .then((res) => ({ fuente: 'rfep', ...res }))
          .catch(() => null), // Si RFEP fallara puntualmente, seguimos entregando FPCV sin romper
      );
    }

    const portalResults = (await Promise.all(portalPromises)).filter(Boolean);

    const ligas = [];
    const seenLigas = new Set();
    const fetchTasks = [];
    let isClosedSeason = false;

    for (const portal of portalResults) {
      if (portal.isClosedSeason) isClosedSeason = true;

      for (const item of portal.rawLeagues) {
        const rawIdc = item?.idc != null ? String(item.idc).trim() : '';
        if (!rawIdc) continue;
        const appLigaId = portal.fuente === 'rfep' ? `rfep_${rawIdc}` : rawIdc;
        if (seenLigas.has(appLigaId)) continue;
        seenLigas.add(appLigaId);

        const rawNombre = String(item?.nombre_idc || `Liga ${rawIdc}`).trim();
        const liga = {
          id: appLigaId,
          nombre: portal.fuente === 'rfep' ? `RFEP · ${rawNombre}` : rawNombre,
          fuente: portal.fuente,
        };
        if (item?.id_categoria !== undefined && item?.id_categoria !== null && item?.id_categoria !== '') {
          liga.categoriaId = item.id_categoria;
        }
        if (item?.zone_name && String(item.zone_name).trim()) {
          liga.zona = String(item.zone_name).trim();
        }
        ligas.push(liga);
        fetchTasks.push({
          session: portal.session,
          fuente: portal.fuente,
          rawIdc,
          appLigaId,
        });
      }
    }

    const finishedCutoffISO = addDaysISO(todayISOInMadrid(), -7);
    const partidos = [];
    const seenPartidos = new Set();

    const CONCURRENCY = 12;
    for (let i = 0; i < fetchTasks.length; i += CONCURRENCY) {
      const batch = fetchTasks.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map((t) =>
          fetchLeagueCalendar(t.session, t.fuente, t.rawIdc, t.appLigaId, force, finishedCutoffISO),
        ),
      );

      for (const r of batchResults) {
        if (r.status !== 'fulfilled') continue;
        for (const p of r.value) {
          const uniqueKey = `${p.ligaId}__${p.id}`;
          if (seenPartidos.has(uniqueKey)) continue;
          seenPartidos.add(uniqueKey);
          partidos.push(p);
        }
      }
    }

    partidos.sort((a, b) => {
      const fa = a.fecha || '9999-99-99';
      const fb = b.fecha || '9999-99-99';
      if (fa !== fb) return fa.localeCompare(fb);
      const ha = a.hora || '99:99';
      const hb = b.hora || '99:99';
      if (ha !== hb) return ha.localeCompare(hb);
      return a.id.localeCompare(b.id);
    });

    const payload = {
      schemaVersion: 1,
      temporada: requestedSeason,
      ...(requestedClub ? { club: requestedClub } : {}),
      generado: new Date().toISOString(),
      ligas,
      partidos,
    };

    const headers = new Headers({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
    });

    if (force) {
      headers.set('netlify-cdn-cache-control', 'no-store');
    } else if (isClosedSeason) {
      headers.set('netlify-cdn-cache-control', 'public, max-age=0, s-maxage=2592000, stale-while-revalidate=86400');
    } else {
      headers.set('netlify-cdn-cache-control', 'public, max-age=0, s-maxage=21600, stale-while-revalidate=3600');
    }

    return new Response(JSON.stringify(payload), { status: 200, headers });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Error interno consultando FPCV/RFEP',
      }),
      {
        status: 502,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      },
    );
  }
}
