/**
 * Cifrado del modo equipo. Cada agencia tiene una clave AES-GCM de 256 bits que solo guardan los móviles de sus
 * miembros; el servidor solo ve datos cifrados.
 */
const b64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const deB64 = (s: string): Uint8Array => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('base64url no válido');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
export { b64 as aBase64url, deB64 as deBase64url };

export function claveNueva(): string {
  return b64(crypto.getRandomValues(new Uint8Array(32)));
}

export function aleatorio(bytes = 24): string {
  return b64(crypto.getRandomValues(new Uint8Array(bytes)));
}

const cache = new Map<string, Promise<CryptoKey>>();
function clave(k: string): Promise<CryptoKey> {
  let p = cache.get(k);
  if (!p) {
    const raw = deB64(k);
    if (raw.length !== 32) throw new Error('Clave de agencia no válida.');
    p = crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
    cache.set(k, p);
  }
  return p;
}

export async function cifrarBytes(k: string, datos: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await clave(k), datos as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

export async function descifrarBytes(k: string, datos: Uint8Array): Promise<Uint8Array> {
  if (datos.length < 29) throw new Error('Datos cifrados no válidos.');
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: datos.subarray(0, 12) as BufferSource }, await clave(k), datos.subarray(12) as BufferSource));
}

export async function cifrarJson(k: string, v: unknown): Promise<string> {
  return b64(await cifrarBytes(k, new TextEncoder().encode(JSON.stringify(v))));
}

export async function descifrarJson<T = unknown>(k: string, s: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await descifrarBytes(k, deB64(s)))) as T;
}

export async function sha256(datos: Uint8Array | string): Promise<string> {
  const b = typeof datos === 'string' ? new TextEncoder().encode(datos) : datos;
  const d = await crypto.subtle.digest('SHA-256', b as BufferSource);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}
