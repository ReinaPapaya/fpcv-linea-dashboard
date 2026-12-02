const PORTAL_URL = 'https://www.hockeylinea.fpcv.es/';
const TOKEN_URL = 'https://www.server2.sidgad.es/sg_token.php';
const DEFAULT_API_BASE = 'https://api.sidgad.com/fpcv/v1/hl';

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'es-ES,es;q=0.9',
  Referer: 'https://www.hockeylinea.fpcv.es/',
  Origin: 'https://www.hockeylinea.fpcv.es',
};

// Warm-instance in-memory caches (avoid repeated token/portal & unchanged league calls)
let cachedSession = null; // { apiBase, jwt, st, se, sv, expiresAt }
const leagueCache = new Map(); // idc -> { lastModified, games, finished, updatedAt }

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
  if (!s || s === '--:--' || s === '00:00' || s === '00:00:00') return null;
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function parseResult(game) {
  const s = String(game?.result ?? '').trim();
  if (!s) return null;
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

async function getSession(forceRefreshToken = false) {
  const now = Date.now();
  if (!forceRefreshToken && cachedSession && cachedSession.expiresAt > now + 120_000) {
    return cachedSession;
  }

  let apiBase = DEFAULT_API_BASE;
  let jwt = cachedSession?.jwt || null;

  if (!jwt || forceRefreshToken) {
    const htmlRes = await fetch(PORTAL_URL, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!htmlRes.ok) {
      throw new Error(`No se pudo cargar el portal FPCV (HTTP ${htmlRes.status})`);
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
        // Fallback regex below
      }
    }
    if (!jwt) {
      const uuidMatch = html.match(/["']([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']/i);
      jwt = uuidMatch ? uuidMatch[1] : null;
    }
  }

  if (!jwt) {
    throw new Error('No se encontró la configuración de API en el portal FPCV.');
  }

  const tokRes = await fetch(`${TOKEN_URL}?jwt=${encodeURIComponent(jwt)}`, {
    headers: BROWSER_HEADERS,
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  });
  if (!tokRes.ok) {
    throw new Error(`Error al obtener permiso temporal de SIDGAD (HTTP ${tokRes.status})`);
  }

  const tokJson = await tokRes.json();
  const st = tokJson?.t2 || tokJson?.t;
  const se = tokJson?.e;
  const sv = tokJson?.t2 ? '2' : '1';
  if (!st || !se) {
    throw new Error('Respuesta incompleta de sg_token.php');
  }

  const expiresAt = Math.min(now + 1_700_000, Number(se) * 1000);
  cachedSession = { apiBase, jwt, st: String(st), se: String(se), sv, expiresAt };
  return cachedSession;
}

function buildAuthParams(session) {
  return new URLSearchParams({
    jwt: session.jwt,
    st: session.st,
    se: session.se,
    sv: session.sv,
  });
}

function normalizeSeasonLabel(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/\//g, '-');
}

function mapRawGameToPartido(g, ligaId) {
  const id = g?.idp != null ? String(g.idp).trim() : '';
  if (!id) return null;

  const resultado = parseResult(g);
  const partido = {
    id,
    fecha: parseDateISO(g?.dia_partido),
    hora: parseTimeHHMM(g?.hora_partido),
    ligaId,
    localId: g?.home_id != null && String(g.home_id).trim() !== '' ? String(g.home_id).trim() : null,
    visitanteId: g?.away_id != null && String(g.away_id).trim() !== '' ? String(g.away_id).trim() : null,
    resultado,
    estado: resultado ? 'jugado' : 'pendiente',
  };

  if (g?.pista && String(g.pista).trim()) {
    partido.sede = String(g.pista).trim();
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

  return partido;
}

async function fetchLeagueCalendar(session, ligaId, forceBypass, finishedCutoffISO) {
  const cached = leagueCache.get(ligaId);
  if (!forceBypass && cached?.finished && isLeagueFinished(cached.games, finishedCutoffISO)) {
    return { games: cached.games, fromCache: true };
  }

  const qs = buildAuthParams(session);
  qs.set('id', ligaId);

  const headers = { ...BROWSER_HEADERS };
  if (!forceBypass && cached?.lastModified) {
    headers['If-Modified-Since'] = cached.lastModified;
  }

  const res = await fetch(`${session.apiBase}/calendar/?${qs.toString()}`, {
    headers,
    signal: AbortSignal.timeout(4500),
  });

  if (res.status === 304 && cached) {
    return { games: cached.games, fromCache: true };
  }

  if (!res.ok) {
    if (cached) return { games: cached.games, fromCache: true };
    throw new Error(`HTTP ${res.status} en calendar liga ${ligaId}`);
  }

  const json = await res.json();
  const rawGames = Array.isArray(json?.games) ? json.games : [];
  const mapped = [];
  for (const g of rawGames) {
    const p = mapRawGameToPartido(g, ligaId);
    if (p) mapped.push(p);
  }

  const lastModified = res.headers.get('x-last-modified') || res.headers.get('last-modified') || null;
  leagueCache.set(ligaId, {
    lastModified,
    games: mapped,
    finished: isLeagueFinished(mapped, finishedCutoffISO),
    updatedAt: Date.now(),
  });

  return { games: mapped, fromCache: false };
}

export default async function handler(req) {
  const reqUrl = new URL(req.url);
  const requestedSeason = normalizeSeasonLabel(reqUrl.searchParams.get('id') || '2026-2027');
  const force = reqUrl.searchParams.get('force') === '1';

  try {
    let session = await getSession(false);
    let authQs = buildAuthParams(session);

    let [seasonsRes, leaguesRes] = await Promise.all([
      fetch(`${session.apiBase}/seasons/?${authQs.toString()}`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(4500),
      }),
      fetch(`${session.apiBase}/leagues/?${authQs.toString()}`, {
        headers: BROWSER_HEADERS,
        signal: AbortSignal.timeout(4500),
      }),
    ]);

    // Retry once with fresh token if cached session got rejected
    if (seasonsRes.status === 401 || seasonsRes.status === 403 || leaguesRes.status === 401 || leaguesRes.status === 403) {
      session = await getSession(true);
      authQs = buildAuthParams(session);
      [seasonsRes, leaguesRes] = await Promise.all([
        fetch(`${session.apiBase}/seasons/?${authQs.toString()}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`${session.apiBase}/leagues/?${authQs.toString()}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(4500),
        }),
      ]);
    }

    if (!leaguesRes.ok) {
      throw new Error(`Error al consultar ligas FPCV (HTTP ${leaguesRes.status})`);
    }

    const seasonsJson = seasonsRes.ok ? await seasonsRes.json().catch(() => null) : null;
    const leaguesJson = await leaguesRes.json();

    const temps = Array.isArray(seasonsJson?.temps) ? seasonsJson.temps : [];
    const matchedTemp = temps.find((t) => normalizeSeasonLabel(t?.nombre_temp) === requestedSeason);
    const targetTempId = matchedTemp?.id_temp != null ? String(matchedTemp.id_temp) : null;
    const currentTempId = temps[0]?.id_temp != null ? String(temps[0].id_temp) : null;
    const isClosedSeason = Boolean(targetTempId && currentTempId && targetTempId !== currentTempId);

    const allLeagues = Array.isArray(leaguesJson?.idcs) ? leaguesJson.idcs : [];
    const seasonLeagues = allLeagues.filter((item) => {
      if (targetTempId && item?.id_temp != null) {
        return String(item.id_temp) === targetTempId;
      }
      return normalizeSeasonLabel(item?.nombre_temp) === requestedSeason;
    });

    const ligas = [];
    const seenLigas = new Set();
    for (const item of seasonLeagues) {
      const id = item?.idc != null ? String(item.idc).trim() : '';
      if (!id || seenLigas.has(id)) continue;
      seenLigas.add(id);

      const liga = {
        id,
        nombre: String(item?.nombre_idc || `Liga ${id}`).trim(),
      };
      if (item?.id_categoria !== undefined && item?.id_categoria !== null && item?.id_categoria !== '') {
        liga.categoriaId = item.id_categoria;
      }
      if (item?.zone_name && String(item.zone_name).trim()) {
        liga.zona = String(item.zone_name).trim();
      }
      ligas.push(liga);
    }

    const finishedCutoffISO = addDaysISO(todayISOInMadrid(), -7);
    const partidos = [];
    const seenPartidos = new Set();

    const CONCURRENCY = 12;
    for (let i = 0; i < ligas.length; i += CONCURRENCY) {
      const batch = ligas.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map((liga) => fetchLeagueCalendar(session, liga.id, force, finishedCutoffISO)),
      );

      for (const r of batchResults) {
        if (r.status !== 'fulfilled') continue;
        for (const p of r.value.games) {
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
        error: err instanceof Error ? err.message : 'Error interno consultando FPCV',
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
