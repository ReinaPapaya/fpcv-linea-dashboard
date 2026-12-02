// Extractor oficial de calendarios y resultados FPCV desde Chrome
// Uso: abrir https://www.hockeylinea.fpcv.es/ en Chrome, esperar a que cargue
// y ejecutar este script en DevTools -> Sources -> Snippets (o Consola).

(async () => {
  const TEMPORADA_ID = '2026-2027';
  const BASE_API = 'https://api.sidgad.com/fpcv/v1/hl';

  if (!location.hostname.includes('fpcv.es')) {
    console.error('Abre primero https://www.hockeylinea.fpcv.es/ antes de ejecutar este script.');
    return;
  }

  const resources = performance
    .getEntriesByType('resource')
    .map((r) => r.name)
    .filter((name) => name.startsWith(BASE_API + '/') && name.includes('jwt=') && name.includes('st='));

  const latestUrl = resources[resources.length - 1];
  if (!latestUrl) {
    console.error(
      'No se detectaron peticiones recientes a la API de FPCV. Pulsa F5 para recargar la página, espera 2 segundos y vuelve a ejecutarlo.',
    );
    return;
  }

  const parsedAuth = new URL(latestUrl).searchParams;
  const authParams = new URLSearchParams();
  for (const key of ['jwt', 'st', 'se', 'sv']) {
    const val = parsedAuth.get(key);
    if (val) authParams.set(key, val);
  }

  if (!authParams.get('jwt') || !authParams.get('st')) {
    console.error('Faltan credenciales temporales de la sesión actual. Recarga con F5 e inténtalo de nuevo.');
    return;
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function fetchApi(path, extraParams = {}) {
    const qs = new URLSearchParams(authParams);
    for (const [k, v] of Object.entries(extraParams)) {
      qs.set(k, String(v));
    }
    const res = await fetch(`${BASE_API}/${path}?${qs.toString()}`);
    if (!res.ok) {
      throw new Error(`Error HTTP ${res.status} en ${path}`);
    }
    return res.json();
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
    if (!s || s === '--:--') return null;
    const m = s.match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  }

  function parseResult(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    const m = s.match(/^(\d+)\s*[:\-]\s*(\d+)$/);
    if (!m) return null;
    return { local: Number(m[1]), visitante: Number(m[2]) };
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  console.log('1/3 Descargando listado de ligas FPCV...');
  const leaguesJson = await fetchApi('leagues/');
  const rawLeagues = Array.isArray(leaguesJson?.idcs) ? leaguesJson.idcs : [];

  if (rawLeagues.length === 0) {
    console.error('La API devolvió 0 ligas. Recarga la página con F5 e inténtalo de nuevo.');
    return;
  }

  const ligas = [];
  const seenLigaIds = new Set();
  for (const item of rawLeagues) {
    const id = String(item?.idc ?? '').trim();
    if (!id || seenLigaIds.has(id)) continue;
    seenLigaIds.add(id);
    const liga = {
      id,
      nombre: String(item?.nombre_idc || `Liga ${id}`).trim(),
    };
    if (item?.id_categoria !== undefined && item?.id_categoria !== null && item?.id_categoria !== '') {
      liga.categoriaId = item.id_categoria;
    }
    if (item?.zone_name) {
      liga.zona = String(item.zone_name).trim();
    }
    ligas.push(liga);
  }

  console.log(`2/3 Descargando calendarios de ${ligas.length} ligas...`);
  const partidos = [];
  const seenPartidos = new Set();
  let fallidas = 0;

  const BATCH_SIZE = 3;
  for (let i = 0; i < ligas.length; i += BATCH_SIZE) {
    const batch = ligas.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (liga) => {
        const cal = await fetchApi('calendar/', { id: liga.id });
        const games = Array.isArray(cal?.games) ? cal.games : [];
        return { ligaId: liga.id, games };
      }),
    );

    for (const res of results) {
      if (res.status !== 'fulfilled') {
        fallidas += 1;
        continue;
      }
      const { ligaId, games } = res.value;
      for (const g of games) {
        const rawId = g?.idp != null ? String(g.idp).trim() : '';
        if (!rawId) continue;
        const uniqueKey = `${ligaId}__${rawId}`;
        if (seenPartidos.has(uniqueKey)) continue;
        seenPartidos.add(uniqueKey);

        const resultado = parseResult(g?.result);
        const partido = {
          id: rawId,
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
        const homeLogo = g?.home_logo || g?.logo_home;
        const awayLogo = g?.away_logo || g?.logo_away;
        if (homeLogo) partido.localLogo = String(homeLogo).trim();
        if (awayLogo) partido.visitanteLogo = String(awayLogo).trim();

        partidos.push(partido);
      }
    }

    if ((i + BATCH_SIZE) % 15 === 0 || i + BATCH_SIZE >= ligas.length) {
      console.log(`   Progreso: ${Math.min(i + BATCH_SIZE, ligas.length)}/${ligas.length} ligas`);
    }
    await sleep(120);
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

  const nowIso = new Date().toISOString();

  const temporadaData = {
    schemaVersion: 1,
    temporada: TEMPORADA_ID,
    generado: nowIso,
    ligas,
    partidos,
  };

  const datosIndex = {
    schemaVersion: 1,
    actualizado: nowIso,
    maestros: {
      ruta: 'maestros.json',
      version: 1,
    },
    temporadaActual: TEMPORADA_ID,
    temporadas: [
      {
        id: TEMPORADA_ID,
        nombre: `Temporada ${TEMPORADA_ID}`,
        ruta: `temporadas/${TEMPORADA_ID}.json`,
        cerrada: false,
        generado: nowIso,
      },
      {
        id: '2025-2026',
        nombre: 'Temporada 2025-2026',
        ruta: 'temporadas/2025-2026.json',
        cerrada: true,
        generado: '2026-06-15T18:00:00+02:00',
      },
    ],
  };

  console.log(
    `3/3 Listo: ${ligas.length} ligas, ${partidos.length} partidos (${fallidas} ligas con error). Descargando archivos...`,
  );

  downloadJson(`${TEMPORADA_ID}.json`, temporadaData);
  await sleep(700);
  downloadJson('datos-index.json', datosIndex);
})();
