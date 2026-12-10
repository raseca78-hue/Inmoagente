import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { guardarPdf, newParte, prepararParaFirmar, saveContrato, tituloDesdeArchivo } from '../db/contratos';
import { PdfGuardado as PdfPreview } from '../components/PdfGuardado';
import { agentReady, agentSnapshot, getSettings, RepoError } from '../db/repo';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { IconPlus, IconX } from '../components/icons';
import { buildContrato, isAlquiler, kindInfo, pluralRol, rolesDe, ROLES_PDF, validateContrato, type ContractKind, type DatosContrato, type Errors, type FormaPago, type Parte } from '../lib/contratos';
import { centsToInput, parseEurosToCents } from '../lib/money';
import type { AgentSettings, Buyer, Contrato, PdfContrato, Property } from '../lib/types';
import { FotosError, fotosAPdf, MAX_FOTOS } from '../lib/fotos-pdf';

export default function ContratoEditor() {
  const { id = '' } = useParams();
  const data = useLiveQuery(async () => ({
    c: (await db.contratos.get(id)) ?? null,
    settings: await getSettings(db),
    clientes: await db.buyers.orderBy('nombre').toArray(),
    pisos: await db.properties.toArray(),
  }), [id]);
  if (data === undefined) return <Screen title="Contrato" back="/contratos"><Loading /></Screen>;
  if (!data.c) return <NotFound what="El contrato" back="/contratos" />;
  if (data.c.estado !== 'borrador') {
    return (
      <Screen title="Contrato" back={`/contratos/${id}`}>
        <div className="alert warn">Este contrato ya está preparado para firmar y no se puede cambiar.</div>
        <Link to={`/contratos/${id}`} className="btn secondary block">Ver el contrato</Link>
      </Screen>
    );
  }
  return <Editor key={data.c.id} c={data.c} settings={data.settings} clientes={data.clientes} pisos={data.pisos} />;
}

/** Campos del formulario como texto (para poder escribir libremente) y casillas. */
type Form = Record<string, string | boolean>;

const MONEY = ['rentaCents', 'precioCents', 'arrasCents', 'depositoCents'] as const;
const INTS = ['diaPago', 'duracionMeses', 'garantiaMeses', 'carenciaMeses', 'diasAceptacion'] as const;
const TEXTS = ['lugar', 'direccion', 'localidad', 'refCatastral', 'descripcion', 'iban', 'fechaInicio', 'fechaFin', 'suministrosIncluidos', 'causaTemporada', 'actividad', 'fechaLimite', 'cargas', 'otrasCondiciones', 'rolA', 'rolB'] as const;
const BOOLS = ['actualizacion', 'amueblada', 'mascotas', 'necesidadArrendador', 'financiacion'] as const;

function toForm(d: DatosContrato): Form {
  const f: Form = { formaPago: d.formaPago ?? 'transferencia' };
  for (const k of MONEY) f[k] = centsToInput(d[k]);
  for (const k of INTS) f[k] = d[k] === undefined ? '' : String(d[k]);
  for (const k of TEXTS) f[k] = d[k] ?? '';
  for (const k of BOOLS) f[k] = d[k] ?? false;
  return f;
}

/** Formulario → datos. Los campos mal escritos se quedan sin valor y se informa de ellos. */
function fromForm(f: Form, kind: ContractKind): { datos: DatosContrato; errors: Errors } {
  const errors: Errors = {};
  const datos: DatosContrato = { lugar: '', direccion: '', localidad: '', refCatastral: '', descripcion: '' };
  const rec = datos as unknown as Record<string, unknown>;
  for (const k of TEXTS) rec[k] = String(f[k] ?? '');
  for (const k of MONEY) {
    const r = parseEurosToCents(String(f[k] ?? ''));
    if (!r.ok) errors[k] = r.error;
    else rec[k] = r.cents;
  }
  for (const k of INTS) {
    const v = String(f[k] ?? '').trim();
    if (!v) continue;
    if (!/^\d{1,4}$/.test(v)) errors[k] = 'Escribe un número entero.';
    else rec[k] = Number(v);
  }
  for (const k of BOOLS) rec[k] = f[k] === true;
  datos.formaPago = (f.formaPago as FormaPago) ?? 'transferencia';
  if (!isAlquiler(kind)) delete datos.formaPago;
  return { datos, errors };
}

