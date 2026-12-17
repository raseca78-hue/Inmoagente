/** Avisos en el iPhone: citas (una hora antes), recordatorios, encargos que vencen (a las 9:00) y firmas que no llegan (a las 10:00). */
import { encargosFirmados } from '../db/subidos';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { InmoDB } from '../db/db';
import { horaDe, tituloCita } from './agenda';
import { expiringEncargos } from './audit';
import { addDays, localInputToIso, todayMadrid } from './dates';
import { diaDeRecordar } from './envios';
import { esNativa } from './nativo';

const MAX = 60; // iOS admite 64 avisos pendientes por app.
const HORA_MS = 3_600_000;

export interface Aviso {
  key: string;
  title: string;
  body: string;
  at: Date;
  ruta: string;
}

/** Los próximos avisos, del más cercano al más lejano. */
export async function calcularAvisos(db: InmoDB, now = Date.now()): Promise<Aviso[]> {
  const hoy = todayMadrid(new Date(now));
  const citas = (await db.citas.where('inicio').above(new Date(now).toISOString()).toArray()).filter((c) => !c.hecha);
  const recordatorios = await db.actividades.where('[hecho+recordarEl]').between([0, hoy], [0, '9999-12-31'], true, true).toArray();
  const encargos = expiringEncargos(await encargosFirmados(db), new Date(now).toISOString(), 60);
  const piso = async (id?: string) => (id ? db.properties.get(id) : undefined);
  const out: Aviso[] = [];
  for (const c of citas) {
    out.push({
      key: `c-${c.id}`, title: `A las ${horaDe(c.inicio)}: ${tituloCita(c, await piso(c.propertyId), c.buyerId ? await db.buyers.get(c.buyerId) : undefined)}`,
      body: c.lugar || 'Dentro de una hora.', at: new Date(Date.parse(c.inicio) - HORA_MS), ruta: `/agenda/${c.id}`,
    });
  }
  for (const a of recordatorios) {
    const b = a.buyerId ? await db.buyers.get(a.buyerId) : undefined;
    const p = await piso(a.propertyId);
    out.push({
      key: `r-${a.id}`, title: `Hoy: ${b?.nombre ?? p?.propietario.nombre ?? p?.titulo ?? 'recordatorio'}`, body: a.siguiente || a.texto || 'Volver a contactar.',
      at: new Date(localInputToIso(`${a.recordarEl}T09:00`)!), ruta: b ? `/compradores/${b.id}` : p ? `/pisos/${p.id}` : '/',
    });
  }
  for (const { doc } of encargos) {
    const p = await piso(doc.propertyId);
    const dia = addDays(todayMadrid(new Date(doc.venceAt!)), -7);
    out.push({
      key: `v-${doc.id}`, title: 'Un encargo vence en una semana', body: `${p?.titulo ?? 'Piso'} · ${doc.firmante.nombre}. Renuévalo a tiempo.`,
      at: new Date(localInputToIso(`${dia}T09:00`)!), ruta: `/pisos/${doc.propertyId}`,
    });
  }
  const firmas = [
    ...(await db.solicitudes.toArray()).map((s) => ({ id: s.id, s, at: s.createdAt, nombre: s.inmueble.propietario.nombre, que: `la nota de encargo de «${s.inmueble.titulo.trim()}»`, ruta: '/' })),
    ...(await db.contratos.where('estado').equals('firmando').toArray()).flatMap((c) => c.envios.map((e) => ({ id: e.id, s: e, at: e.at, nombre: c.final?.partes.find((p) => p.id === e.parteId)?.nombre ?? 'Alguien', que: `«${c.final?.titulo ?? c.titulo}»`, ruta: `/contratos/${c.id}` }))),
  ];
  for (const f of firmas) {
    const dia = diaDeRecordar(f.s, f.at);
    if (dia) out.push({ key: `f-${f.id}`, title: `${f.nombre} no ha firmado todavía`, body: `Recuérdale ${f.que}.`, at: new Date(localInputToIso(`${dia}T10:00`)!), ruta: f.ruta });
  }
  return out.filter((x) => x.at.getTime() > now).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX);
}

/** iOS pide un número por aviso. */
function idAviso(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000 || 1;
}

let enCurso: Promise<void> = Promise.resolve();

/** Vuelve a programar los avisos. Solo pide permiso si `pedir` (al guardar una cita), nunca nada más abrir la app. */
export function programarAvisos(db: InmoDB, pedir = false): Promise<void> {
  if (!esNativa()) return Promise.resolve();
  enCurso = enCurso.then(() => programar(db, pedir)).catch(() => undefined);
  return enCurso;
}

async function programar(db: InmoDB, pedir: boolean): Promise<void> {
  let { display } = await LocalNotifications.checkPermissions();
  if (display !== 'granted' && display !== 'denied' && pedir) ({ display } = await LocalNotifications.requestPermissions());
  if (display !== 'granted') return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
  const avisos = await calcularAvisos(db);
  if (avisos.length) await LocalNotifications.schedule({ notifications: avisos.map((a) => ({ id: idAviso(a.key), title: a.title, body: a.body, schedule: { at: a.at }, extra: { ruta: a.ruta } })) });
}
