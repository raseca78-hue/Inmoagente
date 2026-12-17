import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });

/** PNG sólido generado en memoria, para simular una foto. */
function pngBuffer(w: number, h: number, rgb: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => rgb[i % 3])]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Captura de la primera página del PDF, solo si pdftoppm (poppler) está instalado. */
function pdfShot(pdfPath: string, out: string) {
  try {
    execFileSync('pdftoppm', ['-r', '70', '-png', '-singlefile', pdfPath, out]);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

async function sign(page: Page) {
  const canvas = page.getByTestId('signature');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x0 = box.x + 30;
  const y0 = box.y + box.height / 2;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(x0 + i * 10, y0 + Math.sin(i / 2) * 30, { steps: 2 });
  await page.mouse.up();
}

const consoleErrors: string[] = [];
let context: BrowserContext;
let page: Page;

test.describe.configure({ mode: 'serial' });

// Una sola sesión de navegador para todas las pruebas: los datos (IndexedDB) pasan de una a otra, como en el móvil real.
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({
    baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true, serviceWorkers: 'allow',
  });
  page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
  page.on('dialog', (d) => d.accept());
});

test.afterAll(async () => {
  await context.close();
});

test('flujo completo: ajustes, piso, encargo firmado, comprador, visita firmada', async () => {
  await page.goto('/');
  await expect(page.getByText('Antes de firmar documentos')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/01-inicio-vacio.png`, fullPage: true });

  // H1: ajustes
  await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Indica el nombre comercial.')).toBeVisible();
  await page.getByLabel('Nombre comercial *').fill('RSC Inmobiliaria');
  await page.getByLabel('Titular (nombre y apellidos) *').fill('Rafael Prueba');
  await page.getByLabel('NIF').fill('12345678A');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('DNI, NIE o CIF no válido')).toBeVisible();
  await page.getByLabel('NIF').fill('12345678Z');
  await page.getByLabel('Localidad').fill('Tahivilla');
  await page.getByLabel('Email').fill('agente@ejemplo.es');
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
  // Firma del agente, guardada una vez
  await expect(page.getByRole('button', { name: 'Guardar mi firma' })).toBeDisabled();
  await sign(page);
  await page.getByRole('button', { name: 'Guardar mi firma' }).click();
  await expect(page.getByRole('img', { name: 'Mi firma guardada' })).toBeVisible();
  await expect(page.getByLabel('Nombre comercial *')).toHaveValue('RSC Inmobiliaria');
  await page.screenshot({ path: `${SHOTS}/02-ajustes.png`, fullPage: true });

  // H2: alta de piso con validación
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText('Antes de firmar documentos')).toHaveCount(0);
  await page.getByRole('link', { name: 'Captar piso nuevo' }).click();
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByText('Pon un título')).toBeVisible();
  await page.getByLabel('Título *').fill('Apartamento con terraza');
  await page.getByLabel('Tipo').selectOption('Apartamento');
  await page.getByLabel('Dirección *').fill('Urb. Ejemplo, bloque 2');
  await page.getByLabel('Localidad').fill('Zahara de los Atunes');
  await page.getByLabel('Precio (€)').fill('-5');
  await page.getByLabel('m²').fill('75,5');
  await page.getByLabel('Habitaciones').fill('2');
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByText('El importe no puede ser negativo.')).toBeVisible();
  await page.getByLabel('Precio (€)').fill('250.000');
  await page.getByLabel('Nombre y apellidos').fill('Ana Pérez Núñez');
  await page.getByLabel('DNI / NIE / CIF').fill('X1234567L');
  await page.screenshot({ path: `${SHOTS}/03-alta-piso.png`, fullPage: true });
  await page.getByRole('button', { name: 'Guardar piso' }).dblclick();
  await expect(page.getByRole('heading', { name: 'Apartamento con terraza' })).toBeVisible();
  await expect(page.getByText('Falta la nota de encargo firmada.')).toBeVisible();

  // Fotos: dos a la vez, se reducen y se pueden borrar
  await page.getByTestId('photo-input').setInputFiles([
    { name: 'salon.png', mimeType: 'image/png', buffer: pngBuffer(2400, 1600, [80, 140, 150]) },
    { name: 'terraza.png', mimeType: 'image/png', buffer: pngBuffer(800, 600, [200, 170, 120]) },
  ]);
  await expect(page.getByRole('heading', { name: 'Fotos (2)' })).toBeVisible();
  const size = await page.evaluate(async () => {
    const req = indexedDB.open('inmoagente');
    const dbi: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const all: { blob: Blob }[] = await new Promise((r) => {
      const g = dbi.transaction('photos').objectStore('photos').getAll();
      g.onsuccess = () => r(g.result);
    });
    const bmp = await Promise.all(all.map((p) => createImageBitmap(p.blob)));
    return bmp.map((b) => Math.max(b.width, b.height)).sort((a, b) => a - b);
  });
  expect(size).toEqual([800, 1600]);
  await page.getByRole('button', { name: 'Borrar foto 2' }).click();
  await expect(page.getByRole('heading', { name: 'Fotos (1)' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/04-ficha-piso.png`, fullPage: true });

  // Documentación del piso: PDF y foto, lista de imprescindibles, rechazo de archivos no válidos
  const checklist = page.getByRole('list', { name: 'Documentos imprescindibles' });
  await expect(checklist.getByText('Falta')).toHaveCount(4);
  await expect(page.getByLabel('Tipo de documento')).toHaveValue('Nota simple');
  await page.getByTestId('attachment-input').setInputFiles({ name: 'nota-simple.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%prueba\n') });
  await expect(page.getByRole('heading', { name: 'Documentación (1)' })).toBeVisible();
  await expect(page.getByLabel('Tipo de documento')).toHaveValue('Certificado energético');
  await page.getByTestId('attachment-input').setInputFiles({ name: 'cee.png', mimeType: 'image/png', buffer: pngBuffer(3000, 2000, [240, 240, 240]) });
  await expect(page.getByRole('heading', { name: 'Documentación (2)' })).toBeVisible();
  await expect(page.getByText(/cee\.jpg/)).toBeVisible();
  await page.getByTestId('attachment-input').setInputFiles({ name: 'virus.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') });
  await expect(page.getByText('«virus.txt» no es un PDF ni una foto.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Documentación (2)' })).toBeVisible();
  await expect(checklist.getByText('Tengo')).toHaveCount(2);
  await page.getByLabel('Tipo de documento').selectOption('Otro');
  await page.getByTestId('attachment-input').setInputFiles({ name: 'plano.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
  await expect(page.getByRole('heading', { name: 'Documentación (3)' })).toBeVisible();
  await page.getByRole('button', { name: 'Borrar Otro' }).click();
  await expect(page.getByRole('heading', { name: 'Documentación (2)' })).toBeVisible();
  await page.getByRole('region', { name: 'Documentación' }).screenshot({ path: `${SHOTS}/04b-documentacion.png` });

  // H3: nota de encargo
  await page.getByRole('link', { name: 'Firmar nota de encargo' }).click();
  await expect(page.getByLabel('Precio de salida (€) *')).toHaveValue('250000');
  await page.getByRole('button', { name: 'Firmar ahora en este móvil' }).click();
  await expect(page.getByText('El porcentaje es obligatorio.')).toBeVisible();
  await page.getByLabel('Porcentaje (%) + IVA').fill('3,5');
  await page.screenshot({ path: `${SHOTS}/05-encargo-condiciones.png`, fullPage: true });
  await page.getByRole('button', { name: 'Firmar ahora en este móvil' }).click();
  await expect(page.getByRole('heading', { name: 'Nota de encargo de venta en exclusiva' })).toBeVisible();
  await expect(page.getByText('el 3,5 % del precio final de venta')).toBeVisible();
  const firmar = page.getByRole('button', { name: 'Firmar y guardar' });
  await expect(firmar).toBeDisabled();
  // Un toque no basta
  const canvas = page.getByTestId('signature');
  await canvas.scrollIntoViewIfNeeded();
  await canvas.click({ position: { x: 50, y: 50 } });
  await page.getByText('He leído el documento').click();
  await expect(firmar).toBeDisabled();
  await page.getByRole('button', { name: 'Borrar', exact: true }).click();
  await sign(page);
  await expect(firmar).toBeEnabled();
  await page.screenshot({ path: `${SHOTS}/06-encargo-firma.png`, fullPage: true });
  await firmar.click();
  await expect(page.getByText('Documento firmado y guardado.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Firma de Ana Pérez Núñez' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Firma de Rafael Prueba' })).toBeVisible();
  await expect(page.getByText('Integridad comprobada')).toBeVisible();
  await expect(page.getByText(/^Huella SHA-256: [0-9a-f]{4} /)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/07-encargo-firmado.png`, fullPage: true });

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar PDF' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^nota-encargo-ana-perez-nunez-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pdfPath = `${SHOTS}/encargo.pdf`;
  await download.saveAs(pdfPath);
  expect(readFileSync(pdfPath).subarray(0, 5).toString()).toBe('%PDF-');
  pdfShot(pdfPath, `${SHOTS}/08-encargo-pdf`);

  // H5: hoja de visita, creando el comprador desde el propio flujo
  await page.getByRole('link', { name: 'Volver' }).click();
  await page.getByRole('link', { name: 'Nueva hoja de visita' }).click();
  await page.getByRole('link', { name: '+ Añadir comprador nuevo' }).click();
  await page.getByLabel('Nombre y apellidos *').fill('Juan Comprador');
  await page.getByLabel('DNI / NIE').fill('12345678Z');
  await page.getByLabel('Zonas').fill('Zahara, Atlanterra');
  await page.getByLabel('Presupuesto máx. (€)').fill('300000');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  await expect(page.getByLabel('Comprador *')).toHaveValue(/.+/);
  await expect(page.getByLabel('Piso *')).toHaveValue(/.+/);
  await page.getByLabel('Fecha y hora de la visita *').fill('2026-12-01T17:00');
  await page.getByText('Porcentaje', { exact: true }).click();
  await page.getByLabel('Porcentaje (%) + IVA').fill('2');
  await page.screenshot({ path: `${SHOTS}/09-visita-datos.png`, fullPage: true });
  await page.getByRole('button', { name: 'Ver documento para firmar' }).click();
  await expect(page.getByText('1 de diciembre de 2026 a las 17:00')).toBeVisible();
  await page.getByText('He leído el documento').click();
  await sign(page);
  await page.getByRole('button', { name: 'Firmar y guardar' }).click();
  await expect(page.getByText('Documento firmado y guardado.')).toBeVisible();
  await expect(page.getByText('Integridad comprobada')).toBeVisible();
  await page.getByRole('textbox', { name: /Impresión del comprador/ }).fill('Le gusta la terraza');
  await page.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(page.getByRole('button', { name: 'Nota guardada' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10-visita-firmada.png`, fullPage: true });
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar PDF' }).click()]);
  await dl2.saveAs(`${SHOTS}/visita.pdf`);
  pdfShot(`${SHOTS}/visita.pdf`, `${SHOTS}/11-visita-pdf`);

  // Si alguien altera el documento guardado, la app lo detecta
  const docUrl = page.url();
  await page.evaluate(async () => {
    const req = indexedDB.open('inmoagente');
    const dbi: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const store = dbi.transaction('documents', 'readwrite').objectStore('documents');
    const all: { kind: string; parrafos: string[] }[] = await new Promise((r) => {
      const g = store.getAll();
      g.onsuccess = () => r(g.result);
    });
    const visita = all.find((d) => d.kind === 'visita')!;
    visita.parrafos[1] = visita.parrafos[1].replace('12 meses', '1 mes');
    await new Promise((r) => (store.put(visita).onsuccess = r));
  });
  await page.reload();
  await expect(page.getByText('el documento se ha alterado')).toBeVisible();
  await page.evaluate(async () => {
    const req = indexedDB.open('inmoagente');
    const dbi: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const store = dbi.transaction('documents', 'readwrite').objectStore('documents');
    const all: { kind: string; parrafos: string[] }[] = await new Promise((r) => {
      const g = store.getAll();
      g.onsuccess = () => r(g.result);
    });
    const visita = all.find((d) => d.kind === 'visita')!;
    visita.parrafos[1] = visita.parrafos[1].replace('1 mes', '12 meses');
    await new Promise((r) => (store.put(visita).onsuccess = r));
  });
  await page.goto(docUrl);
  await page.reload();
  await expect(page.getByText('Integridad comprobada')).toBeVisible();

  // Persistencia tras recargar y vista del comprador
  await page.reload();
  await expect(page.getByText('Le gusta la terraza')).toBeVisible();
  await page.getByRole('link', { name: 'Clientes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Clientes', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Juan Comprador/ }).click();
  await expect(page.getByRole('region', { name: 'Visitas' }).getByText('Apartamento con terraza')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/12-comprador.png`, fullPage: true });

  // H6: panel
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText('Hola, Rafael')).toBeVisible();
  await expect(page.locator('.stat', { hasText: 'Documentos firmados' })).toContainText('2');
  await page.screenshot({ path: `${SHOTS}/13-panel.png`, fullPage: true });

  // No se puede borrar un piso con documentos firmados
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pisos', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Apartamento con terraza/ }).click();
  await page.getByRole('button', { name: 'Borrar piso' }).click();
  await expect(page.getByText('tiene documentos firmados y no se puede borrar')).toBeVisible();
});

test('coincidencias piso–comprador y ficha comercial', async () => {
  // Una compradora nueva que busca en Zahara con presupuesto algo por debajo
  await page.goto('/#/compradores/nuevo');
  await page.getByLabel('Nombre y apellidos *').fill('María López');
  await page.getByLabel('Teléfono').fill('611 222 333');
  await page.getByLabel('Zonas').fill('Zahara o Bolonia');
  await page.getByLabel('Habitaciones mín.').fill('2');
  await page.getByLabel('Presupuesto máx. (€)').fill('240000');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  const encajan = page.getByRole('region', { name: 'Pisos que le encajan' });
  await expect(encajan.getByRole('heading', { name: 'Pisos que le encajan (1)' })).toBeVisible();
  await expect(encajan.getByText(/4 % por encima de su presupuesto/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/16-comprador-coincidencias.png`, fullPage: true });

  // Otro que no encaja (busca en Tarifa)
  await page.goto('/#/compradores/nuevo');
  await page.getByLabel('Nombre y apellidos *').fill('Pedro Tarifa');
  await page.getByLabel('Zonas').fill('Tarifa');
  await page.getByRole('button', { name: 'Guardar comprador' }).click();
  await expect(page.getByRole('heading', { name: 'Pisos que le encajan (0)' })).toBeVisible();

  // En Inicio: aviso de coincidencia (Juan ya lo visitó, solo cuenta María)
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText('Apartamento con terraza encaja con 1 comprador')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/17-inicio-coincidencias.png`, fullPage: true });
  await page.getByText('Apartamento con terraza encaja con 1 comprador').click();

  // En el piso: María primero, Juan marcado como «ya lo ha visitado», Pedro no sale
  const region = page.getByRole('region', { name: 'Compradores que encajan' });
  await expect(region.getByRole('heading', { name: 'Compradores que encajan (2)' })).toBeVisible();
  await expect(region.locator('.card').first()).toContainText('María López');
  await expect(region.locator('.card').nth(1)).toContainText('Ya lo ha visitado');
  await expect(region.getByText('Pedro Tarifa')).toHaveCount(0);
  const wa = region.getByRole('link', { name: 'Ofrecer por WhatsApp a María López' });
  const href = (await wa.getAttribute('href'))!;
  expect(href.startsWith('https://wa.me/34611222333?text=')).toBe(true);
  expect(decodeURIComponent(href.split('text=')[1])).toBe(
    'Hola María, soy RSC Inmobiliaria. Tengo un apartamento en Zahara de los Atunes que encaja con lo que buscas: 2 habitaciones, 75,5 m², 250.000 €. ¿Te mando la ficha con fotos o te viene bien verlo?',
  );
  await region.screenshot({ path: `${SHOTS}/18-piso-coincidencias.png` });

  // Ficha comercial en PDF, sin la dirección exacta
  const ficha = page.getByRole('region', { name: 'Ficha comercial' });
  const [dl] = await Promise.all([page.waitForEvent('download'), ficha.getByRole('button', { name: 'Descargar' }).click()]);
  expect(dl.suggestedFilename()).toBe('ficha-apartamento-con-terraza.pdf');
  const path = `${SHOTS}/ficha.pdf`;
  await dl.saveAs(path);
  const raw = readFileSync(path).toString('latin1');
  expect(raw.startsWith('%PDF-')).toBe(true);
  expect(raw).not.toContain('bloque 2');
  execFileSync('pdftoppm', ['-r', '70', '-png', '-singlefile', path, `${SHOTS}/19-ficha-pdf`]);
  await ficha.getByText('Incluir la dirección exacta').click();
  const [dl2] = await Promise.all([page.waitForEvent('download'), ficha.getByRole('button', { name: 'Descargar' }).click()]);
  await dl2.saveAs(`${SHOTS}/ficha-dir.pdf`);
  expect(readFileSync(`${SHOTS}/ficha-dir.pdf`).toString('latin1')).toContain('bloque 2');
});

test('copia de seguridad: exportar, borrar todo e importar', async () => {
  await page.goto('/#/ajustes');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar copia de seguridad' }).click()]);
  const path = `${SHOTS}/copia.json`;
  await dl.saveAs(path);
  const json = JSON.parse(readFileSync(path, 'utf8'));
  expect(json.documents).toHaveLength(2);
  expect(json.photos).toHaveLength(1);
  expect(json.attachments.map((a: { tipo: string }) => a.tipo).sort()).toEqual(['Certificado energético', 'Nota simple']);

  await page.getByRole('button', { name: 'Borrar todos los datos' }).click();
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pisos', exact: true })).toBeVisible();
  await expect(page.getByText('Todavía no has dado de alta ningún piso.')).toBeVisible();

  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
  await page.getByTestId('import-input').setInputFiles({ name: 'mala.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"otra"}') });
  await expect(page.getByText('Este archivo no es una copia de InmoAgente.')).toBeVisible();
  await page.getByTestId('import-input').setInputFiles(path);
  await expect(page.getByLabel('Nombre comercial *')).toHaveValue('RSC Inmobiliaria');
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pisos', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Apartamento con terraza/ })).toBeVisible();
  await expect(page.locator('img.cover')).toBeVisible();
  await page.getByRole('link', { name: /Apartamento con terraza/ }).click();
  await expect(page.getByRole('heading', { name: 'Documentación (2)' })).toBeVisible();
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pisos', exact: true })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/14-pisos-restaurados.png`, fullPage: true });
});

