const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'es-ES,es;q=0.9',
  Referer: 'https://www.hockeylinea.fpcv.es/',
  Origin: 'https://www.hockeylinea.fpcv.es',
};

async function probe(url, options = {}) {
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: options.headers ?? BROWSER_HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    const text = await res.text();
    const result = {
      url,
      status: res.status,
      server: res.headers.get('server'),
      contentType: res.headers.get('content-type'),
      length: text.length,
    };

    if (options.inspectCoreJs && res.ok) {
      const sgTokenMatches = [...new Set(text.match(/[a-z0-9_./:-]*sg_token[a-z0-9_./:-]*/gi) ?? [])].slice(0, 10);
      const apiMatches = [...new Set(text.match(/https?:\/\/api\.sidgad\.com\/[a-z0-9_./:-]*/gi) ?? [])].slice(0, 10);
      result.sgTokenRefs = sgTokenMatches;
      result.apiRefs = apiMatches;
    } else if (!res.ok) {
      result.errorSnippet = text.replace(/\s+/g, ' ').trim().slice(0, 140);
    }

    return result;
  } catch (err) {
    return {
      url,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export default async function handler() {
  const results = await Promise.all([
    probe('https://www.hockeylinea.fpcv.es/?liga=570&equipo=762'),
    probe('https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js', { inspectCoreJs: true }),
    probe('https://server2.sidgad.es/sg_token.php'),
    probe('https://api.sidgad.com/fpcv/v1/hl/leagues/'),
  ]);

  const canReachCoreJs = results[1]?.status === 200;

  return new Response(
    JSON.stringify(
      {
        ok: canReachCoreJs,
        runtime: 'netlify-function',
        checkedAt: new Date().toISOString(),
        results,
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
