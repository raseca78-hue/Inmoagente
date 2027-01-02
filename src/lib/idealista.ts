import type { Operation } from './types';

export interface ParsedLead {
  nombre: string;
  telefono: string;
  email: string;
  /** Enlace del anuncio, si viene en el texto. */
  anuncio: string;
  /** Referencia de la agencia («Ref. 23»). */
  ref: string;
  /** Código del anuncio en el portal. */
  codigo: string;
  /** Título del anuncio, como lo escribe el portal. */
  titulo: string;
  precioCents?: number;
  operacion: Operation;
  notas: string;
}

const PHONE = /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?){2,5}\d{2,4}/;
const SOLO_PHONE = /^(?:tel[eé]fono|tel\.?|m[oó]vil)?\s*:?\s*((?:\+|00)?[\d\s().-]{9,20})$/i;
const ES_PHONE = /(?:(?:\+|00)34[\s.-]?)?[6789]\d{2}(?:[\s.-]?\d{3}[\s.-]?\d{3}|(?:[\s.-]?\d{2}){3})(?!\d)/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const DEL_PORTAL = /idealista|fotocasa|habitaclia|noreply|no-reply/i;
/** Donde acaba el mensaje del cliente en los correos de Idealista. */
const FIN_MENSAJE = /^(?:responder(?:le)?\s+(?:desde|a\b|ahora|al?\s+mensaje)|tambi[eé]n puedes|contestando a|responder$|c[oó]digo del anuncio|ref\.?\s*:?\s*\w)/i;
const CABECERA = /(?:tienes|has recibido) (?:un )?(?:nuevo|mensaje)|nuevo mensaje|que espera tu respuesta|espera tu respuesta|^idealista|^asunto|^para\b|^fecha|^enviado|^foto|^logo|^hola\b.*,$/i;
const CORTE = /^.*(?:tienes un nuevo mensaje|has recibido un (?:nuevo )?mensaje).*$/gim;

const cuenta = (s: string) => s.replace(/\D/g, '').length;

/** Teléfono limpio: los españoles, sin prefijo y en grupos de tres; los extranjeros, con su prefijo. */
export function limpiarTelefono(v: string): string {
  const t = v.trim().replace(/^00/, '+');
  const n = t.replace(/\D/g, '');
  const es = /^(?:34)?([6789]\d{8})$/.exec(n);
  if (es && (!t.startsWith('+') || n.startsWith('34'))) return es[1].replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
  return n.length >= 9 && n.length <= 15 ? `${t.startsWith('+') ? '+' : ''}${n}` : '';
}

/**
 * Lee el texto de una consulta (Idealista u otro portal) y saca lo que pueda.
 * Es tolerante: lo que no encuentra queda vacío para rellenarlo a mano.
 */
