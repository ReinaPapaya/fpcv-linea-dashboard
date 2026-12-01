import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');

const TARGET_URL = 'https://www.hockeylinea.fpcv.es/?liga=570&equipo=762';
const TIMEOUT_MS = 25000;

function sanitizeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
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
    if (failedRequests.length < 30) {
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

  const report = {
    ok: passed,
    navigation: {
      status: navStatus,
      finalUrl,
      title: pageTitle,
      bodyPreview,
      frameEndpoints,
    },
    observedHlEndpoints,
    relatedResponses,
    relatedStaticCount,
    failedRequests,
    pageErrors,
    consoleErrors,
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
