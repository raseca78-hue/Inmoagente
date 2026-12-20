import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorBox, TextField } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { db } from '../db/db';
import {
  anularInvitacion, borrarAgencia, cambiarRol, crearAgencia, EquipoError, invitar, leerInvitacion, quitarMiembro, resumen, salir, sincronizar, unirse,
} from '../db/equipo';
import { getSettings } from '../db/repo';
import { formatDate, formatDateTime } from '../lib/dates';
import type { DatosInvitacion, ResumenEquipo, RolEquipo } from '../lib/equipo-tipos';
import { mostrarPro, usePro } from '../lib/pro';
import { appBaseUrl } from '../lib/remote';

const textoError = (e: unknown, otro: string) => (e instanceof EquipoError ? e.message : otro);
const nombreRol = (r: RolEquipo) => (r === 'director' ? 'Director' : 'Agente');

/** Ajustes › Equipo: la agencia compartida de este móvil. */
export default function Equipo() {
  const c = useLiveQuery(async () => (await db.equipo.get('conexion')) ?? null);
  if (c === undefined) return <Screen title="Equipo" back="/ajustes"><Loading /></Screen>;
  if (!c) return <SinAgencia />;
  if (c.estado === 'fuera') return <Fuera nombre={c.nombreAgencia} motivo={c.error} />;
  return <EnAgencia />;
}