function Editor({ c, settings, clientes, pisos }: { c: Contrato; settings: AgentSettings; clientes: Buyer[]; pisos: Property[] }) {
  const navigate = useNavigate();
  const info = kindInfo(c.kind);
  const [f, setF] = useState<Form>(() => toForm(c.datos));
  const [partes, setPartes] = useState<Parte[]>(c.partes);
  const [texto, setTexto] = useState({ titulo: c.titulo, parrafos: c.parrafos });
  const [editado, setEditado] = useState(c.textoEditado);
  const [editando, setEditando] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState<PdfContrato | undefined>(c.pdf);
  const agente = agentReady(settings) ? agentSnapshot(settings) : undefined;
  const esPdf = c.kind === 'pdf';

  const parsed = useMemo(() => fromForm(f, c.kind), [f, c.kind]);
  const roles = rolesDe(c.kind, parsed.datos);
  // Mientras no se retoque a mano, el texto sigue a los datos. Un contrato en PDF solo tiene título.
  const shown = editado || esPdf ? texto : buildContrato(c.kind, parsed.datos, partes, agente);

  const set = (k: string, v: string | boolean) => {
    setSaved(false);
    setMsg(null);
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => {
      if (!(k in e)) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  };
  const setParte = (pid: string, patch: Partial<Parte>) => {
    setSaved(false);
    setPartes((ps) => ps.map((p) => (p.id === pid ? { ...p, ...patch } : p)));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`parte-${pid}`) && !k.startsWith('partes'))));
  };
  const fill = (pid: string, src: { nombre: string; dni: string; telefono: string; email: string }) =>
    setParte(pid, { nombre: src.nombre.trim(), dni: src.dni.trim().toUpperCase(), telefono: src.telefono.trim(), email: src.email.trim() });

  const err = (k: string) => errors[k] ?? parsed.errors[k];

  const persist = async () => {
    await saveContrato(db, c.id, { datos: parsed.datos, partes, titulo: shown.titulo, parrafos: esPdf ? [] : shown.parrafos, textoEditado: editado, ...(pdf ? { pdf } : {}) });
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof RepoError ? e.message : 'No se ha podido guardar.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    await persist();
    setSaved(true);
  });

  const prepare = () => run(async () => {
    const e = { ...parsed.errors, ...validateContrato(c.kind, parsed.datos, partes) };
    if (esPdf && !pdf) e.pdf = 'Sube el PDF del contrato.';
    setErrors(e);
    if (Object.keys(e).length > 0) {
      setMsg('Revisa los campos marcados en rojo.');
      setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    if (!agente) {
      setMsg('Antes de preparar contratos, completa tus datos de agente en Ajustes.');
      return;
    }
    await persist();
    await prepararParaFirmar(db, c.id);
    navigate(`/contratos/${c.id}?preparado=1`, { replace: true });
  });

  const field = (k: string, label: string, extra: Record<string, unknown> = {}) => (
    <TextField label={label} value={String(f[k] ?? '')} onChange={(v) => set(k, v)} error={err(k)} {...extra} />
  );
  const check = (k: string, label: string) => (
    <label className="check"><input type="checkbox" checked={f[k] === true} onChange={(e) => set(k, e.target.checked)} /><span>{label}</span></label>
  );
  const owner = c.propertyId ? pisos.find((p) => p.id === c.propertyId)?.propietario : undefined;

  return (
    <Screen title={esPdf ? 'Contrato en PDF' : info.nombre} back={`/contratos/${c.id}`}>
      {!agente && <div className="alert warn">Completa tus datos de agente en <Link to="/ajustes">Ajustes</Link>: salen en el contrato y hacen falta para firmarlo.</div>}

      {esPdf && (
        <PdfCard
          pdf={pdf}
          error={errors.pdf}
          titulo={texto.titulo}
          onTitulo={(v) => { setTexto((t) => ({ ...t, titulo: v })); setSaved(false); }}
          onPdf={(p) => {
            setPdf(p);
            setSaved(false);
            setErrors((e) => { const n = { ...e }; delete n.pdf; return n; });
            if (!texto.titulo.trim()) setTexto((t) => ({ ...t, titulo: tituloDesdeArchivo(p.nombre) }));
          }}
          rolA={String(f.rolA ?? '')}
          rolB={String(f.rolB ?? '')}
          setRol={set}
          errRol={err}
        />
      )}

      {([0, 1] as const).map((lado) => (
        <section key={lado} className="card" aria-label={roles[lado]}>
          <h2>{partes.filter((p) => p.lado === lado).length > 1 ? pluralRol(roles[lado]) : roles[lado]}</h2>
          {errors[`partes${lado}`] && <div className="alert error" role="alert">{errors[`partes${lado}`]}</div>}
          {partes.filter((p) => p.lado === lado).map((p, i) => (
            <div key={p.id} className="list parte" data-testid={`parte-${lado}`}>
              {i > 0 && <hr />}
              {partes.filter((x) => x.lado === lado).length > 1 && (
                <div className="row">
                  <strong className="small">{roles[lado]} {i + 1}</strong>
                  <button type="button" className="link-btn danger" onClick={() => setPartes((ps) => ps.filter((x) => x.id !== p.id))} aria-label={`Quitar ${p.nombre || roles[lado]}`}><IconX /></button>
                </div>
              )}
              <div className="field">
                <label htmlFor={`cli-${p.id}`}>Rellenar con</label>
                <select id={`cli-${p.id}`} value="" onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'owner' && owner) fill(p.id, owner);
                  const b = clientes.find((x) => x.id === v);
                  if (b) fill(p.id, b);
                }}>
                  <option value="">— Elegir —</option>
                  {owner?.nombre && <option value="owner">Propietario del piso: {owner.nombre}</option>}
                  {clientes.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
                </select>
              </div>
              <TextField label="Nombre y apellidos o razón social" value={p.nombre} onChange={(v) => setParte(p.id, { nombre: v })} error={errors[`parte-${p.id}-nombre`]} autoComplete="off" />
              <div className="grid2">
                <TextField label="DNI / NIE / CIF" value={p.dni} onChange={(v) => setParte(p.id, { dni: v })} error={errors[`parte-${p.id}-dni`]} autoCapitalize="characters" />
                <TextField label="Teléfono" type="tel" inputMode="tel" value={p.telefono} onChange={(v) => setParte(p.id, { telefono: v })} error={errors[`parte-${p.id}-telefono`]} />
              </div>
              <TextField label="Domicilio" value={p.domicilio} onChange={(v) => setParte(p.id, { domicilio: v })} />
            </div>
          ))}
          {partes.length < 8 && (
            <button type="button" className="btn secondary block" onClick={() => setPartes((ps) => [...ps, newParte(lado)])}><IconPlus />Añadir {/\d$/.test(roles[lado]) ? 'otra persona' : `otro ${roles[lado].toLowerCase()}`}</button>
          )}
        </section>
      ))}

      {!esPdf && <>
      <section className="card" aria-label="Inmueble">
        <h2>Inmueble</h2>
        {field('direccion', 'Dirección')}
        <div className="grid2">
          {field('localidad', 'Localidad')}
          {field('refCatastral', 'Referencia catastral (opcional)', { autoCapitalize: 'characters' })}
        </div>
        {field('descripcion', 'Descripción (opcional)', { placeholder: '3 dormitorios, 2 baños, garaje y trastero' })}
      </section>

      <section className="card" aria-label="Condiciones">
        <h2>Condiciones</h2>
        {isAlquiler(c.kind) && (
          <>
            <div className="grid2">
              {field('rentaCents', 'Renta mensual (€)', { inputMode: 'decimal' })}
              {field('fechaInicio', 'Fecha de inicio', { type: 'date' })}
            </div>
            {c.kind === 'alquiler-temporada' && field('fechaFin', 'Fecha de fin', { type: 'date' })}
            {c.kind !== 'alquiler-temporada' && field('duracionMeses', 'Duración (meses)', { inputMode: 'numeric', hint: c.kind === 'alquiler-vivienda' ? 'Aunque pongas menos, la ley da al inquilino prórrogas hasta 5 años.' : undefined })}
            <div className="grid2">
              {field('diaPago', 'Pago antes del día', { inputMode: 'numeric' })}
              <div className="field">
                <label htmlFor="forma">Forma de pago</label>
                <select id="forma" value={String(f.formaPago)} onChange={(e) => set('formaPago', e.target.value)}>
                  <option value="transferencia">Transferencia</option>
                  <option value="metalico">Metálico</option>
                  <option value="domiciliacion">Domiciliación</option>
                </select>
              </div>
            </div>
            {f.formaPago === 'transferencia' && field('iban', 'IBAN del arrendador (opcional)', { autoCapitalize: 'characters' })}
            {c.kind !== 'alquiler-temporada' && field('garantiaMeses', c.kind === 'alquiler-vivienda' ? 'Garantía adicional (meses, 0 a 2)' : 'Garantía adicional (meses)', { inputMode: 'numeric' })}
            {c.kind === 'alquiler-temporada' && field('causaTemporada', 'Motivo de la temporada', { placeholder: 'Contrato de trabajo temporal, estudios, vacaciones…' })}
            {c.kind === 'alquiler-local' && field('actividad', 'Actividad del local', { placeholder: 'Cafetería, oficina, tienda…' })}
            {c.kind === 'alquiler-local' && field('carenciaMeses', 'Meses sin pagar renta para obras (carencia)', { inputMode: 'numeric' })}
            {c.kind !== 'alquiler-local' && field('suministrosIncluidos', 'Suministros incluidos en la renta (opcional)', { placeholder: 'agua, internet…' })}
            {c.kind !== 'alquiler-temporada' && check('actualizacion', c.kind === 'alquiler-vivienda' ? 'Actualizar la renta cada año (IRAV)' : 'Actualizar la renta cada año (IPC)')}
            {c.kind !== 'alquiler-local' && check('amueblada', 'Amueblada')}
            {c.kind !== 'alquiler-local' && check('mascotas', 'Se permiten animales')}
            {c.kind === 'alquiler-vivienda' && check('necesidadArrendador', 'Cláusula de necesidad del arrendador (art. 9.3 LAU)')}
          </>
        )}
        {(c.kind === 'arras' || c.kind === 'reserva') && (
          <>
            <div className="grid2">
              {field('precioCents', c.kind === 'arras' ? 'Precio de venta (€)' : 'Precio ofrecido (€)', { inputMode: 'decimal' })}
              {c.kind === 'arras' ? field('arrasCents', 'Arras (€)', { inputMode: 'decimal' }) : field('depositoCents', 'Depósito (€)', { inputMode: 'decimal' })}
            </div>
            {field('fechaLimite', c.kind === 'arras' ? 'Escritura como muy tarde el' : 'Firmar las arras como muy tarde el', { type: 'date' })}
            {c.kind === 'arras' && field('cargas', 'Cargas (vacío si está libre de cargas)', { placeholder: 'Hipoteca con el banco X, que se cancelará en la escritura' })}
            {c.kind === 'reserva' && field('diasAceptacion', 'Días para que el vendedor acepte', { inputMode: 'numeric' })}
            {c.kind === 'reserva' && check('financiacion', 'Condicionada a conseguir hipoteca')}
          </>
        )}
        {field('lugar', 'Lugar de firma')}
        <TextArea label="Otras condiciones (opcional, una por línea)" value={String(f.otrasCondiciones ?? '')} onChange={(v) => set('otrasCondiciones', v)} rows={3} />
      </section>

      <section className="card" aria-label="Texto del contrato">
        <div className="row">
          <h2>Texto del contrato</h2>
          {!editando && <button type="button" className="link-btn" onClick={() => { if (!editado) setTexto(shown); setEditado(true); setEditando(true); setSaved(false); }}>Editar texto</button>}
        </div>
        {editado && (
          <div className="alert warn">
            Has cambiado el texto a mano: ya no se actualiza solo con los datos.{' '}
            <button type="button" className="link-btn" onClick={() => { if (window.confirm('Se perderán tus cambios en el texto. ¿Volver a generarlo con los datos?')) { setEditado(false); setEditando(false); setSaved(false); } }}>Volver a generarlo</button>
          </div>
        )}
        {editando ? (
          <div className="list">
            <TextField label="Título" value={texto.titulo} onChange={(v) => { setTexto((t) => ({ ...t, titulo: v })); setSaved(false); }} />
            {texto.parrafos.map((p, i) => (
              <div key={i} className="field">
                <div className="row">
                  <label htmlFor={`par-${i}`}>Párrafo {i + 1}</label>
                  <button type="button" className="link-btn danger" aria-label={`Quitar el párrafo ${i + 1}`} onClick={() => { setTexto((t) => ({ ...t, parrafos: t.parrafos.filter((_, j) => j !== i) })); setSaved(false); }}><IconX /></button>
                </div>
                <textarea id={`par-${i}`} rows={Math.min(10, Math.max(2, Math.ceil(p.length / 45)))} value={p} onChange={(e) => { const v = e.target.value; setTexto((t) => ({ ...t, parrafos: t.parrafos.map((x, j) => (j === i ? v : x)) })); setSaved(false); }} />
              </div>
            ))}
            <button type="button" className="btn secondary block" onClick={() => { setTexto((t) => ({ ...t, parrafos: [...t.parrafos, ''] })); setSaved(false); }}><IconPlus />Añadir párrafo</button>
            <button type="button" className="btn secondary block" onClick={() => setEditando(false)}>Terminar de editar</button>
          </div>
        ) : (
          <article className="doc-text contrato-text" aria-label="Vista previa del contrato">
            <h2>{shown.titulo}</h2>
            {shown.parrafos.map((p, i) => <p key={i}>{p}</p>)}
          </article>
        )}
      </section>
      </>}

      <ErrorBox message={msg} />
      {saved && <div className="alert ok" role="status">Borrador guardado.</div>}
      <button type="button" className="btn primary block" onClick={prepare} disabled={busy}>{busy ? 'Guardando…' : 'Preparar para firmar'}</button>
      <button type="button" className="btn secondary block" onClick={save} disabled={busy}>Guardar borrador</button>
      <p className="muted small">{esPdf ? 'Al prepararlo para firmar, el PDF y las personas quedan fijos.' : 'Al prepararlo para firmar, el texto queda fijo.'} Si nadie ha firmado aún, podrás volver a borrador para cambiarlo.</p>
    </Screen>
  );
}

