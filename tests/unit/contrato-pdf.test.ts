import { beforeEach, describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { InmoDB } from '../../src/db/db';
import { EMPTY_SETTINGS, RepoError, saveSettings } from '../../src/db/repo';
import {
  createContrato, crearEnvioParte, deleteContrato, firmarEnPersona, guardarPdf, guardarRemoto, importarFirmaContrato, leerPdf,
  prepararParaFirmar, saveContrato, tituloDesdeArchivo, volverABorrador, contratoLabel,
} from '../../src/db/contratos';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { pluralRol, rolesDe, validateContrato, defaultDatos } from '../../src/lib/contratos';
import { contenidoHash, firmaTextHash, sha256Bytes, verifyContrato } from '../../src/lib/contrato-hash';
import { makeContratoReturnLink, makeContratoSignLink, readContratoReturnLink, readContratoSignLink } from '../../src/lib/contrato-remote';
import { buildContratoPdfConOriginal } from '../../src/lib/contrato-pdfmerge';
import { decryptBytes, encryptBytes } from '../../src/lib/cloud';
import { RemoteError } from '../../src/lib/remote';
import type { AgentSnapshot, Remoto } from '../../src/lib/types';

// Datos ficticios
const agente: AgentSnapshot = {
  nombreComercial: 'Inmobiliaria Ejemplo', titular: 'Rafael Prueba', nif: '12345678Z',
  direccion: 'Calle Tarifa 6', localidad: 'Tahivilla', telefono: '600111222', email: 'agente@ejemplo.es',
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const BASE = 'https://raseca78-hue.github.io/inmoagente/';
const REMOTO: Remoto = { server: 'https://presufirma.aulavia.workers.dev', fileId: 'a'.repeat(40), key: 'k'.repeat(43) };

async function pdfDePrueba(paginas = 3, texto = 'Contrato de prueba'): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= paginas; i++) doc.addPage([595, 842]).drawText(`${texto} - pagina ${i}`, { x: 50, y: 780, size: 14, font });
  return (await doc.save()) as Uint8Array<ArrayBuffer>;
}

let db: InmoDB;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
  await saveSettings(db, { ...EMPTY_SETTINGS, ...agente, textosRevisados: false });
});

/** Contrato en PDF con dos partes ficticias, en borrador. */
async function contratoPdf(bytes?: Uint8Array<ArrayBuffer>) {
  const id = await createContrato(db, 'pdf');
  const c = (await db.contratos.get(id))!;
  const pdf = await guardarPdf(db, bytes ?? (await pdfDePrueba()), 'Contrato_arrendamiento-Luna_6.pdf');
  const partes = [
    { ...c.partes[0], nombre: 'Pedro Martín Gil', dni: '87654321x', telefono: '622333444' },
    { ...c.partes[1], nombre: 'Lucía Gómez Ruiz', dni: '12345678Z', telefono: '611222333' },
  ];
  await saveContrato(db, id, { datos: c.datos, partes, titulo: tituloDesdeArchivo(pdf.nombre), parrafos: [], textoEditado: false, pdf });
  return id;
}

describe('PDF guardado', () => {
  it('guarda el PDF por su huella, cuenta páginas y no lo duplica', async () => {
    const bytes = await pdfDePrueba(4);
    const a = await guardarPdf(db, bytes, '/ruta/rara/Mi contrato.pdf');
    expect(a).toMatchObject({ nombre: 'Mi contrato.pdf', paginas: 4, bytes: bytes.length, sha256: await sha256Bytes(bytes) });
    await guardarPdf(db, bytes, 'otro nombre.pdf');
    expect(await db.archivos.count()).toBe(1);
    expect(Array.from(await leerPdf(db, a.sha256))).toEqual(Array.from(bytes));
  });
  it('rechaza lo que no es un PDF y avisa si falta en el móvil', async () => {
    await expect(guardarPdf(db, new TextEncoder().encode('hola') as Uint8Array<ArrayBuffer>, 'x.pdf')).rejects.toThrow('no es un PDF');
    await expect(guardarPdf(db, new TextEncoder().encode('%PDF-1.7 roto') as Uint8Array<ArrayBuffer>, 'x.pdf')).rejects.toBeInstanceOf(RepoError);
    await expect(leerPdf(db, 'f'.repeat(64))).rejects.toThrow('no está en este móvil');
  });
  it('título a partir del nombre del archivo', () => {
    expect(tituloDesdeArchivo('Contrato_arrendamiento-Luna_6.pdf')).toBe('Contrato arrendamiento Luna 6');
  });
});