function SinAgencia() {
  const { pro, comprobado } = usePro();
  const ajustes = useLiveQuery(() => getSettings(db));
  const [agencia, setAgencia] = useState<string | null>(null);
  const [nombre, setNombre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!ajustes) return <Screen title="Equipo" back="/ajustes"><Loading /></Screen>;
  const vAgencia = agencia ?? ajustes.nombreComercial;
  const vNombre = nombre ?? ajustes.titular;
  const crear = async () => {
    setBusy(true);
    setError(null);
    try {
      await crearAgencia(db, vAgencia, vNombre);
      await sincronizar(db).catch(() => undefined);
    } catch (e) {
      setError(textoError(e, 'No se ha podido crear la agencia. Inténtalo otra vez.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="Equipo" back="/ajustes">
      <section className="card" aria-label="Qué es el modo equipo">
        <h2>Trabajad juntos</h2>
        <p>Crea tu agencia e invita a tu equipo. Todos veréis los mismos pisos, clientes, agenda, contratos y documentos, y cada cambio llega a los demás en unos segundos.</p>
        <ul className="small">
          <li>Todo viaja cifrado: ni siquiera el servidor de InmoAgente puede leerlo.</li>
          <li>Tus datos de agente, tu firma y tu logo siguen siendo tuyos, en tu móvil.</li>
          <li>Funciona sin conexión: lo que hagas se envía al volver la cobertura.</li>
        </ul>
      </section>
      <section className="card" aria-label="Crear agencia">
        <h2>Crear mi agencia</h2>
        <ErrorBox message={error} />
        <TextField label="Nombre de la agencia" value={vAgencia} onChange={setAgencia} placeholder="RSC Inmobiliaria" />
        <TextField label="Tu nombre" value={vNombre} onChange={setNombre} autoComplete="name" />
        <p className="muted small">Serás el director: invitas a la gente y decides quién está. Lo que ya tienes en este móvil pasa a la agencia.</p>
        {pro || !comprobado
          ? <button type="button" className="btn primary block" onClick={crear} disabled={busy || !comprobado}>{busy ? 'Creando…' : 'Crear la agencia'}</button>
          : (
            <>
              <p className="small">Para crear una agencia necesitas InmoAgente Pro. Las personas que invites no tienen que pagar nada.</p>
              <button type="button" className="btn primary block" onClick={() => void mostrarPro('Crear una agencia es de InmoAgente Pro.').catch(() => undefined)}>Ver InmoAgente Pro</button>
            </>
          )}
      </section>
      <section className="card" aria-label="Te han invitado">
        <h2>¿Te han invitado?</h2>
        <p className="muted small">Abre en este móvil el enlace que te ha mandado el director de tu agencia.</p>
      </section>
    </Screen>
  );
}

function Fuera({ nombre, motivo }: { nombre: string; motivo?: string }) {
  const [busy, setBusy] = useState(false);
  const terminar = async (borrar: boolean) => {
    if (borrar && !window.confirm(`Se borrarán de este móvil los pisos, clientes, agenda y documentos de ${nombre}. No se puede deshacer.`)) return;
    setBusy(true);
    try {
      await salir(db, borrar);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="Equipo" back="/ajustes">
      <section className="card" aria-label="Fuera de la agencia">
        <h2>Ya no estás en {nombre}</h2>
        <p>{motivo ?? 'Este móvil ya no forma parte de la agencia.'} Lo que había quedado en este móvil sigue aquí, pero ya no se comparte.</p>
        <button type="button" className="btn danger block" onClick={() => terminar(true)} disabled={busy}>Borrar de este móvil los datos de la agencia</button>
        <button type="button" className="btn secondary block" onClick={() => terminar(false)} disabled={busy}>Conservarlos y seguir sin agencia</button>
      </section>
    </Screen>
  );
}

function EnAgencia() {
  const c = useLiveQuery(() => db.equipo.get('conexion'));
  const navigate = useNavigate();
  const [r, setR] = useState<ResumenEquipo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enlace, setEnlace] = useState<{ url: string; rol: RolEquipo; expira: string } | null>(null);

  const cargar = useCallback(async () => {
    try {
      setR(await resumen(db));
    } catch (e) {
      setError(textoError(e, 'No se ha podido cargar la agencia.'));
    }
  }, []);
  useEffect(() => {
    let vivo = true;
    resumen(db).then((x) => vivo && setR(x), (e: unknown) => vivo && setError(textoError(e, 'No se ha podido cargar la agencia.')));
    return () => {
      vivo = false;
    };
  }, []);

  const hacer = async (f: () => Promise<unknown>, fallo: string, hecho?: string) => {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await f();
      if (hecho) setOk(hecho);
      await cargar();
    } catch (e) {
      setError(textoError(e, fallo));
    } finally {
      setBusy(false);
    }
  };
  if (!c) return <Screen title="Equipo" back="/ajustes"><Loading /></Screen>;
  const director = (r?.yo.rol ?? c.rol) === 'director';

  const nuevaInvitacion = (rol: RolEquipo) => hacer(async () => {
    const i = await invitar(db, rol, appBaseUrl());
    setEnlace({ url: i.enlace, rol, expira: i.expira });
  }, 'No se ha podido crear la invitación.');

  const mensaje = enlace ? `Te invito a ${c.nombreAgencia} en InmoAgente. Instala InmoAgente en tu iPhone y abre este enlace (vale una vez, hasta el ${formatDateTime(enlace.expira)}):\n${enlace.url}` : '';
  const compartir = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ text: mensaje });
        return;
      }
    } catch {
      return; // Cancelado.
    }
    try {
      await navigator.clipboard.writeText(mensaje);
      setOk('Invitación copiada. Pégala en WhatsApp o en un email.');
    } catch {
      setError('No se ha podido copiar. Mantén pulsado el enlace para copiarlo.');
    }
  };

  const salirDeAgencia = () => {
    const borrar = window.confirm('¿Quitar también de este móvil los datos de la agencia?\n\nAceptar: se borran de este móvil.\nCancelar: se quedan aquí, pero dejan de compartirse.');
    if (!window.confirm(`¿Seguro que quieres salir de ${c.nombreAgencia}?`)) return;
    void hacer(() => salir(db, borrar), 'No se ha podido salir de la agencia.');
  };
  const borrarTodo = () => {
    if (!window.confirm(`Se borrará ${c.nombreAgencia} y todos sus datos del servidor, y nadie podrá seguir compartiendo. Lo que hay en cada móvil se queda en cada móvil. No se puede deshacer.`)) return;
    void hacer(() => borrarAgencia(db), 'No se ha podido borrar la agencia.');
  };

  return (
    <Screen title="Equipo" back="/ajustes">
      {ok && <div className="alert ok" role="status">{ok}</div>}
      <ErrorBox message={error} />
      <section className="card" aria-label="Mi agencia">
        <h2>{c.nombreAgencia}</h2>
        <p className="small">Estás como <strong>{nombreRol(r?.yo.rol ?? c.rol)}</strong>, con el nombre {c.nombre}.</p>
        <p className="muted small" data-testid="equipo-estado">
          {c.error ? `No se ha podido sincronizar: ${c.error}` : c.ultimaSincro ? `Sincronizado: ${formatDateTime(c.ultimaSincro)}.` : 'Aún no se ha sincronizado.'}
        </p>
        <button type="button" className="btn secondary block" disabled={busy} onClick={() => hacer(() => sincronizar(db), 'No se ha podido sincronizar.', 'Sincronizado.')}>Sincronizar ahora</button>
      </section>

      <section className="card" aria-label="Personas">
        <h2>Personas{r ? ` (${r.miembros.length})` : ''}</h2>
        {!r && !error && <Loading />}
        {r && [...r.miembros].sort((a, b) => Number(b.id === r.yo.id) - Number(a.id === r.yo.id) || a.nombre.localeCompare(b.nombre)).map((m) => (
          <div key={m.id} className="miembro" style={{ padding: '8px 0', borderBottom: '1px solid var(--border, #eee)' }}>
            <strong>{m.nombre}</strong>{m.id === r.yo.id && ' (tú)'}
            <br /><span className="muted small">{nombreRol(m.rol)} · desde el {formatDate(m.alta)}</span>
            {director && m.id !== r.yo.id && (
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn secondary" style={{ flex: 1 }} disabled={busy} onClick={() => hacer(() => cambiarRol(db, m.id, m.rol === 'director' ? 'agente' : 'director'), 'No se ha podido cambiar.')}>
                  {m.rol === 'director' ? 'Hacer agente' : 'Hacer director'}
                </button>
                <button type="button" className="btn danger" style={{ flex: 1 }} disabled={busy} onClick={() => window.confirm(`¿Quitar a ${m.nombre} de la agencia? Su móvil dejará de recibir cambios.`) && hacer(() => quitarMiembro(db, m.id), 'No se ha podido quitar.', `${m.nombre} ya no está en la agencia.`)}>
                  Quitar
                </button>
              </div>
            )}
          </div>
        ))}
        {director && (
          <>
            <button type="button" className="btn primary block" disabled={busy} onClick={() => nuevaInvitacion('agente')}>Invitar a un agente</button>
            <button type="button" className="btn secondary block" disabled={busy} onClick={() => nuevaInvitacion('director')}>Invitar a otro director</button>
          </>
        )}
        {enlace && (
          <div className="alert ok" role="status">
            <p className="small">Invitación para un {nombreRol(enlace.rol).toLowerCase()}: vale para una persona y caduca el {formatDateTime(enlace.expira)}. Quien tenga el enlace puede entrar, así que mándalo solo a esa persona.</p>
            <p className="small" style={{ wordBreak: 'break-all' }} data-testid="equipo-enlace">{enlace.url}</p>
            <button type="button" className="btn primary block" onClick={compartir}>Enviar la invitación</button>
          </div>
        )}
        {director && !!r?.invitaciones.length && (
          <>
            <p className="small"><strong>Invitaciones sin usar</strong></p>
            {r.invitaciones.map((i) => (
              <div key={i.id} className="row" style={{ alignItems: 'center', gap: 8 }}>
                <span className="small" style={{ flex: 1 }}>{nombreRol(i.rol)} · caduca el {formatDateTime(i.expira)}</span>
                <button type="button" className="btn secondary" disabled={busy} onClick={() => hacer(() => anularInvitacion(db, i.id), 'No se ha podido anular.')}>Anular</button>
              </div>
            ))}
          </>
        )}
      </section>

      <section className="card" aria-label="Salir o borrar">
        <h2>Salir de la agencia</h2>
        <p className="muted small">Al salir, este móvil deja de compartir. Puedes quedarte con los datos o borrarlos de aquí.</p>
        <button type="button" className="btn secondary block" disabled={busy} onClick={salirDeAgencia}>Salir de {c.nombreAgencia}</button>
        {director && (
          <>
            <p className="muted small">Borrar la agencia quita del servidor todos sus datos y los accesos de todo el equipo.</p>
            <button type="button" className="btn danger block" disabled={busy} onClick={borrarTodo}>Borrar la agencia</button>
          </>
        )}
      </section>
      <button type="button" className="btn secondary block" onClick={() => navigate('/')}>Volver al inicio</button>
    </Screen>
  );
}

