import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Escaner } from '../components/Escaner';
import { ErrorBox } from '../components/Fields';
import { Loading, Screen } from '../components/Layout';
import { PdfSlot } from '../components/PdfSlot';
import { LimiteAviso } from '../components/Pro';
import { SubidoForm } from '../components/SubidoForm';
import { db } from '../db/db';
import { addAttachment, getSettings, RepoError } from '../db/repo';
import { CLASES, clienteDe, comprobarArchivo, CREAR, guardarSubido, validarSubido, venceElDe, type DatosSubido } from '../db/subidos';
import { exigirHueco, LimiteError } from '../db/limites';
import { todayMadrid } from '../lib/dates';
import { textoDePdf } from '../lib/pdf-texto';
import { buscarCliente, buscarPiso, esClase, reconocer, type Reconocido } from '../lib/reconocer';
import { ATTACHMENT_TYPES, type AttachmentType, type ClaseSubido } from '../lib/types';

interface Archivo {
  nombre: string;
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
  paginas: number;
}

const ROL_INICIAL: Record<ClaseSubido, string> = { contrato: 'Arrendador', encargo: 'Propietario', visita: 'Visitante' };

/** Un solo sitio para subir cualquier documento: la app lee qué es y propone dónde guardarlo. */
export default function SubirDocumento() {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<Archivo | null>(null);
  const [rec, setRec] = useState<Reconocido | null>(null);
  const [tipo, setTipo] = useState<ClaseSubido | AttachmentType>('contrato');
  const [d, setD] = useState<DatosSubido | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [yaEsta, setYaEsta] = useState<string | null>(null);
  const [limite, setLimite] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(async () => ({
    pisos: await db.properties.orderBy('updatedAt').reverse().toArray(),
    clientes: await db.buyers.orderBy('nombre').toArray(),
    settings: await getSettings(db),
  }));
  if (!data) return <Screen title="Subir documento" back="/"><Loading /></Screen>;
  const { pisos, clientes, settings } = data;

  const leer = async (bytes: Uint8Array<ArrayBuffer>, nombre: string) => {
    const { sha256, paginas = 1 } = await comprobarArchivo(bytes, 'application/pdf');
    const igual = await db.subidos.where('sha256').equals(sha256).first();
    if (igual) {
      setYaEsta(igual.id);
      throw new RepoError('Ese mismo archivo ya está guardado.');
    }
    // Sin texto (escaneado) o con un texto que no se deja leer, se rellena a mano.
    const r = reconocer(await textoDePdf(bytes).catch(() => []), settings.nif);
    const clase: ClaseSubido = esClase(r.tipo) ? r.tipo : 'contrato';
    const piso = pisos.some((p) => p.id === search.get('piso')) ? search.get('piso')! : buscarPiso(r, pisos);
    const cliente = clientes.some((c) => c.id === search.get('cliente')) ? search.get('cliente')! : buscarCliente(r.personas, clientes);
    setRec(r);
    setTipo(r.tipo ?? 'contrato');
    setD({
      clase, titulo: r.titulo || nombre.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim(), firmadoEl: r.fecha ?? '',
      venceEl: clase === 'encargo' && r.fecha && r.meses ? venceElDe(r.fecha, r.meses) : '',
      personas: r.personas.length ? r.personas : [{ rol: ROL_INICIAL[clase], nombre: '', dni: '' }],
      propertyId: piso ?? (esClase(r.tipo) && r.inmueble.direccion ? CREAR : ''),
      buyerId: cliente ?? (clienteDe(r.personas) ? CREAR : ''),
    });
    setArchivo({ nombre, bytes, sha256, paginas });
    window.scrollTo(0, 0);
  };
  const subir = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setYaEsta(null);
    try {
      await leer(new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido leer el archivo.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  if (!archivo || !d || !rec) {
    return (
      <Screen title="Subir documento" back="/">
        <p className="muted">Sube un documento que ya esté firmado. La app lee qué es, quién lo firma y de qué piso es, y lo guarda en su sitio. Nada sale de este móvil.</p>
        <button type="button" className="btn primary block" onClick={() => input.current?.click()} disabled={busy}>{busy ? 'Leyendo el documento…' : 'Elegir un PDF'}</button>
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden data-testid="subir-input" onChange={(e) => subir(e.target.files?.[0])} />
        <ErrorBox message={error} />
        {yaEsta && <Link to={`/subidos/${yaEsta}`} className="btn secondary block">Ver el que está guardado</Link>}
        <section className="card" aria-label="Si lo tienes en papel">
          <h2>Si lo tienes en papel</h2>
          <Escaner titulo="Documento firmado" disabled={busy} onPdf={(b) => leer(b, `Documento escaneado ${todayMadrid()}.pdf`)} mensajeError={(e) => (e instanceof RepoError ? e.message : null)} textoGuardar={(n) => `Seguir con ${n === 1 ? 'esta hoja' : `estas ${n} hojas`}`} />
        </section>
      </Screen>
    );
  }

  const firmado = esClase(tipo);
  const inm = rec.inmueble;
  const crearPiso = inm.titulo || inm.direccion || undefined;
  const cliente = clienteDe(d.personas);
  const pisoElegido = pisos.find((p) => p.id === d.propertyId);

  const cambiarTipo = (t: ClaseSubido | AttachmentType) => {
    setTipo(t);
    setErrores({});
    if (esClase(t)) {
      const vacia = d.personas.length === 1 && !d.personas[0].nombre;
      setD({ ...d, clase: t, ...(vacia ? { personas: [{ rol: ROL_INICIAL[t], nombre: '', dni: '' }] } : {}) });
    } else if (d.propertyId === CREAR) setD({ ...d, propertyId: '' });
  };
  const guardar = async () => {
    if (busy) return;
    setError(null);
    setLimite(false);
    const blob = new Blob([archivo.bytes], { type: 'application/pdf' });
    if (!firmado) {
      if (!pisoElegido) return setErrores({ piso: 'Elige el piso al que pertenece.' });
    } else {
      const e = validarSubido(d, todayMadrid());
      setErrores(e);
      if (Object.keys(e).length) return setError('Revisa los datos marcados.');
    }
    setBusy(true);
    try {
      if (!firmado) {
        await addAttachment(db, { propertyId: pisoElegido!.id, tipo: tipo as AttachmentType, nombre: archivo.nombre, blob });
        return navigate(`/pisos/${pisoElegido!.id}`, { replace: true });
      }
      const nuevoPiso = d.propertyId === CREAR;
      if (nuevoPiso) await exigirHueco(db, 'piso');
      const nuevoCliente = d.clase !== 'encargo' && d.buyerId === CREAR && !!cliente;
      const id = await guardarSubido(
        db, { ...d, propertyId: nuevoPiso ? '' : d.propertyId, buyerId: d.buyerId === CREAR || d.clase === 'encargo' ? '' : d.buyerId },
        { nombre: archivo.nombre, blob, sha256: archivo.sha256, paginas: archivo.paginas },
        { ...(nuevoPiso ? { piso: { ...inm, alquiler: rec.alquiler } } : {}), cliente: nuevoCliente },
      );
      navigate(`/subidos/${id}?nuevo=1`, { replace: true });
    } catch (e) {
      if (e instanceof LimiteError) setLimite(true);
      else setError(e instanceof RepoError ? e.message : 'No se ha podido guardar el documento.');
      setBusy(false);
    }
  };

  return (
    <Screen title="Subir documento" back="/">
      <div className={`alert ${rec.tipo ? 'ok' : 'warn'}`} role="status">
        {rec.tipo ? 'He leído el documento y he rellenado esto. Compruébalo antes de guardar.' : 'No he podido leer el texto (será un escaneo o una foto). Rellena los datos.'}
      </div>
      <section className="card" aria-label="Documento">
        <p className="small"><strong style={{ overflowWrap: 'anywhere' }}>{archivo.nombre}</strong></p>
        <PdfSlot bytes={archivo.bytes} error={null} paginas={archivo.paginas} />
        <div className="field">
          <label htmlFor="sub-tipo">Qué es</label>
          <select id="sub-tipo" value={tipo} onChange={(e) => cambiarTipo(e.target.value as ClaseSubido | AttachmentType)}>
            <optgroup label="Documentos firmados">{CLASES.map((c) => <option key={c.clase} value={c.clase}>{c.nombre}</option>)}</optgroup>
            <optgroup label="Documentación del piso">{ATTACHMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</optgroup>
          </select>
        </div>
      </section>
      {firmado ? (
        <SubidoForm d={d} onChange={setD} errores={errores} pisos={pisos} clientes={clientes} crearPiso={crearPiso} crearCliente={cliente?.nombre} />
      ) : (
        <section className="card" aria-label="Dónde va">
          <div className="field">
            <label htmlFor="sub-piso">Piso</label>
            <select id="sub-piso" value={d.propertyId ?? ''} onChange={(e) => setD({ ...d, propertyId: e.target.value })}>
              <option value="">— Elegir —</option>
              {pisos.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
            </select>
            {errores.piso && <span className="error">{errores.piso}</span>}
            {pisos.length === 0 && <span className="muted small">Primero da de alta el piso.</span>}
          </div>
        </section>
      )}
      <ErrorBox message={error} />
      {limite && <><LimiteAviso tipo="piso" /><p className="muted small">También puedes guardar el documento sin piso nuevo: elige otro en «Piso».</p></>}
      <button type="button" className="btn primary block" onClick={guardar} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      <button type="button" className="btn secondary block" onClick={() => { setArchivo(null); setD(null); setRec(null); setErrores({}); setError(null); }} disabled={busy}>Elegir otro documento</button>
    </Screen>
  );
}
