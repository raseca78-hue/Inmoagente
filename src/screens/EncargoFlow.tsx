import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { agentReady, agentSnapshot, createRemoteRequest, createSignedDocument, getSettings, RepoError } from '../db/repo';
import { ErrorBox, TextField } from '../components/Fields';
import { FeesInput } from '../components/FeesInput';
import { Loading, NotFound, Screen } from '../components/Layout';
import { SignStep } from '../components/SignStep';
import { RemoteSend } from '../components/RemoteSend';
import { buildEncargo, validateEncargoConditions, type DocumentText, type EncargoConditions } from '../lib/documents';
import { formatDate } from '../lib/dates';
import { parseFees, type FeesMode } from '../lib/fees';
import { addMonths } from '../lib/audit';
import { centsToInput, parseEurosToCents, parsePositiveNumber } from '../lib/money';
import { isValidNif } from '../lib/nif';
import type { RemoteRequest } from '../lib/types';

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
  const [remote, setRemote] = useState<RemoteRequest | null>(null);
  const [busy, setBusy] = useState(false);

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

  const alquiler = p.operacion === 'alquiler';
  const precioValue = precio ?? centsToInput(p.precioCents);

  /** Comprueba el formulario y devuelve las condiciones, o null (y muestra los errores). */
  const readConditions = (): EncargoConditions | null => {
    const pr = parseEurosToCents(precioValue, { required: true });
    const fees = parseFees(feeMode, feeValue);
    const m = parsePositiveNumber(meses, { required: true, integer: true, label: 'La duración' });
    const errs: Record<string, string> = {};
    if (!pr.ok) errs.precio = pr.error;
    if (!fees.ok) errs.fees = fees.error;
    if (!m.ok) errs.meses = m.error;
    if (pr.ok && fees.ok && m.ok && fees.fees.tipo !== 'ninguno') {
      const c: EncargoConditions = { precioSalidaCents: pr.cents ?? 0, honorarios: fees.fees, exclusiva, meses: m.value ?? 0, ...(alquiler ? { operacion: 'alquiler' as const } : {}) };
      const problems = validateEncargoConditions(c);
      if (problems.length === 0) {
        setErrors({});
        return c;
      }
      errs.general = problems.join(' ');
    }
    setErrors(errs);
    return null;
  };

  const toPreview = () => {
    const c = readConditions();
    if (!c) return;
    setConditions(c);
    setPreview(buildEncargo(agentSnapshot(settings), p, c, new Date().toISOString()));
    window.scrollTo(0, 0);
  };

  const toRemote = async () => {
    const c = readConditions();
    if (!c || busy) return;
    setBusy(true);
    try {
      const o = p.propietario;
      const r = await createRemoteRequest(db, {
        kind: 'encargo', propertyId: p.id, agente: agentSnapshot(settings),
        inmueble: { titulo: p.titulo, direccion: p.direccion, localidad: p.localidad, propietario: { nombre: o.nombre, dni: o.dni } },
        condiciones: c, borrador: !settings.textosRevisados, telefono: o.telefono,
      });
      setRemote(r);
      window.scrollTo(0, 0);
    } catch (e) {
      setErrors({ general: e instanceof RepoError ? e.message : 'No se ha podido preparar el envío.' });
    } finally {
      setBusy(false);
    }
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

  if (remote) {
    return (
      <Screen title="Enviar para firmar" back={back}>
        <div className="alert ok" role="status">Nota preparada para {p.propietario.nombre}.</div>
        <div className="card">
          <strong>Cómo funciona</strong>
          <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
            <li>Envíale el enlace por WhatsApp.</li>
            <li>Lo abre en su móvil, lee la nota y firma con el dedo.</li>
            <li>Su firma te llega sola al abrir la app con internet y la nota se guarda en tus documentos.</li>
            <li>Si no está de acuerdo, puede decírtelo ahí mismo y verás el motivo.</li>
          </ol>
        </div>
        {!settings.telefono.trim() && (
          <div className="alert warn">No tienes teléfono en Ajustes: el propietario tendrá que elegir tu chat a mano para devolverte la firma.</div>
        )}
        <RemoteSend request={remote} />
        <p className="muted small">{remote.caducaAt ? `El enlace vale hasta el ${formatDate(remote.caducaAt)}. ` : ''}Mientras no firme, la verás en Inicio › «Esperando firma», donde puedes recordárselo o anularla.</p>
        <Link to={back} className="btn secondary block">Volver al piso</Link>
      </Screen>
    );
  }

  if (preview) {
    return (
      <Screen title="Firma del propietario" back={back}>
        {notice && <div className="alert warn">{notice}</div>}
        <SignStep doc={preview} borrador={!settings.textosRevisados} onSign={sign} onBack={() => setPreview(null)} />
      </Screen>
    );
  }

  return (
    <Screen title={alquiler ? 'Nota de encargo de alquiler' : 'Nota de encargo'} back={back}>
      <p className="muted">{p.titulo} · Propietario: {p.propietario.nombre}</p>
      <ErrorBox message={errors.general} />
      <div className="card">
        <TextField label={alquiler ? 'Renta mensual de salida (€) *' : 'Precio de salida (€) *'} value={precioValue} onChange={setPrecio} error={errors.precio} inputMode="decimal" />
        <FeesInput label={alquiler ? 'Honorarios del propietario (sobre la renta de un año) *' : 'Honorarios del propietario *'} mode={feeMode} value={feeValue} onMode={setFeeMode} onValue={setFeeValue} error={errors.fees} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ marginBottom: 6 }}>¿En exclusiva?</legend>
          <div className="seg">
            <label><input type="radio" name="excl" checked={exclusiva} onChange={() => setExclusiva(true)} />Sí</label>
            <label><input type="radio" name="excl" checked={!exclusiva} onChange={() => setExclusiva(false)} />No</label>
          </div>
        </fieldset>
        <TextField label="Duración (meses) *" value={meses} onChange={setMeses} error={errors.meses} inputMode="numeric" />
      </div>
      <button type="button" className="btn primary block" onClick={toPreview}>Firmar ahora en este móvil</button>
      <button type="button" className="btn secondary block" onClick={toRemote} disabled={busy}>Enviar por WhatsApp para que firme a distancia</button>
    </Screen>
  );
}
