import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { getValoracion, saveValoracion } from '../db/valoraciones';
import { agentReady, agentSnapshot, getSettings, RepoError, saveProperty } from '../db/repo';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconShare, IconX } from '../components/icons';
import { shareOrDownload } from '../lib/browser';
import { formatCents, parseEurosToCents, parsePositiveNumber } from '../lib/money';
import { busquedasPortales, calcularValoracion, MIN_TESTIGOS } from '../lib/valoracion';
import type { AgentSettings, Property, Testigo, Valoracion } from '../lib/types';

export default function ValoracionScreen() {
  const { id = '' } = useParams();
  const data = useLiveQuery(async () => {
    const p = await db.properties.get(id);
    if (!p) return null;
    const propios = (await db.properties.toArray()).filter((x) => x.id !== id && x.precioCents && x.m2 && x.localidad.trim().toLowerCase() === p.localidad.trim().toLowerCase());
    return { p, v: (await getValoracion(db, id)) ?? null, settings: await getSettings(db), propios };
  }, [id]);
  if (data === undefined) return <Screen title="Valoración" back={`/pisos/${id}`}><Loading /></Screen>;
  if (data === null) return <NotFound what="El piso" back="/pisos" />;
  return <Editor key={data.v?.updatedAt ?? 'nueva'} p={data.p} v={data.v} settings={data.settings} propios={data.propios} />;
}

const nuevoId = () => crypto.randomUUID();

