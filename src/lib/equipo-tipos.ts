export type RolEquipo = 'director' | 'agente';

/** La conexión de este móvil con su agencia. Solo vive en este móvil (no entra en la copia de seguridad). */
export interface ConexionEquipo {
  id: 'conexion';
  servidor: string;
  agencia: string;
  nombreAgencia: string;
  /** Token de este móvil para el servidor. */
  token: string;
  /** Clave de cifrado de la agencia. */
  clave: string;
  miembro: string;
  nombre: string;
  rol: RolEquipo;
  /** Último cambio del servidor que tiene este móvil. */
  cursor: number;
  estado: 'activa' | 'fuera';
  unidoEl: string;
  ultimaSincro?: string;
  error?: string;
}

/** Lo último que se sincronizó de cada registro, para saber qué ha cambiado aquí desde entonces. */
export interface Sincro {
  t: string;
  k: string;
  /** Huella del registro tal como se envió o se recibió. */
  h: string;
}

export interface MiembroEquipo { id: string; nombre: string; rol: RolEquipo; alta: string }
export interface InvitacionEquipo { id: string; rol: RolEquipo; expira: string }
export interface ResumenEquipo {
  agencia: { nombre: string; creada: string; maxMiembros: number };
  yo: { id: string; nombre: string; rol: RolEquipo };
  miembros: MiembroEquipo[];
  invitaciones: InvitacionEquipo[];
}

/** Lo que lleva un enlace de invitación (detrás del «#», así que nunca llega al servidor). */
export interface DatosInvitacion {
  s: string;
  a: string;
  c: string;
  k: string;
  n: string;
  r: RolEquipo;
}
