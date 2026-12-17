import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState, type FormEvent } from 'react';
import { db } from '../db/db';
import { eraseAll, getSettings, saveSettings } from '../db/repo';
import { BackupError, importAll, parseBackup } from '../db/backup';
import { ErrorBox, TextField } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { SignaturePad, type SignaturePadHandle } from '../components/SignaturePad';
import { hacerCopia } from '../db/copia-archivo';
import { logoToPng } from '../lib/browser';
import { formatDateTime } from '../lib/dates';
import { CloudError, PDF_SERVER, serverStatus } from '../lib/cloud';
import { checkEmail, checkNif, checkPhone, clean, type FieldErrors } from '../lib/validation';
import type { AgentSettings } from '../lib/types';

type Form = Omit<AgentSettings, 'id'>;

export default function Settings() {
  const stored = useLiveQuery(() => getSettings(db));
  const [msg, setMsg] = useState<Msg | null>(null);
  if (!stored) return <Screen title="Ajustes" back="/"><Loading /></Screen>;
  const { id: _id, ...initial } = stored;
  // Si los datos guardados cambian (al guardar, restaurar o borrar), el formulario se vuelve a montar con los nuevos.
  return <SettingsInner key={JSON.stringify(initial)} initial={initial} msg={msg} setMsg={setMsg} />;
}

type Msg = { kind: 'ok' | 'error'; text: string };

