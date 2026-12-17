import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

/** v0.10: agenda, dictado, logo en los PDF y aviso de copia de seguridad. Datos ficticios. */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const errores: string[] = [];
let context: BrowserContext;
let page: Page;
test.describe.configure({ mode: 'serial' });

async function shot(p: Page, name: string) {
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `scroll horizontal en ${name}`).toBeLessThanOrEqual(0);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
async function sign(p: Page) {
  const c = p.getByTestId('signature');
  await c.scrollIntoViewIfNeeded();
  const b = (await c.boundingBox())!;
  await p.mouse.move(b.x + 30, b.y + 80);
  await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(b.x + 30 + i * 10, b.y + 80 + Math.sin(i / 2) * 30, { steps: 2 });
  await p.mouse.up();
}
const ymd = (dias: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(Date.now() + dias * 86_400_000));

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true });
  // Reconocimiento de voz simulado: __voz decide qué «oye» o con qué error falla
  await context.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__voz = { texto: 'le encanta la terraza' };
    class Falso {
      onstart: (() => void) | null = null; onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
      start() {
        const v = w.__voz as { texto?: string; error?: string };
        setTimeout(() => {
          if (v.error) { this.onerror?.({ error: v.error }); this.onend?.(); return; }
          this.onstart?.();
          this.onresult?.({ results: [{ isFinal: false, 0: { transcript: v.texto!.split(' ')[0] } }] });
        }, 50);
      }
      stop() {
        const v = w.__voz as { texto: string };
        this.onresult?.({ results: [{ isFinal: true, 0: { transcript: v.texto } }] });
        this.onend?.();
      }
      abort() {}
    }
    w.SpeechRecognition = Falso;
    w.webkitSpeechRecognition = Falso;
  });
  page = await context.newPage();
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('dialog', (d) => d.accept());
});
test.afterAll(async () => { await context.close(); });

test('logo en Ajustes y casilla de contratos aparte', async () => {
  await page.goto('/#/ajustes');
  await page.getByLabel('Nombre comercial *').fill('Inmobiliaria Ejemplo');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByLabel('Teléfono').fill('600 111 222');
  await page.getByLabel('Email').fill('agente@ejemplo.es');
  await page.getByText('textos de la nota de encargo y la hoja de visita').click();
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
  // Al guardar, el formulario se vuelve a montar: si el archivo llega justo entonces, se repite.
  await expect(async () => {
    await page.getByTestId('logo-input').setInputFiles({ name: 'malo.png', mimeType: 'image/png', buffer: Buffer.from('no es una imagen') });
    await expect(page.getByText('No se ha podido leer el logo.')).toBeVisible({ timeout: 2000 });
  }).toPass();
  const logo = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900; c.height = 360;
    const x = c.getContext('2d')!;
    x.fillStyle = '#b5532a'; x.beginPath(); x.moveTo(40, 190); x.lineTo(190, 50); x.lineTo(340, 190); x.lineTo(340, 320); x.lineTo(40, 320); x.fill();
    x.font = 'bold 130px sans-serif'; x.fillText('CASA', 400, 230);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('logo-input').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') });
  await expect(page.getByRole('img', { name: 'Mi logo guardado' })).toBeVisible();
  await expect(page.getByText(/InmoAgente v\d+\.\d+\.\d+/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /alquiler, arras y reserva/ })).not.toBeChecked();
  await shot(page, '70-ajustes-logo');
});

