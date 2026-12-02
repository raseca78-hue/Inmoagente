import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';

/** Quita espacios y guiones y pone en mayúsculas. */
export function normalizeRefCatastral(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

/** Una referencia catastral válida tiene 14 caracteres (parcela) o 20 (inmueble). */
export function checkRefCatastral(raw: string): string | undefined {
  const rc = normalizeRefCatastral(raw);
  if (rc === '') return undefined;
  if (!/^[A-Z0-9]+$/.test(rc) || (rc.length !== 14 && rc.length !== 20)) {
    return 'La referencia catastral tiene 14 o 20 letras y números.';
  }
  return undefined;
}

const SEDE_CATASTRO = 'https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCBusqueda.aspx';

/** Con referencia abre la ficha del inmueble; sin ella, el buscador de la Sede Electrónica del Catastro. */
export function catastroUrl(refCatastral?: string): string {
  const rc = normalizeRefCatastral(refCatastral ?? '');
  if (rc.length >= 14 && checkRefCatastral(rc) === undefined) {
    return `https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=${rc.slice(0, 7)}&rc2=${rc.slice(7, 14)}`;
  }
  return SEDE_CATASTRO;
}

/** Portal de los Registradores, donde se pide la nota simple (de pago). */
export const REGISTRO_URL = 'https://www.registradores.org/';

export async function openLink(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
  } else {
    window.open(url, '_blank', 'noopener');
  }
}
