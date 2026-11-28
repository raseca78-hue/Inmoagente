import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { agentReady, agentSnapshot, createSignedDocument, getSettings, RepoError } from '../db/repo';
import { ErrorBox, TextField } from '../components/Fields';
import { FeesInput } from '../components/FeesInput';
import { Loading, NotFound, Screen } from '../components/Layout';
import { SignStep } from '../components/SignStep';
import { buildEncargo, validateEncargoConditions, type DocumentText, type EncargoConditions } from '../lib/documents';
import { parseFees, type FeesMode } from '../lib/fees';
import { addMonths } from '../lib/audit';
import { centsToInput, parseEurosToCents, parsePositiveNumber } from '../lib/money';
import { isValidNif } from '../lib/nif';

export default function EncargoFlow() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const data = useLiveQuery(async () => ({ p: (await db.properties.get(id)) ?? null, settings: await getSettings(db) }), [id]);

  const [precio, setPrecio] = useState<string | null>(null);
  const [feeMode, setFeeMode] = useState<FeesMode>('porcentaje');
  const [feeValue, setFeeValue] = useState('');
  const [exclusiva, setExclusiva] = useState(true);
  const [meses, setMeses] = useState('6');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conditions, setConditions] = useState<EncargoConditions | null>(null);
  const [preview, setPreview] = useState<DocumentText | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!data) return <Screen title="Nota de encargo"><Loading /></Screen>;
  const { p, settings } = data;
  if (!p) return <NotFound what="El piso" back="/pisos" />;
  const back = `/pisos/${id}`;

  if (!agentReady(settings)) {
    return (
      <Screen title="Nota de encargo" back={back}>
        <div className="alert warn">Para firmar documentos necesito tu nombre comercial y tu nombre como titular.</div>
        <Link to="/ajustes" className="btn primary block">Completar mis datos</Link>
      </Screen>
    );
  }
  if (!p.propietario.nombre.trim() || !isValidNif(p.propietario.dni)) {
    return (
      <Screen title="Nota de encargo" back={back}>
        <div className="alert warn">Para la nota de encargo hacen falta el nombre y un DNI/NIE válido del propietario.</div>
        <Link to={`/pisos/${id}/editar`} className="btn primary block">Completar datos del propietario</Link>
      </Screen>
    );
  }

  const precioValue = precio ?? centsToInput(p.precioCents);

  const toPreview = () => {
    const pr = parseEurosToCents(precioValue, { required: true });
    const fees = parseFees(feeMode, feeValue);
    const m = parsePositiveNumber(meses, { required: true, integer: true, label: 'La duración' });
    const errs: Record<string, string> = {};
    if (!pr.ok) errs.precio = pr.error;
    if (!fees.ok) errs.fees = fees.error;
    if (!m.ok) errs.meses = m.error;
    if (pr.ok && fees.ok && m.ok && fees.fees.tipo !== 'ninguno') {
      const c: EncargoConditions = { precioSalidaCents: pr.cents ?? 0, honorarios: fees.fees, exclusiva, meses: m.value ?? 0 };
      const problems = validateEncargoConditions(c);
      if (problems.length === 0) {
        setErrors({});
        setConditions(c);
        setPreview(buildEncargo(agentSnapshot(settings), p, c, new Date().toISOString()));
        window.scrollTo(0, 0);
        return;
      }
      errs.general = problems.join(' ');
    }
    setErrors(errs);
  };

  const sign = async (png: string): Promise<string | null> => {
    if (!conditions || !preview) return 'Faltan las condiciones.';
    const signedAt = new Date().toISOString();
    const finalText = buildEncargo(agentSnapshot(settings), p, conditions, signedAt);
    if (JSON.stringify(finalText) !== JSON.stringify(preview)) {
      setPreview(finalText);
      setNotice('La fecha del documento ha cambiado. Revise el texto y vuelva a firmar.');
      return 'Vuelva a firmar con el texto actualizado.';
    }
    try {
      const docId = await createSignedDocument(db, {
        kind: 'encargo', propertyId: p.id, titulo: finalText.titulo, parrafos: finalText.parrafos, firmante: finalText.firmante,
        agente: agentSnapshot(settings), borrador: !settings.textosRevisados, firmaPng: png, consentimiento: true, signedAt,
        venceAt: addMonths(signedAt, conditions.meses), firmaAgentePng: settings.firmaAgentePng, dispositivo: navigator.userAgent,
      });
      navigate(`/documentos/${docId}?nuevo=1`, { replace: true });
      return null;
    } catch (e) {
      return e instanceof RepoError ? e.message : 'No se ha podido guardar el documento. Inténtalo de nuevo.';
    }
  };

  if (preview) {
    return (
      <Screen title="Firma del propietario" back={back}>
        {notice && <div className="alert warn">{notice}</div>}
        <SignStep doc={preview} borrador={!settings.textosRevisados} onSign={sign} onBack={() => setPreview(null)} />
      </Screen>
    );
  }

  return (
    <Screen title="Nota de encargo" back={back}>
      <p className="muted">{p.titulo} · Propietario: {p.propietario.nombre}</p>
      <ErrorBox message={errors.general} />
      <div className="card">
        <TextField label="Precio de salida (€) *" value={precioValue} onChange={setPrecio} error={errors.precio} inputMode="decimal" />
        <FeesInput label="Honorarios del propietario *" mode={feeMode} value={feeValue} onMode={setFeeMode} onValue={setFeeValue} error={errors.fees} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ marginBottom: 6 }}>¿En exclusiva?</legend>
          <div className="seg">
            <label><input type="radio" name="excl" checked={exclusiva} onChange={() => setExclusiva(true)} />Sí</label>
            <label><input type="radio" name="excl" checked={!exclusiva} onChange={() => setExclusiva(false)} />No</label>
          </div>
        </fieldset>
        <TextField label="Duración (meses) *" value={meses} onChange={setMeses} error={errors.meses} inputMode="numeric" />
      </div>
      <button type="button" className="btn primary block" onClick={toPreview}>Ver documento para firmar</button>
    </Screen>
  );
}
