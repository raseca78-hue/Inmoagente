import { useEffect, useState, type FormEvent } from 'react';
import { copiarTexto } from '../lib/nativo';
import { useSearchParams } from 'react-router-dom';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Screen } from '../components/Layout';
import { makeFichaReturnLink, readCaptacionLink, validateFicha, type FichaErrors, type FichaPropietario } from '../lib/captacion';
import { parseEurosToCents, parsePositiveNumber } from '../lib/money';
import { RemoteError, waUrl } from '../lib/remote';
import { PROPERTY_TYPES, type AgentSnapshot, type PropertyType } from '../lib/types';

/** Formulario que abre el propietario con el enlace de captación del agente. No guarda nada en su móvil. */
export default function Captar() {
  const [search] = useSearchParams();
  const d = search.get('d') ?? '';
  const [agente, setAgente] = useState<AgentSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    readCaptacionLink(d).then(setAgente).catch((e) => setLoadError(e instanceof RemoteError ? e.message : 'No se ha podido abrir el enlace.'));
  }, [d]);
  if (loadError) return <Screen title="Vender o alquilar"><ErrorBox message={loadError} /></Screen>;
  if (!agente) return <Screen title="Vender o alquilar"><p className="muted" role="status">Cargando…</p></Screen>;
  return <Form agente={agente} />;
}

