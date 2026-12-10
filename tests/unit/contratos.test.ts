import { beforeEach, describe, expect, it } from 'vitest';
import { InmoDB } from '../../src/db/db';
import { EMPTY_SETTINGS, saveBuyer, saveProperty, saveSettings, deleteProperty, RepoError } from '../../src/db/repo';
import {
  anularEnvioParte, createContrato, crearEnvioParte, deleteContrato, firmarEnPersona, importarFirmaContrato, newParte, pendientesDeFirma,
  prepararParaFirmar, regenerarTexto, saveContrato, volverABorrador,
} from '../../src/db/contratos';
import { exportAll, importAll, parseBackup } from '../../src/db/backup';
import { buildContrato, CONTRACT_KINDS, dayText, defaultDatos, endOfTerm, validateContrato, type ContractKind, type Parte } from '../../src/lib/contratos';
import { contenidoHash, firmaTextHash, verifyContrato } from '../../src/lib/contrato-hash';
import { makeContratoReturnLink, makeContratoSignLink, readContratoReturnLink, readContratoSignLink } from '../../src/lib/contrato-remote';
import { extractLinkData, makeReturnLink, RemoteError } from '../../src/lib/remote';
import type { AgentSnapshot, Contrato } from '../../src/lib/types';

// Datos ficticios
const agente: AgentSnapshot = {
  nombreComercial: 'Inmobiliaria Ejemplo', titular: 'Rafael Prueba', nif: '12345678Z',
  direccion: 'Calle Tarifa 6', localidad: 'Tahivilla', telefono: '600111222', email: 'agente@ejemplo.es',
};
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const BASE = 'https://raseca78-hue.github.io/inmoagente/';

let db: InmoDB;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await db.open();
  await saveSettings(db, { ...EMPTY_SETTINGS, ...agente, textosRevisados: false });
});

const propietario = { nombre: 'Pedro Martín Gil', dni: '87654321X', telefono: '622333444', email: '' };
const inquilina: Omit<Parte, 'id' | 'lado'> = { nombre: 'Lucía Gómez Ruiz', dni: '12345678Z', domicilio: 'C/ Sol 2, Sevilla', telefono: '611222333', email: '' };

async function piso() {
  return saveProperty(db, {
    titulo: 'Casa en Facinas', tipo: 'Casa', direccion: 'Calle Luna 6', localidad: 'Facinas (Cádiz)', precioCents: 18_000_000, descripcion: '',
    propietario,
  });
}

/** Contrato de alquiler de vivienda listo para preparar. */
async function alquiler() {
  const propertyId = await piso();
  const id = await createContrato(db, 'alquiler-vivienda', { propertyId });
  const c = (await db.contratos.get(id))!;
  const partes = [c.partes[0], { ...c.partes[1], ...inquilina }];
  const datos = { ...c.datos, rentaCents: 50_000, fechaInicio: '2026-12-12', formaPago: 'metalico' as const };
  const texto = await regenerarTexto(db, { kind: c.kind, datos, partes });
  await saveContrato(db, id, { datos, partes, ...texto, textoEditado: false });
  return id;
}

