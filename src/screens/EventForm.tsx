import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { deleteEvent, RepoError, saveEvent } from '../db/repo';
import { ErrorBox, SelectField, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { EVENT_LABELS } from '../lib/agenda';
import { isoToLocalInput, localInputToIso } from '../lib/dates';
import { syncReminders } from '../lib/avisos';
import { EVENT_KINDS, type AgendaEvent, type EventKind } from '../lib/types';

export default function EventForm() {
  const { id } = useParams();
  const existing = useLiveQuery(async () => (id ? (await db.eventos.get(id)) ?? null : null), [id]);
  const props = useLiveQuery(() => db.properties.orderBy('updatedAt').reverse().toArray(), []);
  if ((id && existing === undefined) || !props) return <Screen title="Cita" back="/agenda"><Loading /></Screen>;
  if (id && existing === null) return <NotFound what="La cita" back="/agenda" />;
  return <Inner key={id ?? 'nueva'} id={id} existing={existing ?? undefined} props={props.map((p) => ({ id: p.id, titulo: p.titulo }))} />;
}

function Inner({ id, existing, props }: { id?: string; existing?: AgendaEvent; props: { id: string; titulo: string }[] }) {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const [titulo, setTitulo] = useState(existing?.titulo ?? '');
  const [tipo, setTipo] = useState<EventKind>(existing?.tipo ?? 'visita');
  const [when, setWhen] = useState(existing ? isoToLocalInput(existing.startsAt) : sp.get('dia') ? `${sp.get('dia')}T10:00` : '');
  const [notas, setNotas] = useState(existing?.notas ?? '');
  const [propertyId, setPropertyId] = useState(existing?.propertyId ?? sp.get('piso') ?? '');
  const [errors, setErrors] = useState<{ titulo?: string; when?: string }>({});
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const iso = localInputToIso(when);
    const errs = { titulo: titulo.trim() ? undefined : 'Pon un título.', when: iso ? undefined : 'Indica fecha y hora.' };
    setErrors(errs);
    if (errs.titulo || errs.when || !iso) return;
    try {
      await saveEvent(db, { titulo: titulo.trim(), tipo, startsAt: iso, notas: notas.trim(), propertyId: propertyId || undefined, buyerId: existing?.buyerId }, id);
      void syncReminders();
      navigate('/agenda', { replace: true });
    } catch (err) {
      setError(err instanceof RepoError ? err.message : 'No se ha podido guardar.');
    }
  };

  const remove = async () => {
    if (!id || !window.confirm('¿Borrar esta cita?')) return;
    await deleteEvent(db, id);
    void syncReminders();
    navigate('/agenda', { replace: true });
  };

  const labels = Object.fromEntries(EVENT_KINDS.map((k) => [EVENT_LABELS[k], k])) as Record<string, EventKind>;
  return (
    <Screen title={id ? 'Editar cita' : 'Nueva cita'} back="/agenda">
      <form onSubmit={submit} noValidate className="list">
        <ErrorBox message={error} />
        <div className="card">
          <TextField label="Título *" value={titulo} onChange={setTitulo} error={errors.titulo} placeholder="Visita con María" />
          <SelectField label="Tipo" value={EVENT_LABELS[tipo]} onChange={(l) => setTipo(labels[l])} options={EVENT_KINDS.map((k) => EVENT_LABELS[k])} />
          <TextField label="Fecha y hora *" type="datetime-local" value={when} onChange={setWhen} error={errors.when} />
          <div className="field">
            <label htmlFor="ev-piso">Piso (opcional)</label>
            <select id="ev-piso" value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              <option value="">Ninguno</option>
              {props.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
            </select>
          </div>
          <TextArea label="Notas" value={notas} onChange={setNotas} />
          <p className="muted small">Recibirás un aviso 30 minutos antes.</p>
        </div>
        <button type="submit" className="btn primary block">Guardar cita</button>
        {id && <button type="button" className="btn danger block" onClick={remove}>Borrar cita</button>}
      </form>
    </Screen>
  );
}
