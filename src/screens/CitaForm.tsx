import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { saveCita } from '../db/citas';
import { RepoError } from '../db/repo';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { programarAvisos } from '../lib/avisos';
import { DURACIONES, horaDe, solapadas, tituloCita } from '../lib/agenda';
import { isoToLocalInput, localInputToIso } from '../lib/dates';
import { TIPOS_CITA, type Buyer, type Cita, type Property, type TipoCita } from '../lib/types';

/** Próxima hora en punto, hora de Madrid. */
function proximaHora(dia: string | null): string {
  const local = isoToLocalInput(new Date(Date.now() + 3_600_000).toISOString()).slice(0, 13) + ':00';
  return dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? (local.startsWith(dia) ? local : `${dia}T10:00`) : local;
}

const direccion = (p?: Property) => (p ? [p.direccion.trim(), p.localidad.trim()].filter(Boolean).join(', ') : '');

export default function CitaForm() {
  const { id } = useParams();
  const data = useLiveQuery(async () => ({
    cita: id ? (await db.citas.get(id)) ?? null : undefined,
    properties: await db.properties.orderBy('updatedAt').reverse().toArray(),
    buyers: await db.buyers.orderBy('nombre').toArray(),
  }), [id]);
  if (!data) return <Screen title="Cita"><Loading /></Screen>;
  if (data.cita === null) return <NotFound what="La cita" back="/agenda" />;
  return <Form key={id ?? 'nueva'} cita={data.cita} properties={data.properties} buyers={data.buyers} />;
}

function Form({ cita, properties, buyers }: { cita?: Cita; properties: Property[]; buyers: Buyer[] }) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const pisoSel = useId();
  const cliSel = useId();
  const durSel = useId();
  const pisoIni = properties.find((p) => p.id === search.get('piso'));
  const buyerIni = buyers.find((b) => b.id === search.get('comprador'));

  const [tipo, setTipo] = useState<TipoCita>(cita?.tipo ?? 'visita');
  const [propertyId, setPropertyId] = useState(cita?.propertyId ?? pisoIni?.id ?? '');
  const [buyerId, setBuyerId] = useState(cita?.buyerId ?? buyerIni?.id ?? '');
  const [when, setWhen] = useState(() => (cita ? isoToLocalInput(cita.inicio) : proximaHora(search.get('dia'))));
  const [dur, setDur] = useState(cita?.duracionMin ?? 30);
  const [titulo, setTitulo] = useState(cita?.titulo ?? '');
  const [lugar, setLugar] = useState(cita?.lugar ?? direccion(pisoIni));
  const [notas, setNotas] = useState(cita?.notas ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const property = properties.find((p) => p.id === propertyId);
  const buyer = buyers.find((b) => b.id === buyerId);
  const inicio = localInputToIso(when);
  const choques = useLiveQuery(async () => {
    if (!inicio) return [];
    const t = Date.parse(inicio);
    const cerca = await db.citas.where('inicio').between(new Date(t - 86_400_000).toISOString(), new Date(t + 86_400_000).toISOString()).toArray();
    const c = solapadas({ id: cita?.id, inicio, duracionMin: dur }, cerca);
    const [ps, bs] = await Promise.all([db.properties.bulkGet(c.map((x) => x.propertyId ?? '')), db.buyers.bulkGet(c.map((x) => x.buyerId ?? ''))]);
    return c.map((x, i) => `${horaDe(x.inicio)} ${tituloCita(x, ps[i], bs[i])}`);
  }, [inicio, dur, cita?.id]);

  const elegirPiso = (v: string) => {
    // El lugar se rellena solo, sin pisar lo que se haya escrito a mano
    if (!lugar.trim() || lugar === direccion(property)) setLugar(direccion(properties.find((p) => p.id === v)));
    setPropertyId(v);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!inicio) return setError('Indica el día y la hora.');
    setBusy(true);
    setError(null);
    try {
      const nuevo = await saveCita(db, { tipo, titulo, inicio, duracionMin: dur, lugar, notas, propertyId: propertyId || undefined, buyerId: buyerId || undefined }, cita?.id);
      void programarAvisos(db, true);
      navigate(`/agenda/${nuevo}`, { replace: true });
    } catch (err) {
      setError(err instanceof RepoError ? err.message : 'No se ha podido guardar la cita.');
      setBusy(false);
    }
  };

  return (
    <Screen title={cita ? 'Cambiar cita' : 'Nueva cita'} back={cita ? `/agenda/${cita.id}` : '/agenda'}>
      <form className="list" onSubmit={submit} noValidate>
        <div className="card">
          <div className="seg" role="group" aria-label="Tipo de cita">
            {TIPOS_CITA.map((t) => <label key={t.tipo}><input type="radio" name="tipo-cita" checked={tipo === t.tipo} onChange={() => setTipo(t.tipo)} />{t.nombre}</label>)}
          </div>
          <div className="field">
            <label htmlFor={pisoSel}>Piso</label>
            <select id={pisoSel} value={propertyId} onChange={(e) => elegirPiso(e.target.value)}>
              <option value="">Ninguno</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.titulo}{p.localidad ? ` · ${p.localidad}` : ''}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={cliSel}>Cliente</label>
            <select id={cliSel} value={buyerId} onChange={(e) => setBuyerId(e.target.value)}>
              <option value="">Ninguno</option>
              {buyers.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
          </div>
          <TextField label="Título" value={titulo} onChange={setTitulo} placeholder={property || buyer ? tituloCita({ tipo, titulo: '' }, property, buyer) : 'Café con el notario'} hint={property || buyer ? 'Si lo dejas vacío, se pone solo.' : undefined} />
        </div>
        <div className="card">
          <TextField label="Día y hora *" type="datetime-local" value={when} onChange={setWhen} />
          <div className="field">
            <label htmlFor={durSel}>Duración</label>
            <select id={durSel} value={dur} onChange={(e) => setDur(Number(e.target.value))}>
              {[...new Set([...DURACIONES, dur])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{d < 60 ? `${d} minutos` : d === 60 ? '1 hora' : `${(d / 60).toLocaleString('es-ES')} horas`}</option>)}
            </select>
          </div>
          {!!choques?.length && <div className="alert warn" role="status">Se pisa con: {choques.join('; ')}. Puedes guardarla igualmente.</div>}
          <TextField label="Lugar" value={lugar} onChange={setLugar} placeholder="Dirección o punto de encuentro" />
          <TextArea label="Notas" value={notas} onChange={setNotas} rows={2} dictado />
        </div>
        <ErrorBox message={error} />
        <button type="submit" className="btn primary block" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cita'}</button>
      </form>
    </Screen>
  );
}