/** Saca el enlace de la app que va dentro de un enlace de WhatsApp (wa.me/…?text=…). */
async function linkInsideWhatsApp(p: Page, name: string, route: 'firmar' | 'recibir'): Promise<string> {
  const href = await p.getByRole('link', { name }).getAttribute('href');
  expect(href).toMatch(/^https:\/\/wa\.me\/\d*\?text=/);
  const text = new URL(href!).searchParams.get('text')!;
  const m = new RegExp(`https?://\\S+#/${route}\\?d=[A-Za-z0-9_-]+`).exec(text);
  expect(m, text).not.toBeNull();
  return m![0];
}

test('nota de encargo firmada a distancia por WhatsApp', async ({ browser }) => {
  // El agente prepara la nota y la envía
  await page.goto('/#/pisos');
  await page.getByRole('link', { name: /Apartamento con terraza/ }).click();
  await page.getByRole('link', { name: 'Firmar una nueva nota de encargo' }).click();
  await page.getByLabel('Porcentaje (%) + IVA').fill('3');
  await page.getByRole('button', { name: 'Enviar por WhatsApp para que firme a distancia' }).click();
  await expect(page.getByText('Nota preparada para Ana Pérez Núñez.')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/12-remota-enviar.png`, fullPage: true });
  const signLink = await linkInsideWhatsApp(page, 'Abrir WhatsApp', 'firmar');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Esperando firma' })).toBeVisible();

  // El propietario lo abre en su móvil (otro navegador, sin datos de la app)
  const owner = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true,
  });
  // Sin conexión con el servidor al enviar: queda el camino de WhatsApp
  await owner.route('**/buzon/**', (r) => r.abort());
  const op = await owner.newPage();
  const ownerErrors: string[] = [];
  op.on('pageerror', (e) => ownerErrors.push(e.message));
  await op.goto(signLink);
  await expect(op.getByRole('heading', { name: 'Nota de encargo de venta en exclusiva' })).toBeVisible();
  await expect(op.getByText('en el momento de la firma de la compraventa')).toBeVisible();
  await expect(op.getByText(/arras/)).toHaveCount(0);
  await expect(op.getByRole('navigation', { name: 'Menú principal' })).toHaveCount(0);
  await op.getByText('He leído el documento').click();
  await sign(op);
  await op.screenshot({ path: `${SHOTS}/13-remota-propietario-firma.png`, fullPage: true });
  await op.getByRole('button', { name: 'Firmar', exact: true }).click();
  await expect(op.getByText('Documento firmado.')).toBeVisible();
  await op.screenshot({ path: `${SHOTS}/14-remota-propietario-enviar.png`, fullPage: true });
  const [copia] = await Promise.all([op.waitForEvent('download'), op.getByRole('button', { name: 'Descargar mi copia en PDF' }).click()]);
  expect(copia.suggestedFilename()).toMatch(/^nota-encargo-ana-perez-nunez-.*\.pdf$/);
  await expect(op.getByText('No se ha podido enviar sola.')).toBeVisible();
  const returnLink = await linkInsideWhatsApp(op, 'Enviar firma por WhatsApp', 'recibir');
  expect(returnLink.length).toBeLessThan(6000);
  expect(ownerErrors).toEqual([]);
  await owner.close();

  // El agente abre el enlace de vuelta
  await page.goto(returnLink);
  await expect(page.getByText('Documento firmado y guardado.')).toBeVisible();
  await expect(page.getByText('· a distancia')).toBeVisible();
  await expect(page.getByText('Enlace enviado', { exact: true })).toBeVisible();
  await expect(page.getByText('Integridad comprobada')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Firma de Ana Pérez Núñez' })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/15-remota-recibida.png`, fullPage: true });
  const docUrl = page.url();

  // Abrirlo otra vez no duplica
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Esperando firma' })).toHaveCount(0);
  await page.goto(returnLink);
  await expect(page).toHaveURL(docUrl.replace('?nuevo=1', '') + '?nuevo=1');
});

test('escritorio y rutas inexistentes', async () => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/#/pisos');
  await page.getByRole('link', { name: /Apartamento con terraza/ }).click();
  await page.screenshot({ path: `${SHOTS}/15-escritorio-piso.png`, fullPage: true });
  await page.goto('/#/pisos/no-existe');
  await expect(page.getByText('El piso no existe o se ha borrado.')).toBeVisible();
  await page.goto('/#/documentos/no-existe');
  await expect(page.getByText('El documento no existe o se ha borrado.')).toBeVisible();
});

test('funciona sin conexión una vez instalada', async () => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('link', { name: 'Pisos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pisos', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Apartamento con terraza/ })).toBeVisible();
  await context.setOffline(false);
});

test('sin errores ni avisos en consola', () => {
  expect(consoleErrors).toEqual([]);
});

test('sin scroll horizontal en móvil', async () => {
  for (const path of ['/', '/#/pisos', '/#/compradores', '/#/agenda', '/#/agenda/nueva', '/#/ajustes', '/#/visitas/nueva']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