function SettingsInner({ initial, msg, setMsg }: { initial: Form; msg: Msg | null; setMsg: (m: Msg | null) => void }) {
  const [f, setF] = useState<Form>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ultima = useLiveQuery(async () => (await db.meta.get('copia'))?.at);

  const set = (k: keyof Form) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const errs = clean({
      nombreComercial: f.nombreComercial.trim() ? undefined : 'Indica el nombre comercial.',
      titular: f.titular.trim() ? undefined : 'Indica el nombre del titular.',
      nif: checkNif(f.nif),
      telefono: checkPhone(f.telefono),
      email: checkEmail(f.email),
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setMsg({ kind: 'error', text: 'Revisa los campos marcados.' });
      return;
    }
    try {
      await saveSettings(db, { ...f, nif: f.nif.trim().toUpperCase() });
      setMsg({ kind: 'ok', text: 'Datos guardados.' });
    } catch {
      setMsg({ kind: 'error', text: 'No se han podido guardar los datos.' });
    }
  };

  const doExport = async () => {
    setBusy(true);
    try {
      if (await hacerCopia()) setMsg({ kind: 'ok', text: 'Copia de seguridad creada. Comprueba que está guardada en un sitio seguro (iCloud, Drive…).' });
    } catch {
      setMsg({ kind: 'error', text: 'No se ha podido crear la copia de seguridad.' });
    } finally {
      setBusy(false);
    }
  };

  const doImport = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const backup = parseBackup(await file.text());
      const ok = window.confirm(
        `Esta copia tiene ${backup.properties.length} pisos, ${backup.buyers.length} compradores y ${backup.documents.length} documentos. ` +
          'Sustituirá TODOS los datos actuales. ¿Continuar?',
      );
      if (ok) {
        await importAll(db, backup);
        setMsg({ kind: 'ok', text: 'Copia restaurada.' });
      }
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof BackupError ? e.message : 'No se ha podido importar la copia.' });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const doErase = async () => {
    if (!window.confirm('¿Borrar TODOS los datos de la app (pisos, compradores, documentos firmados y fotos)?')) return;
    if (!window.confirm('Última confirmación: esto no se puede deshacer. Haz antes una copia de seguridad si la necesitas.')) return;
    await eraseAll(db);
    setMsg({ kind: 'ok', text: 'Todos los datos se han borrado.' });
  };

  return (
    <Screen title="Ajustes" back="/">
      {msg && msg.kind === 'ok' && <div className="alert ok" role="status">{msg.text}</div>}
      <ErrorBox message={msg?.kind === 'error' ? msg.text : null} />
      <form onSubmit={save} noValidate className="list">
        <div className="card">
          <h2>Mis datos de agente</h2>
          <p className="muted small">Salen en la cabecera de los documentos firmados.</p>
          <TextField label="Nombre comercial *" value={f.nombreComercial} onChange={set('nombreComercial')} error={errors.nombreComercial} placeholder="RSC Inmobiliaria" />
          <TextField label="Titular (nombre y apellidos) *" value={f.titular} onChange={set('titular')} error={errors.titular} autoComplete="name" />
          <TextField label="NIF" value={f.nif} onChange={set('nif')} error={errors.nif} autoCapitalize="characters" />
          <TextField label="Dirección" value={f.direccion} onChange={set('direccion')} autoComplete="street-address" />
          <TextField label="Localidad" value={f.localidad} onChange={set('localidad')} />
          <TextField label="Teléfono" value={f.telefono} onChange={set('telefono')} error={errors.telefono} inputMode="tel" autoComplete="tel" />
          <TextField label="Email" value={f.email} onChange={set('email')} error={errors.email} inputMode="email" autoComplete="email" />
          <p className="small"><strong>Textos revisados por un abogado</strong></p>
          <label className="check">
            <input type="checkbox" checked={f.textosRevisados} onChange={(e) => setF({ ...f, textosRevisados: e.target.checked })} />
            <span>Un abogado ha revisado los textos de la nota de encargo y la hoja de visita (quita el aviso de borrador de los PDF nuevos).</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={!!f.contratosRevisados} onChange={(e) => setF({ ...f, contratosRevisados: e.target.checked })} />
            <span>Un abogado ha revisado los textos de los contratos: alquiler, arras y reserva (quita el aviso de los contratos nuevos).</span>
          </label>
          <button type="submit" className="btn primary block">Guardar mis datos</button>
        </div>
      </form>

      <Logo logo={initial.logoPng} onSave={async (png) => {
        await saveSettings(db, { ...(await getSettings(db)), logoPng: png });
        setMsg({ kind: 'ok', text: png ? 'Logo guardado. Saldrá en la cabecera de tus PDF.' : 'Logo quitado.' });
      }} />

      <AgentSignature saved={initial.firmaAgentePng} onSave={async (png) => {
        await saveSettings(db, { ...(await getSettings(db)), firmaAgentePng: png });
        setMsg({ kind: 'ok', text: png ? 'Firma guardada. Se añadirá a los documentos nuevos.' : 'Firma borrada.' });
      }} />

      <ClavePdf clave={initial.clavePdf} onSave={async (clave) => {
        await saveSettings(db, { ...(await getSettings(db)), ...(clave ? { clavePdf: clave } : { clavePdf: undefined }) });
        setMsg({ kind: 'ok', text: clave ? 'Clave guardada.' : 'Clave quitada.' });
      }} />

      <section className="card" aria-label="Copia de seguridad">
        <h2>Copia de seguridad</h2>
        <p className="muted small">Los datos solo están en este móvil. {ultima ? `Última copia: ${formatDateTime(ultima)}.` : 'Aún no has hecho ninguna copia.'}</p>
        <p className="muted small">El archivo lleva datos personales y contratos de tus clientes: guárdalo en tu iCloud o Drive y no lo compartas.</p>
        <button type="button" className="btn secondary block" onClick={doExport} disabled={busy}>Guardar copia de seguridad</button>
        <button type="button" className="btn secondary block" onClick={() => fileRef.current?.click()} disabled={busy}>Restaurar una copia…</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden data-testid="import-input" onChange={(e) => doImport(e.target.files?.[0])} />
      </section>

      <section className="card" aria-label="Borrar datos">
        <h2>Borrar todo</h2>
        <button type="button" className="btn danger block" onClick={doErase}>Borrar todos los datos</button>
      </section>
      <p className="muted small" style={{ textAlign: 'center' }}>InmoAgente v{__APP_VERSION__}</p>
    </Screen>
  );
}

