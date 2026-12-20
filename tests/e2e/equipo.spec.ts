import { expect, test, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Modo equipo con el servidor de verdad (wrangler dev): un director y dos agentes, cada uno en su «móvil». */
const SHOTS = 'capturas';
mkdirSync(SHOTS, { recursive: true });

async function movil(browser: Browser, quien = ''): Promise<{ page: Page; errores: string[] }> {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const page = await ctx.newPage();
  const errores: string[] = [];
  page.on('pageerror', (e) => errores.push(`${quien} pageerror: ${e.name} ${e.message} ${e.stack ?? ''} ${page.url()}`.slice(0, 600)));
  page.on('console', (m) => m.type() === 'error' && errores.push(`console: ${m.text()} @ ${m.location().url}`));
  page.on('dialog', (d) => d.accept());
  return { page, errores };
}

async function datosAgente(page: Page, nombre: string) {
  await page.goto('/#/ajustes');
  await page.getByLabel('Nombre comercial *').fill('RSC Inmobiliaria');
  await page.getByLabel('Titular (nombre y apellidos) *').fill(nombre);
  await page.getByRole('button', { name: 'Guardar mis datos' }).click();
  await expect(page.getByText('Datos guardados.')).toBeVisible();
}

async function piso(page: Page, titulo: string) {
  await page.goto('/#/pisos/nuevo');
  await page.getByLabel('Título *').fill(titulo);
  await page.getByLabel('Dirección *').fill(`${titulo}, 1`);
  await page.getByRole('button', { name: 'Guardar piso' }).click();
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible();
}

async function sincronizar(page: Page) {
  await page.goto('/#/equipo');
  await page.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect(page.getByText('Sincronizado.', { exact: true })).toBeVisible();
}

async function invitar(page: Page): Promise<string> {
  await page.goto('/#/equipo');
  await page.reload();
  await page.getByRole('button', { name: 'Invitar a un agente' }).click();
  await expect(page.getByTestId('equipo-enlace')).toBeVisible();
  const enlace = (await page.getByTestId('equipo-enlace').textContent()) ?? '';
  expect(enlace).toContain('#/equipo/unirse?d=');
  return new URL(enlace).hash;
}

test('una agencia: el director invita, los agentes entran y todos ven lo mismo', async ({ browser }) => {
  test.setTimeout(120_000);
  const rafa = await movil(browser, 'rafa');
  await datosAgente(rafa.page, 'Rafael Segarra');
  await piso(rafa.page, 'Piso de Rafa');

  await rafa.page.goto('/#/equipo');
  await expect(rafa.page.getByRole('heading', { name: 'Trabajad juntos' })).toBeVisible();
  await rafa.page.screenshot({ path: `${SHOTS}/98-equipo-crear.png`, fullPage: true });
  await rafa.page.getByRole('button', { name: 'Crear la agencia' }).click();
  await expect(rafa.page.getByRole('heading', { name: 'RSC Inmobiliaria' })).toBeVisible();
  await expect(rafa.page.getByText('Personas (1)')).toBeVisible();

  // Jessica tiene ya un piso suyo y lo lleva a la agencia.
  const jessica = await movil(browser, 'jessica');
  await datosAgente(jessica.page, 'Jessica Vázquez');
  await piso(jessica.page, 'Piso de Jessica');
  await jessica.page.goto(`/${await invitar(rafa.page)}`);
  await expect(jessica.page.getByRole('heading', { name: 'Te invitan a RSC Inmobiliaria' })).toBeVisible();
  await expect(jessica.page.getByLabel('Tu nombre')).toHaveValue('Jessica Vázquez');
  await jessica.page.screenshot({ path: `${SHOTS}/99-equipo-unirse.png`, fullPage: true });
  await jessica.page.getByRole('button', { name: 'Entrar en RSC Inmobiliaria' }).click();
  await expect(jessica.page.getByText('Personas (2)')).toBeVisible();

  // Ana empieza vacía.
  const ana = await movil(browser, 'ana');
  await datosAgente(ana.page, 'Ana Prueba');
  await piso(ana.page, 'Piso viejo de Ana');
  await ana.page.goto(`/${await invitar(rafa.page)}`);
  await ana.page.getByLabel('Borrarlos de este móvil y empezar con los de la agencia').check();
  await ana.page.getByRole('button', { name: 'Entrar en RSC Inmobiliaria' }).click();
  await expect(ana.page.getByText('Personas (3)')).toBeVisible();

  for (const m of [rafa, jessica, ana]) await sincronizar(m.page);
  await sincronizar(rafa.page);
  for (const m of [rafa, jessica, ana]) {
    await m.page.goto('/#/pisos');
    await expect(m.page.getByText('Piso de Rafa')).toBeVisible();
    await expect(m.page.getByText('Piso de Jessica')).toBeVisible();
    await expect(m.page.getByText('Piso viejo de Ana')).toHaveCount(0);
  }

  // Un cambio de Ana llega a Rafa.
  await ana.page.getByText('Piso de Jessica').click();
  await ana.page.getByRole('link', { name: /Editar/ }).first().click();
  await ana.page.getByLabel('Título *').fill('Piso de Jessica (rebajado)');
  await ana.page.getByRole('button', { name: 'Guardar' }).first().click();
  await expect(ana.page.getByRole('heading', { name: 'Piso de Jessica (rebajado)' })).toBeVisible();
  await sincronizar(ana.page);
  await sincronizar(rafa.page);
  await rafa.page.goto('/#/pisos');
  await expect(rafa.page.getByText('Piso de Jessica (rebajado)')).toBeVisible();

  // El director quita a Ana: su móvil se entera y le pregunta qué hacer con los datos.
  await rafa.page.goto('/#/equipo');
  await rafa.page.screenshot({ path: `${SHOTS}/100-equipo-agencia.png`, fullPage: true });
  const filaAna = rafa.page.locator('.miembro', { hasText: 'Ana Prueba' });
  await filaAna.getByRole('button', { name: 'Quitar' }).click();
  await expect(rafa.page.getByText('Ana Prueba ya no está en la agencia.')).toBeVisible();
  await ana.page.goto('/#/equipo');
  await ana.page.getByRole('button', { name: 'Sincronizar ahora' }).click();
  await expect(ana.page.getByRole('heading', { name: 'Ya no estás en RSC Inmobiliaria' })).toBeVisible();
  await ana.page.getByRole('button', { name: 'Borrar de este móvil los datos de la agencia' }).click();
  await expect(ana.page.getByRole('heading', { name: 'Trabajad juntos' })).toBeVisible();
  await ana.page.goto('/#/pisos');
  await expect(ana.page.getByText('Piso de Rafa')).toHaveCount(0);

  // A Ana el servidor le contesta 403 (ya no está): es lo esperado. Nada más puede fallar.
  expect(ana.errores.filter((e) => !/status of 403/.test(e))).toEqual([]);
  for (const m of [rafa, jessica]) expect(m.errores).toEqual([]);
});
