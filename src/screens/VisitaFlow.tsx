import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import { agentReady, agentSnapshot, createSignedDocument, getSettings, RepoError } from '../db/repo';
import { ErrorBox, TextField } from '../components/Fields';
import { FeesInput } from '../components/FeesInput';
import { Loading, Screen } from '../components/Layout';
import { SignStep } from '../components/SignStep';
import { buildVisita, validateVisitaConditions, type DocumentText, type VisitaConditions } from '../lib/documents';
import { isoToLocalInput, localInputToIso } from '../lib/dates';
import { parseFees, type FeesMode } from '../lib/fees';
import { parsePositiveNumber } from '../lib/money';

function nowRounded(): string {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(Math.round(d.getMinutes() / 5) * 5);
  return isoToLocalInput(d.toISOString());
}

export default function VisitaFlow() {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const pisoSel = useId();
  const compSel = useId();
  const propertyId = search.get('piso') ?? '';
  const buyerId = search.get('comprador') ?? '';

  const data = useLiveQuery(async () => ({
    settings: await getSettings(db),
    properties: await db.properties.orderBy('updatedAt').reverse().toArray(),
    buyers: await db.buyers.orderBy('nombre').toArray(),
  }));

  const [when, setWhen] = useState(nowRounded);
  const [feeMode, setFeeMode] = useState<FeesMode>('ninguno');
  const [feeValue, setFeeValue] = useState('');
  const [meses, setMeses] = useState('12');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conditions, setConditions] = useState<VisitaConditions | null>(null);
  const [preview, setPreview] = useState<DocumentText | null>(null);

  if (!data) return <Screen title="Hoja de visita"><Loading /></Screen>;
  const { settings, properties, buyers } = data;
  const property = properties.find((p) => p.id === propertyId);
  const buyer = buyers.find((b) => b.id === buyerId);
  const alquiler = property?.operacion === 'alquiler';
  const back = property ? `/pisos/${property.id}` : buyer ? `/compradores/${buyer.id}` : '/';

  if (!agentReady(settings)) {
    return (
      <Screen title="Hoja de visita" back={back}>
        <div className="alert warn">Para firmar documentos necesito tu nombre comercial y tu nombre como titular.</div>
        <Link to="/ajustes" className="btn primary block">Completar mis datos</Link>
      </Screen>
    );
  }

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(search);
    if (v) next.set(k, v);
    else next.delete(k);
    setSearch(next, { replace: true });
  };

  const toPreview = () => {
    const errs: Record<string, string> = {};
    if (!property) errs.piso = 'Elige el piso.';
    if (!buyer) errs.comprador = 'Elige el comprador.';
    const visitAt = localInputToIso(when);
    if (!visitAt) errs.when = 'Indica fecha y hora.';
    const fees = alquiler ? ({ ok: true, fees: { tipo: 'ninguno' } } as const) : parseFees(feeMode, feeValue);
    if (!fees.ok) errs.fees = fees.error;
    const m = parsePositiveNumber(meses, { required: true, integer: true, label: 'El plazo' });
    if (!m.ok) errs.meses = m.error;
    if (Object.keys(errs).length === 0 && property && buyer && visitAt && fees.ok && m.ok) {
      const c: VisitaConditions = { visitAt, honorariosComprador: fees.fees, mesesProteccion: m.value ?? 0, ...(alquiler ? { operacion: 'alquiler' as const } : {}) };
      const problems = validateVisitaConditions(c);
      if (problems.length === 0) {
        setErrors({});
        setConditions(c);
        setPreview(buildVisita(agentSnapshot(settings), property, buyer, c));
        window.scrollTo(0, 0);
        return;
      }
      errs.general = problems.join(' ');
    }
    setErrors(errs);
  };

  const sign = async (png: string): Promise<string | null> => {
    if (!conditions || !preview || !property || !buyer) return 'Faltan datos de la visita.';
    try {
      const docId = await createSignedDocument(db, {
        kind: 'visita', propertyId: property.id, buyerId: buyer.id, titulo: preview.titulo, parrafos: preview.parrafos,
        firmante: preview.firmante, agente: agentSnapshot(settings), borrador: !settings.textosRevisados, firmaPng: png,
        consentimiento: true, signedAt: new Date().toISOString(), visitAt: conditions.visitAt,
        firmaAgentePng: settings.firmaAgentePng, dispositivo: navigator.userAgent,
      });
      navigate(`/documentos/${docId}?nuevo=1`, { replace: true });
      return null;
    } catch (e) {
      return e instanceof RepoError ? e.message : 'No se ha podido guardar el documento. Inténtalo de nuevo.';
    }
  };

  if (preview) {
    return (
      <Screen title="Firma del visitante" back={back}>
        <SignStep doc={preview} borrador={!settings.textosRevisados} onSign={sign} onBack={() => setPreview(null)} />
      </Screen>
    );
  }

  const newBuyerLink = `/compradores/nuevo?volver=${encodeURIComponent(`/visitas/nueva${propertyId ? `?piso=${propertyId}` : ''}`)}`;

  return (
    <Screen title="Hoja de visita" back={back}>
      <ErrorBox message={errors.general} />
      {properties.length === 0 ? (
        <div className="alert warn">Primero da de alta un piso. <Link to="/pisos/nuevo">Captar piso</Link></div>
      ) : (
        <div className="card">
          <div className="field">
            <label htmlFor={pisoSel}>Piso *</label>
            <select id={pisoSel} value={propertyId} onChange={(e) => setParam('piso', e.target.value)} aria-invalid={errors.piso ? true : undefined}>
              <option value="">Elige un piso…</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.titulo}{p.localidad ? ` · ${p.localidad}` : ''}</option>)}
            </select>
            {errors.piso && <span className="error">{errors.piso}</span>}
          </div>
          <div className="field">
            <label htmlFor={compSel}>{alquiler ? 'Interesado *' : 'Comprador *'}</label>
            <select id={compSel} value={buyerId} onChange={(e) => setParam('comprador', e.target.value)} aria-invalid={errors.comprador ? true : undefined}>
              <option value="">Elige un comprador…</option>
              {buyers.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
            </select>
            {errors.comprador && <span className="error">{errors.comprador}</span>}
            <Link to={newBuyerLink} className="small">+ Añadir comprador nuevo</Link>
          </div>
          <TextField label="Fecha y hora de la visita *" type="datetime-local" value={when} onChange={setWhen} error={errors.when} />
          {alquiler ? (
            <p className="muted small">Alquiler: el visitante no paga honorarios de gestión; los asume el propietario.</p>
          ) : (
            <FeesInput label="Honorarios del comprador" mode={feeMode} value={feeValue} onMode={setFeeMode} onValue={setFeeValue} error={errors.fees} allowNone />
          )}
          <TextField label="Plazo de intervención del agente (meses) *" value={meses} onChange={setMeses} error={errors.meses} inputMode="numeric" />
        </div>
      )}
      {properties.length > 0 && <button type="button" className="btn primary block" onClick={toPreview}>Ver documento para firmar</button>}
    </Screen>
  );
}
