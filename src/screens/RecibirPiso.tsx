import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { addActividad } from '../db/actividades';
import { exigirHueco, LimiteError } from '../db/limites';
import { RepoError, saveProperty } from '../db/repo';
import { ErrorBox } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { LimiteAviso } from '../components/Pro';
import { readFichaReturnLink, tituloFicha, type FichaPropietario } from '../lib/captacion';
import { formatShort } from '../lib/dates';
import { formatCents } from '../lib/money';
import { RemoteError } from '../lib/remote';

/** El agente abre el enlace con los datos que le mandó un propietario y da de alta el piso. */
export default function RecibirPiso() {
  const [search] = useSearchParams();
  const d = search.get('d') ?? '';
  const navigate = useNavigate();
  const [ficha, setFicha] = useState<FichaPropietario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limite, setLimite] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    readFichaReturnLink(d).then(setFicha).catch((e) => setError(e instanceof RemoteError ? e.message : 'No se ha podido abrir el enlace.'));
  }, [d]);
  const existing = useLiveQuery(async () => (ficha ? (await db.properties.filter((p) => p.captacionId === ficha.id).first()) ?? null : undefined), [ficha?.id]);

  if (error && !ficha) return <Screen title="Piso recibido" back="/"><ErrorBox message={error} /></Screen>;
  if (!ficha || existing === undefined) return <Screen title="Piso recibido" back="/"><Loading /></Screen>;

  const alta = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setLimite(false);
    try {
      await exigirHueco(db, 'piso');
      const id = await saveProperty(db, {
        titulo: tituloFicha(ficha), tipo: ficha.tipo, direccion: ficha.direccion, localidad: ficha.localidad,
        operacion: ficha.operacion,
        ...(ficha.precioCents !== undefined ? { precioCents: ficha.precioCents } : {}),
        ...(ficha.m2 !== undefined ? { m2: ficha.m2 } : {}), ...(ficha.habitaciones !== undefined ? { habitaciones: ficha.habitaciones } : {}),
        ...(ficha.banos !== undefined ? { banos: ficha.banos } : {}),
        descripcion: ficha.descripcion, propietario: { nombre: ficha.nombre, dni: ficha.dni, telefono: ficha.telefono, email: ficha.email },
        captacionId: ficha.id,
      });
      const extra = [
        `Lo ha enviado el propietario con el enlace de captación (${ficha.operacion}).`,
        ficha.horario ? `Prefiere que le llamen: ${ficha.horario}.` : '',
      ].filter(Boolean).join(' ');
      await addActividad(db, { tipo: 'nota', texto: extra, propertyId: id, fecha: ficha.enviadoAt, recordarEl: undefined });
      navigate(`/pisos/${id}`, { replace: true });
    } catch (e) {
      if (e instanceof LimiteError) setLimite(true);
      else setError(e instanceof RepoError ? e.message : 'No se ha podido dar de alta.');
      setBusy(false);
    }
  };

  return (
    <Screen title="Piso recibido" back="/">
      {existing && <div className="alert warn">Este piso ya está dado de alta. <Link to={`/pisos/${existing.id}`}>Ver el piso</Link></div>}
      <div className="card">
        <div className="row"><strong>{tituloFicha(ficha)}</strong><span className="badge">{ficha.operacion === 'venta' ? 'Venta' : 'Alquiler'}</span></div>
        <dl className="kv">
          <dt>Propietario</dt><dd>{ficha.nombre}</dd>
          <dt>Teléfono</dt><dd><a href={`tel:${ficha.telefono.replace(/\s/g, '')}`}>{ficha.telefono}</a></dd>
          {ficha.email && <><dt>Email</dt><dd>{ficha.email}</dd></>}
          {ficha.horario && <><dt>Llamar</dt><dd>{ficha.horario}</dd></>}
          <dt>Dirección</dt><dd>{ficha.direccion}, {ficha.localidad}</dd>
          {ficha.m2 !== undefined && <><dt>Superficie</dt><dd>{ficha.m2} m²</dd></>}
          {ficha.habitaciones !== undefined && <><dt>Habitaciones</dt><dd>{ficha.habitaciones}</dd></>}
          {ficha.banos !== undefined && <><dt>Baños</dt><dd>{ficha.banos}</dd></>}
          {ficha.precioCents !== undefined && <><dt>{ficha.operacion === 'venta' ? 'Precio que pide' : 'Renta que pide'}</dt><dd>{formatCents(ficha.precioCents)}{ficha.operacion === 'alquiler' ? '/mes' : ''}</dd></>}
          <dt>Enviado</dt><dd>{formatShort(ficha.enviadoAt)}</dd>
        </dl>
        {ficha.descripcion && <p className="small" style={{ whiteSpace: 'pre-line' }}>{ficha.descripcion}</p>}
      </div>
      <ErrorBox message={error} />
      {limite && <LimiteAviso tipo="piso" />}
      {!existing && <button type="button" className="btn primary block" onClick={alta} disabled={busy}>Dar de alta el piso</button>}
    </Screen>
  );
}
