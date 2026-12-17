/**
 * InmoAgente Pro: si hay suscripción y cuánto se puede hacer gratis.
 * En el iPhone lo dice Apple (ios/App/App/Tienda.swift). En la web publicada no se vende nada: se usa la versión gratis.
 * Quien firma desde un enlace no pasa por aquí: firmar siempre es gratis.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { esNativa } from './nativo';

export const LIMITE = { piso: 2, firma: 3 } as const;
export type TipoLimite = keyof typeof LIMITE;

interface EstadoTienda {
  pro: boolean;
  /** Instalada desde Xcode: Pro está abierto salvo que se simule ser usuario gratis. */
  pruebas: boolean;
  simulandoGratis: boolean;
}
interface TiendaPlugin {
  estado(): Promise<EstadoTienda>;
  mostrar(o: { motivo?: string }): Promise<void>;
  restaurar(): Promise<{ ok: boolean; pro: boolean }>;
  gestionar(): Promise<void>;
  simularGratis(o: { si: boolean }): Promise<void>;
  addListener(evento: 'cambio', f: (e: { pro: boolean }) => void): Promise<PluginListenerHandle>;
}
const Tienda = registerPlugin<TiendaPlugin>('Tienda');

export interface EstadoPro extends EstadoTienda {
  /** Falso hasta que contesta el App Store: mientras, no se bloquea nada por error. */
  comprobado: boolean;
}

const CLAVE_GRATIS = 'inmoagente-simular-gratis';

/** En la web, solo las pruebas automáticas (compiladas con VITE_SERVIDOR) tienen Pro abierto. */
function estadoWeb(): EstadoPro {
  const pruebas = !!import.meta.env?.VITE_SERVIDOR;
  let simular = false;
  try {
    simular = localStorage.getItem(CLAVE_GRATIS) === '1';
  } catch {
    // Sin almacenamiento no hay nada que simular.
  }
  return { pro: pruebas && !simular, pruebas: false, simulandoGratis: simular, comprobado: true };
}

let estado: EstadoPro = esNativa() ? { pro: false, pruebas: false, simulandoGratis: false, comprobado: false } : estadoWeb();
const oyentes = new Set<() => void>();
function poner(e: Partial<EstadoPro>): void {
  estado = { ...estado, ...e };
  for (const f of oyentes) f();
}

export async function comprobarPro(): Promise<EstadoPro> {
  if (esNativa()) {
    try {
      poner({ ...(await Tienda.estado()), comprobado: true });
    } catch {
      poner({ comprobado: true });
    }
  }
  return estado;
}

if (esNativa()) {
  void Tienda.addListener('cambio', ({ pro }) => poner({ pro, comprobado: true }));
  void comprobarPro();
  // Una suscripción puede caducar con la app en segundo plano.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void comprobarPro();
  });
}

export function usePro(): EstadoPro {
  return useSyncExternalStore((f) => {
    oyentes.add(f);
    return () => oyentes.delete(f);
  }, () => estado);
}

export const mostrarPro = (motivo?: string): Promise<void> => Tienda.mostrar(motivo ? { motivo } : {});
export const gestionarPro = (): Promise<void> => Tienda.gestionar();
export async function restaurarPro(): Promise<{ ok: boolean; pro: boolean }> {
  const r = await Tienda.restaurar();
  poner({ pro: r.pro });
  return r;
}
export async function simularGratis(si: boolean): Promise<void> {
  await Tienda.simularGratis({ si });
  await comprobarPro();
}

export const textoLimite = (tipo: TipoLimite): string =>
  tipo === 'piso' ? `Gratis puedes tener ${LIMITE.piso} pisos a la vez.` : `Gratis puedes tener ${LIMITE.firma} documentos para firmar.`;
