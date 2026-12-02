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

function summarizeJsonShape(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return { type: Array.isArray(json) ? 'array' : typeof json };
  }
  const shape = {};
  for (const [k, v] of Object.entries(json)) {
    if (typeof v === 'boolean' || v === null) {
      shape[k] = v;
    } else if (typeof v === 'number') {
      shape[k] = `number(len=${String(v).length})`;
    } else if (typeof v === 'string') {
      shape[k] = `string(len=${v.length})`;
    } else if (Array.isArray(v)) {
      shape[k] = `array(len=${v.length})`;
    } else {
      shape[k] = typeof v;
    }
  }
  return shape;
}

export default async function handler() {
  const t0 = Date.now();

  const [htmlRes, coreJsRes, tokenBareRes] = await Promise.all([
    fetch('https://www.hockeylinea.fpcv.es/?liga=570&equipo=762', {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => ({ status: r.status, ms: Date.now() - t0, text: await r.text() })),
    fetch('https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js', {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => ({ status: r.status, ms: Date.now() - t0, text: await r.text() })),
    fetch('https://server2.sidgad.es/sg_token.php', {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    }).then(async (r) => ({ status: r.status, ms: Date.now() - t0, text: await r.text() })),
  ]);

  // 1. Inspect inline config / scripts in portal HTML (secrets redacted)
  const htmlSnippets = [];
  const scriptMatches = [...htmlRes.text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of scriptMatches) {
    const body = m[1].trim();
    if (!body) continue;
    if (/sidgad|sg_token|jwt|fed|api\.|initScorer|idc/i.test(body)) {
      htmlSnippets.push(redactSecrets(body.replace(/\s+/g, ' ')).slice(0, 500));
    }
  }

  // 2. Inspect sidgad-core.js around sg_token.php and api.sidgad.com
  const coreSnippets = [];
  for (const needle of ['sg_token.php', 'api.sidgad', 'jwt', 'sv=']) {
    let idx = coreJsRes.text.indexOf(needle);
    if (idx !== -1) {
      const start = Math.max(0, idx - 220);
      const end = Math.min(coreJsRes.text.length, idx + 450);
      coreSnippets.push({
        needle,
        excerpt: redactSecrets(coreJsRes.text.slice(start, end).replace(/\s+/g, ' ')),
      });
    }
  }

  // 3. Inspect bare sg_token.php JSON keys/types only (no values)
  let tokenBareShape = null;
  try {
    tokenBareShape = summarizeJsonShape(JSON.parse(tokenBareRes.text));
  } catch {
    tokenBareShape = { parseError: true, length: tokenBareRes.text.length };
  }

  // 4. Test if portal HTML contains a fed UUID/jwt and test sg_token.php?jwt=<uuid> + leagues + calendar?id=570
  let e2eTest = null;
  const uuidMatch = htmlRes.text.match(/["']([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})["']/i);
  if (uuidMatch) {
    const fedJwt = uuidMatch[1];
    try {
      const tTokenStart = Date.now();
      const tokRes = await fetch(
        `https://www.server2.sidgad.es/sg_token.php?jwt=${encodeURIComponent(fedJwt)}`,
        {
          headers: BROWSER_HEADERS,
          signal: AbortSignal.timeout(5000),
        },
      );
      const tokText = await tokRes.text();
      const tokJson = JSON.parse(tokText);
      const tokShape = summarizeJsonShape(tokJson);

      if (tokJson?.st && tokJson?.se) {
        const qs = new URLSearchParams({
          jwt: fedJwt,
          st: String(tokJson.st),
          se: String(tokJson.se),
          sv: '2',
        });

        const [leaguesRes, calRes] = await Promise.all([
          fetch(`https://api.sidgad.com/fpcv/v1/hl/leagues/?${qs.toString()}`, {
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(5000),
          }),
          fetch(`https://api.sidgad.com/fpcv/v1/hl/calendar/?id=570&${qs.toString()}`, {
            headers: BROWSER_HEADERS,
            signal: AbortSignal.timeout(5000),
          }),
        ]);

        const leaguesJson = await leaguesRes.json().catch(() => null);
        const calJson = await calRes.json().catch(() => null);

        e2eTest = {
          tokenStatus: tokRes.status,
          tokenMs: Date.now() - tTokenStart,
          tokenShape: tokShape,
          leaguesStatus: leaguesRes.status,
          leaguesCount: Array.isArray(leaguesJson?.idcs) ? leaguesJson.idcs.length : null,
          cal570Status: calRes.status,
          cal570GamesCount: Array.isArray(calJson?.games) ? calJson.games.length : null,
          totalElapsedMs: Date.now() - t0,
        };
      } else {
        e2eTest = {
          tokenStatus: tokRes.status,
          tokenShape: tokShape,
          missingStOrSe: true,
        };
      }
    } catch (err) {
      e2eTest = { error: redactSecrets(err instanceof Error ? err.message : String(err)) };
    }
  } else {
    e2eTest = { uuidInHtmlFound: false };
  }

  return new Response(
    JSON.stringify(
      {
        htmlStatus: htmlRes.status,
        coreJsStatus: coreJsRes.status,
        tokenBareStatus: tokenBareRes.status,
        tokenBareShape,
        htmlSnippets: htmlSnippets.slice(0, 6),
        coreSnippets,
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