describe('papeles de quien firma', () => {
  it('se eligen y se validan; plurales correctos', () => {
    expect(rolesDe('pdf', { rolA: 'Vendedor', rolB: 'Comprador' })).toEqual(['Vendedor', 'Comprador']);
    expect(rolesDe('pdf', {})).toEqual(['Parte 1', 'Parte 2']);
    expect(rolesDe('arras', { rolA: 'X' })).toEqual(['Vendedor', 'Comprador']);
    const d = defaultDatos('pdf', { lugar: '', direccion: '', localidad: '' });
    expect(validateContrato('pdf', { ...d, rolA: ' ' }, [])).toMatchObject({ rolA: expect.any(String), partes0: 'Falta parte 1.', partes1: 'Falta arrendatario.' });
    expect(pluralRol('Arrendatario')).toBe('Arrendatarios');
    expect(pluralRol('Vendedor')).toBe('Vendedores');
    expect(pluralRol('Parte 1')).toBe('Parte 1');
  });
});

describe('contrato en PDF', () => {
  it('no se prepara sin PDF', async () => {
    const id = await createContrato(db, 'pdf');
    const c = (await db.contratos.get(id))!;
    await saveContrato(db, id, { datos: c.datos, partes: c.partes.map((p, i) => ({ ...p, nombre: i ? 'Lucía Gómez Ruiz' : 'Pedro Martín Gil', dni: i ? '12345678Z' : '87654321X' })), titulo: 'X', parrafos: [], textoEditado: false });
    await expect(prepararParaFirmar(db, id)).rejects.toThrow('Sube el PDF');
  });

  it('preparar fija el PDF por su huella; firman los dos en persona; el PDF final lleva las páginas y la hoja de firmas', async () => {
    const original = await pdfDePrueba(3);
    const id = await contratoPdf(original);
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    expect(c.estado).toBe('firmando');
    expect(c.final!.pdf).toEqual({ sha256: await sha256Bytes(original), nombre: 'Contrato_arrendamiento-Luna_6.pdf', paginas: 3 });
    expect(c.final!.borrador).toBe(false);
    expect(c.final!.partes.map((p) => [p.rol, p.nombre, p.dni])).toEqual([['Arrendador', 'Pedro Martín Gil', '87654321X'], ['Arrendatario', 'Lucía Gómez Ruiz', '12345678Z']]);
    const texto = c.final!.parrafos.join('\n');
    expect(texto).toContain('«Contrato arrendamiento Luna 6»');
    expect(texto).toContain('3 páginas');
    expect(texto).toContain(c.final!.pdf!.sha256.slice(0, 4));
    expect(contratoLabel(c)).toBe('Contrato en PDF · Contrato arrendamiento Luna 6');

    for (const p of c.final!.partes) await firmarEnPersona(db, id, p.id, { firmaPng: PNG, dispositivo: 'iPhone', consentimiento: true });
    const done = (await db.contratos.get(id))!;
    expect(done.estado).toBe('firmado');
    expect(await verifyContrato(done)).toBe(true);

    const blob = await buildContratoPdfConOriginal(done, original);
    const out = await PDFDocument.load(new Uint8Array(await blob.arrayBuffer()));
    expect(out.getPageCount()).toBeGreaterThanOrEqual(4);
    expect(out.getTitle()).toBe('Contrato arrendamiento Luna 6');
    expect(out.getSubject()).toContain('Pedro Martín Gil, Lucía Gómez Ruiz');
  });

  it('la huella cambia si cambia el PDF; los contratos sin PDF conservan su huella', async () => {
    const id = await contratoPdf();
    await prepararParaFirmar(db, id);
    const { huella, ...rest } = (await db.contratos.get(id))!.final!;
    expect(await contenidoHash(rest)).toBe(huella);
    expect(await contenidoHash({ ...rest, pdf: { ...rest.pdf!, sha256: 'b'.repeat(64) } })).not.toBe(huella);
    const { pdf: _p, ...sinPdf } = rest;
    expect(await contenidoHash(sinPdf)).not.toBe(huella);
  });

  it('firma a distancia: el enlace lleva dónde está el PDF cifrado; sin él no vale', async () => {
    const id = await contratoPdf();
    await prepararParaFirmar(db, id);
    await guardarRemoto(db, id, REMOTO);
    const c = (await db.contratos.get(id))!;
    const parte = c.final!.partes[1];
    const envio = await crearEnvioParte(db, id, parte.id, '611222333');
    await expect(makeContratoSignLink({ envioId: envio.id, parteId: parte.id, final: c.final!, firmados: [] }, BASE)).rejects.toBeInstanceOf(RemoteError);
    const link = await makeContratoSignLink({ envioId: envio.id, parteId: parte.id, final: c.final!, firmados: [], remoto: c.remoto }, BASE);
    expect(link.length).toBeLessThan(3000);
    const data = await readContratoSignLink(link.split('d=')[1]);
    expect(data.remoto).toEqual(REMOTO);
    expect(data.final.pdf!.sha256).toBe(c.final!.pdf!.sha256);
    const ret = await makeContratoReturnLink({ envioId: data.envioId, signedAt: new Date().toISOString(), hash: await firmaTextHash(data.final.huella, data.parte), strokes: [[{ x: 1, y: 1 }, { x: 70, y: 30 }]], dispositivo: 'Android' }, BASE);
    const r = await importarFirmaContrato(db, (await readContratoReturnLink(ret.split('d=')[1]))!, PNG);
    expect(r).toMatchObject({ nombre: 'Lucía Gómez Ruiz', completo: false });
  });

  it('volver a borrador olvida la copia del servidor; borrar quita el PDF si nadie más lo usa', async () => {
    const id = await contratoPdf();
    await prepararParaFirmar(db, id);
    await guardarRemoto(db, id, REMOTO);
    await volverABorrador(db, id);
    const c = (await db.contratos.get(id))!;
    expect(c.remoto).toBeUndefined();
    expect(c.pdf).toBeDefined();
    await deleteContrato(db, id);
    expect(await db.archivos.count()).toBe(0);
  });

  it('la copia de seguridad incluye los PDF', async () => {
    const original = await pdfDePrueba(2);
    const id = await contratoPdf(original);
    await prepararParaFirmar(db, id);
    const backup = parseBackup(JSON.stringify(await exportAll(db)));
    expect(backup.archivos).toHaveLength(1);
    const db2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(db2, backup);
    expect(Array.from(await leerPdf(db2, (await db2.contratos.get(id))!.final!.pdf!.sha256))).toEqual(Array.from(original));
  });
});

describe('cifrado del PDF', () => {
  it('se descifra con su clave y no con otra', async () => {
    const bytes = await pdfDePrueba(1);
    const { cipher, key } = await encryptBytes(bytes);
    expect(Array.from(await decryptBytes(cipher, key))).toEqual(Array.from(bytes));
    const other = await encryptBytes(bytes);
    await expect(decryptBytes(cipher, other.key)).rejects.toThrow('No se ha podido abrir el PDF');
  });
});
