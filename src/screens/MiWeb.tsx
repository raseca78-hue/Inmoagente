import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { EnlaceDeWeb, EstadoDeWeb } from '../components/EnMiWeb';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { db } from '../db/db';
import { enAgencia } from '../db/limites';
import { getSettings, RepoError } from '../db/repo';
import { borrarWeb, crearWeb, guardarTextosWeb, type TextosWeb } from '../db/web';
import { esIos } from '../lib/nativo';
import { mostrarPro, usePro } from '../lib/pro';
import type { AgentSettings } from '../lib/types';
import { enlaceWeb, faltaParaWeb, GASTOS_POR_DEFECTO, nombreEstado, tituloWeb, WEBS_URL } from '../lib/web';
import { aSlug, COLORES_WEB, slugValido, type ColorWeb } from '../lib/web-tipos';

const COLORES: Record<ColorWeb, [string, string]> = { verde: ['Verde', '#24382E'], azul: ['Azul', '#1F3557'], granate: ['Granate', '#5B2333'], grafito: ['Grafito', '#2B2D31'] };

/** Web propia del agente: crearla, cambiar sus textos y ver lo publicado. */
export default function MiWeb() {
  const { pro } = usePro();
  const data = useLiveQuery(async () => ({ s: await getSettings(db), agencia: await enAgencia(db), pisos: await db.properties.filter((p) => !!p.web).toArray() }));
  if (!data) return <Screen title="Mi web" back="/ajustes"><Loading /></Screen>;
  const { s, agencia, pisos } = data;
  if (!s.web) return <Screen title="Mi web" back="/ajustes"><Crear s={s} permitido={pro || agencia} /></Screen>;
  const mios = pisos.filter((p) => p.web?.slug === s.web!.slug);
  return (
    <Screen title="Mi web" back="/ajustes">
      <section className="card" aria-label="Enlace de mi web">
        <h2>{s.nombreComercial}</h2>
        <EnlaceDeWeb url={enlaceWeb(s.web.slug)} mensaje={`Mira los pisos de ${s.nombreComercial}:`} />
        <EstadoDeWeb />
      </section>
      <section className="list" aria-label="Pisos publicados">
        <h2>Pisos publicados ({mios.length})</h2>
        {mios.length === 0 && <p className="muted small">Abre un piso y pulsa «Publicar en mi web».</p>}
        {mios.map((p) => (
          <Link key={p.id} to={`/pisos/${p.id}`} className="card-link"><div className="card"><div className="row"><strong>{p.web!.titulo || tituloWeb(p)}</strong><span className={`badge ${p.web!.estado === 'disponible' ? 'ok' : 'warn'}`}>{nombreEstado(p.web!.estado, p.operacion)}</span></div></div></Link>
        ))}
        <Link to="/pisos" className="btn secondary block">Ir a mis pisos</Link>
      </section>
      <Textos key={JSON.stringify(s.web)} inicial={s.web} />
      <Quitar />
    </Screen>
  );
}

function Campos({ t, set }: { t: TextosWeb; set: (t: TextosWeb) => void }) {
  return (
    <>
      <TextField label="Frase de la portada" value={t.lema} onChange={(lema) => set({ ...t, lema })} maxLength={80} />
      <TextArea label="Presentación corta" value={t.intro} onChange={(intro) => set({ ...t, intro: intro.slice(0, 300) })} rows={2} placeholder="Qué vendes y en qué zona" />
      <TextArea label="Quiénes somos (opcional)" value={t.sobre} onChange={(sobre) => set({ ...t, sobre: sobre.slice(0, 1500) })} rows={4} />
      <TextArea label="Gastos y honorarios" value={t.gastos} onChange={(gastos) => set({ ...t, gastos: gastos.slice(0, 300) })} rows={2} />
      <p className="muted small">Este texto sale junto al precio de cada piso. Ajústalo a cómo cobras tú.</p>
      <fieldset className="colores"><legend>Color</legend>
        {COLORES_WEB.map((c) => (
          <label key={c}><input type="radio" name="color-web" checked={t.color === c} onChange={() => set({ ...t, color: c })} /><span style={{ background: COLORES[c][1] }} aria-hidden="true" />{COLORES[c][0]}</label>
        ))}
      </fieldset>
    </>
  );
}

