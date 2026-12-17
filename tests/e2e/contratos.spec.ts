import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

/** Contratos (v0.5): alquiler con firma en persona y por enlace, texto editable y PDF. Datos ficticios. */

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
    if (who !== '[agente]' && m.text().includes('net::ERR_FAILED')) return; // el corte provocado en la prueba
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
  await page.getByLabel('NIF').fill('12345678Z');
  await page.getByLabel('Localidad').fill('Tahivilla');
  await page.getByLabel('Teléfono').fill('600 111 222');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
});

test.afterAll(async () => {
  await ctx.close();
  expect(consoleErrors).toEqual([]);
});

test('alquiler de vivienda: rellenar, preparar, firma en persona y por enlace, PDF', async ({ browser }) => {
  // Un piso con su propietario
  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill('Casa en Facinas');
  await page.getByLabel('Dirección *').fill('Calle Luna 6');
  await page.getByLabel('Localidad').fill('Facinas (Cádiz)');
  await page.getByLabel('Nombre y apellidos').fill('Pedro Martín Gil');
  await page.getByLabel('DNI / NIE / CIF').fill('87654321X');
  await page.getByLabel('Teléfono').fill('622 333 444');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByRole('heading', { name: 'Casa en Facinas' })).toBeVisible();

  // Nuevo contrato desde el piso
  await page.getByRole('link', { name: 'Nuevo contrato (alquiler, arras, reserva)' }).click();
  await page.getByLabel('Alquiler de vivienda').check();
  await expect(page.getByLabel('Piso (opcional)')).toHaveValue(/.+/);
  await shot(page, '40-nuevo-contrato');
  await page.getByRole('button', { name: 'Crear y rellenar' }).click();
  await expect(page.getByRole('heading', { name: 'Alquiler de vivienda' })).toBeVisible();
  const arrendador = page.getByTestId('parte-0');
  await expect(arrendador.getByLabel('Nombre y apellidos o razón social')).toHaveValue('Pedro Martín Gil');
  await expect(page.getByLabel('Dirección', { exact: true })).toHaveValue('Calle Luna 6');

  // Validación
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();
  await expect(page.getByText('Revisa los campos marcados en rojo.')).toBeVisible();
  await expect(page.getByText('Indica la renta mensual.')).toBeVisible();

  const inq = page.getByTestId('parte-1');
  await inq.getByLabel('Nombre y apellidos o razón social').fill('Lucía Gómez Ruiz');
  await inq.getByLabel('DNI / NIE / CIF').fill('12345678Z');
  await inq.getByLabel('Teléfono').fill('611 222 333');
  await page.getByLabel('Renta mensual (€)').fill('500');
  await page.getByLabel('Fecha de inicio').fill('2026-12-12');
  await page.getByLabel('Forma de pago').selectOption('metalico');
  await page.getByLabel('Suministros incluidos en la renta (opcional)').fill('agua');
  await page.getByLabel('Amueblada').check();
  // El texto sigue a los datos
  const preview = page.getByRole('article', { name: 'Vista previa del contrato' });
  await expect(preview).toContainText('500 € al mes');
  await expect(preview).toContainText('desde el 12 de diciembre de 2026 hasta el 11 de diciembre de 2027');
  await expect(preview).toContainText('Están incluidos en la renta: agua');
  await expect(preview).toContainText('Interviene como intermediario inmobiliario Rafael Prueba (Inmobiliaria Ejemplo)');
  // Retocar el texto a mano
  await page.getByRole('button', { name: 'Editar texto' }).click();
  await page.getByRole('button', { name: 'Añadir párrafo' }).click();
  const last = page.locator('textarea[id^="par-"]').last();
  await last.fill('Entrega del dinero. La renta de diciembre y la fianza se entregarán el día en que se entreguen las llaves.');
  await page.getByRole('button', { name: 'Terminar de editar' }).click();
  await expect(preview).toContainText('Entrega del dinero.');
  await page.getByLabel('Renta mensual (€)').fill('550');
  await expect(preview).toContainText('500 € al mes'); // editado a mano: ya no cambia solo
  await page.getByLabel('Renta mensual (€)').fill('500');
  await shot(page, '41-contrato-editor');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();

  // Detalle: firmas
  await expect(page.getByText('Contrato listo para firmar.')).toBeVisible();
  await expect(page.getByText('Faltan 2 firmas')).toBeVisible();
  await expect(page.getByTestId('firma-pendiente')).toHaveCount(2);
  await shot(page, '42-contrato-listo');

  // La arrendataria firma con su enlace
  const pendLucia = page.getByTestId('firma-pendiente').filter({ hasText: 'Lucía Gómez Ruiz' });
  await pendLucia.getByRole('button', { name: 'Enviar enlace a Lucía por WhatsApp' }).click();
  await expect(pendLucia.getByLabel('WhatsApp de Lucía Gómez Ruiz')).toHaveValue('611 222 333');
  await pendLucia.getByRole('button', { name: 'Preparar enlace' }).click();
  const out = await linkFromWhatsApp(page, /Abrir WhatsApp/);
  expect(out.phone).toBe('34611222333');
  expect(out.text).toContain('Hola Lucía, te envío el contrato de arrendamiento de vivienda para que lo leas y lo firmes desde el móvil como arrendatario');
  expect(out.link.length).toBeLessThan(9000);

  const cctx = await browser.newContext(mobile);
  await cctx.addInitScript(noShare);
  // Sin conexión con el servidor al enviar: queda el camino de WhatsApp
  await cctx.route('**/buzon/**', (r) => r.abort());
  const cli = await cctx.newPage();
  watch(cli, '[arrendataria]');
  await cli.goto(out.link);
  await expect(cli.getByText('Inmobiliaria Ejemplo le envía este contrato')).toBeVisible();
  await expect(cli.getByRole('navigation')).toHaveCount(0);
  await expect(cli.getByText('Entrega del dinero.', { exact: false })).toBeVisible();
  await sign(cli);
  await cli.getByRole('checkbox').check();
  await shot(cli, '43-contrato-arrendataria-movil');
  await cli.getByRole('button', { name: 'Firmar', exact: true }).click();
  await expect(cli.getByText('Contrato firmado.')).toBeVisible();
  const back = await linkFromWhatsApp(cli, /Enviar firma por WhatsApp/);
  expect(back.phone).toBe('34600111222');
  const [copy] = await Promise.all([cli.waitForEvent('download'), cli.getByRole('button', { name: 'Descargar mi copia en PDF' }).click()]);
  expect(copy.suggestedFilename()).toMatch(/\.pdf$/);
  await cctx.close();

  await page.goto(back.link);
  await expect(page.getByText('Firma de Lucía Gómez Ruiz guardada y comprobada.')).toBeVisible();
  await expect(page.getByText('Falta 1 firma')).toBeVisible();
  // Abrir otra vez no duplica
  await page.goto(back.link);
  await expect(page.getByTestId('firma-ok')).toHaveCount(1);

  // El arrendador firma en persona
  await page.getByTestId('firma-pendiente').getByRole('link', { name: 'Firmar aquí, en persona' }).click();
  await expect(page.getByRole('heading', { name: 'Firma: Arrendador' })).toBeVisible();
  await expect(page.getByText(/Ya han firmado: Lucía Gómez Ruiz/)).toBeVisible();
  await sign(page);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Firmar y guardar' }).click();
  await expect(page.getByText('¡Contrato firmado por todos!')).toBeVisible();
  await expect(page.getByText('Comprobado: el contrato y las firmas no han cambiado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Borrar contrato' })).toHaveCount(0);
  await shot(page, '44-contrato-firmado');

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar' }).click()]);
  expect(dl.suggestedFilename()).toBe('contrato-de-arrendamiento-de-vivienda-lucia-gomez-ruiz-firmado.pdf');
  const path = `${SHOTS}/contrato-firmado.pdf`;
  await dl.saveAs(path);
  try {
    const txt = execFileSync('pdftotext', [path, '-']).toString();
    expect(txt).toContain('CONTRATO DE ARRENDAMIENTO DE VIVIENDA');
    expect(txt).toContain('Lucía Gómez Ruiz (Arrendatario): firmado el');
    expect(txt).toContain('a distancia');
    expect(txt).toContain('Pedro Martín Gil (Arrendador): firmado el');
    expect(txt).not.toContain('Pendiente');
    const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [path]).toString())![1]);
    execFileSync('pdftoppm', ['-r', '60', '-f', String(pages), '-l', String(pages), '-png', path, `${SHOTS}/45-contrato-pdf-firmas`]);
    execFileSync('pdftoppm', ['-r', '60', '-f', '1', '-l', '1', '-png', path, `${SHOTS}/45-contrato-pdf-p1`]);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  expect(readFileSync(path).length).toBeGreaterThan(5000);

  // Aparece en Contratos y en el piso
  await page.getByRole('link', { name: 'Contratos', exact: true }).click();
  await expect(page.getByTestId('contrato-item').first()).toContainText('Firmado');
  await shot(page, '46-contratos-lista');
});

