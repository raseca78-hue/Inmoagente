import type { InmoDB } from './db';
import { agentReady, agentSnapshot, getSettings, RepoError } from './repo';
import { buildContrato, defaultDatos, kindInfo, rolDe, validateContrato, type ContractKind, type DatosContrato, type Parte } from '../lib/contratos';
import { contenidoHash, firmaParteHash, firmaTextHash, verifyContrato, type FirmaParteInput } from '../lib/contrato-hash';
import type { ContratoReturnData } from '../lib/contrato-remote';
import type { Contrato, EnvioParte, FirmaParte, ParteFinal } from '../lib/types';

const now = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

export function newParte(lado: 0 | 1, data: Partial<Omit<Parte, 'id' | 'lado'>> = {}): Parte {
  return { id: uuid(), lado, nombre: '', dni: '', domicilio: '', telefono: '', email: '', ...data };
}

/**
 * Crea un contrato en borrador. Si se indica un piso, toma su dirección y su propietario
 * (como arrendador o vendedor) y, si se indica, el cliente como la otra parte.
 */
export async function createContrato(db: InmoDB, kind: ContractKind, opts: { propertyId?: string; buyerId?: string } = {}): Promise<string> {
  const settings = await getSettings(db);
  const property = opts.propertyId ? await db.properties.get(opts.propertyId) : undefined;
  if (opts.propertyId && !property) throw new RepoError('El piso ya no existe.');
  const buyer = opts.buyerId ? await db.buyers.get(opts.buyerId) : undefined;
  const datos = defaultDatos(kind, {
    lugar: settings.localidad.trim() || property?.localidad.trim() || '',
    direccion: property?.direccion.trim() ?? '',
    localidad: property?.localidad.trim() ?? '',
    descripcion: '',
    ...(property?.precioCents && (kind === 'arras' || kind === 'reserva') ? { precioCents: property.precioCents } : {}),
  });
  const partes: Parte[] = [];
  const o = property?.propietario;
  partes.push(newParte(0, o?.nombre.trim() ? { nombre: o.nombre.trim(), dni: o.dni.trim().toUpperCase(), telefono: o.telefono.trim(), email: o.email.trim() } : {}));
  partes.push(newParte(1, buyer ? { nombre: buyer.nombre.trim(), dni: buyer.dni.trim().toUpperCase(), telefono: buyer.telefono.trim(), email: buyer.email.trim() } : {}));
  const texto = buildContrato(kind, datos, partes, agentReady(settings) ? agentSnapshot(settings) : undefined);
  const t = now();
  const c: Contrato = {
    id: uuid(), kind, ...(property ? { propertyId: property.id } : {}), datos, partes, titulo: texto.titulo, parrafos: texto.parrafos,
    textoEditado: false, estado: 'borrador', firmas: [], envios: [], notaPrivada: '', createdAt: t, updatedAt: t,
  };
  await db.contratos.add(c);
  return c.id;
}

async function getOrFail(db: InmoDB, id: string): Promise<Contrato> {
  const c = await db.contratos.get(id);
  if (!c) throw new RepoError('El contrato ya no existe.');
  return c;
}

export interface ContratoEdit {
  datos: DatosContrato;
  partes: Parte[];
  titulo: string;
  parrafos: string[];
  textoEditado: boolean;
}

/** Guarda los cambios de un borrador (sin validar: se valida al prepararlo para firmar). */
export async function saveContrato(db: InmoDB, id: string, e: ContratoEdit): Promise<void> {
  await db.transaction('rw', db.contratos, async () => {
    const c = await getOrFail(db, id);
    if (c.estado !== 'borrador') throw new RepoError('El contrato ya está preparado para firmar. Vuelve a borrador para cambiarlo.');
    if (e.partes.length > 8) throw new RepoError('Máximo 8 personas por contrato.');
    if (e.parrafos.length > 200 || e.parrafos.some((p) => p.length > 10_000)) throw new RepoError('El texto es demasiado largo.');
    await db.contratos.put({ ...c, datos: e.datos, partes: e.partes, titulo: e.titulo, parrafos: e.parrafos, textoEditado: e.textoEditado, updatedAt: now() });
  });
}

/** Texto generado de nuevo con los datos actuales (no guarda). */
export async function regenerarTexto(db: InmoDB, c: Pick<Contrato, 'kind' | 'datos' | 'partes'>): Promise<{ titulo: string; parrafos: string[] }> {
  const s = await getSettings(db);
  return buildContrato(c.kind, c.datos, c.partes, agentReady(s) ? agentSnapshot(s) : undefined);
}

/**
 * Congela el texto y las partes para firmar. A partir de aquí no se puede cambiar nada
 * (salvo volver a borrador mientras nadie haya firmado).
 */