test('citas: crear desde el piso, solape, confirmar, calendario y hoja de visita', async () => {
  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill('Casa en Facinas');
  await page.getByLabel('Dirección').fill('Calle Luna 6');
  await page.getByLabel('Localidad').fill('Facinas');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByRole('heading', { name: 'Casa en Facinas' })).toBeVisible();
  const pisoUrl = page.url();
  await page.goto('/#/compradores/nuevo');
  await page.getByLabel('Nombre y apellidos *').fill('Lucía Gómez Ruiz');
  await page.getByLabel('Teléfono').fill('611 222 333');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  await expect(page.getByRole('heading', { name: 'Lucía Gómez Ruiz' })).toBeVisible();

  await page.goto(pisoUrl);
  await page.getByRole('link', { name: 'Dar cita' }).click();
  await expect(page.getByLabel('Lugar')).toHaveValue('Calle Luna 6, Facinas');
  await page.getByLabel('Cliente').selectOption({ label: 'Lucía Gómez Ruiz' });
  await page.getByLabel('Día y hora *').fill(`${ymd(1)}T17:30`);
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await expect(page.getByRole('heading', { name: 'Visita: Casa en Facinas · Lucía Gómez Ruiz' })).toBeVisible();
  await expect(page.getByText('17:30 a 18:00')).toBeVisible();

  const wa = page.getByRole('link', { name: 'WhatsApp' });
  const texto = async () => new URL((await wa.getAttribute('href'))!).searchParams.get('text')!;
  expect(await texto()).toContain('Hola Lucía, soy Inmobiliaria Ejemplo. Le confirmo la visita a «Casa en Facinas»');
  expect(await texto()).not.toContain('Luna');
  await page.getByText('Incluir el lugar en el mensaje').click();
  expect(await texto()).toContain('a las 17:30, en Calle Luna 6, Facinas');
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Añadir al calendario del móvil' }).click()]);
  expect(ics.suggestedFilename()).toBe(`cita-${ymd(1)}.ics`);
  expect(readFileSync((await ics.path())!, 'utf8')).toContain('SUMMARY:Visita: Casa en Facinas');
  await shot(page, '71-cita');

  // Otra que se pisa, con título propio
  await page.getByRole('link', { name: 'Agenda', exact: true }).click();
  await page.getByRole('link', { name: 'Nueva cita' }).first().click();
  await page.getByLabel('Día y hora *').fill(`${ymd(1)}T17:45`);
  await expect(page.getByText(/Se pisa con: 17:30 Visita: Casa en Facinas/)).toBeVisible();
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await expect(page.getByText('Elige un piso o un cliente, o escribe un título.')).toBeVisible();
  await page.getByLabel('Título').fill('Notaría de Tarifa');
  await page.getByText('Firma', { exact: true }).click();
  await shot(page, '72-cita-nueva');
  await page.getByLabel('Día y hora *').fill(`${ymd(3)}T10:00`);
  await expect(page.getByText(/Se pisa con/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await expect(page.getByRole('heading', { name: 'Notaría de Tarifa' })).toBeVisible();

  // Inicio: sale la de mañana, no la de dentro de tres días
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  const hoyM = page.getByRole('region', { name: 'Agenda de hoy y mañana' });
  await expect(hoyM.getByTestId('cita')).toHaveCount(1);
  await expect(hoyM.getByText('Mañana')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Próximas citas 2' })).toBeVisible();
  await shot(page, '73-inicio-agenda');

  await page.getByRole('link', { name: 'Agenda', exact: true }).click();
  await expect(page.getByTestId('cita')).toHaveCount(2);
  await shot(page, '74-agenda');
  await hoyM.waitFor({ state: 'detached' });
  await page.getByTestId('cita').first().click();
  await page.getByRole('button', { name: 'Marcar como hecha' }).click();
  await expect(page.getByText('Hecha', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como pendiente' }).click();
  await page.getByRole('link', { name: 'Firmar hoja de visita' }).click();
  await expect(page.getByLabel('Piso *')).not.toHaveValue('');
  await expect(page.getByLabel('Comprador *')).not.toHaveValue('');
});

test('filtrar por día y ver pasadas', async () => {
  await page.goto('/#/agenda/nueva');
  await page.getByLabel('Título').fill('Llamar al notario');
  await page.getByLabel('Día y hora *').fill(`${ymd(-9)}T09:00`);
  await page.getByRole('button', { name: 'Guardar cita' }).click();
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByTestId('cita')).toHaveCount(2);
  await page.getByText('Pasadas').click();
  await expect(page.getByTestId('cita')).toHaveCount(1);
  await page.getByText('Próximas').click();
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  await page.getByRole('button', { name: 'Semana siguiente' }).click();
  const semana = page.getByRole('region', { name: 'Semana' });
  await semana.locator('.semana button').first().click();
  await expect(page.getByText(/No hay nada el lunes/)).toBeVisible();
  await page.getByRole('button', { name: 'Volver a hoy' }).click();
  await expect(page.getByTestId('cita')).toHaveCount(2);
  await page.goto('/#/agenda/no-existe');
  await expect(page.getByText('La cita no existe o se ha borrado.')).toBeVisible();
});

test('dictado: escribe lo que oye y explica los fallos', async () => {
  await page.goto('/#/compradores');
  await page.getByText('Lucía Gómez Ruiz').click();
  const nota = page.getByLabel('Qué ha pasado', { exact: true });
  await nota.fill('Visita hecha.');
  await page.getByRole('button', { name: 'Dictar: Qué ha pasado' }).click();
  await expect(page.getByText('Escuchando… habla con normalidad.')).toBeVisible();
  await expect(nota).toHaveValue('Visita hecha. Le');
  await page.getByRole('region', { name: 'Seguimiento' }).screenshot({ path: `${SHOTS}/75-dictado.png` });
  await page.getByRole('button', { name: 'Parar de dictar: Qué ha pasado' }).click();
  await expect(nota).toHaveValue('Visita hecha. Le encanta la terraza');
  await page.evaluate(() => { (window as unknown as { __voz: unknown }).__voz = { error: 'service-not-allowed' }; });
  await page.getByRole('button', { name: 'Dictar: Qué ha pasado' }).click();
  await expect(page.getByText(/usa el micrófono del teclado/)).toBeVisible();
  await expect(nota).toHaveValue('Visita hecha. Le encanta la terraza');
  await page.getByRole('button', { name: 'Apuntar' }).click();
  await expect(page.getByTestId('actividad')).toContainText('Le encanta la terraza');
});

test('aviso de copia tras firmar, PDF con logo y copia hecha', async () => {
  await page.goto('/#/');
  await expect(page.getByText(/sin copia de seguridad/)).toHaveCount(0);
  await page.goto('/#/visitas/nueva');
  await page.getByLabel('Piso *').selectOption({ index: 1 });
  await page.getByLabel('Comprador *').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Ver documento para firmar' }).click();
  await sign(page);
  await page.getByText('He leído el documento').click();
  await page.getByRole('button', { name: 'Firmar y guardar' }).click();
  await expect(page).toHaveURL(/documentos/);
  const pdf = async (nombre: string, boton: ReturnType<Page['getByRole']>) => {
    const [d] = await Promise.all([page.waitForEvent('download'), boton.click()]);
    await d.saveAs(`${SHOTS}/${nombre}.pdf`);
    execFileSync('pdftoppm', ['-r', '70', '-png', '-singlefile', `${SHOTS}/${nombre}.pdf`, `${SHOTS}/${nombre}`]);
  };
  await pdf('76-visita-logo', page.getByRole('button', { name: /Descargar/ }));
  await page.goto('/#/pisos');
  await page.getByText('Casa en Facinas').click();
  await pdf('77-ficha-logo', page.getByRole('region', { name: 'Ficha comercial' }).getByRole('button', { name: 'Descargar' }));

  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText('Tienes 1 firma sin copia de seguridad')).toBeVisible();
  await shot(page, '78-aviso-copia');
  const [c] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar copia' }).click()]);
  const json = JSON.parse(readFileSync((await c.path())!, 'utf8'));
  expect([json.schema, json.citas.length, json.documents.length, json.solicitudes.length]).toEqual([10, 3, 1, 0]);
  await expect(page.getByText(/sin copia de seguridad/)).toHaveCount(0);
  await page.goto('/#/ajustes');
  await expect(page.getByText(/Última copia: /)).toBeVisible();
});

test('sin errores en consola', () => { expect(errores).toEqual([]); });
