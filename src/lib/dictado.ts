/** Dictado por voz con el reconocimiento del navegador (Safari y Chrome). No todos los móviles lo permiten. */

import { SpeechRecognition as Voz } from '@capacitor-community/speech-recognition';
import { esNativa } from './nativo';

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

/** El reconocimiento de iOS con la misma forma que el del navegador. */
class ReconocedorNativo implements Reconocedor {
  lang = 'es-ES';
  interimResults = true;
  continuous = false;
  onstart: Reconocedor['onstart'] = null;
  onresult: Reconocedor['onresult'] = null;
  onerror: Reconocedor['onerror'] = null;
  onend: Reconocedor['onend'] = null;
  private fin = false;
  private silencio: ReturnType<typeof setTimeout> | undefined;

  start(): void {
    void this.empezar();
  }
  private async empezar(): Promise<void> {
    try {
      if (!(await Voz.available()).available) return this.fallo('language-not-supported');
      if ((await Voz.requestPermissions()).speechRecognition !== 'granted') return this.fallo('not-allowed');
      if (this.fin) return;
      await Voz.removeAllListeners();
      await Voz.addListener('partialResults', ({ matches }) => {
        if (this.fin || !matches?.[0]) return;
        this.onresult?.({ results: [{ isFinal: false, 0: { transcript: matches[0] } }] });
        this.esperarSilencio();
      });
      this.onstart?.();
      await Voz.start({ language: this.lang, partialResults: true, popup: false, maxResults: 1 });
      this.esperarSilencio(8000);
    } catch {
      this.fallo('service-not-allowed');
    }
  }
  /** iOS no para solo: se corta tras unos segundos sin hablar. */
  private esperarSilencio(ms = 2500): void {
    clearTimeout(this.silencio);
    this.silencio = setTimeout(() => this.stop(), ms);
  }
  private fallo(error: string): void {
    if (this.fin) return;
    this.cerrar();
    this.onerror?.({ error });
  }
  private cerrar(): void {
    this.fin = true;
    clearTimeout(this.silencio);
    void Voz.stop().catch(() => undefined);
    void Voz.removeAllListeners().catch(() => undefined);
  }
  stop(): void {
    if (this.fin) return;
    this.cerrar();
    this.onend?.();
  }
  abort(): void {
    if (!this.fin) this.cerrar();
  }
}

export function crearReconocedor(): Reconocedor | null {
  if (esNativa()) return new ReconocedorNativo();
  const w = globalThis as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

export const hayDictado = (): boolean => {
  if (esNativa()) return true;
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