export async function prepararParaFirmar(db: InmoDB, id: string): Promise<void> {
  const settings = await getSettings(db);
  if (!agentReady(settings)) throw new RepoError('Antes de preparar contratos, completa tus datos de agente en Ajustes.');
  const c = await getOrFail(db, id);
  if (c.estado !== 'borrador') throw new RepoError('El contrato ya está preparado para firmar.');
  const errs = validateContrato(c.kind, c.datos, c.partes);
  if (Object.keys(errs).length > 0) throw new RepoError(Object.values(errs)[0]);
  const parrafos = c.parrafos.map((p) => p.trim()).filter(Boolean);
  if (!c.titulo.trim() || parrafos.length === 0) throw new RepoError('El contrato no tiene texto.');
  const partes: ParteFinal[] = c.partes.map((p) => ({ id: p.id, rol: rolDe(c.kind, p, c.partes), nombre: p.nombre.trim().replace(/\s+/g, ' '), dni: p.dni.trim().toUpperCase().replace(/[\s.-]/g, '') }));
  const base = { titulo: c.titulo.trim(), parrafos, partes, agente: agentSnapshot(settings), borrador: !settings.textosRevisados, preparadoAt: now() };
  const final = { ...base, huella: await contenidoHash(base) };
  await db.transaction('rw', db.contratos, async () => {
    const cur = await getOrFail(db, id);
    if (cur.updatedAt !== c.updatedAt || cur.estado !== 'borrador') throw new RepoError('El contrato ha cambiado mientras se preparaba. Vuelve a intentarlo.');
    await db.contratos.put({ ...cur, estado: 'firmando', final, firmas: [], envios: [], updatedAt: now() });
  });
}

/** Vuelve a borrador para cambiar algo. Solo si nadie ha firmado; los enlaces enviados dejan de valer. */
export async function volverABorrador(db: InmoDB, id: string): Promise<void> {
  await db.transaction('rw', db.contratos, async () => {
    const c = await getOrFail(db, id);
    if (c.firmas.length > 0) throw new RepoError('Ya ha firmado alguien: el contrato no se puede cambiar. Si hace falta otro, crea uno nuevo.');
    const { final: _f, ...rest } = c;
    await db.contratos.put({ ...rest, estado: 'borrador', envios: [], updatedAt: now() });
  });
}

export async function deleteContrato(db: InmoDB, id: string): Promise<void> {
  await db.transaction('rw', db.contratos, async () => {
    const c = await db.contratos.get(id);
    if (!c) return;
    if (c.firmas.length > 0) throw new RepoError('Un contrato con firmas no se puede borrar: hay que conservarlo como prueba.');
    await db.contratos.delete(id);
  });
}

export async function updateContratoNota(db: InmoDB, id: string, nota: string): Promise<void> {
  const n = await db.contratos.update(id, { notaPrivada: nota.slice(0, 5000) });
  if (n === 0) throw new RepoError('El contrato ya no existe.');
}

/** Añade una firma comprobando que el contrato no ha cambiado y que esa parte no ha firmado ya. */
async function addFirma(db: InmoDB, id: string, f: FirmaParteInput): Promise<void> {
  const firma: FirmaParte = { ...f, huella: await firmaParteHash(f) };
  await db.transaction('rw', db.contratos, async () => {
    const c = await getOrFail(db, id);
    if (!c.final || c.final.huella !== f.huellaContrato) throw new RepoError('El contrato ha cambiado. No se ha guardado la firma.');
    if (c.firmas.some((x) => x.parteId === f.parteId)) throw new RepoError(`${f.nombre} ya ha firmado este contrato.`);
    const firmas = [...c.firmas, firma];
    const envios = c.envios.filter((e) => e.parteId !== f.parteId);
    const estado = c.final.partes.every((p) => firmas.some((x) => x.parteId === p.id)) ? 'firmado' : 'firmando';
    await db.contratos.put({ ...c, firmas, envios, estado, updatedAt: now() });
  });
}

function parteOf(c: Contrato, parteId: string): ParteFinal {
  const p = c.final?.partes.find((x) => x.id === parteId);
  if (!c.final || !p) throw new RepoError('Esa persona no firma este contrato.');
  return p;
}

/** Firma en persona, en el móvil del agente. */
export async function firmarEnPersona(db: InmoDB, id: string, parteId: string, data: { firmaPng: string; dispositivo: string; consentimiento: boolean }): Promise<void> {
  if (!data.consentimiento) throw new RepoError('Hay que aceptar el contrato y el tratamiento de datos para firmar.');
  if (!data.firmaPng.startsWith('data:image/png;base64,')) throw new RepoError('Falta la firma.');
  const c = await getOrFail(db, id);
  if (c.estado !== 'firmando') throw new RepoError(c.estado === 'firmado' ? 'El contrato ya está firmado por todos.' : 'Prepara el contrato para firmar antes.');
  if (!(await verifyContrato(c))) throw new RepoError('El contrato no coincide con su huella. No se puede firmar.');
  const p = parteOf(c, parteId);
  await addFirma(db, id, {
    parteId, rol: p.rol, nombre: p.nombre, dni: p.dni, signedAt: now(), firmaPng: data.firmaPng, dispositivo: data.dispositivo.slice(0, 200),
    consentimiento: true, remota: false, huellaContrato: c.final!.huella,
  });
}

