const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'es-ES,es;q=0.9',
  Referer: 'https://www.hockeylinea.fpcv.es/',
  Origin: 'https://www.hockeylinea.fpcv.es',
};

function redactSecrets(str) {
  return String(str ?? '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[UUID]')
    .replace(/([?&](?:jwt|st|se|token)=)([^&\s'"`]+)/gi, '$1[REDACTED]');
}

export default async function handler() {
  const t0 = Date.now();

  const [htmlRes, coreJsRes] = await Promise.all([
    fetch('https://www.hockeylinea.fpcv.es/?liga=570&equipo=762', {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => ({ status: r.status, text: await r.text() })),
    fetch('https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js', {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => ({ status: r.status, text: await r.text() })),
  ]);

  // 1. Inspect SIDGAD_API_CONFIG in HTML (values redacted)
  const apiConfigMatch = htmlRes.text.match(/const\s+SIDGAD_API_CONFIG\s*=\s*(\{[\s\S]*?\});/);
  let apiConfigInfo = null;
  let fpcvJwt = null;
  if (apiConfigMatch) {
    apiConfigInfo = redactSecrets(apiConfigMatch[1]);
    try {
      const parsedCfg = JSON.parse(apiConfigMatch[1]);
      fpcvJwt = parsedCfg?.jwt || parsedCfg?.fpcv?.jwt || null;
    } catch {
      // fallback regex below
    }
  }
  if (!fpcvJwt) {
    const uuidMatch = htmlRes.text.match(/["']([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']/i);
    fpcvJwt = uuidMatch ? uuidMatch[1] : null;
  }

  // 2. Inspect exact permission & URL signing block in sidgad-core.js
  const permStart = coreJsRes.text.indexOf('SIDGAD_PERMISO_URL');
  const permExcerpt =
    permStart !== -1
      ? redactSecrets(coreJsRes.text.slice(permStart, permStart + 1800).replace(/\s+/g, ' '))
      : null;

  // 3. Test token + seasons + leagues + calendar?id=570 + timing for all leagues
  let e2eTest = null;
  if (fpcvJwt) {
    try {
      const tTok = Date.now();
      const tokRes = await fetch(
        `https://www.server2.sidgad.es/sg_token.php?jwt=${encodeURIComponent(fpcvJwt)}`,
        { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(5000) },
      );
      const tokJson = await tokRes.json();
      const tokenMs = Date.now() - tTok;

      // Test with t2 + sv=2 (and fallback to t if needed)
      const stValue = tokJson.t2 || tokJson.t;
      const seValue = tokJson.e;
      const svValue = tokJson.t2 ? '2' : '1';

      const qs = new URLSearchParams({
        jwt: fpcvJwt,
        st: String(stValue),
        se: String(seValue),
        sv: svValue,
      });

      const tApi = Date.now();
      const [seasonsRes, leaguesRes, cal570Res] = await Promise.all([
        fetch(`https://api.sidgad.com/fpcv/v1/hl/seasons/?${qs.toString()}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(5000),
        }),
        fetch(`https://api.sidgad.com/fpcv/v1/hl/leagues/?${qs.toString()}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(5000),
        }),
        fetch(`https://api.sidgad.com/fpcv/v1/hl/calendar/?id=570&${qs.toString()}`, {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(5000),
        }),
      ]);

      const seasonsJson = await seasonsRes.json().catch(() => null);
      const leaguesJson = await leaguesRes.json().catch(() => null);
      const cal570Json = await cal570Res.json().catch(() => null);
      const initialApiMs = Date.now() - tApi;

      const idcs = Array.isArray(leaguesJson?.idcs) ? leaguesJson.idcs : [];
      const games570 = Array.isArray(cal570Json?.games) ? cal570Json.games : [];

      // Measure bulk calendar fetch across all idcs in batches of 20 (with budget check)
      const tBulk = Date.now();
      let bulkFetched = 0;
      let bulkOk = 0;
      let totalGamesAcrossAll = 0;
      const BATCH_SIZE = 20;
      for (let i = 0; i < idcs.length; i += BATCH_SIZE) {
        if (Date.now() - t0 > 7500) break; // keep safely inside Netlify 10s limit
        const batch = idcs.slice(i, i + BATCH_SIZE);
        const resList = await Promise.allSettled(
          batch.map(async (item) => {
            const r = await fetch(
              `https://api.sidgad.com/fpcv/v1/hl/calendar/?id=${encodeURIComponent(item.idc)}&${qs.toString()}`,
              { headers: BROWSER_HEADERS, signal: AbortSignal.timeout(4000) },
            );
            if (!r.ok) return null;
            const j = await r.json();
            return Array.isArray(j?.games) ? j.games.length : 0;
          }),
        );
        for (const r of resList) {
          bulkFetched += 1;
          if (r.status === 'fulfilled' && r.value !== null) {
            bulkOk += 1;
            totalGamesAcrossAll += r.value;
          }
        }
      }

      e2eTest = {
        usedT2: Boolean(tokJson.t2),
        tokenStatus: tokRes.status,
        tokenMs,
        initialApiMs,
        seasonsStatus: seasonsRes.status,
        seasonsSample: seasonsJson,
        leaguesStatus: leaguesRes.status,
        leaguesCount: idcs.length,
        leagueSampleKeys: idcs[0] ? Object.keys(idcs[0]) : [],
        cal570Status: cal570Res.status,
        cal570GamesCount: games570.length,
        cal570SampleKeys: games570[0] ? Object.keys(games570[0]) : [],
        bulkTest: {
          attemptedLeagues: bulkFetched,
          succeededLeagues: bulkOk,
          totalGamesFound: totalGamesAcrossAll,
          bulkMs: Date.now() - tBulk,
        },
        totalElapsedMs: Date.now() - t0,
      };
    } catch (err) {
      e2eTest = { error: redactSecrets(err instanceof Error ? err.message : String(err)) };
    }
  }

  return new Response(
    JSON.stringify(
      {
        apiConfigInfo,
        permExcerpt,
        e2eTest,
      },
      null,
      2,
    ),
    {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    },
  );
}
