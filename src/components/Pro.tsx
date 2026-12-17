import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { cabe, contarUso } from '../db/limites';
import { esAndroid, esIos } from '../lib/nativo';
import { gestionarPro, LIMITE, mostrarPro, restaurarPro, simularGratis, textoLimite, usePro, type TipoLimite } from '../lib/pro';
import { ErrorBox } from './Fields';
import { Loading, Screen } from './Layout';

const textoSinVenta = () => (esAndroid() ? 'InmoAgente Pro llegará pronto a Android. Mientras, está en la app de iPhone.' : 'InmoAgente Pro está en la app de iPhone.');

/** Explica el límite y ofrece Pro (en la web no se vende: solo se explica). */
export function LimiteAviso({ tipo }: { tipo: TipoLimite }) {
  const [error, setError] = useState<string | null>(null);
  const ver = () => mostrarPro(textoLimite(tipo)).catch(() => setError('No se ha podido abrir la pantalla de suscripción. Inténtalo otra vez.'));
  return (
    <section className="card" aria-label="Límite de la versión gratis">
      <h2>Has llegado al límite gratis</h2>
      <p>{textoLimite(tipo)} Con InmoAgente Pro no hay límite.</p>
      <p className="muted small">Lo que ya has guardado sigue aquí: puedes verlo, enviarlo y hacer copias de seguridad.</p>
      <ErrorBox message={error} />
      {esIos()
        ? <button type="button" className="btn primary block" onClick={ver}>Ver InmoAgente Pro</button>
        : <p className="small">{textoSinVenta()}</p>}
    </section>
  );
}

/**
 * Solo deja entrar a una pantalla que crea algo si aún cabe. Se mira al entrar, no después:
 * quien empieza su último documento gratis lo termina aunque al guardarlo llegue al límite.
 */
export function ConHueco({ tipo, titulo, back, children }: { tipo: TipoLimite; titulo: string; back: string; children: ReactNode }) {
  const { pro } = usePro();
  const [entra, setEntra] = useState<boolean | null>(null);
  useEffect(() => {
    let vivo = true;
    void cabe(db, tipo).then((si) => vivo && setEntra((antes) => antes || si));
    return () => {
      vivo = false;
    };
  }, [tipo, pro]);
  if (entra) return children;
  return <Screen title={titulo} back={back}>{entra === null ? <Loading /> : <LimiteAviso tipo={tipo} />}</Screen>;
}

/** Línea de Inicio: cuánto queda gratis. */
export function UsoGratis() {
  const { pro, comprobado } = usePro();
  const uso = useLiveQuery(() => contarUso(db));
  if (pro || !comprobado || !uso) return null;
  return (
    <p className="muted small" style={{ textAlign: 'center' }}>
      Versión gratis: {uso.piso} de {LIMITE.piso} pisos y {uso.firma} de {LIMITE.firma} documentos. <Link to="/ajustes">InmoAgente Pro</Link>
    </p>
  );
}

/** Apartado de Ajustes: suscribirse, restaurar compras y gestionar la suscripción. */
export function AjustesPro() {
  const { pro, pruebas, simulandoGratis } = usePro();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const hacer = async (f: () => Promise<unknown>, fallo: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
    } catch {
      setMsg({ ok: false, text: fallo });
    } finally {
      setBusy(false);
    }
  };
  const restaurar = () => hacer(async () => {
    const r = await restaurarPro();
    if (r.pro) setMsg({ ok: true, text: 'Suscripción restaurada. Ya tienes InmoAgente Pro.' });
    else if (r.ok) setMsg({ ok: false, text: 'No hay ninguna suscripción activa en esta cuenta de Apple.' });
  }, 'No se han podido restaurar las compras. Comprueba la conexión.');
  return (
    <section className="card" aria-label="InmoAgente Pro">
      <h2>InmoAgente Pro</h2>
      {pro
        ? <p>Activo: pisos y documentos sin límite.</p>
        : <p>Versión gratis: {LIMITE.piso} pisos y {LIMITE.firma} documentos para firmar. Con Pro no hay límite.</p>}
      {msg && (msg.ok ? <div className="alert ok" role="status">{msg.text}</div> : <ErrorBox message={msg.text} />)}
      {!esIos() && !pro && <p className="muted small">{textoSinVenta()}</p>}
      {esIos() && (
        <>
          {pro
            ? <button type="button" className="btn secondary block" onClick={() => hacer(gestionarPro, 'No se ha podido abrir la suscripción.')} disabled={busy}>Gestionar la suscripción</button>
            : <button type="button" className="btn primary block" onClick={() => hacer(() => mostrarPro(), 'No se ha podido abrir la pantalla de suscripción.')} disabled={busy}>Ver InmoAgente Pro</button>}
          <button type="button" className="btn secondary block" onClick={restaurar} disabled={busy}>Restaurar compras</button>
        </>
      )}
      {pruebas && (
        <label className="check">
          <input type="checkbox" checked={simulandoGratis} onChange={(e) => hacer(() => simularGratis(e.target.checked), 'No se ha podido cambiar.')} />
          <span>Probar como usuario gratis (solo sale en la versión instalada desde Xcode).</span>
        </label>
      )}
    </section>
  );
}
