import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');

const TARGET_URL = 'https://www.hockeylinea.fpcv.es/?liga=570&equipo=762';
const TIMEOUT_MS = 25000;

function sanitizeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') {
      return {
        host: '',
        endpoint: `${parsed.protocol}${parsed.pathname.split('?')[0]}`,
        paramNames: [],
        ligaParam: null,
      };
    }
    return {
      host: parsed.hostname,
      endpoint: `${parsed.origin}${parsed.pathname}`,
      paramNames: [...new Set([...parsed.searchParams.keys()])],
      ligaParam: parsed.searchParams.get('id'),
    };
  } catch {
    return {
      host: '',
      endpoint: String(rawUrl).split('?')[0],
      paramNames: [],
      ligaParam: null,
    };
  }
}

function scrubText(text) {
  return String(text ?? '')
    .replace(/([?&][^=\s&]+)=([^&\s'"]+)/g, '$1=[REDACTED]')
    .slice(0, 300);
}

async function probeUrl(url, extractSidgadRefs = false) {
  try {
    const res = await fetch(url, {
      redirect: 'manual',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://www.hockeylinea.fpcv.es/',
      },
    });
    const text = await res.text();
    const out = {
      url,
      status: res.status,
      location: res.headers.get('location') ? sanitizeUrl(res.headers.get('location')).endpoint : null,
      contentType: res.headers.get('content-type'),
      server: res.headers.get('server'),
      length: text.length,
      preview: scrubText(text.replace(/\s+/g, ' ').trim().slice(0, 180)),
    };
    if (extractSidgadRefs) {
      const matches = [...text.matchAll(/(?:src|href)=["']([^"']*sidgad[^"']*)["']/gi)].map(
        (m) => sanitizeUrl(m[1]).endpoint,
      );
      out.sidgadRefs = [...new Set(matches)].slice(0, 30);
    }
    return out;
  } catch (err) {
    return { url, error: scrubText(err?.message || String(err)) };
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  const page = await context.newPage();

  let navStatus = null;
  let leaguesInfo = null;
  let calendarInfo = null;
  const observedHlEndpoints = [];
  const relatedResponses = [];
  const nonOkResponses = [];
  let relatedStaticCount = 0;
  const failedRequests = [];
  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    if (pageErrors.length < 20) {
      pageErrors.push(scrubText(err?.message || String(err)));
    }
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error' && consoleErrors.length < 20) {
      consoleErrors.push(scrubText(msg.text()));
    }
  });

  page.on('requestfailed', (request) => {
    if (failedRequests.length < 40) {
      const meta = sanitizeUrl(request.url());
      failedRequests.push({
        endpoint: meta.endpoint,
        paramNames: meta.paramNames,
        resourceType: request.resourceType(),
        reason: request.failure()?.errorText ?? 'unknown',
      });
    }
  });

  page.on('response', async (response) => {
    const rawUrl = response.url();
    const meta = sanitizeUrl(rawUrl);
    const status = response.status();
    const resourceType = response.request().resourceType();

    if (status >= 300 && nonOkResponses.length < 40) {
      nonOkResponses.push({
        endpoint: meta.endpoint,
        status,
        resourceType,
        contentType: response.headers()['content-type'] ?? null,
      });
    }

    if (meta.host.includes('sidgad') || meta.host.includes('fpcv')) {
      const isImportant =
        ['document', 'xhr', 'fetch', 'script'].includes(resourceType) || status >= 400;
      if (isImportant && relatedResponses.length < 100) {
        relatedResponses.push({
          endpoint: meta.endpoint,
          status,
          resourceType,
          paramNames: meta.paramNames,
        });
      } else if (!isImportant) {
        relatedStaticCount += 1;
      }
    }

    if (!rawUrl.includes('api.sidgad.com/fpcv/v1/hl/')) return;

    observedHlEndpoints.push({
      endpoint: meta.endpoint,
      status,
      paramNames: meta.paramNames,
    });

    if (meta.endpoint.endsWith('/leagues/')) {
      try {
        const json = await response.json();
        leaguesInfo = {
          status,
          endpoint: meta.endpoint,
          paramNames: meta.paramNames,
          hasIdcs: Array.isArray(json?.idcs),
          count: Array.isArray(json?.idcs) ? json.idcs.length : 0,
          sampleKeys: Array.isArray(json?.idcs) && json.idcs[0] ? Object.keys(json.idcs[0]) : [],
        };
      } catch {
        leaguesInfo = { status, endpoint: meta.endpoint, paramNames: meta.paramNames, parseError: true };
      }
    }

    if (meta.endpoint.endsWith('/calendar/')) {
      const isTarget570 = meta.ligaParam === '570';
      if (!calendarInfo || isTarget570) {
        try {
          const json = await response.json();
          const games = Array.isArray(json?.games) ? json.games : [];
          const borriolGames = games.filter((g) => {
            const h = String(g?.home_name ?? '').toUpperCase();
            const a = String(g?.away_name ?? '').toUpperCase();
            return h.includes('BORRIOL') || a.includes('BORRIOL');
          });
          const sample = borriolGames[0] ?? games[0] ?? null;

          calendarInfo = {
            status,
            endpoint: meta.endpoint,
            paramNames: meta.paramNames,
            isTarget570,
            hasGames: Array.isArray(json?.games),
            gamesCount: games.length,
            borriolCount: borriolGames.length,
            sampleKeys: sample ? Object.keys(sample) : [],
            samplePreview: sample
              ? {
                  idp: sample.idp ?? null,
                  dia_partido: sample.dia_partido ?? null,
                  hora_partido: sample.hora_partido ?? null,
                  home_id: sample.home_id ?? null,
                  home_name: sample.home_name ?? null,
                  away_id: sample.away_id ?? null,
                  away_name: sample.away_name ?? null,
                  result: sample.result ?? null,
                  pista: sample.pista ?? null,
                }
              : null,
          };
        } catch {
          calendarInfo = {
            status,
            endpoint: meta.endpoint,
            paramNames: meta.paramNames,
            isTarget570,
            parseError: true,
          };
        }
      }
    }
  });

  let finalUrl = null;
  let pageTitle = null;
  let bodyPreview = null;
  let frameEndpoints = [];
  let domScripts = [];

  try {
    const navResponse = await page.goto(TARGET_URL, {
      waitUntil: 'domcontentloaded',
      timeout: TIMEOUT_MS,
    });
    navStatus = navResponse ? navResponse.status() : null;

    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (leaguesInfo?.hasIdcs && calendarInfo?.hasGames) {
        break;
      }
      await page.waitForTimeout(500);
    }

    finalUrl = sanitizeUrl(page.url()).endpoint;
    pageTitle = await page.title().catch(() => null);
    bodyPreview = await page
      .evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 240))
      .catch(() => null);
    domScripts = await page
      .evaluate(() => Array.from(document.scripts).map((s) => s.src || '[inline]'))
      .then((list) =>
        [...new Set(list.map((s) => (s === '[inline]' ? s : sanitizeUrl(s).endpoint)))].slice(0, 40),
      )
      .catch(() => []);
    frameEndpoints = page.frames().map((f) => sanitizeUrl(f.url()).endpoint);
  } finally {
    await browser.close();
  }

  const passed = Boolean(
    leaguesInfo?.status === 200 &&
      leaguesInfo?.hasIdcs &&
      leaguesInfo?.count > 0 &&
      calendarInfo?.status === 200 &&
      calendarInfo?.hasGames &&
      calendarInfo?.gamesCount > 0 &&
      calendarInfo?.borriolCount > 0,
  );

  let directProbes = null;
  if (!passed) {
    directProbes = await Promise.all([
      probeUrl(TARGET_URL, true),
      probeUrl('https://www.server2.sidgad.es/new_portal/assets/js/player/sidgad-player-overlay.js'),
      probeUrl('https://www.server2.sidgad.es/new_portal/assets/js/sidgad-core.js'),
    ]);
  }

  const report = {
    ok: passed,
    navigation: {
      status: navStatus,
      finalUrl,
      title: pageTitle,
      bodyPreview,
      frameEndpoints,
      domScripts,
    },
    observedHlEndpoints,
    relatedResponses,
    relatedStaticCount,
    nonOkResponses,
    failedRequests,
    pageErrors,
    consoleErrors,
    directProbes,
    leagues: leaguesInfo,
    calendar: calendarInfo,
  };

  console.log(JSON.stringify(report, null, 2));

  if (!passed) {
    console.error('Prueba fallida: no se cumplieron todos los criterios de éxito.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Error ejecutando la prueba:', scrubText(err?.message || String(err)));
  process.exit(1);
});