describe('plantillas', () => {
  it('fechas del plazo', () => {
    expect(endOfTerm('2026-12-12', 12)).toBe('2027-12-11');
    expect(endOfTerm('2027-01-31', 1)).toBe('2027-02-27');
    expect(dayText('2026-12-12')).toBe('12 de diciembre de 2026');
  });
  it('cada tipo genera un texto completo, sin huecos, con las dos partes y el agente', () => {
    const partes: Parte[] = [newParte(0, propietario), newParte(1, inquilina)];
    const full: Partial<Record<ContractKind, Partial<ReturnType<typeof defaultDatos>>>> = {
      'alquiler-vivienda': { rentaCents: 50_000, fechaInicio: '2026-12-12' },
      'alquiler-temporada': { rentaCents: 90_000, fechaInicio: '2027-01-10', fechaFin: '2027-06-30', causaTemporada: 'contrato de trabajo temporal en Tarifa' },
      'alquiler-local': { rentaCents: 120_000, fechaInicio: '2027-01-01', actividad: 'cafetería' },
      arras: { precioCents: 18_000_000, arrasCents: 1_800_000, fechaLimite: '2027-02-28' },
      reserva: { precioCents: 17_500_000, depositoCents: 300_000, fechaLimite: '2027-01-15' },
    };
    for (const k of CONTRACT_KINDS.filter((x) => x.kind !== 'pdf')) {
      const d = { ...defaultDatos(k.kind, { lugar: 'Tahivilla', direccion: 'Calle Luna 6', localidad: 'Facinas' }), ...full[k.kind] };
      expect(validateContrato(k.kind, d, partes), k.kind).toEqual({});
      const t = buildContrato(k.kind, d, partes, agente);
      const all = t.parrafos.join('\n');
      expect(all, k.kind).not.toContain('…');
      expect(all).toContain('Pedro Martín Gil');
      expect(all).toContain('Lucía Gómez Ruiz');
      expect(all).toContain('Rafael Prueba (Inmobiliaria Ejemplo), con NIF 12345678Z');
      expect(all).toContain(k.etiquetas[0]);
    }
  });
  it('alquiler de vivienda: renta, fianza, IRAV, necesidad y forma de pago', () => {
    const partes: Parte[] = [newParte(0, propietario), newParte(1, inquilina)];
    const d = { ...defaultDatos('alquiler-vivienda', { lugar: 'Facinas', direccion: 'Calle Luna 6', localidad: 'Facinas' }), rentaCents: 50_000, fechaInicio: '2026-12-12', garantiaMeses: 1, iban: 'ES9121000418450200051332' };
    const all = buildContrato('alquiler-vivienda', d, partes).parrafos.join('\n');
    expect(all).toContain('desde el 12 de diciembre de 2026 hasta el 11 de diciembre de 2027');
    expect(all).toContain('500 € al mes');
    expect(all).toContain('IRAV');
    expect(all).toContain('art. 9.3 LAU');
    expect(all).toContain('IBAN ES91 2100 0418 4502 0005 1332');
    expect(all).toContain('garantía adicional, entrega 500 €');
    expect(all).not.toContain('intermediario');
    const sinNecesidad = buildContrato('alquiler-vivienda', { ...d, necesidadArrendador: false, actualizacion: false, mascotas: true }, partes).parrafos.join('\n');
    expect(sinNecesidad).not.toContain('art. 9.3');
    expect(sinNecesidad).toContain('no se actualizará');
    expect(sinNecesidad).toContain('Se permite tener animales');
  });
  it('validación', () => {
    const d = defaultDatos('alquiler-temporada', { lugar: 'X', direccion: 'Y', localidad: 'Z' });
    const e = validateContrato('alquiler-temporada', { ...d, rentaCents: 0, fechaInicio: '2027-02-01', fechaFin: '2027-01-01' }, [newParte(0, { nombre: 'A', dni: '12345678A' })]);
    expect(e.rentaCents).toBeTruthy();
    expect(e.fechaFin).toMatch(/posterior/);
    expect(e.causaTemporada).toMatch(/temporalidad/);
    expect(e.partes1).toMatch(/arrendatario/);
    expect(Object.keys(e).some((k) => k.endsWith('-dni'))).toBe(true);
    const arras = validateContrato('arras', { ...defaultDatos('arras', { lugar: 'X', direccion: 'Y', localidad: 'Z' }), precioCents: 100, arrasCents: 100, fechaLimite: '2027-01-01' }, []);
    expect(arras.arrasCents).toMatch(/menores/);
    expect(validateContrato('alquiler-vivienda', { ...defaultDatos('alquiler-vivienda'), garantiaMeses: 3 }, []).garantiaMeses).toMatch(/2 meses/);
  });
});

