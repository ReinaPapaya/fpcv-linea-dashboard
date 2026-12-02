# Cómo actualizar los partidos reales de la FPCV

Como el servidor de SIDGAD bloquea con `403` las descargas automáticas desde GitHub Actions (IP fuera de España) y bloquea por CORS las llamadas directas desde Netlify, la forma más sencilla y fiable de actualizar los datos reales sin mantener ningún servidor es hacerlo desde tu propio navegador Chrome en España.

## Preparación (solo se hace una vez)

1. Abre **Google Chrome** y entra en `https://www.hockeylinea.fpcv.es/`.
2. Pulsa `F12` (o clic derecho -> **Inspeccionar**).
3. Ve a la pestaña **Sources** (o **Fuentes**) -> subpestaña **Snippets** (o **Fragmentos**, puede estar dentro de `>>`).
4. Pulsa **+ New snippet** y llámalo `Actualizar FPCV`.
5. Copia todo el contenido de `scripts/extraer-fpcv-chrome.js`, pégalo dentro y guarda con `Ctrl + S`.

## Cada vez que quieras actualizar los partidos

1. Abre `https://www.hockeylinea.fpcv.es/` en Chrome (si ya estaba abierta, pulsa `F5` y espera 2 segundos a que cargue).
2. Pulsa `F12` -> **Sources** -> **Snippets** -> **Actualizar FPCV** y pulsa el botón **▶ (Run)**.
3. En unos segundos se descargarán automáticamente dos archivos en tu carpeta de Descargas:
   - `2026-2027.json`
   - `datos-index.json`
4. En tu repositorio de GitHub (`ReinaPapaya/fpcv-linea-dashboard`):
   - Sube `2026-2027.json` dentro de `public/data/temporadas/` (reemplazando el anterior).
   - Sube `datos-index.json` dentro de `public/data/` (reemplazando el anterior).
5. Netlify redesplegará la web automáticamente en unos segundos y los móviles que abran la app recibirán los partidos nuevos (al caducar las 6 horas de caché local o al pulsar **Actualizar**).