export function parseLead(text: string): ParsedLead {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[\u200b-\u200f\u00ad\ufeff\ufffc]/g, '').replace(/\u00a0/g, ' ').trim()).filter(Boolean);
  const labelled = (re: RegExp) => {
    for (const l of lines) {
      const m = re.exec(l);
      if (m?.[1]?.trim()) return m[1].trim();
    }
    return '';
  };
  const anuncio = text.match(/https?:\/\/[^\s)>\]]*(?:idealista|fotocasa|habitaclia)[^\s)>\]]*\/(?:inmueble|vivienda|[^\s)>\]]*\d{6,})[^\s)>\]]*/i)?.[0]
    ?? text.match(/https?:\/\/[^\s)>\]]*(?:idealista|fotocasa|habitaclia)[^\s)>\]]*/i)?.[0] ?? '';
  const email = (text.match(EMAIL) ?? []).find((e) => !DEL_PORTAL.test(e)) ?? '';
  const ref = labelled(/^ref(?:erencia)?\b\.?\s*:?\s*([\w/-]{1,20})$/i) || (/\bref(?:erencia)?\b\.?\s*:?\s*(\d[\w/-]{0,18})/i.exec(text)?.[1] ?? '');
  const codigo = /c[oó]digo del anuncio\s*:?\s*(\d{6,})/i.exec(text)?.[1] ?? /\/inmueble\/(\d{6,})/.exec(text)?.[1] ?? '';

  // Los correos de Idealista no llevan etiquetas: nombre, teléfono y mensaje van en líneas sueltas, por ese orden.
  const fin = lines.findIndex((l) => /^responder(?:le)? desde|^tambi[eé]n puedes responder/i.test(l));
  const zona = fin >= 0 ? lines.slice(0, fin) : lines;
  const iTel = zona.findIndex((l) => { const m = SOLO_PHONE.exec(l); return !!m && cuenta(m[1]) >= 9 && !!limpiarTelefono(m[1]); });
  const iMail = zona.findIndex((l) => { const e = l.match(EMAIL)?.[0]; return !!e && l.replace(e, '').replace(/^e-?mail|correo|[\s:<>()]/gi, '') === '' && !DEL_PORTAL.test(e); });
  const iCab = zona.reduce((r, l, i) => (/espera tu respuesta|nuevo mensaje/i.test(l) ? i : r), -1);
  const primero = [iTel, iMail].filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? -1;

  let nombre = labelled(/^(?:nombre(?: y apellidos)?|name|contacto|de)\s*[:-]\s*(.+)$/i);
  let iNombre = -1;
  if (!nombre) {
    const pinta = (l: string | undefined) => !!l && l.length <= 60 && !/\d|@|https?:|[?¿!¡]/.test(l) && !CABECERA.test(l);
    if (primero > 0 && pinta(zona[primero - 1])) iNombre = primero - 1;
    else if (primero < 0 && fin >= 0 && iCab >= 0 && pinta(zona[iCab + 1])) iNombre = iCab + 1;
    if (iNombre >= 0) nombre = zona[iNombre];
  }

  const telefono = limpiarTelefono(iTel >= 0 ? SOLO_PHONE.exec(zona[iTel])![1] : '')
    || limpiarTelefono(labelled(/^(?:tel[eé]fono|tel\.?|m[oó]vil|phone)\s*[:-]\s*(.+)$/i).match(PHONE)?.[0] ?? '')
    || limpiarTelefono(zona.join('\n').match(ES_PHONE)?.[0] ?? '');

  const msgIdx = lines.findIndex((l) => /^(?:mensaje|comentarios?|message)\s*:?/i.test(l));
  let notas = '';
  if (msgIdx >= 0) {
    const first = lines[msgIdx].replace(/^(?:mensaje|comentarios?|message)\s*:?\s*/i, '');
    const resto = lines.slice(msgIdx + 1);
    const corte = resto.findIndex((l) => FIN_MENSAJE.test(l));
    notas = [first, ...resto.slice(0, Math.min(corte < 0 ? 12 : corte, 40))].filter(Boolean).join('\n');
  } else {
    const desde = Math.max(iTel, iMail, iNombre);
    if (desde >= 0) {
      const resto = zona.slice(desde + 1);
      const corte = resto.findIndex((l) => FIN_MENSAJE.test(l));
      notas = resto.slice(0, Math.min(corte < 0 ? resto.length : corte, 40)).join('\n');
    }
  }

  const cola = fin >= 0 ? lines.slice(fin + 1) : lines;
  const titulo = cola.find((l) => /^(?:piso|apartamento|estudio|loft|d[uú]plex|[aá]tico|casa|chalet|villa|finca|local|oficina|nave|garaje|terreno|parcela|habitaci[oó]n|alquiler)\b.*\ben\b/i.test(l) && l.length <= 120)?.replace(/…$/, '') ?? '';
  const precio = fin < 0 && !titulo ? null : /(\d{1,3}(?:\.\d{3})+|\d{3,7})\s*€(\s*\/\s*mes)?/i.exec(cola.join('\n'));
  const delAnuncio = `${titulo} ${precio?.[2] ?? ''}`.toLowerCase();
  const lower = text.toLowerCase();
  const operacion: Operation = precio?.[2] || /alquiler/.test(delAnuncio) ? 'alquiler'
    : fin < 0 && /alquil|arrend|rent/.test(lower) && !/\bcompr|\bventa\b|vender/.test(lower) ? 'alquiler' : 'venta';
  return {
    nombre, telefono, email, anuncio, ref, codigo, titulo, operacion, notas,
    ...(precio ? { precioCents: Number(precio[1].replace(/\./g, '')) * 100 } : {}),
  };
}

/** Uno o varios correos pegados seguidos. */
export function parseLeads(text: string): ParsedLead[] {
  const cortes = [...text.matchAll(CORTE)].map((m) => m.index);
  if (cortes.length < 2) return [parseLead(text)];
  return cortes.map((c, i) => parseLead(text.slice(i === 0 ? 0 : c, cortes[i + 1]))).filter((l) => l.nombre || l.telefono || l.email);
}