describe('contrato en la base de datos', () => {
  it('se crea con los datos del piso y su propietario, y con el cliente', async () => {
    const propertyId = await piso();
    const buyerId = await saveBuyer(db, { nombre: 'Lucía Gómez Ruiz', dni: '12345678z', telefono: '611222333', email: '', zonas: '', notas: '' });
    const id = await createContrato(db, 'arras', { propertyId, buyerId });
    const c = (await db.contratos.get(id))!;
    expect(c.datos.direccion).toBe('Calle Luna 6');
    expect(c.datos.precioCents).toBe(18_000_000);
    expect(c.datos.lugar).toBe('Tahivilla');
    expect(c.partes.map((p) => [p.lado, p.nombre, p.dni])).toEqual([[0, 'Pedro Martín Gil', '87654321X'], [1, 'Lucía Gómez Ruiz', '12345678Z']]);
    expect(c.estado).toBe('borrador');
    expect(c.parrafos.join(' ')).toContain('arras penitenciales');
  });
  it('preparar congela el texto; firmas en persona de las dos partes; queda firmado y verificable', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    let c = (await db.contratos.get(id))!;
    expect(c.estado).toBe('firmando');
    expect(c.final!.borrador).toBe(true);
    expect(c.final!.partes.map((p) => p.rol)).toEqual(['Arrendador', 'Arrendatario']);
    expect(await verifyContrato(c)).toBe(true);
    await expect(saveContrato(db, id, { datos: c.datos, partes: c.partes, titulo: 'X', parrafos: ['Y'], textoEditado: true })).rejects.toThrow(/preparado/);
    await expect(firmarEnPersona(db, id, c.partes[1].id, { firmaPng: PNG, dispositivo: 'x', consentimiento: false })).rejects.toBeInstanceOf(RepoError);
    await firmarEnPersona(db, id, c.partes[1].id, { firmaPng: PNG, dispositivo: 'iPhone', consentimiento: true });
    await expect(firmarEnPersona(db, id, c.partes[1].id, { firmaPng: PNG, dispositivo: 'iPhone', consentimiento: true })).rejects.toThrow(/ya ha firmado/);
    await expect(volverABorrador(db, id)).rejects.toThrow(/Ya ha firmado alguien/);
    c = (await db.contratos.get(id))!;
    expect(c.estado).toBe('firmando');
    expect(pendientesDeFirma(c).map((p) => p.nombre)).toEqual(['Pedro Martín Gil']);
    await firmarEnPersona(db, id, c.partes[0].id, { firmaPng: PNG, dispositivo: 'iPhone', consentimiento: true });
    c = (await db.contratos.get(id))!;
    expect(c.estado).toBe('firmado');
    expect(await verifyContrato(c)).toBe(true);
    // Cualquier cambio rompe la comprobación
    expect(await verifyContrato({ ...c, final: { ...c.final!, parrafos: [...c.final!.parrafos, 'Cláusula añadida'] } })).toBe(false);
    expect(await verifyContrato({ ...c, firmas: [{ ...c.firmas[0], signedAt: '2020-01-01T00:00:00Z' }, c.firmas[1]] })).toBe(false);
    await expect(deleteContrato(db, id)).rejects.toThrow(/no se puede borrar/);
    await expect(deleteProperty(db, c.propertyId!)).rejects.toThrow(/no se puede borrar/);
  });
  it('no se prepara con datos que faltan ni sin datos del agente', async () => {
    const id = await createContrato(db, 'alquiler-vivienda');
    await expect(prepararParaFirmar(db, id)).rejects.toThrow(/Indica/);
    await saveSettings(db, { ...EMPTY_SETTINGS });
    await expect(prepararParaFirmar(db, await alquiler())).rejects.toThrow(/datos de agente/);
  });
  it('volver a borrador antes de firmar invalida los enlaces', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    await crearEnvioParte(db, id, c.partes[1].id, '611222333');
    await volverABorrador(db, id);
    const b = (await db.contratos.get(id))!;
    expect(b.estado).toBe('borrador');
    expect(b.final).toBeUndefined();
    expect(b.envios).toEqual([]);
    await deleteContrato(db, id);
    expect(await db.contratos.get(id)).toBeUndefined();
  });
});

