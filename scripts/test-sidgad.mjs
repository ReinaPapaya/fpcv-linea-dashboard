import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');

const TARGET_URL = 'https://www.hockeylinea.fpcv.es/?liga=570&equipo=762';
const TIMEOUT_MS = 25000;

function sanitizeUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  return {
    endpoint: `${parsed.origin}${parsed.pathname}`,
    paramNames: [...new Set([...parsed.searchParams.keys()])],
    ligaParam: parsed.searchParams.get('id'),
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
  });
  const page = await context.newPage();

  let leaguesInfo = null;
  let calendarInfo = null;
  const observedEndpoints = [];

  page.on('response', async (response) => {
    const rawUrl = response.url();
    if (!rawUrl.includes('api.sidgad.com/fpcv/v1/hl/')) return;

    const meta = sanitizeUrl(rawUrl);
    const status = response.status();
    observedEndpoints.push({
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

  try {
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS });

    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (leaguesInfo?.hasIdcs && calendarInfo?.hasGames) {
        break;
      }
      await page.waitForTimeout(500);
    }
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
    observedEndpoints,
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
  console.error('Error ejecutando la prueba:', err?.message || String(err));
  process.exit(1);
});
