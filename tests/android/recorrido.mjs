// Recorrido de la app de Android en el emulador (GitHub Actions). Se conecta a la vista web de la app
// por el depurador (solo existe en la compilación de pruebas) y saca capturas de la pantalla real.
// Uso: node tests/android/recorrido.mjs <carpeta de capturas>
import { chromium } from '@playwright/test';
import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { jsPDF } from 'jspdf';

const dir = process.argv[2] ?? 'capturas-android';
mkdirSync(dir, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'buffer', maxBuffer: 64 << 20 });
const pantalla = (n) => writeFileSync(`${dir}/${n}.png`, adb('exec-out', 'screencap', '-p'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

let socket = '';
for (let i = 0; i < 60 && !socket; i++) {
  const m = /@(webview_devtools_remote_\d+)/.exec(adb('shell', 'cat', '/proc/net/unix').toString());
  socket = m?.[1] ?? '';
  if (!socket) await espera(1000);
}
if (!socket) throw new Error('La vista web de la app no ha arrancado');
adb('forward', 'tcp:9333', `localabstract:${socket}`);
const navegador = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = navegador.contexts()[0].pages()[0];
const errores = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errores.push(m.text()));
page.on('pageerror', (e) => errores.push(e.message));
page.on('dialog', (d) => d.accept());
const ir = async (hash) => {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await espera(400);
};
const sinDesborde = async () =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

await expect(page.getByRole('link', { name: 'Subir documento ya firmado' })).toBeVisible({ timeout: 30000 });
// La cabecera no queda debajo de la barra de estado.
const arriba = await page.evaluate(() => document.querySelector('h1')?.getBoundingClientRect().top ?? -1);
const barra = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('padding-top')) || 0);
console.log('h1 top', arriba, 'padding', barra);
await sinDesborde();
pantalla('01-inicio');

// Alta de un piso
await ir('#/pisos/nuevo');
await page.getByLabel('Título *').fill('Piso de prueba');
await page.getByLabel('Dirección *').fill('Calle Sol 1');
await page.getByRole('button', { name: 'Guardar piso' }).click();
await expect(page.getByRole('heading', { name: 'Piso de prueba' })).toBeVisible();
await sinDesborde();
pantalla('02-piso');

// Subir un contrato ya firmado (se lee en el móvil)
const d = new jsPDF();
['CONTRATO DE ARRENDAMIENTO DE VIVIENDA', 'En Tarifa, a 3 de noviembre de 2026.', 'De una parte, D. Manuel Ruiz León, con DNI 87654321X, como arrendador.',
  'De otra parte, Dña. Carmen Soto Vega, con DNI 12345678Z, como arrendataria.'].forEach((t, i) => d.text(t, 15, 20 + i * 8));
await ir('#/subir');
await page.getByTestId('subir-input').setInputFiles({ name: 'contrato.pdf', mimeType: 'application/pdf', buffer: Buffer.from(d.output('arraybuffer')) });
await expect(page.getByLabel('Fecha de la firma')).toHaveValue('2026-11-03', { timeout: 20000 });
pantalla('03-subir-leido');
await page.getByRole('button', { name: 'Guardar', exact: true }).click();
await expect(page.getByText(/^Guardado en Contratos/)).toBeVisible();
pantalla('04-subido');

// Ajustes: versión y Pro
await ir('#/ajustes');
await expect(page.getByText('InmoAgente Pro llegará pronto a Android.', { exact: false })).toBeVisible();
await expect(page.getByText(/InmoAgente v1\.4\.0/)).toBeVisible();
pantalla('05-ajustes');

// Botón atrás del sistema: vuelve dentro de la app
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await espera(800);
console.log('tras atrás:', await page.evaluate(() => location.hash));
pantalla('06-atras');

// Enlace inmoagente:// abre la app
adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', 'inmoagente://abrir', 'com.rafaelsegarra.inmoagente');
await espera(1500);
pantalla('07-enlace');

const malos = errores.filter((e) => !/Download the React DevTools/.test(e));
if (malos.length) throw new Error('Errores en la consola:\n' + malos.join('\n'));
console.log('Recorrido de Android correcto');
await navegador.close();
process.exit(0);
