/**
 * Buzón de firmas: quien firma a distancia deja su firma cifrada en el servidor y la app del agente la recoge sola,
 * sin que nadie tenga que reenviar nada por WhatsApp. La clave solo está en el enlace y en el móvil del agente.
 */
import { decryptBytes, encryptBytes, randomKey, SERVIDOR } from './cloud';
import { pedir } from './servidores';

export interface Buzon {
  /** 40 caracteres hexadecimales al azar. */
  id: string;
  /** Clave AES-256 en base64url. */
  key: string;
}

export function crearBuzon(): Buzon {
  return { id: Array.from(crypto.getRandomValues(new Uint8Array(20)), (x) => x.toString(16).padStart(2, '0')).join(''), key: randomKey() };
}

const url = (b: Buzon) => `${SERVIDOR}/buzon/${b.id}`;

/** Deja la firma (el enlace de vuelta). true si ha llegado; false si no hay conexión o el servidor falla. */
export async function dejarEnBuzon(b: Buzon, texto: string): Promise<boolean> {
  try {
    const { cipher } = await encryptBytes(new TextEncoder().encode(texto), b.key);
    const res = await pedir(url(b), { method: 'PUT', body: cipher, headers: { 'Content-Type': 'application/octet-stream' } });
    return res.ok;
  } catch {
    return false;
  }
}

/** Recoge la firma si ya ha llegado; null si todavía no. Lanza un error si no hay conexión o está dañada. */
export async function mirarBuzon(b: Buzon): Promise<string | null> {
  const res = await pedir(url(b), { cache: 'no-store' });
  if (res.status !== 200) return null;
  return new TextDecoder().decode(await decryptBytes(new Uint8Array(await res.arrayBuffer()), b.key));
}

/** Vacía el buzón. Si falla no pasa nada: caduca solo. */
export async function borrarBuzon(b: Buzon): Promise<void> {
  try {
    await pedir(url(b), { method: 'DELETE' });
  } catch {
    // Sin conexión: caducará solo.
  }
}