function Editor({ p, v, settings, propios }: { p: Property; v: Valoracion | null; settings: AgentSettings; propios: Property[] }) {
  const [operacion, setOperacion] = useState<'venta' | 'alquiler'>(v?.operacion ?? (/alquiler/i.test(p.titulo) ? 'alquiler' : 'venta'));
  const [m2, setM2] = useState(v ? String(v.m2).replace('.', ',') : p.m2 !== undefined ? String(p.m2).replace('.', ',') : '');
  const [testigos, setTestigos] = useState<Testigo[]>(v?.testigos ?? []);
  const [descuento, setDescuento] = useState(String(v?.descuentoPct ?? (operacion === 'venta' ? 5 : 0)));
  const [notas, setNotas] = useState(v?.notas ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Testigo nuevo
  const [t, setT] = useState({ origen: '', precio: '', m2: '', hab: '', comparado: 'similar' as Testigo['comparado'] });
  const [tErr, setTErr] = useState<Record<string, string>>({});

  const m2n = parsePositiveNumber(m2, { required: true, max: 100000, label: 'Los metros' });
  const desc = parsePositiveNumber(descuento, { max: 50, label: 'La rebaja' });
  const resultado = m2n.ok && desc.ok ? calcularValoracion({ operacion, m2: m2n.value ?? 0, testigos, descuentoPct: desc.value ?? 0 }) : null;
  const sufijo = operacion === 'alquiler' ? '/mes' : '';

  const addTestigo = (e: FormEvent) => {
    e.preventDefault();
    const precio = parseEurosToCents(t.precio, { required: true });
    const tm2 = parsePositiveNumber(t.m2, { required: true, max: 100000, label: 'Los metros' });
    const hab = parsePositiveNumber(t.hab, { integer: true, max: 50, label: 'Las habitaciones' });
    const errs: Record<string, string> = {};
    if (!precio.ok) errs.precio = precio.error;
    else if (!precio.cents) errs.precio = 'Indica el precio.';
    if (!tm2.ok) errs.m2 = tm2.error;
    else if (!tm2.value) errs.m2 = 'Indica los metros.';
    if (!hab.ok) errs.hab = hab.error;
    setTErr(errs);
    if (Object.keys(errs).length || !precio.ok || !tm2.ok || !hab.ok) return;
    setTestigos((ts) => [...ts, {
      id: nuevoId(), origen: t.origen.trim(), precioCents: precio.cents!, m2: tm2.value!, comparado: t.comparado,
      ...(hab.value !== undefined ? { habitaciones: hab.value } : {}),
    }]);
    setT({ origen: '', precio: '', m2: '', hab: '', comparado: 'similar' });
    setOk(null);
  };

  const addPropio = (x: Property) => {
    if (testigos.some((y) => y.propertyId === x.id)) return;
    setTestigos((ts) => [...ts, { id: nuevoId(), origen: `Mi cartera: ${x.titulo}`, precioCents: x.precioCents!, m2: x.m2!, comparado: 'similar', propertyId: x.id, ...(x.habitaciones !== undefined ? { habitaciones: x.habitaciones } : {}) }]);
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    setOk(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof RepoError ? e.message : 'No se ha podido completar.');
    } finally {
      setBusy(false);
    }
  };
  const input = () => {
    if (!m2n.ok || !m2n.value) throw new RepoError(m2n.ok ? 'Indica los metros del piso.' : m2n.error);
    if (!desc.ok) throw new RepoError(desc.error);
    return { operacion, m2: m2n.value, testigos, descuentoPct: desc.value ?? 0, notas };
  };
  const save = () => run(async () => {
    await saveValoracion(db, p.id, input());
    setOk('Valoración guardada.');
  });
  const pdf = () => run(async () => {
    if (!resultado) throw new RepoError(`Añade al menos ${MIN_TESTIGOS} comparables.`);
    if (!agentReady(settings)) throw new RepoError('Completa tus datos de agente en Ajustes: salen en el informe.');
    await saveValoracion(db, p.id, input());
    const saved = (await getValoracion(db, p.id))!;
    const { buildValoracionPdf, valoracionPdfName } = await import('../lib/valoracion-pdf');
    await shareOrDownload(buildValoracionPdf(p, saved, resultado, agentSnapshot(settings), settings.logoPng).output('blob'), valoracionPdfName(p), `Valoración ${p.titulo}`);
  });
  const usarPrecio = () => run(async () => {
    if (!resultado) return;
    await saveValoracion(db, p.id, input());
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = p;
    await saveProperty(db, { ...rest, precioCents: resultado.valorCents }, p.id);
    setOk(`Precio del piso cambiado a ${formatCents(resultado.valorCents)}.`);
  });

  const portales = busquedasPortales({ operacion, tipo: p.tipo, localidad: p.localidad || p.direccion, habitaciones: p.habitaciones, m2: m2n.ok ? m2n.value : undefined });

  return (
    <Screen title="Valoración" back={`/pisos/${p.id}`}>
      <p className="muted">{p.titulo}{p.localidad ? ` · ${p.localidad}` : ''}</p>
      <section className="card" aria-label="Datos del piso">
        <div className="seg" role="group" aria-label="Operación">
          <label><input type="radio" name="op" checked={operacion === 'venta'} onChange={() => setOperacion('venta')} />Venta</label>
          <label><input type="radio" name="op" checked={operacion === 'alquiler'} onChange={() => setOperacion('alquiler')} />Alquiler</label>
        </div>
        <div className="grid2">
          <TextField label="Metros del piso (m²)" value={m2} onChange={(x) => { setM2(x); setOk(null); }} error={m2.trim() && !m2n.ok ? m2n.error : undefined} inputMode="decimal" />
          <TextField label="Rebaja por negociar (%)" value={descuento} onChange={(x) => { setDescuento(x); setOk(null); }} error={!desc.ok ? desc.error : undefined} inputMode="decimal" hint="Los anuncios suelen cerrarse algo por debajo." />
        </div>
      </section>

      <section className="card" aria-label="Buscar comparables">
        <h2>Buscar comparables</h2>
        <p className="small" style={{ margin: 0 }}>Abre la búsqueda ya filtrada en cada portal, elige de 3 a 6 inmuebles parecidos y apunta abajo su precio y sus metros.</p>
        <div className="btn-row">
          {portales.map((x) => <a key={x.portal} className="btn secondary" href={x.url} target="_blank" rel="noopener noreferrer">{x.portal}</a>)}
        </div>
        {propios.length > 0 && (
          <div className="list">
            <span className="small"><strong>De tu cartera en {p.localidad}:</strong></span>
            {propios.map((x) => (
              <button key={x.id} type="button" className="btn secondary block" onClick={() => addPropio(x)} disabled={testigos.some((y) => y.propertyId === x.id)}>
                {x.titulo} · {formatCents(x.precioCents!)} · {x.m2} m²
              </button>
            ))}
          </div>
        )}
      </section>

      <form className="card" onSubmit={addTestigo} noValidate aria-label="Añadir comparable">
        <h2>Añadir comparable</h2>
        <TextField label="Enlace o descripción" value={t.origen} onChange={(x) => setT({ ...t, origen: x })} placeholder="Idealista, calle Real 12" />
        <div className="grid2">
          <TextField label={operacion === 'venta' ? 'Precio (€)' : 'Renta (€/mes)'} value={t.precio} onChange={(x) => { setT({ ...t, precio: x }); setTErr({ ...tErr, precio: '' }); }} error={tErr.precio || undefined} inputMode="decimal" />
          <TextField label="Metros (m²)" value={t.m2} onChange={(x) => { setT({ ...t, m2: x }); setTErr({ ...tErr, m2: '' }); }} error={tErr.m2 || undefined} inputMode="decimal" />
        </div>
        <div className="grid2">
          <TextField label="Habitaciones" value={t.hab} onChange={(x) => setT({ ...t, hab: x })} error={tErr.hab || undefined} inputMode="numeric" />
          <div className="field">
            <label htmlFor="comp">Frente a este piso</label>
            <select id="comp" value={t.comparado} onChange={(e) => setT({ ...t, comparado: e.target.value as Testigo['comparado'] })}>
              <option value="similar">Similar</option>
              <option value="mejor">Mejor (−10 %)</option>
              <option value="peor">Peor (+10 %)</option>
            </select>
          </div>
        </div>
        <button type="submit" className="btn secondary block">Añadir comparable</button>
      </form>

      <section className="list" aria-label="Comparables">
        <h2>Comparables ({testigos.length})</h2>
        {testigos.length === 0 && <p className="muted">Añade al menos {MIN_TESTIGOS} para calcular el precio.</p>}
        {testigos.map((x) => {
          const calc = resultado?.testigos.find((c) => c.testigo.id === x.id);
          return (
            <div key={x.id} className="card" data-testid="testigo">
              <div className="row">
                <strong className="small" style={{ overflowWrap: 'anywhere' }}>{x.origen || 'Sin descripción'}</strong>
                <button type="button" className="link-btn danger" aria-label={`Quitar ${x.origen || 'comparable'}`} onClick={() => setTestigos((ts) => ts.filter((y) => y.id !== x.id))}><IconX /></button>
              </div>
              <span className="muted small">
                {formatCents(x.precioCents)}{sufijo} · {x.m2.toLocaleString('es-ES')} m²{x.habitaciones !== undefined ? ` · ${x.habitaciones} hab.` : ''} · {x.comparado}
                {calc ? ` · ${formatCents(calc.eurM2Cents)}/m² ajustado` : ''}
              </span>
              {calc?.atipico && <span className="badge warn">Muy distinto del resto: no se usa</span>}
            </div>
          );
        })}
      </section>

      {resultado ? (
        <section className="card result" aria-label="Resultado">
          <span className="muted small">{operacion === 'venta' ? 'Precio recomendado' : 'Renta recomendada'}</span>
          <strong className="big" data-testid="valor">{formatCents(resultado.valorCents)}{sufijo}</strong>
          <span className="small">Horquilla: {formatCents(resultado.minCents)} – {formatCents(resultado.maxCents)}{sufijo} · {formatCents(resultado.eurM2Cents)}/m²{sufijo}</span>
          <span className="muted small">Con {resultado.usados} comparables. Orientativo, no es una tasación oficial.</span>
          {p.precioCents !== undefined && operacion === 'venta' && (
            <span className="small">Precio actual del piso: {formatCents(p.precioCents)} ({p.precioCents > resultado.maxCents ? 'por encima de la horquilla' : p.precioCents < resultado.minCents ? 'por debajo de la horquilla' : 'dentro de la horquilla'})</span>
          )}
        </section>
      ) : testigos.length > 0 && <div className="alert warn">Faltan {Math.max(0, MIN_TESTIGOS - testigos.length)} comparables{!m2n.ok || !m2n.value ? ' y los metros del piso' : ''} para calcular.</div>}

      <TextArea label="Observaciones para el informe (opcional)" value={notas} onChange={setNotas} rows={2} dictado />
      <ErrorBox message={msg} />
      {ok && <div className="alert ok" role="status">{ok}</div>}
      <button type="button" className="btn primary block" onClick={pdf} disabled={busy || !resultado}><IconShare />Informe en PDF para el propietario</button>
      <div className="btn-row">
        <button type="button" className="btn secondary" onClick={save} disabled={busy}>Guardar</button>
        {operacion === 'venta' && <button type="button" className="btn secondary" onClick={usarPrecio} disabled={busy || !resultado}>Usar como precio</button>}
      </div>
      {!agentReady(settings) && <p className="muted small">Para el informe necesitas tus datos en <Link to="/ajustes">Ajustes</Link>.</p>}
      {v && <p className="muted small">Guardada por última vez el {new Date(v.updatedAt).toLocaleDateString('es-ES')}.</p>}
    </Screen>
  );
}