function Crear({ s, permitido }: { s: AgentSettings; permitido: boolean }) {
  const [slug, setSlug] = useState(aSlug(s.nombreComercial));
  const [t, setT] = useState<TextosWeb>({ lema: 'Casas y pisos en venta y alquiler', intro: s.localidad ? `Trabajamos en ${s.localidad} y alrededores.` : '', sobre: '', gastos: GASTOS_POR_DEFECTO, color: 'verde' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = faltaParaWeb(s);

  if (!permitido) {
    return (
      <section className="card">
        <h2>Tu web, incluida en Pro</h2>
        <p>Una página con tus pisos y un enlace para cada uno. La publicas y la cambias desde la app.</p>
        {esIos()
          ? <button type="button" className="btn primary block" onClick={() => mostrarPro('Tu web propia va incluida en Pro.').catch(() => setError('No se ha podido abrir la pantalla de suscripción.'))}>Ver InmoAgente Pro</button>
          : <p className="muted small">InmoAgente Pro está en la app de iPhone.</p>}
        <ErrorBox message={error} />
      </section>
    );
  }
  if (faltan.length) {
    return (
      <section className="card">
        <h2>Antes, completa tus datos</h2>
        <p>Falta: {faltan.join(', ')}.</p>
        <p className="muted small">El aviso legal de una web tiene que decir de quién es. El titular y el NIF solo salen ahí y en la política de privacidad.</p>
        <Link to="/ajustes" className="btn primary block">Ir a Ajustes</Link>
      </section>
    );
  }
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!t.lema.trim()) return setError('Escribe la frase de la portada.');
    setBusy(true);
    try {
      await crearWeb(db, slug, t);
    } catch (x) {
      setError(x instanceof RepoError ? x.message : 'No se ha podido crear la web. Inténtalo otra vez.');
      setBusy(false);
    }
  };
  return (
    <form className="list" onSubmit={enviar} noValidate>
      <section className="card">
        <p>Será una página pública con tu nombre comercial, tu teléfono, tu email y los pisos que tú elijas.</p>
        <TextField label="Dirección de la web" value={slug} onChange={(v) => setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, ''))} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false}
          error={slug && !slugValido(slug) ? 'Entre 3 y 40 letras, números o guiones.' : undefined} hint={`${WEBS_URL.replace(/^https?:\/\//, '')}/${slug || 'tu-nombre'}. No se puede cambiar después.`} />
        <Campos t={t} set={setT} />
        {!s.logoPng && <p className="muted small">Si pones tu logo en <Link to="/ajustes">Ajustes</Link>, saldrá en la cabecera.</p>}
        <ErrorBox message={error} />
        <button type="submit" className="btn primary block" disabled={busy || !slugValido(slug)}>{busy ? 'Creando…' : 'Crear mi web'}</button>
      </section>
    </form>
  );
}

function Textos({ inicial }: { inicial: TextosWeb }) {
  const [t, setT] = useState<TextosWeb>({ lema: inicial.lema, intro: inicial.intro, sobre: inicial.sobre, gastos: inicial.gastos, color: inicial.color });
  const [error, setError] = useState<string | null>(null);
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!t.lema.trim()) return setError('Escribe la frase de la portada.');
    setError(null);
    await guardarTextosWeb(db, t).catch(() => setError('No se han podido guardar los cambios.'));
  };
  return (
    <details className="card">
      <summary><strong>Cambiar textos y color</strong></summary>
      <form className="list" onSubmit={guardar} noValidate style={{ marginTop: 10 }}>
        <Campos t={t} set={setT} />
        <p className="muted small">El logo, el teléfono y los demás datos se cambian en <Link to="/ajustes">Ajustes</Link>.</p>
        <ErrorBox message={error} />
        <button type="submit" className="btn primary block">Guardar</button>
      </form>
    </details>
  );
}

function Quitar() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const quitar = async () => {
    if (!window.confirm('¿Quitar tu web de internet? Los enlaces que has enviado dejarán de funcionar. Tus pisos siguen en la app.')) return;
    setBusy(true);
    try {
      await borrarWeb(db);
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido quitar.');
      setBusy(false);
    }
  };
  return (
    <>
      <ErrorBox message={error} />
      <button type="button" className="btn danger block" disabled={busy} onClick={quitar}>Quitar mi web de internet</button>
    </>
  );
}
