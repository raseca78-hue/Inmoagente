import { todayMadrid } from '../lib/dates';
import { limpiarTelefono, type ParsedLead } from '../lib/idealista';
import type { Actividad, Buyer, Property } from '../lib/types';
import { addActividad } from './actividades';
import type { InmoDB } from './db';
import { saveBuyer } from './repo';

const digitos = (s: string) => limpiarTelefono(s).replace(/\D/g, '');
const codigoDe = (s?: string) => /\d{6,}/.exec(s ?? '')?.[0] ?? '';
const portalDe = (l: Pick<ParsedLead, 'anuncio'>) => (/fotocasa/i.test(l.anuncio) ? 'Fotocasa' : /habitaclia/i.test(l.anuncio) ? 'Habitaclia' : 'Idealista');

/** El piso por el que pregunta: por el código del anuncio, por la referencia o, si solo hay uno, por el precio. */
export function pisoDeConsulta(l: ParsedLead, pisos: Property[]): Property | undefined {
  const cod = l.codigo || codigoDe(l.anuncio);
  const porCodigo = cod ? pisos.filter((p) => codigoDe(p.anuncio) === cod) : [];
  if (porCodigo.length) return porCodigo[0];
  const porRef = l.ref ? pisos.filter((p) => p.refAgencia?.trim().toLowerCase() === l.ref.toLowerCase()) : [];
  if (porRef.length === 1) return porRef[0];
  const porPrecio = l.precioCents ? pisos.filter((p) => p.precioCents === l.precioCents && (p.operacion ?? 'venta') === l.operacion) : [];
  return porPrecio.length === 1 ? porPrecio[0] : undefined;
}

/** El cliente que ya tenemos con ese teléfono o ese email. */
export function clienteDeConsulta(l: Pick<ParsedLead, 'telefono' | 'email'>, clientes: Buyer[]): Buyer | undefined {
  const tel = digitos(l.telefono);
  const mail = l.email.trim().toLowerCase();
  return clientes.find((b) => (tel && digitos(b.telefono) === tel) || (mail && b.email.trim().toLowerCase() === mail));
}

export const textoConsulta = (l: Pick<ParsedLead, 'anuncio' | 'notas'>) => `Consulta de ${portalDe(l)}${l.notas ? `:\n${l.notas}` : '.'}`.slice(0, 1900);

/** Respuesta de WhatsApp para una consulta de un portal, lista para completar. Vacía si no es una consulta. */
export function respuestaConsulta(a: Pick<Actividad, 'texto'>, nombre: string, agente: string, piso?: string): string {
  if (!/^Consulta de (?:Idealista|Fotocasa|Habitaclia)\b/.test(a.texto)) return '';
  const pila = nombre.trim().split(/\s+/)[0] ?? '';
  return `Hola${pila ? ` ${pila}` : ''}, soy ${agente || 'el agente inmobiliario'}. Gracias por tu interés${piso ? ` en «${piso}»` : ''}. `;
}

/** Guarda la consulta: crea el cliente o usa el que ya hay, la apunta en su seguimiento y deja el aviso para hoy. */
export async function guardarConsulta(db: InmoDB, l: ParsedLead, propertyId?: string): Promise<{ id: string; nuevo: boolean; repetida: boolean }> {
  return db.transaction('rw', db.buyers, db.properties, db.actividades, async () => {
    const piso = propertyId ? await db.properties.get(propertyId) : undefined;
    const ya = clienteDeConsulta(l, await db.buyers.toArray());
    const anuncio = piso?.anuncio || l.anuncio || (l.ref ? `Ref. ${l.ref}` : undefined);
    const texto = textoConsulta(l);
    let id: string;
    if (ya) {
      id = ya.id;
      const igual = await db.actividades.where('buyerId').equals(id).filter((a) => a.texto === texto && a.propertyId === piso?.id).count();
      if (igual) return { id, nuevo: false, repetida: true };
      const falta = { ...(!ya.telefono && l.telefono ? { telefono: l.telefono } : {}), ...(!ya.email && l.email ? { email: l.email } : {}), ...(!ya.anuncio && anuncio ? { anuncio } : {}) };
      if (Object.keys(falta).length) await db.buyers.update(id, { ...falta, updatedAt: new Date().toISOString() });
    } else {
      id = await saveBuyer(db, {
        nombre: l.nombre.trim(), dni: '', telefono: l.telefono, email: l.email, zonas: '', notas: '',
        operacion: piso?.operacion ?? l.operacion, ...(anuncio ? { anuncio } : {}),
      });
    }
    await addActividad(db, { tipo: 'nota', texto, buyerId: id, ...(piso ? { propertyId: piso.id } : {}), recordarEl: todayMadrid(), siguiente: 'Responder a su consulta' });
    return { id, nuevo: !ya, repetida: false };
  });
}