function Form({ agente }: { agente: AgentSnapshot }) {
  const nombreAgente = agente.nombreComercial || agente.titular;
  const [f, setF] = useState({
    operacion: 'venta' as 'venta' | 'alquiler', nombre: '', telefono: '', email: '', dni: '', tipo: 'Piso' as PropertyType,
    direccion: '', localidad: '', m2: '', habitaciones: '', banos: '', precio: '', descripcion: '', horario: '',
  });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<FichaErrors & Record<string, string | undefined>>({});
  const [ready, setReady] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const m2 = parsePositiveNumber(f.m2, { max: 100000, label: 'La superficie' });
    const hab = parsePositiveNumber(f.habitaciones, { integer: true, max: 50, label: 'Las habitaciones' });
    const banos = parsePositiveNumber(f.banos, { integer: true, max: 50, label: 'Los baños' });
    const precio = parseEurosToCents(f.precio);
    const base = {
      operacion: f.operacion, nombre: f.nombre.trim(), telefono: f.telefono.trim(), email: f.email.trim(), dni: f.dni.trim().toUpperCase(),
      tipo: f.tipo, direccion: f.direccion.trim(), localidad: f.localidad.trim(), descripcion: f.descripcion.trim(), horario: f.horario.trim(),
      ...(m2.ok && m2.value !== undefined ? { m2: m2.value } : {}), ...(hab.ok && hab.value !== undefined ? { habitaciones: hab.value } : {}),
      ...(banos.ok && banos.value !== undefined ? { banos: banos.value } : {}), ...(precio.ok && precio.cents !== undefined ? { precioCents: precio.cents } : {}),
    };
    const errs: Record<string, string | undefined> = { ...validateFicha(base, consent) };
    if (!m2.ok) errs.m2 = m2.error;
    if (!hab.ok) errs.habitaciones = hab.error;
    if (!banos.ok) errs.banos = banos.error;
    if (!precio.ok) errs.precio = precio.error;
    const clean = Object.fromEntries(Object.entries(errs).filter(([, v]) => v));
    setErrors(clean);
    if (Object.keys(clean).length > 0) {
      setError('Revise los campos marcados en rojo.');
      setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setError(null);
    try {
      const ficha: FichaPropietario = { ...base, id: crypto.randomUUID(), enviadoAt: new Date().toISOString() };
      const link = await makeFichaReturnLink(ficha);
      setReady(`Hola, soy ${ficha.nombre}. Quiero ${ficha.operacion === 'venta' ? 'vender' : 'alquilar'} mi ${ficha.tipo.toLowerCase()} en ${ficha.localidad}. Aquí tienes mis datos:\n\n${link}`);
      window.scrollTo(0, 0);
    } catch {
      setError('No se ha podido preparar el envío. Inténtelo de nuevo.');
    }
  };

  if (ready) {
    const copy = async () => {
      try {
        await copiarTexto(ready);
        setCopied(true);
      } catch {
        setError('No se ha podido copiar.');
      }
    };
    return (
      <Screen title="Vender o alquilar">
        <div className="alert ok" role="status">Datos preparados.</div>
        <div className="card">
          <strong>Último paso: envíelos a {nombreAgente}</strong>
          <p className="small" style={{ margin: 0 }}>Se abrirá WhatsApp con el mensaje preparado. Pulse enviar. Si quiere, mande después unas fotos del inmueble en el mismo chat.</p>
        </div>
        <a className="btn primary block" href={waUrl(agente.telefono, ready)} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
        <button type="button" className="btn secondary block" onClick={copy}>{copied ? 'Mensaje copiado' : 'Copiar mensaje'}</button>
        <ErrorBox message={error} />
      </Screen>
    );
  }

  return (
    <Screen title="Vender o alquilar">
      <p className="muted">{nombreAgente} le ayuda a {f.operacion === 'venta' ? 'vender' : 'alquilar'} su inmueble. Déjele estos datos y le contactará.</p>
      <form className="list" onSubmit={submit} noValidate>
        <div className="card">
          <div className="seg" role="group" aria-label="Qué quiere hacer">
            <label><input type="radio" name="op" checked={f.operacion === 'venta'} onChange={() => setF((x) => ({ ...x, operacion: 'venta' }))} />Vender</label>
            <label><input type="radio" name="op" checked={f.operacion === 'alquiler'} onChange={() => setF((x) => ({ ...x, operacion: 'alquiler' }))} />Alquilar</label>
          </div>
          <TextField label="Su nombre *" value={f.nombre} onChange={set('nombre')} error={errors.nombre} autoComplete="name" />
          <TextField label="Teléfono *" type="tel" inputMode="tel" value={f.telefono} onChange={set('telefono')} error={errors.telefono} autoComplete="tel" />
          <TextField label="Email" type="email" inputMode="email" value={f.email} onChange={set('email')} error={errors.email} autoComplete="email" />
          <TextField label="Cuándo prefiere que le llamen" value={f.horario} onChange={set('horario')} placeholder="Por las tardes" />
        </div>
        <div className="card">
          <h2>El inmueble</h2>
          <div className="field">
            <label htmlFor="tipo">Tipo</label>
            <select id="tipo" value={f.tipo} onChange={(e) => set('tipo')(e.target.value)}>
              {PROPERTY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <TextField label="Dirección *" value={f.direccion} onChange={set('direccion')} error={errors.direccion} autoComplete="street-address" />
          <TextField label="Localidad *" value={f.localidad} onChange={set('localidad')} error={errors.localidad} />
          <div className="grid2">
            <TextField label="Metros (m²)" value={f.m2} onChange={set('m2')} error={errors.m2} inputMode="decimal" />
            <TextField label="Habitaciones" value={f.habitaciones} onChange={set('habitaciones')} error={errors.habitaciones} inputMode="numeric" />
          </div>
          <div className="grid2">
            <TextField label="Baños" value={f.banos} onChange={set('banos')} error={errors.banos} inputMode="numeric" />
            <TextField label={f.operacion === 'venta' ? 'Precio que pide (€)' : 'Renta que pide (€/mes)'} value={f.precio} onChange={set('precio')} error={errors.precio} inputMode="decimal" />
          </div>
          <TextArea label="Cuéntenos cómo es" value={f.descripcion} onChange={set('descripcion')} />
        </div>
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setErrors((x) => ({ ...x, consentimiento: undefined })); }} />
          <span>Acepto que {agente.titular} trate estos datos para contactarme sobre {f.operacion === 'venta' ? 'la venta' : 'el alquiler'} de mi inmueble. Puedo pedir que los borre cuando quiera{agente.email ? ` escribiendo a ${agente.email}` : ''}.</span>
        </label>
        {errors.consentimiento && <span className="small" style={{ color: 'var(--danger)' }}>{errors.consentimiento}</span>}
        <ErrorBox message={error} />
        <button type="submit" className="btn primary block">Enviar mis datos a {nombreAgente}</button>
      </form>
    </Screen>
  );
}
