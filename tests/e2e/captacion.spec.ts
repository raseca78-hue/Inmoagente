import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

/** Captación por enlace y seguimiento de contactos (v0.6). Datos ficticios. */

const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });
const mobile = {
  baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true,
};
const noShare = () => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });

const consoleErrors: string[] = [];
function watch(p: Page, who: string) {
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${who} ${m.type()}: ${m.text()}`);
  });
  p.on('pageerror', (e) => consoleErrors.push(`${who} pageerror: ${e.message}`));
  p.on('dialog', (d) => d.accept());
}
async function shot(p: Page, name: string) {
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `scroll horizontal en ${name}`).toBeLessThanOrEqual(0);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
async function sign(p: Page) {
  const canvas = p.getByTestId('signature');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x0 = box.x + 30;
  const y0 = box.y + box.height / 2;
  await p.mouse.move(x0, y0);
  await p.mouse.down();
  for (let i = 1; i <= 24; i++) await p.mouse.move(x0 + i * 10, y0 + Math.sin(i / 2) * 30, { steps: 2 });
  await p.mouse.up();
}
async function linkFromWhatsApp(p: Page, name: RegExp) {
  const href = (await p.getByRole('link', { name }).getAttribute('href'))!;
  const u = new URL(href);
  const text = u.searchParams.get('text')!;
  const link = /(http\S+#\/\S+)/.exec(text)![1];
  return { phone: u.pathname.slice(1), text, link: link.replace('http://localhost:4173/', '/') };
}

let ctx: BrowserContext;
let page: Page;
test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  ctx = await browser.newContext(mobile);
  await ctx.addInitScript(noShare);
  page = await ctx.newPage();
  watch(page, '[agente]');
  await page.goto('/#/ajustes');
  await page.getByLabel('Nombre comercial *').fill('Inmobiliaria Ejemplo');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByLabel('Teléfono').fill('600 111 222');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
});

test.afterAll(async () => {
  await ctx.close();
  expect(consoleErrors).toEqual([]);
});

test('el propietario manda su piso con el enlace y el agente lo da de alta', async ({ browser }) => {
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await page.getByText('Enlace para propietarios').click();
  await page.getByRole('button', { name: 'Crear enlace' }).click();
  const link = (await page.getByLabel('Enlace para propietarios').inputValue()).replace('http://localhost:4173/', '/');
  expect(link).toContain('#/captar?d=');
  await shot(page, '50-enlace-captacion');

  const octx = await browser.newContext(mobile);
  const owner = await octx.newPage();
  watch(owner, '[propietario]');
  await owner.goto(link);
  await expect(owner.getByText('Inmobiliaria Ejemplo le ayuda a vender su inmueble')).toBeVisible();
  await expect(owner.getByRole('navigation')).toHaveCount(0);
  await owner.getByRole('button', { name: 'Enviar mis datos a Inmobiliaria Ejemplo' }).click();
  await expect(owner.getByText('Escriba su nombre.')).toBeVisible();
  await expect(owner.getByText('Debe aceptar')).toBeVisible();
  await owner.getByLabel('Alquilar').check();
  await owner.getByLabel('Su nombre *').fill('Pedro Martín Gil');
  await owner.getByLabel('Teléfono *').fill('622 333 444');
  await owner.getByLabel('Cuándo prefiere que le llamen').fill('Por las tardes');
  await owner.getByLabel('Tipo').selectOption('Casa');
  await owner.getByLabel('Dirección *').fill('Calle Luna 6');
  await owner.getByLabel('Localidad *').fill('Facinas');
  await owner.getByLabel('Metros (m²)').fill('120');
  await owner.getByLabel('Habitaciones').fill('3');
  await owner.getByLabel('Renta que pide (€/mes)').fill('650');
  await owner.getByRole('checkbox').check();
  await shot(owner, '51-captacion-propietario');
  await owner.getByRole('button', { name: 'Enviar mis datos a Inmobiliaria Ejemplo' }).click();
  const back = await linkFromWhatsApp(owner, /Enviar por WhatsApp/);
  expect(back.phone).toBe('34600111222');
  expect(back.text).toContain('Quiero alquilar mi casa en Facinas');
  await octx.close();

  await page.goto(back.link);
  await expect(page.getByText('Casa en Facinas (alquiler)')).toBeVisible();
  await expect(page.getByText('650 €/mes')).toBeVisible();
  await shot(page, '52-piso-recibido');
  await page.getByRole('button', { name: 'Dar de alta el piso' }).click();
  await expect(page.getByRole('heading', { name: 'Casa en Facinas (alquiler)' })).toBeVisible();
  await expect(page.getByTestId('actividad').first()).toContainText('Prefiere que le llamen: Por las tardes');
  // Abrir otra vez el enlace no lo duplica
  await page.goto(back.link);
  await expect(page.getByText('Este piso ya está dado de alta.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dar de alta el piso' })).toHaveCount(0);
});

test('seguimiento: apuntar una llamada con recordatorio y verla en «Para hoy»', async () => {
  await page.goto('/#/compradores/nuevo');
  await page.getByLabel('Nombre y apellidos *').fill('Lucía Gómez Ruiz');
  await page.getByLabel('Teléfono').fill('611 222 333');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  await expect(page.getByRole('heading', { name: 'Lucía Gómez Ruiz' })).toBeVisible();
  const seg = page.getByRole('region', { name: 'Seguimiento' });
  await seg.getByLabel('Llamada').check();
  await seg.getByRole('textbox', { name: 'Qué ha pasado' }).fill('Busca casa en alquiler para enero');
  await seg.getByLabel('Volver a contactar').selectOption('otro');
  const hoy = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()));
  await seg.getByLabel('Día', { exact: true }).fill(hoy);
  await seg.getByLabel('Qué hay que hacer ese día').fill('Ofrecerle la casa de Facinas');
  await seg.getByRole('button', { name: 'Apuntar' }).click();
  await expect(seg.getByText('Apuntado.')).toBeVisible();
  await expect(seg.getByTestId('actividad')).toContainText('Recordar hoy: Ofrecerle la casa de Facinas');
  await shot(page, '53-seguimiento-cliente');

  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  const hoyBox = page.getByTestId('para-hoy');
  await expect(hoyBox).toContainText('Lucía Gómez Ruiz');
  await expect(hoyBox).toContainText('Ofrecerle la casa de Facinas');
  await expect(hoyBox.getByRole('link', { name: 'Llamar' })).toHaveAttribute('href', 'tel:611222333');
  await shot(page, '54-para-hoy');
  await hoyBox.getByRole('button', { name: 'Mañana' }).click();
  await expect(page.getByTestId('para-hoy')).toHaveCount(0);
});

test('valoración por comparables: buscar en portales, añadir testigos, resultado y PDF', async () => {
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await page.getByText('Casa en Facinas (alquiler)').click();
  await page.getByRole('link', { name: 'Valorar el piso (comparables)' }).click();
  await expect(page.getByLabel('Alquiler')).toBeChecked();
  await expect(page.getByLabel('Metros del piso (m²)')).toHaveValue('120');
  const idealista = await page.getByRole('link', { name: 'Idealista' }).getAttribute('href');
  expect(decodeURIComponent(idealista!)).toContain('site:idealista.com alquiler casa Facinas 3 habitaciones 120 m²');
  const add = page.getByRole('form', { name: 'Añadir comparable' });
  const testigos: [string, string, string, string][] = [['Idealista, calle Real 3', '700', '110', 'similar'], ['Fotocasa, Facinas centro', '600', '95', 'peor'], ['pisos.com, chalet', '900', '125', 'mejor']];
  for (const [o, pr, m, c] of testigos) {
    await add.getByLabel('Enlace o descripción').fill(o);
    await add.getByLabel('Renta (€/mes)').fill(pr);
    await add.getByLabel('Metros (m²)').fill(m);
    await add.getByLabel('Frente a este piso').selectOption(c);
    await add.getByRole('button', { name: 'Añadir comparable' }).click();
  }
  await expect(page.getByTestId('testigo')).toHaveCount(3);
  // 700/110 = 6,36 · 600/95×1,1 = 6,95 · 900/125×0,9 = 6,48 → mediana 6,48 €/m² × 120 = 777,6 → 780 €/mes
  await expect(page.getByTestId('valor')).toHaveText('780 €/mes');
  await shot(page, '55-valoracion');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Informe en PDF para el propietario' }).click()]);
  expect(dl.suggestedFilename()).toBe('valoracion-casa-en-facinas-alquiler.pdf');
  const path = `${SHOTS}/valoracion.pdf`;
  await dl.saveAs(path);
  try {
    const txt = execFileSync('pdftotext', [path, '-']).toString();
    expect(txt).toContain('Valoración orientativa de alquiler');
    expect(txt).toContain('780 €/mes');
    expect(txt).toContain('no es una tasación oficial');
    execFileSync('pdftoppm', ['-r', '60', '-png', '-singlefile', path, `${SHOTS}/56-valoracion-pdf`]);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  // Queda guardada
  await page.reload();
  await expect(page.getByTestId('testigo')).toHaveCount(3);
});
