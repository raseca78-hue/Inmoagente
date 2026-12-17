import { beforeEach, describe, expect, it } from 'vitest';
import { createContrato, crearEnvioParte, firmarEnPersona, importarFirmaContrato, marcarEnvioEnviado, prepararParaFirmar, regenerarTexto, saveContrato } from '../../src/db/contratos';
import { InmoDB } from '../../src/db/db';
import { anotarRechazo, guardarFirma } from '../../src/db/recibir';
import { createRemoteRequest, getSettings, importRemoteSignature, marcarSolicitudEnviada, renovarSolicitud, saveProperty, saveSettings } from '../../src/db/repo';
import { calcularAvisos } from '../../src/lib/avisos';
import { caducidad, diaDeRecordar, diasFirma, estadoEnvio, firmadaTarde, makeRechazoLink, readRechazoLink } from '../../src/lib/envios';
import { firmaTextHash } from '../../src/lib/contrato-hash';
import { makeContratoSignLink, readContratoSignLink } from '../../src/lib/contrato-remote';
import { buildEncargo } from '../../src/lib/documents';
import { makeReturnLink, makeSignLink, readSignLink, textHash } from '../../src/lib/remote';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const T = Date.parse('2026-12-17T10:00:00Z');
const iso = (dias: number) => new Date(T + dias * 86_400_000).toISOString();
const dDe = (link: string) => link.split('d=')[1];

describe('estado de un enlace enviado', () => {
  it('esperando → recordar a los 3 días → caducado; el rechazo manda', () => {
    const s = { caducaAt: caducidad(15, T) };
    expect(estadoEnvio(s, iso(0), T)).toBe('esperando');
    expect(estadoEnvio(s, iso(0), Date.parse(iso(2)))).toBe('esperando');
    expect(estadoEnvio(s, iso(0), Date.parse(iso(3)))).toBe('recordar');
    expect(estadoEnvio({ ...s, recordadoAt: iso(3) }, iso(0), Date.parse(iso(4)))).toBe('esperando');
    expect(estadoEnvio(s, iso(0), Date.parse(iso(15)))).toBe('caducado');
    expect(estadoEnvio({ ...s, rechazo: { at: iso(1), motivo: 'x' } }, iso(0), Date.parse(iso(20)))).toBe('rechazado');
  });
  it('los enlaces antiguos no caducan', () => {
    expect(estadoEnvio({}, iso(0), Date.parse(iso(300)))).toBe('recordar');
    expect(firmadaTarde(undefined, iso(300))).toBe(false);
  });
  it('cuándo toca recordar', () => {
    expect(diaDeRecordar({ caducaAt: iso(15) }, iso(0))).toBe('2026-12-20');
    expect(diaDeRecordar({ caducaAt: iso(15), recordadoAt: iso(3) }, iso(0))).toBe('2026-12-23');
    expect(diaDeRecordar({ caducaAt: iso(3) }, iso(0))).toBeNull();
    expect(diaDeRecordar({ rechazo: { at: iso(1), motivo: 'x' } }, iso(0))).toBeNull();
  });
  it('un ajuste raro vuelve a 15 días', () => {
    expect([7, 60, 0, 999, undefined].map(diasFirma)).toEqual([7, 60, 15, 15, 15]);
  });
});

describe('enlace de «no estoy de acuerdo»', () => {
  it('ida y vuelta, recortando el motivo', async () => {
    const r = { id: 'abc', at: iso(0), motivo: ` El precio era otro: 95.000 €\n${'a'.repeat(600)}` };
    const leido = (await readRechazoLink(dDe(await makeRechazoLink(r, 'https://x/'))))!;
    expect(leido).toMatchObject({ id: 'abc', at: iso(0) });
    expect(leido.motivo).toMatch(/^El precio era otro/);
    expect(leido.motivo.length).toBe(500);
  });
  it('una firma no es un rechazo, y uno sin motivo no vale', async () => {
    const firma = await makeReturnLink({ id: 'a', signedAt: iso(0), hash: 'f'.repeat(64), strokes: [[{ x: 1, y: 1 }]], dispositivo: '' }, 'https://x/');
    expect(await readRechazoLink(dDe(firma))).toBeNull();
    await expect(readRechazoLink(dDe(await makeRechazoLink({ id: 'a', at: iso(0), motivo: ' ' }, 'https://x/')))).rejects.toThrow(/no es válido/);
    await expect(readRechazoLink('basura')).rejects.toThrow(/dañado/);
  });
});

