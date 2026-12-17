import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { RepoError, saveProperty } from '../db/repo';
import { ErrorBox, SelectField, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { centsToInput, parseEurosToCents, parsePositiveNumber } from '../lib/money';
import { checkEmail, checkNif, checkPhone, clean, type FieldErrors } from '../lib/validation';
import { PROPERTY_TYPES, type Property, type PropertyType } from '../lib/types';

interface FormState {
  titulo: string; tipo: PropertyType; direccion: string; localidad: string; precio: string; m2: string;
  habitaciones: string; banos: string; descripcion: string;
  ownerNombre: string; ownerDni: string; ownerTelefono: string; ownerEmail: string;
}

const EMPTY: FormState = {
  titulo: '', tipo: 'Piso', direccion: '', localidad: '', precio: '', m2: '', habitaciones: '', banos: '', descripcion: '',
  ownerNombre: '', ownerDni: '', ownerTelefono: '', ownerEmail: '',
};

function fromProperty(p: Property): FormState {
  return {
    titulo: p.titulo, tipo: p.tipo, direccion: p.direccion, localidad: p.localidad, precio: centsToInput(p.precioCents),
    m2: p.m2?.toString().replace('.', ',') ?? '', habitaciones: p.habitaciones?.toString() ?? '', banos: p.banos?.toString() ?? '',
    descripcion: p.descripcion, ownerNombre: p.propietario.nombre, ownerDni: p.propietario.dni,
    ownerTelefono: p.propietario.telefono, ownerEmail: p.propietario.email,
  };
}

export default function PropertyForm() {
  const { id } = useParams();
  const existing = useLiveQuery(async () => (id ? (await db.properties.get(id)) ?? null : null), [id]);
  if (id && existing === undefined) return <Screen title="Editar piso"><Loading /></Screen>;
  if (id && existing === null) return <NotFound what="El piso" back="/pisos" />;
  return <PropertyFormInner key={id ?? 'nuevo'} id={id} initial={existing ? fromProperty(existing) : EMPTY} />;
}

function PropertyFormInner({ id, initial }: { id?: string; initial: FormState }) {
  const navigate = useNavigate();
  const [f, setF] = useState<FormState>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormState>(k: K) => (v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const precio = parseEurosToCents(f.precio);
    const m2 = parsePositiveNumber(f.m2, { max: 100_000, label: 'La superficie' });
    const hab = parsePositiveNumber(f.habitaciones, { integer: true, max: 50, label: 'Las habitaciones' });
    const banos = parsePositiveNumber(f.banos, { integer: true, max: 50, label: 'Los baños' });
    const errs = clean({
      titulo: f.titulo.trim() ? undefined : 'Pon un título (p. ej. «Apartamento con terraza»).',
      direccion: f.direccion.trim() ? undefined : 'Indica la dirección.',
      precio: precio.ok ? undefined : precio.error,
      m2: m2.ok ? undefined : m2.error,
      habitaciones: hab.ok ? undefined : hab.error,
      banos: banos.ok ? undefined : banos.error,
      ownerDni: checkNif(f.ownerDni),
      ownerTelefono: checkPhone(f.ownerTelefono),
      ownerEmail: checkEmail(f.ownerEmail),
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !precio.ok || !m2.ok || !hab.ok || !banos.ok) {
      setFormError('Revisa los campos marcados.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const savedId = await saveProperty(
        db,
        {
          titulo: f.titulo.trim(), tipo: f.tipo, direccion: f.direccion.trim(), localidad: f.localidad.trim(),
          precioCents: precio.cents, m2: m2.value, habitaciones: hab.value, banos: banos.value, descripcion: f.descripcion.trim(),
          propietario: { nombre: f.ownerNombre.trim(), dni: f.ownerDni.trim().toUpperCase(), telefono: f.ownerTelefono.trim(), email: f.ownerEmail.trim() },
        },
        id,
      );
      navigate(`/pisos/${savedId}`, { replace: true });
    } catch (err) {
      setFormError(err instanceof RepoError ? err.message : 'No se ha podido guardar. Inténtalo de nuevo.');
      setSaving(false);
    }
  };

  return (
    <Screen title={id ? 'Editar piso' : 'Captar piso'} back={id ? `/pisos/${id}` : '/pisos'}>
      <form onSubmit={submit} noValidate className="list">
        <ErrorBox message={formError} />
        <div className="card">
          <h2>El inmueble</h2>
          <TextField label="Título *" value={f.titulo} onChange={set('titulo')} error={errors.titulo} placeholder="Apartamento con terraza" />
          <SelectField label="Tipo" value={f.tipo} onChange={set('tipo')} options={PROPERTY_TYPES} />
          <TextField label="Dirección *" value={f.direccion} onChange={set('direccion')} error={errors.direccion} autoComplete="street-address" />
          <TextField label="Localidad" value={f.localidad} onChange={set('localidad')} />
          <TextField label="Precio (€)" value={f.precio} onChange={set('precio')} error={errors.precio} inputMode="decimal" />
          <div className="grid2">
            <TextField label="m²" value={f.m2} onChange={set('m2')} error={errors.m2} inputMode="decimal" />
            <TextField label="Habitaciones" value={f.habitaciones} onChange={set('habitaciones')} error={errors.habitaciones} inputMode="numeric" />
          </div>
          <div className="grid2">
            <TextField label="Baños" value={f.banos} onChange={set('banos')} error={errors.banos} inputMode="numeric" />
          </div>
          <TextArea label="Descripción" value={f.descripcion} onChange={set('descripcion')} dictado />
        </div>
        <div className="card">
          <h2>Propietario</h2>
          <p className="muted small">Para la nota de encargo hacen falta nombre y DNI/NIE.</p>
          <TextField label="Nombre y apellidos" value={f.ownerNombre} onChange={set('ownerNombre')} autoComplete="off" />
          <TextField label="DNI / NIE / CIF" value={f.ownerDni} onChange={set('ownerDni')} error={errors.ownerDni} autoCapitalize="characters" autoComplete="off" />
          <TextField label="Teléfono" value={f.ownerTelefono} onChange={set('ownerTelefono')} error={errors.ownerTelefono} inputMode="tel" autoComplete="off" />
          <TextField label="Email" value={f.ownerEmail} onChange={set('ownerEmail')} error={errors.ownerEmail} inputMode="email" autoComplete="off" />
        </div>
        <button type="submit" className="btn primary block" disabled={saving}>{saving ? 'Guardando…' : 'Guardar piso'}</button>
      </form>
    </Screen>
  );
}