/** Logo para la cabecera de los PDF. */
function Logo({ logo, onSave }: { logo?: string; onSave: (png: string | undefined) => Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      await onSave(await logoToPng(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar el logo.');
    } finally {
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <section className="card" aria-label="Mi logo">
      <h2>Mi logo</h2>
      <p className="muted small">Sale en la cabecera de documentos, contratos, fichas y valoraciones en PDF. Queda mejor con fondo blanco o transparente.</p>
      {logo && <img src={logo} alt="Mi logo guardado" className="logo-img" />}
      <ErrorBox message={error} />
      <div className={logo ? 'btn-row' : 'list'}>
        <button type="button" className="btn secondary" onClick={() => ref.current?.click()}>{logo ? 'Cambiar' : 'Elegir logo…'}</button>
        {logo && <button type="button" className="btn danger" onClick={() => onSave(undefined)}>Quitar logo</button>}
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" hidden data-testid="logo-input" onChange={(e) => pick(e.target.files?.[0])} />
    </section>
  );
}

/** Clave del servidor de PDF de PresuFirma, para mandar contratos en PDF a firmar a distancia. */
function ClavePdf({ clave, onSave }: { clave?: string; onSave: (clave: string | undefined) => Promise<void> }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const check = async (k: string) => {
    setBusy(true);
    setStatus(null);
    try {
      const st = await serverStatus(PDF_SERVER, k);
      setStatus(!st.reclamado ? 'Conectado. El servidor aún no está vinculado: quedará vinculado a esta clave al enviar el primer PDF.' : st.tuyo ? 'Conectado: la clave es correcta.' : 'El servidor está vinculado a otra clave. Copia la de PresuFirma.');
    } catch (e) {
      setStatus(e instanceof CloudError ? e.message : 'No se ha podido comprobar.');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const k = value.trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(k)) return setError('La clave no es válida: son 43 letras, números, «-» o «_».');
    await onSave(k);
  };

  return (
    <section className="card" aria-label="Envío de PDF a distancia">
      <h2>Envío de PDF a distancia</h2>
      <p className="muted small">Para mandar a firmar por WhatsApp un contrato en PDF, el archivo se sube cifrado al servidor de PresuFirma y solo puede abrirlo quien tenga el enlace. Copia la clave en PresuFirma → Ajustes → «Envío de PDF a distancia» → Copiar, y pégala aquí.</p>
      {clave ? (
        <>
          <p className="small" style={{ overflowWrap: 'anywhere' }}>Clave guardada: <code>{clave.slice(0, 6)}…{clave.slice(-4)}</code></p>
          <div className="btn-row">
            <button type="button" className="btn secondary" onClick={() => check(clave)} disabled={busy}>{busy ? 'Comprobando…' : 'Comprobar'}</button>
            <button type="button" className="btn danger" onClick={() => onSave(undefined)} disabled={busy}>Quitar</button>
          </div>
        </>
      ) : (
        <>
          <TextField label="Clave de PresuFirma" value={value} onChange={(v) => { setValue(v); setError(undefined); }} error={error} autoComplete="off" autoCapitalize="none" />
          <button type="button" className="btn secondary block" onClick={save}>Guardar clave</button>
        </>
      )}
      {status && <p className="small" role="status">{status}</p>}
    </section>
  );
}

function AgentSignature({ saved, onSave }: { saved?: string; onSave: (png: string | undefined) => Promise<void> }) {
  const pad = useRef<SignaturePadHandle>(null);
  const [editing, setEditing] = useState(!saved);
  const [valid, setValid] = useState(false);
  return (
    <section className="card" aria-label="Mi firma">
      <h2>Mi firma</h2>
      <p className="muted small">Se añade como firma de EL AGENTE en las notas de encargo y hojas de visita nuevas.</p>
      {saved && !editing ? (
        <>
          <img src={saved} alt="Mi firma guardada" className="sig-img" />
          <div className="btn-row">
            <button type="button" className="btn secondary" onClick={() => setEditing(true)}>Cambiar</button>
            <button type="button" className="btn danger" onClick={() => onSave(undefined)}>Quitar</button>
          </div>
        </>
      ) : (
        <>
          <SignaturePad ref={pad} label="Firma del agente" onChange={setValid} />
          <button
            type="button"
            className="btn primary block"
            disabled={!valid}
            onClick={async () => {
              const png = pad.current?.toPng();
              if (png) {
                await onSave(png);
                setEditing(false);
              }
            }}
          >
            Guardar mi firma
          </button>
        </>
      )}
    </section>
  );
}
