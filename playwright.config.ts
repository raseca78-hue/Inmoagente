import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    acceptDownloads: true,
    screenshot: 'only-on-failure',
  },
  webServer: [{
    // El servidor de verdad (worker/index.ts) en local: sirve la app y la firma a distancia.
    command: 'rm -rf .wrangler-e2e && npx wrangler dev --port 4173 --var IA_URL:http://localhost:4175/v1/chat/completions --var IA_CLAVE:prueba --assets dist-e2e --persist-to .wrangler-e2e --show-interactive-dev-session=false',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: 'false', CI: '1' },
  }, {
    // Las webs de las inmobiliarias (webs/index.ts), en otra dirección, como en producción.
    command: 'rm -rf .wrangler-e2e-webs && npx wrangler dev -c wrangler.webs.toml --port 4174 --inspector-port 9331 --persist-to .wrangler-e2e-webs --show-interactive-dev-session=false',
    url: 'http://localhost:4174/estatico/web.css',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { WRANGLER_SEND_METRICS: 'false', CI: '1' },
  }, {
    // Una IA de mentira para «Preparar respuesta»: contesta siempre lo mismo y enseña lo último que le han pedido.
    command: 'node tests/ia-falsa.mjs',
    url: 'http://localhost:4175/ultimo',
    reuseExistingServer: false,
  }],
});