let db: InmoDB;
let propertyId: string;
beforeEach(async () => {
  db = new InmoDB(`test-${crypto.randomUUID()}`);
  await saveSettings(db, { ...(await getSettings(db)), nombreComercial: 'RSC', titular: 'Rafa Prueba', telefono: '600000000' });
  propertyId = await saveProperty(db, { titulo: 'Casa', tipo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', descripcion: '', propietario: { nombre: 'Ana Ruiz', dni: '', telefono: '', email: '' } });
});

const agente = { nombreComercial: 'RSC', titular: 'Rafa Prueba', nif: '', direccion: '', localidad: 'Tahivilla', telefono: '600000000', email: '' };
const condiciones = { precioSalidaCents: 10_000_000, honorarios: { tipo: 'porcentaje' as const, porcentaje: 3 }, exclusiva: true, meses: 6 };
const nota = () => createRemoteRequest(db, { kind: 'encargo', propertyId, agente, inmueble: { titulo: 'Casa', direccion: 'Luna 6', localidad: 'Facinas', propietario: { nombre: 'Ana Ruiz', dni: '' } }, condiciones, borrador: false, telefono: '' });

describe('nota de encargo', () => {
  it('el enlace lleva su caducidad, según Ajustes', async () => {
    const a = await nota();
    expect(Math.round((Date.parse(a.caducaAt!) - Date.now()) / 86_400_000)).toBe(15);
    expect((await readSignLink(dDe(await makeSignLink(a, 'https://x/')))).caducaAt).toBe(a.caducaAt);
    await saveSettings(db, { ...(await getSettings(db)), diasFirma: 30 });
    await renovarSolicitud(db, a.id);
    expect(Math.round((Date.parse((await db.solicitudes.get(a.id))!.caducaAt!) - Date.now()) / 86_400_000)).toBe(30);
  });
  it('rechazo: se guarda el motivo; al volver a enviarla se olvida; puede firmar después', async () => {
    const a = await nota();
    const r = await guardarFirma(db, dDe(await makeRechazoLink({ id: a.id, at: new Date().toISOString(), motivo: 'Honorarios altos' }, 'https://x/')), () => PNG);
    expect(r).toEqual({ ruta: '/', nombre: 'Ana Ruiz', motivo: 'Honorarios altos' });
    expect((await db.solicitudes.get(a.id))!.rechazo?.motivo).toBe('Honorarios altos');
    expect(await db.documents.count()).toBe(0);
    await marcarSolicitudEnviada(db, a.id);
    const b = (await db.solicitudes.get(a.id))!;
    expect(b.rechazo).toBeUndefined();
    expect(b.recordadoAt).toBeTruthy();
    const signedAt = new Date().toISOString();
    await importRemoteSignature(db, { id: a.id, signedAt, hash: await textHash(buildEncargo(agente, a.inmueble, condiciones, signedAt)), dispositivo: '' }, PNG);
    expect(await db.documents.count()).toBe(1);
    await expect(anotarRechazo(db, { id: a.id, at: signedAt, motivo: 'tarde' })).rejects.toThrow('NO_REQUEST');
  });
  it('una firma hecha con el enlace caducado no se guarda', async () => {
    const a = await nota();
    const signedAt = new Date(Date.parse(a.caducaAt!) + 3_600_000).toISOString();
    const hash = await textHash(buildEncargo(agente, a.inmueble, condiciones, signedAt));
    await expect(importRemoteSignature(db, { id: a.id, signedAt, hash, dispositivo: '' }, PNG)).rejects.toThrow(/caducado/);
    expect(await db.solicitudes.count()).toBe(1);
  });
  it('el iPhone avisa a los tres días, a las 10:00 de Madrid, y no si la han rechazado', async () => {
    const a = await nota();
    await db.solicitudes.update(a.id, { createdAt: iso(0), caducaAt: iso(15) });
    const av = await calcularAvisos(db, T);
    expect(av).toEqual([expect.objectContaining({ title: 'Ana Ruiz no ha firmado todavía', at: new Date('2026-12-20T09:00:00Z'), ruta: '/' })]);
    await anotarRechazo(db, { id: a.id, at: iso(1), motivo: 'x' });
    expect(await calcularAvisos(db, T)).toEqual([]);
  });
});

describe('contrato', () => {
  it('caducidad en el enlace, rechazo de una parte y firma posterior con el mismo enlace', async () => {
    const id = await createContrato(db, 'alquiler-vivienda', { propertyId });
    const b = (await db.contratos.get(id))!;
    const partes = [{ ...b.partes[0], dni: '87654321X' }, { ...b.partes[1], nombre: 'Lucía Gómez Ruiz', dni: '12345678Z' }];
    const datos = { ...b.datos, rentaCents: 50_000, fechaInicio: '2026-12-20' };
    await saveContrato(db, id, { datos, partes, ...(await regenerarTexto(db, { kind: b.kind, datos, partes })), textoEditado: false });
    await prepararParaFirmar(db, id);
    const c = (await db.contratos.get(id))!;
    const [pa, pb] = c.final!.partes;
    const env = await crearEnvioParte(db, id, pb.id, '600111222');
    const link = await readContratoSignLink(dDe(await makeContratoSignLink({ envioId: env.id, parteId: pb.id, final: c.final!, firmados: [], buzon: env.buzon, caducaAt: env.caducaAt }, 'https://x/')));
    expect(link.caducaAt).toBe(env.caducaAt);

    expect(await anotarRechazo(db, { id: env.id, at: iso(0), motivo: 'Falta la plaza de garaje' })).toEqual({ ruta: `/contratos/${id}`, nombre: pb.nombre, motivo: 'Falta la plaza de garaje' });
    let e = (await db.contratos.get(id))!.envios[0];
    expect(estadoEnvio(e, e.at)).toBe('rechazado');
    // Volver a preparar el enlace no borra el motivo; enviarlo sí.
    await crearEnvioParte(db, id, pb.id, '600111222');
    expect((await db.contratos.get(id))!.envios[0].rechazo).toBeTruthy();
    await marcarEnvioEnviado(db, id, env.id);
    e = (await db.contratos.get(id))!.envios[0];
    expect(e.rechazo).toBeUndefined();
    expect(e.id).toBe(env.id);

    const ret = { envioId: env.id, signedAt: new Date().toISOString(), hash: await firmaTextHash(c.final!.huella, pb), strokes: [], dispositivo: '' };
    await expect(importarFirmaContrato(db, { ...ret, signedAt: new Date(Date.parse(e.caducaAt!) + 3_600_000).toISOString() }, PNG)).rejects.toThrow(/caducado/);
    await importarFirmaContrato(db, ret, PNG);
    await firmarEnPersona(db, id, pa.id, { firmaPng: PNG, dispositivo: '', consentimiento: true });
    expect((await db.contratos.get(id))!.estado).toBe('firmado');
  });
});
