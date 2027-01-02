/** Lo que cambia entre la app de iPhone y la versión web. */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';

export const esNativa = (): boolean => Capacitor.isNativePlatform();
/** App de iPhone: la única que vende Pro y tiene Face ID y el escáner de Apple. */
export const esIos = (): boolean => Capacitor.getPlatform() === 'ios';
export const esAndroid = (): boolean => Capacitor.getPlatform() === 'android';
/** «iPhone» o «móvil», para los textos que nombran el aparato. */
export const aparato = (): string => (esAndroid() ? 'móvil' : 'iPhone');

/** Dirección pública de InmoAgente: ahí firman los clientes y ahí está el servidor de firma a distancia. */
export const WEB_URL = 'https://inmoagente.aulavia.workers.dev';
/**
 * La misma web y el mismo servidor, a través de Netlify: se ve también cuando las operadoras cortan Cloudflare (días de
 * fútbol). Es la que va en los enlaces que se mandan a clientes y compañeros. El puente está en puente/netlify.toml.
 */
export const PUENTE_URL = 'https://inmoagente-app.netlify.app';

export async function copiarTexto(text: string): Promise<void> {
  if (esNativa()) await Clipboard.write({ string: text });
  else await navigator.clipboard.writeText(text);
}

export async function leerPortapapeles(): Promise<string> {
  return esNativa() ? (await Clipboard.read()).value : navigator.clipboard.readText();
}

// ---------- Face ID (complemento propio: ios/App/App/CapacitorView.swift) ----------

interface BloqueoPlugin {
  disponible(): Promise<{ tipo: 'faceid' | 'touchid' | 'codigo' | 'ninguno' }>;
  desbloquear(o: { motivo: string }): Promise<{ ok: boolean }>;
}
const BloqueoNativo = registerPlugin<BloqueoPlugin>('Bloqueo');
const CLAVE_BLOQUEO = 'inmoagente-bloqueo';

/** «Face ID», «Touch ID» o «código del iPhone»; null si no se puede usar. */
export async function tipoBloqueo(): Promise<string | null> {
  if (!esIos()) return null;
  try {
    const { tipo } = await BloqueoNativo.disponible();
    return { faceid: 'Face ID', touchid: 'Touch ID', codigo: `el código del ${aparato()}`, ninguno: null }[tipo];
  } catch {
    return null;
  }
}

export async function desbloquear(): Promise<boolean> {
  try {
    return (await BloqueoNativo.desbloquear({ motivo: 'Para abrir tus pisos, clientes y documentos firmados.' })).ok;
  } catch {
    return false;
  }
}

export function bloqueoActivo(): boolean {
  try {
    return esNativa() && localStorage.getItem(CLAVE_BLOQUEO) === '1';
  } catch {
    return false;
  }
}

export function ponerBloqueo(si: boolean): void {
  localStorage.setItem(CLAVE_BLOQUEO, si ? '1' : '0');
}

// ---------- Escáner de Apple (complemento propio: ios/App/App/CapacitorView.swift) ----------

interface EscanerPlugin {
  /** Hojas en JPEG (base64), ya recortadas y rectas. Vacío si se cancela. */
  escanear(): Promise<{ disponible: boolean; hojas: string[] }>;
}
const EscanerNativo = registerPlugin<EscanerPlugin>('Escaner');

/** Abre el escáner de Apple. «no-disponible» en la web (y en el simulador): entonces se usa el de la app. */
export async function escanearNativo(): Promise<Blob[] | 'no-disponible'> {
  if (!esIos()) return 'no-disponible';
  const r = await EscanerNativo.escanear();
  if (!r.disponible) return 'no-disponible';
  return r.hojas.map((h) => new Blob([Uint8Array.from(atob(h), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
}

/** Enlace que abre el móvil (inmoagente://… o https://…#/recibir…) → ruta de la app, o null si no es nuestro. */
export function rutaDeEnlace(url: string): string | null {
  const m = /#(\/(?:recibir|recibir-piso)\?d=[A-Za-z0-9_-]+)$/.exec(url);
  if (!m) return null;
  return url.startsWith(`${WEB_URL}/`) || url.startsWith(`${PUENTE_URL}/`) || url.startsWith('inmoagente://') ? m[1] : null;
}