/** Prepara (o reutiliza) el enlace para que una parte firme a distancia. */
export async function crearEnvioParte(db: InmoDB, id: string, parteId: string, telefono: string): Promise<EnvioParte> {
  return db.transaction('rw', db.contratos, async () => {
    const c = await getOrFail(db, id);
    if (c.estado !== 'firmando') throw new RepoError(c.estado === 'firmado' ? 'El contrato ya está firmado por todos.' : 'Prepara el contrato para firmar antes.');
    const p = parteOf(c, parteId);
    if (c.firmas.some((f) => f.parteId === parteId)) throw new RepoError(`${p.nombre} ya ha firmado.`);
    const existing = c.envios.find((e) => e.parteId === parteId);
    if (existing) {
      const e = { ...existing, telefono: telefono.trim() };
      await db.contratos.put({ ...c, envios: c.envios.map((x) => (x.id === e.id ? e : x)) });
      return e;
    }
    const envio: EnvioParte = { id: uuid(), parteId, at: now(), telefono: telefono.trim() };
    await db.contratos.put({ ...c, envios: [...c.envios, envio], updatedAt: now() });
    return envio;
  });
}

export async function anularEnvioParte(db: InmoDB, id: string, envioId: string): Promise<void> {
  await db.transaction('rw', db.contratos, async () => {
    const c = await getOrFail(db, id);
    await db.contratos.put({ ...c, envios: c.envios.filter((e) => e.id !== envioId), updatedAt: now() });
  });
}

export type ImportContratoResult = { contratoId: string; nombre: string; repetido: boolean; completo: boolean };

/**
 * Guarda la firma que vuelve por WhatsApp. Comprueba que lo firmado es exactamente el contrato enviado a esa persona.
 * Abrir el mismo enlace dos veces no duplica nada.
 */
export async function importarFirmaContrato(db: InmoDB, ret: ContratoReturnData, firmaPng: string | null): Promise<ImportContratoResult> {
  const all = await db.contratos.toArray();
  const done = all.find((c) => c.firmas.some((f) => f.envioId === ret.envioId));
  if (done) {
    const f = done.firmas.find((x) => x.envioId === ret.envioId)!;
    return { contratoId: done.id, nombre: f.nombre, repetido: true, completo: done.estado === 'firmado' };
  }
  const c = all.find((x) => x.envios.some((e) => e.id === ret.envioId));
  if (!c || !c.final) throw new RepoError('NO_REQUEST');
  const envio = c.envios.find((e) => e.id === ret.envioId)!;
  const p = parteOf(c, envio.parteId);
  if ((await firmaTextHash(c.final.huella, p)) !== ret.hash)
    throw new RepoError('Lo firmado no coincide con el contrato que enviaste. No se ha guardado. Envía un enlace nuevo.');
  if (Date.parse(ret.signedAt) < Date.parse(envio.at) - 5 * 60_000) throw new RepoError('La fecha de la firma es anterior al envío. No se ha guardado.');
  if (!firmaPng?.startsWith('data:image/png;base64,')) throw new RepoError('La firma recibida está vacía.');
  if (!(await verifyContrato(c))) throw new RepoError('El contrato guardado no coincide con su huella. No se ha guardado la firma.');
  await addFirma(db, c.id, {
    parteId: p.id, rol: p.rol, nombre: p.nombre, dni: p.dni, signedAt: ret.signedAt, firmaPng, dispositivo: ret.dispositivo.slice(0, 200),
    consentimiento: true, remota: true, envioId: envio.id, enviadoAt: envio.at, ...(envio.telefono ? { enviadoA: envio.telefono } : {}),
    huellaContrato: c.final.huella,
  });
  const after = await getOrFail(db, c.id);
  return { contratoId: c.id, nombre: p.nombre, repetido: false, completo: after.estado === 'firmado' };
}

/** Nombre del tipo para listas: «Alquiler de vivienda · Calle Luna 6». */
export function contratoLabel(c: Pick<Contrato, 'kind' | 'datos'>): string {
  const d = [c.datos.direccion.trim(), c.datos.localidad.trim()].filter(Boolean).join(', ');
  return `${kindInfo(c.kind).nombre}${d ? ` · ${d}` : ''}`;
}

export function pendientesDeFirma(c: Contrato): ParteFinal[] {
  return (c.final?.partes ?? []).filter((p) => !c.firmas.some((f) => f.parteId === p.id));
}