/** Contrato en PDF: el archivo, su título y en calidad de qué firma cada lado. */
function PdfCard({ pdf, error, titulo, onTitulo, onPdf, rolA, rolB, setRol, errRol }: {
  pdf?: PdfContrato; error?: string; titulo: string; onTitulo: (v: string) => void; onPdf: (p: PdfContrato) => void;
  rolA: string; rolB: string; setRol: (k: string, v: string) => void; errRol: (k: string) => string | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  const inputFotos = useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const preset = ROLES_PDF.findIndex(([a, b]) => a === rolA && b === rolB);
  const [otro, setOtro] = useState(preset < 0);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      onPdf(await guardarPdf(db, bytes, file.name));
    } catch (e) {
      setMsg(e instanceof RepoError ? e.message : 'No se ha podido leer el PDF.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const addFotos = (list: FileList | null) => {
    const nuevas = Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name));
    if (inputFotos.current) inputFotos.current.value = '';
    if (!nuevas.length) return;
    setMsg(null);
    setFotos((prev) => {
      const todas = [...prev, ...nuevas];
      if (todas.length > MAX_FOTOS) setMsg(`Como mucho ${MAX_FOTOS} fotos por contrato.`);
      return todas.slice(0, MAX_FOTOS);
    });
  };

  const unirFotos = async () => {
    if (!fotos.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const bytes = await fotosAPdf(fotos, titulo || 'Contrato');
      const nombre = `${(titulo || 'Contrato').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60)} (fotos).pdf`;
      onPdf(await guardarPdf(db, bytes, nombre));
      setFotos([]);
    } catch (e) {
      setMsg(e instanceof FotosError || e instanceof RepoError ? e.message : 'No se han podido unir las fotos en un PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-label="Documento">
      <h2>Documento</h2>
      {pdf ? (
        <>
          <p className="small"><strong>{pdf.nombre}</strong><br /><span className="muted">{pdf.paginas} {pdf.paginas === 1 ? 'página' : 'páginas'} · {pdf.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(pdf.bytes / 1024))} KB` : `${(pdf.bytes / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`}</span></p>
          <PdfPreview key={pdf.sha256} sha256={pdf.sha256} paginas={pdf.paginas} />
        </>
      ) : (
        <p className="muted small">Sube el contrato ya redactado (exportado a PDF desde Word, Google Docs, Pages…) o haz fotos de cada hoja si lo tienes en papel. Lo que se firma es exactamente ese archivo.</p>
      )}
      {(error || msg) && <div className="alert error" role="alert">{msg ?? error}</div>}
      <button type="button" className={`btn ${pdf ? 'secondary' : 'primary'} block`} onClick={() => input.current?.click()} disabled={busy}>
        {busy && !fotos.length ? 'Leyendo el PDF…' : pdf ? 'Cambiar el PDF' : 'Subir el PDF'}
      </button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden data-testid="pdf-input" onChange={(e) => upload(e.target.files?.[0])} />
      <button type="button" className="btn secondary block" onClick={() => inputFotos.current?.click()} disabled={busy}>
        {fotos.length ? 'Añadir más fotos' : pdf ? 'Cambiarlo por fotos del contrato en papel' : 'Hacer fotos del contrato en papel'}
      </button>
      <input ref={inputFotos} type="file" accept="image/*" multiple hidden data-testid="fotos-input" onChange={(e) => addFotos(e.target.files)} />
      {fotos.length > 0 && (
        <div aria-label="Fotos para el PDF">
          <p className="small">{fotos.length} {fotos.length === 1 ? 'hoja' : 'hojas'}, en este orden:</p>
          <ol className="small">
            {fotos.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                {f.name || `Foto ${i + 1}`}{' '}
                <button type="button" className="link-btn danger" onClick={() => setFotos((p) => p.filter((_, j) => j !== i))} aria-label={`Quitar la hoja ${i + 1}`}>Quitar</button>
              </li>
            ))}
          </ol>
          <button type="button" className="btn primary block" onClick={unirFotos} disabled={busy}>
            {busy ? 'Preparando el PDF…' : `Unir ${fotos.length === 1 ? 'la foto' : `las ${fotos.length} fotos`} en un PDF`}
          </button>
        </div>
      )}
      <TextField label="Título" value={titulo} onChange={onTitulo} placeholder="Contrato de arrendamiento de vivienda" />
      <div className="field">
        <label htmlFor="roles">Quién firma</label>
        <select id="roles" value={otro ? 'otro' : String(preset)} onChange={(e) => {
          const v = e.target.value;
          if (v === 'otro') return setOtro(true);
          setOtro(false);
          const [a, b] = ROLES_PDF[Number(v)];
          setRol('rolA', a);
          setRol('rolB', b);
        }}>
          {ROLES_PDF.map(([a, b], i) => <option key={a} value={i}>{a} y {b.toLowerCase()}</option>)}
          <option value="otro">Otros (escribirlos)</option>
        </select>
      </div>
      {otro && (
        <div className="grid2">
          <TextField label="Primera parte" value={rolA} onChange={(v) => setRol('rolA', v)} error={errRol('rolA')} placeholder="Cedente" />
          <TextField label="Segunda parte" value={rolB} onChange={(v) => setRol('rolB', v)} error={errRol('rolB')} placeholder="Cesionario" />
        </div>
      )}
    </section>
  );
}
