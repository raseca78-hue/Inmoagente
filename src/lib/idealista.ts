import type { Operation } from './types';

export interface ParsedLead {
  nombre: string;
  telefono: string;
  email: string;
  anuncio: string;
  operacion: Operation;
  notas: string;
}

const PHONE = /(?:\+34|0034)?[\s.-]?[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/**
 * Lee el texto de un correo de consulta (Idealista u otro portal) y saca lo que pueda.
 * Es tolerante: lo que no encuentra queda vacío para rellenarlo a mano.
 */
export function parseLead(text: string): ParsedLead {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const labelled = (re: RegExp) => {
    for (const l of lines) {
      const m = re.exec(l);
      if (m?.[1]?.trim()) return m[1].trim();
    }
    return '';
  };

  const nombre = labelled(/^(?:nombre(?: y apellidos)?|name|contacto|de)\s*[:-]\s*(.+)$/i);
  const telefono = (labelled(/^(?:tel[eé]fono|tel\.?|m[oó]vil|phone)\s*[:-]\s*(.+)$/i).match(PHONE)?.[0] ?? text.match(PHONE)?.[0] ?? '')
    .replace(/^(?:\+34|0034)[\s.-]?/, '')
    .replace(/[\s.-]/g, '')
    .replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3');
  const email = (text.match(EMAIL) ?? []).find((e) => !/idealista|fotocasa|habitaclia|noreply|no-reply/i.test(e)) ?? '';
  const anuncio = text.match(/https?:\/\/[^\s)>\]]*(?:idealista|fotocasa|habitaclia)[^\s)>\]]*/i)?.[0] ?? '';
  const lower = text.toLowerCase();
  const operacion: Operation = /alquil|arrend|rent/.test(lower) && !/\bcompr|\bventa\b|vender/.test(lower) ? 'alquiler' : 'venta';
  const msgIdx = lines.findIndex((l) => /^(?:mensaje|comentarios?|message)\s*:?/i.test(l));
  let notas = '';
  if (msgIdx >= 0) {
    const first = lines[msgIdx].replace(/^(?:mensaje|comentarios?|message)\s*:?\s*/i, '');
    notas = [first, ...lines.slice(msgIdx + 1, msgIdx + 4)].filter(Boolean).join('\n');
  }
  return { nombre, telefono, email, anuncio, operacion, notas };
}