describe('firma a distancia de cada parte', () => {
  async function responde(link: string, quien?: { id: string }) {
    const data = await readContratoSignLink(extractLinkData(link)?.d ?? new URL(link).hash.split('d=')[1]);
    const parte = quien ? data.final.partes.find((p) => p.id === quien.id)! : data.parte;
    const ret = await makeContratoReturnLink({
      envioId: data.envioId, signedAt: new Date().toISOString(), hash: await firmaTextHash(data.final.huella, parte),
      strokes: [[{ x: 1, y: 1 }, { x: 70, y: 30 }]], dispositivo: 'Android',
    }, BASE);
    return (await readContratoReturnLink(ret.split('d=')[1]))!;
  }
  async function enlace(c: Contrato, parteId: string, tel = '') {
    const envio = await crearEnvioParte(db, c.id, parteId, tel);
    const cur = (await db.contratos.get(c.id))!;
    return makeContratoSignLink({ envioId: envio.id, parteId, final: cur.final!, firmados: cur.firmas.map((f) => ({ rol: f.rol, nombre: f.nombre, signedAt: f.signedAt })) }, BASE);
  }

  it('cada parte firma con su enlace; reenviar da el mismo; abrir dos veces no duplica', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    const l1 = await enlace(c, c.partes[1].id, '611222333');
    expect((await crearEnvioParte(db, id, c.partes[1].id, '611222333')).id).toBe((await db.contratos.get(id))!.envios[0].id);
    const data = await readContratoSignLink(l1.split('d=')[1]);
    expect(data.parte.nombre).toBe('Lucía Gómez Ruiz');
    expect(data.final.parrafos.join(' ')).toContain('500 € al mes');
    const r1 = await importarFirmaContrato(db, await responde(l1), PNG);
    expect(r1).toMatchObject({ nombre: 'Lucía Gómez Ruiz', repetido: false, completo: false });
    expect((await importarFirmaContrato(db, await responde(l1), PNG)).repetido).toBe(true);
    const l2 = await enlace((await db.contratos.get(id))!, c.partes[0].id, '622333444');
    expect((await readContratoSignLink(l2.split('d=')[1])).firmados.map((f) => f.nombre)).toEqual(['Lucía Gómez Ruiz']);
    const r2 = await importarFirmaContrato(db, await responde(l2), PNG);
    expect(r2.completo).toBe(true);
    const done = (await db.contratos.get(id))!;
    expect(done.firmas.map((f) => [f.nombre, f.remota, f.enviadoA])).toEqual([['Lucía Gómez Ruiz', true, '611222333'], ['Pedro Martín Gil', true, '622333444']]);
    expect(done.envios).toEqual([]);
    expect(await verifyContrato(done)).toBe(true);
  });
  it('rechaza la firma de otra persona, un enlace alterado o anulado', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    const link = await enlace(c, c.partes[1].id);
    // Firma con los datos de la otra parte
    await expect(importarFirmaContrato(db, await responde(link, c.partes[0]), PNG)).rejects.toThrow(/no coincide/);
    // Contrato alterado dentro del enlace
    const alterado = await makeContratoSignLink({ envioId: 'x', parteId: c.partes[1].id, final: { ...c.final!, parrafos: ['Otro texto'] }, firmados: [] }, BASE);
    await expect(readContratoSignLink(alterado.split('d=')[1])).rejects.toThrow(/huella/);
    // Anulado
    await anularEnvioParte(db, id, (await db.contratos.get(id))!.envios[0].id);
    await expect(importarFirmaContrato(db, await responde(link), PNG)).rejects.toThrow('NO_REQUEST');
  });
  it('un enlace de vuelta de nota de encargo no se confunde con uno de contrato', async () => {
    const enc = await makeReturnLink({ id: 'abc', signedAt: new Date().toISOString(), hash: '0'.repeat(64), strokes: [[{ x: 1, y: 1 }, { x: 5, y: 5 }]], dispositivo: '' }, BASE);
    expect(await readContratoReturnLink(enc.split('d=')[1])).toBeNull();
    await expect(readContratoSignLink('basura')).rejects.toBeInstanceOf(RemoteError);
  });
  it('el enlace de un contrato largo tiene un tamaño razonable', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    const link = await enlace(c, c.partes[1].id);
    expect(link.length).toBeLessThan(8000);
  });
});

describe('copia de seguridad', () => {
  it('incluye los contratos con sus firmas', async () => {
    const id = await alquiler();
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    await firmarEnPersona(db, id, c.partes[0].id, { firmaPng: PNG, dispositivo: 'x', consentimiento: true });
    const backup = parseBackup(JSON.stringify(await exportAll(db)));
    const db2 = new InmoDB(`test-${crypto.randomUUID()}`);
    await importAll(db2, backup);
    const back = (await db2.contratos.get(id))!;
    expect(await verifyContrato(back)).toBe(true);
    expect(back.final!.huella).toBe(await contenidoHash((({ huella: _h, ...r }) => r)(c.final!)));
  });
});
