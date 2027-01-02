import { PUENTE_URL, WEB_URL } from './nativo';

export class CloudError extends Error {}

const FIJADO = import.meta.env?.VITE_SERVIDOR as string | undefined;
/** Servidor de firma a distancia: el de InmoAgente o el fijado al compilar (VITE_SERVIDOR, para pruebas). */
export const SERVIDOR: string = (FIJADO ?? WEB_URL).replace(/\/+$/, '');

/**
 * Los días de fútbol, las operadoras españolas bloquean direcciones de Cloudflare y el servidor deja de verse desde
 * algunas conexiones: la petición no falla, se queda colgada. Por eso hay una segunda dirección (un puente al mismo
 * servidor) y nunca se espera sin límite.
 */
export const SERVIDORES: string[] = FIJADO ? [SERVIDOR] : [SERVIDOR, PUENTE_URL];

const ESPERA = 7000;
const VALE = 5 * 60_000;
/** Ventaja de la dirección directa: el puente solo se usa si ella no contesta enseguida. */
const VENTAJA = 1200;
let bueno: { url: string; hasta: number } | null = null;

export const SIN_SERVIDOR = 'No se puede llegar al servidor desde esta conexión. Suele pasar los días de fútbol, cuando las operadoras cortan parte de internet. Prueba con los datos del móvil en vez del wifi (o al revés), o inténtalo más tarde.';

/** La primera dirección que conteste. Si no contesta ninguna en unos segundos, lo dice. */
export async function servidorVivo(lista: string[] = SERVIDORES): Promise<string> {
  if (bueno && bueno.hasta > Date.now() && lista.includes(bueno.url)) return bueno.url;
  bueno = null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new CloudError('No hay conexión. Comprueba que tienes internet y vuelve a intentarlo.');
  let fallo: () => void = () => undefined;
  /** Si la directa falla del todo, no hace falta esperar para probar el puente. */
  const directa = new Promise<void>((si) => { fallo = si; });
  try {
    const url = await Promise.any(lista.map(async (u, i) => {
      if (i > 0) await Promise.race([new Promise((si) => setTimeout(si, VENTAJA * i)), directa]);
      try {
        const r = await conLimite(`${u}/estado`, { cache: 'no-store' }, ESPERA);
        if (!r.ok) throw new Error(String(r.status));
        return u;
      } catch (e) {
        if (i === 0) fallo();
        throw e;
      }
    }));
    bueno = { url, hasta: Date.now() + VALE };
    return url;
  } catch {
    throw new CloudError(SIN_SERVIDOR);
  }
}
/** Si una petición falla, la próxima vez se vuelve a comprobar cuál contesta. */
export const olvidarServidor = (): void => { bueno = null; };

/** Como fetch, pero se rinde a los «ms», aunque la conexión se quede colgada. */
export async function conLimite(url: string, init: RequestInit, ms: number, cancelar?: AbortSignal): Promise<Response> {
  const c = new AbortController();
  const parar = () => c.abort();
  cancelar?.addEventListener('abort', parar);
  if (cancelar?.aborted) parar();
  const t = setTimeout(parar, ms);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } finally {
    clearTimeout(t);
    cancelar?.removeEventListener('abort', parar);
  }
}

/** El puente no deja pasar envíos más grandes. */
const MAX_PUENTE = 8_000_000;

/** fetch al servidor de InmoAgente por la dirección que conteste. Las direcciones de otros servidores no se tocan. */
export async function pedir(url: string, init: RequestInit = {}, ms = 90_000, cancelar?: AbortSignal): Promise<Response> {
  const suya = SERVIDORES.find((s) => url === s || url.startsWith(`${s}/`));
  if (!suya) return conLimite(url, init, ms, cancelar);
  const vivo = await servidorVivo();
  const b = init.body;
  const bytes = typeof b === 'string' ? b.length : b instanceof Blob ? b.size : b instanceof ArrayBuffer || ArrayBuffer.isView(b) ? b.byteLength : 0;
  if (vivo === PUENTE_URL && bytes > MAX_PUENTE) throw new CloudError('Este archivo es muy grande para mandarlo ahora: esta conexión tiene cortada parte de internet. Prueba con los datos del móvil en vez del wifi (o al revés), o inténtalo más tarde.');
  try {
    return await conLimite(vivo + url.slice(suya.length), init, ms, cancelar);
  } catch (e) {
    olvidarServidor();
    throw e;
  }
}
