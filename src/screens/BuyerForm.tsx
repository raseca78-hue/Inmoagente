import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { RepoError, saveBuyer } from '../db/repo';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { centsToInput, parseEurosToCents, parsePositiveNumber } from '../lib/money';
import type { Operation } from '../lib/types';
import { checkEmail, checkNif, checkPhone, clean, type FieldErrors } from '../lib/validation';

const EMPTY = { nombre: '', dni: '', telefono: '', email: '', zonas: '', habMin: '', presupuesto: '', notas: '', anuncio: '' };

type BuyerFormState = typeof EMPTY & { operacion: Operation };
const EMPTY_STATE: BuyerFormState = { ...EMPTY, operacion: 'venta' };

export default function BuyerForm() {
  const { id } = useParams();
  const prefill = (useLocation().state as { prefill?: Partial<BuyerFormState> } | null)?.prefill;
  const existing = useLiveQuery(async () => (id ? (await db.buyers.get(id)) ?? null : null), [id]);
  if (id && existing === undefined) return <Screen title="Editar comprador"><Loading /></Screen>;
  if (id && existing === null) return <NotFound what="El comprador" back="/compradores" />;
  const initial: BuyerFormState = existing
    ? {
        nombre: existing.nombre, dni: existing.dni, telefono: existing.telefono, email: existing.email, zonas: existing.zonas,
        habMin: existing.habMin?.toString() ?? '', presupuesto: centsToInput(existing.presupuestoMaxCents), notas: existing.notas,
        anuncio: existing.anuncio ?? '', operacion: existing.operacion ?? 'venta',
      }
    : { ...EMPTY_STATE, ...prefill };
  return <BuyerFormInner key={id ?? 'nuevo'} id={id} initial={initial} />;
}

function BuyerFormInner({ id, initial }: { id?: string; initial: BuyerFormState }) {
  const [search] = useSearchParams();
  const returnTo = search.get('volver');
  const navigate = useNavigate();
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (k: keyof typeof EMPTY) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const hab = parsePositiveNumber(f.habMin, { integer: true, max: 50, label: 'Las habitaciones' });
    const pres = parseEurosToCents(f.presupuesto);
    const errs = clean({
      nombre: f.nombre.trim() ? undefined : 'Indica el nombre.',
      dni: checkNif(f.dni),
      telefono: checkPhone(f.telefono),
      email: checkEmail(f.email),
      habMin: hab.ok ? undefined : hab.error,
      presupuesto: pres.ok ? undefined : pres.error,
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !hab.ok || !pres.ok) {
      setFormError('Revisa los campos marcados.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const savedId = await saveBuyer(
        db,
        {
          nombre: f.nombre.trim(), dni: f.dni.trim().toUpperCase(), telefono: f.telefono.trim(), email: f.email.trim(),
          operacion: f.operacion, anuncio: f.anuncio.trim() || undefined,
          zonas: f.zonas.trim(), habMin: hab.value, presupuestoMaxCents: pres.cents, notas: f.notas.trim(),
        },
        id,
      );
      if (returnTo?.startsWith('/visitas/nueva')) {
        const sep = returnTo.includes('?') ? '&' : '?';
        navigate(`${returnTo}${sep}comprador=${savedId}`, { replace: true });
      } else {
        navigate(`/compradores/${savedId}`, { replace: true });
      }
    } catch (err) {
      setFormError(err instanceof RepoError ? err.message : 'No se ha podido guardar. Inténtalo de nuevo.');
      setSaving(false);
    }
  };

  return (
    <Screen title={id ? 'Editar comprador' : 'Nuevo comprador'} back={id ? `/compradores/${id}` : returnTo ?? '/compradores'}>
      <form onSubmit={submit} noValidate className="list">
        <ErrorBox message={formError} />
        <div className="card">
          <TextField label="Nombre y apellidos *" value={f.nombre} onChange={set('nombre')} error={errors.nombre} autoComplete="off" />
          <TextField label="DNI / NIE" value={f.dni} onChange={set('dni')} error={errors.dni} hint="Recomendable para la hoja de visita." autoCapitalize="characters" autoComplete="off" />
          <TextField label="Teléfono" value={f.telefono} onChange={set('telefono')} error={errors.telefono} inputMode="tel" autoComplete="off" />
          <TextField label="Email" value={f.email} onChange={set('email')} error={errors.email} inputMode="email" autoComplete="off" />
        </div>
        <div className="card">
          <h2>Qué busca</h2>
          <div role="group" aria-label="Operación" style={{ display: 'flex', gap: 8 }}>
            {(['venta', 'alquiler'] as const).map((o) => (
              <button key={o} type="button" className={`btn ${f.operacion === o ? 'primary' : 'secondary'}`} style={{ flex: 1 }}
                aria-pressed={f.operacion === o} onClick={() => setF((s) => ({ ...s, operacion: o }))}>{o === 'venta' ? 'Comprar' : 'Alquilar'}</button>
            ))}
          </div>
          <TextField label="Zonas" value={f.zonas} onChange={set('zonas')} placeholder="Zahara, Atlanterra" />
          <div className="grid2">
            <TextField label="Habitaciones mín." value={f.habMin} onChange={set('habMin')} error={errors.habMin} inputMode="numeric" />
            <TextField label={f.operacion === 'alquiler' ? 'Renta máx. al mes (€)' : 'Presupuesto máx. (€)'} value={f.presupuesto} onChange={set('presupuesto')} error={errors.presupuesto} inputMode="decimal" />
          </div>
          <TextField label="Anuncio por el que preguntó" value={f.anuncio} onChange={set('anuncio')} placeholder="Enlace o referencia (Idealista…)" autoComplete="off" />
          <TextArea label="Notas" value={f.notas} onChange={set('notas')} dictado />
        </div>
        <button type="submit" className="btn primary block" disabled={saving}>{saving ? 'Guardando…' : 'Guardar comprador'}</button>
      </form>
    </Screen>
  );
}