/** Pantalla que abre el enlace de invitación. */
export function UnirseEquipo() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const ajustes = useLiveQuery(() => getSettings(db));
  const actual = useLiveQuery(async () => (await db.equipo.get('conexion')) ?? null);
  const [nombre, setNombre] = useState<string | null>(null);
  const [vacio, setVacio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  let inv: DatosInvitacion | null = null;
  let errInv: string | null = null;
  try {
    inv = leerInvitacion(params.get('d') ?? '');
  } catch (e) {
    errInv = textoError(e, 'El enlace no es válido.');
  }
  const misDatos = useLiveQuery(() => db.properties.count());
  if (!ajustes || actual === undefined) return <Screen title="Unirse a una agencia" back="/"><Loading /></Screen>;
  if (!inv) return <Screen title="Unirse a una agencia" back="/"><ErrorBox message={errInv} /></Screen>;
  if (actual?.estado === 'activa') {
    return (
      <Screen title="Unirse a una agencia" back="/">
        <section className="card">
          <h2>Ya estás en {actual.nombreAgencia}</h2>
          <p>Para entrar en {inv.n}, antes sal de tu agencia actual en Ajustes › Equipo.</p>
          <Link className="btn secondary block" to="/equipo">Ir a Equipo</Link>
        </section>
      </Screen>
    );
  }
  const vNombre = nombre ?? ajustes.titular;
  const entrar = async () => {
    if (vacio && !window.confirm('Se borrarán de este móvil tus pisos, clientes, agenda y documentos actuales, y verás solo los de la agencia. No se puede deshacer.')) return;
    setBusy(true);
    setError(null);
    try {
      if (actual?.estado === 'fuera') await salir(db, false);
      await unirse(db, inv as DatosInvitacion, vNombre, vacio);
      await sincronizar(db).catch(() => undefined);
      navigate('/equipo', { replace: true });
    } catch (e) {
      setError(textoError(e, 'No se ha podido entrar en la agencia. Inténtalo otra vez.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="Unirse a una agencia" back="/">
      <section className="card" aria-label="Invitación">
        <h2>Te invitan a {inv.n}</h2>
        <p>Entrarás como <strong>{nombreRol(inv.r).toLowerCase()}</strong>. Verás y podrás cambiar los pisos, clientes, agenda y documentos de la agencia.</p>
        <ErrorBox message={error} />
        <TextField label="Tu nombre" value={vNombre} onChange={setNombre} autoComplete="name" />
        {!!misDatos && (
          <>
            <p className="small"><strong>En este móvil ya tienes {misDatos} {misDatos === 1 ? 'piso' : 'pisos'}.</strong></p>
            <label className="check">
              <input type="radio" name="datos" checked={!vacio} onChange={() => setVacio(false)} />
              <span>Llevarlos a la agencia (los verá todo el equipo)</span>
            </label>
            <label className="check">
              <input type="radio" name="datos" checked={vacio} onChange={() => setVacio(true)} />
              <span>Borrarlos de este móvil y empezar con los de la agencia</span>
            </label>
          </>
        )}
        <button type="button" className="btn primary block" onClick={entrar} disabled={busy || !vNombre.trim()}>{busy ? 'Entrando…' : `Entrar en ${inv.n}`}</button>
      </section>
    </Screen>
  );
}

/** Sincroniza al abrir la app, al volver a ella y cada minuto mientras está abierta. */
export function SincroEquipo() {
  useEffect(() => {
    const ir = () => {
      void db.equipo.get('conexion').then((c) => (c?.estado === 'activa' ? sincronizar(db) : undefined)).catch(() => undefined);
    };
    ir();
    const t = setInterval(() => document.visibilityState === 'visible' && ir(), 60_000);
    const v = () => document.visibilityState === 'visible' && ir();
    document.addEventListener('visibilitychange', v);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', v);
    };
  }, []);
  return null;
}

