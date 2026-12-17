/** Dictado por voz con el reconocimiento del navegador (Safari y Chrome). No todos los móviles lo permiten. */

interface Resultado { isFinal: boolean; 0: { transcript: string } }
export interface Reconocedor {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<Resultado> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type Ctor = new () => Reconocedor;

export function crearReconocedor(): Reconocedor | null {
  const w = globalThis as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

export const hayDictado = (): boolean => {
  const w = globalThis as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return !!(w.SpeechRecognition ?? w.webkitSpeechRecognition);
};

/** Añade lo dictado a lo que ya había escrito, con su espacio y su mayúscula al empezar frase. */
export function unirDictado(base: string, dicho: string): string {
  const d = dicho.replace(/\s+/g, ' ').trim();
  if (!d) return base;
  const inicio = !base.trim() || /[.!?…]\s*$|\n\s*$/.test(base);
  const texto = inicio ? d.charAt(0).toLocaleUpperCase('es') + d.slice(1) : d;
  return base && !/\s$/.test(base) ? `${base} ${texto}` : base + texto;
}

const TECLADO = 'Aquí no funciona el dictado de la app. Toca el texto y usa el micrófono del teclado de tu móvil.';

export function errorDictado(code: string): string | null {
  switch (code) {
    case 'aborted': return null;
    case 'no-speech': return 'No he oído nada. Vuelve a intentarlo.';
    case 'not-allowed': return 'El móvil no deja usar el micrófono en la app. Dale permiso en sus ajustes o usa el micrófono del teclado.';
    case 'network': return 'El dictado necesita conexión a internet. Sin ella, usa el micrófono del teclado.';
    default: return TECLADO;
  }
}