test('arras: validación propia y volver a borrador antes de firmar', async () => {
  await page.goto('/#/contratos/nuevo');
  await page.getByLabel('Arras penitenciales').check();
  await page.getByRole('button', { name: 'Crear y rellenar' }).click();
  await page.getByTestId('parte-0').getByLabel('Nombre y apellidos o razón social').fill('Pedro Martín Gil');
  await page.getByTestId('parte-0').getByLabel('DNI / NIE / CIF').fill('87654321X');
  await page.getByTestId('parte-1').getByLabel('Nombre y apellidos o razón social').fill('Lucía Gómez Ruiz');
  await page.getByTestId('parte-1').getByLabel('DNI / NIE / CIF').fill('12345678Z');
  await page.getByRole('button', { name: 'Añadir otro comprador' }).click();
  await page.getByTestId('parte-1').nth(1).getByLabel('Nombre y apellidos o razón social').fill('Juan López Sanz');
  await page.getByTestId('parte-1').nth(1).getByLabel('DNI / NIE / CIF').fill('X1234567L');
  await page.getByLabel('Dirección', { exact: true }).fill('Calle Sol 3');
  await page.getByLabel('Localidad', { exact: true }).fill('Tarifa');
  await page.getByLabel('Precio de venta (€)').fill('180.000');
  await page.getByLabel('Arras (€)').fill('200.000');
  await page.getByLabel('Escritura como muy tarde el').fill('2027-03-31');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();
  await expect(page.getByText('Las arras deben ser menores que el precio.')).toBeVisible();
  await page.getByLabel('Arras (€)').fill('18.000');
  const preview = page.getByRole('article', { name: 'Vista previa del contrato' });
  await expect(preview).toContainText('18.000 € en concepto de arras penitenciales');
  await expect(preview).toContainText('Juan López Sanz');
  await page.getByRole('button', { name: 'Preparar para firmar' }).click();
  await expect(page.getByTestId('firma-pendiente')).toHaveCount(3);
  await expect(page.getByText('Comprador 2', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Volver a borrador para cambiarlo' }).click();
  await expect(page.getByRole('heading', { name: 'Arras penitenciales', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Quitar Juan López Sanz' }).click();
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  await expect(page.getByText('Borrador guardado.')).toBeVisible();
});
