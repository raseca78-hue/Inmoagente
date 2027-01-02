/** Web del agente: qué se publica de cada piso y de la inmobiliaria (lo demás no sale del móvil). */
import { makeCaptacionLink } from './captacion';
import { sha256 } from './equipo-cripto';
import { PUENTE_URL } from './nativo';
import type { AgentSettings, AgentSnapshot, Property } from './types';
import { rutaPiso, type EstadoWeb, type WebConfig, type WebPiso } from './web-tipos';

/** Servidor de las webs, o el fijado al compilar (VITE_WEBS, para pruebas). */
export const WEBS_URL: string = ((import.meta.env?.VITE_WEBS as string | undefined) ?? 'https://inmoweb.aulavia.workers.dev').replace(/\/+$/, '');

export const GASTOS_POR_DEFECTO = 'El precio no incluye impuestos, gastos de notaría y registro ni honorarios de agencia.';

export const nombreEstado = (e: EstadoWeb, operacion?: Property['operacion']): string =>
  e === 'disponible' ? 'Disponible' : e === 'reservado' ? 'Reservado' : operacion === 'alquiler' ? 'Alquilado' : 'Vendido';

const llano = (s: string) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** Nombre de la calle, sin «calle», número ni piso. */
export function calle(direccion: string): string {
  const s = llano(direccion.split(/[,\d]/)[0]).trim().replace(/^(calle|cl|c|avenida|avda|av|plaza|pza|pl|paseo|camino|carretera|ctra|urbanizacion|urb)\s+/, '').replace(/\s+(n|no|num|numero)$/, '');
  return s.length >= 4 ? s : '';
}
function contiene(texto: string, direccion: string): boolean {
  const c = calle(direccion);
  return c !== '' && llano(texto).includes(` ${c} `);
}

/** Título para la web: el del piso, salvo que diga la calle. */
export function tituloWeb(p: Pick<Property, 'titulo' | 'tipo' | 'localidad' | 'direccion'>): string {
  return contiene(p.titulo, p.direccion) ? [p.tipo, p.localidad.trim()].filter(Boolean).join(' en ') : p.titulo.trim();
}

/** Cosas que conviene mirar antes de publicar. */
export function avisosWeb(p: Property, titulo: string): string[] {
  const a: string[] = [];
  const texto = `${titulo}\n${p.descripcion}`;
  if (contiene(titulo, p.direccion)) a.push('El título dice la calle del piso.');
  if (contiene(p.descripcion, p.direccion)) a.push('La descripción dice la calle del piso.');
  const tel = p.propietario.telefono.replace(/\D/g, '').slice(-9);
  if (tel.length === 9 && texto.replace(/[\s.-]/g, '').includes(tel)) a.push('La descripción lleva el teléfono del propietario.');
  if (p.anuncio) a.push('Este piso se importó de un portal. Si sus fotos llevan la marca de agua del portal, cámbialas por las tuyas.');
  if (!p.descripcion.trim()) a.push('El piso no tiene descripción.');
  return a;
}

/** Lo que falta en Ajustes para tener web: el aviso legal tiene que decir de quién es. */
export function faltaParaWeb(s: AgentSettings): string[] {
  return ([['nombre comercial', s.nombreComercial], ['titular', s.titular], ['NIF', s.nif], ['dirección', s.direccion], ['teléfono', s.telefono], ['email', s.email]] as const).filter(([, v]) => !v.trim()).map(([k]) => k);
}

export async function configPublica(s: AgentSettings, agente: AgentSnapshot, logo?: string): Promise<WebConfig> {
  const w = s.web!;
  return {
    nombre: agente.nombreComercial, titular: agente.titular, nif: agente.nif, direccion: agente.direccion, localidad: agente.localidad,
    telefono: agente.telefono, email: agente.email, lema: w.lema.trim(), intro: w.intro.trim(), sobre: w.sobre.trim(), gastos: w.gastos.trim(), color: w.color,
    ...(logo ? { logo } : {}),
    // En la app de iPhone el formulario está en la web pública, no dentro de la app.
    captar: await makeCaptacionLink(agente, `${PUENTE_URL}/`),
  };
}

export function pisoPublico(p: Property, fotos: string[]): WebPiso {
  const w = p.web!;
  return {
    id: p.id, titulo: w.titulo.trim() || tituloWeb(p), tipo: p.tipo, operacion: p.operacion ?? 'venta', localidad: p.localidad.trim(), descripcion: p.descripcion.trim(),
    certificado: w.certificado, estado: w.estado, desde: w.desde, fotos,
    ...(p.precioCents !== undefined ? { precioCents: p.precioCents } : {}),
    ...(p.m2 !== undefined ? { m2: p.m2 } : {}),
    ...(p.habitaciones !== undefined ? { habitaciones: p.habitaciones } : {}),
    ...(p.banos !== undefined ? { banos: p.banos } : {}),
    ...(p.operacion === 'alquiler' && p.amueblado !== undefined ? { amueblado: p.amueblado } : {}),
    ...(p.refAgencia?.trim() ? { ref: p.refAgencia.trim() } : {}),
  };
}

export const huellaDe = (v: unknown): Promise<string> => sha256(JSON.stringify(v));
export const enlaceWeb = (slug: string): string => `${WEBS_URL}/${slug}`;
export const enlacePiso = (p: Property): string => `${enlaceWeb(p.web!.slug)}/${rutaPiso({ id: p.id, titulo: p.web!.titulo.trim() || tituloWeb(p) })}`;
