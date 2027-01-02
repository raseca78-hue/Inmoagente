import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addActividad, marcarHecho } from '../db/actividades';
import { db } from '../db/db';
import { enAgencia } from '../db/limites';
import { getClaveMovil, getSettings, RepoError } from '../db/repo';
import { ErrorBox, TextArea } from '../components/Fields';
import { Loading, NotFound, Screen } from '../components/Layout';
import { CloudError } from '../lib/cloud';
import { completar, pedirRespuesta, peticionIA, textoDeConsulta, ultimaConsulta } from '../lib/ia';
import { copiarTexto, esIos } from '../lib/nativo';
import { mostrarPro, usePro } from '../lib/pro';
import { waUrl } from '../lib/remote';

/** Prepara con IA la respuesta a un cliente. El agente la revisa, la cambia y la envía él. */
export default function Responder() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const aviso = params.get('aviso') ?? '';
  const navigate = useNavigate();
  const { pro, comprobado } = usePro();
  const data = useLiveQuery(async () => {
    const cliente = await db.buyers.get(id);
    if (!cliente) return null;
    const acts = await db.actividades.where('buyerId').equals(id).toArray();
    const s = await getSettings(db);
    return {
      cliente, acts, pisos: (await db.properties.toArray()).filter((p) => !p.paraCaptar), agente: s.titular.trim().split(/\s+/)[0] || s.nombreComercial,
      agencia: await enAgencia(db), aceptada: !!(await db.meta.get('ia'))?.at,
    };
  }, [id]);

  /** Null mientras no se toca: vale lo que salga de la última consulta. */
  const [pisoElegido, setPisoId] = useState<string | null>(null);
  const [mensajeEscrito, setMensaje] = useState<string | null>(null);
  const [indicaciones, setIndicaciones] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [busy, setBusy] = useState(false);
  const parar = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [verDatos, setVerDatos] = useState(false);


  const back = `/compradores/${id}`;
  if (data === undefined) return <Screen title="Preparar respuesta" back={back}><Loading /></Screen>;
  if (data === null) return <NotFound what="El comprador" back="/compradores" />;
  const { cliente, pisos, agente, agencia, aceptada } = data;
  const avisado = data.acts.find((x) => x.id === aviso);
  const consulta = ultimaConsulta(data.acts, avisado?.propertyId);
  const delCliente = avisado?.propertyId ?? consulta?.propertyId ?? pisos.find((x) => x.anuncio && x.anuncio === cliente.anuncio)?.id;
  const pisoId = pisoElegido ?? (pisos.some((x) => x.id === delCliente) ? delCliente! : '');
  const mensaje = mensajeEscrito ?? textoDeConsulta(consulta);

  if (comprobado && !pro && !agencia) {
    return (
      <Screen title="Preparar respuesta" back={back}>
        <section className="card">
          <h2>Incluido en InmoAgente Pro</h2>
          <p>La IA lee los datos del piso y lo que pregunta el cliente, y te deja la respuesta escrita. Tú la revisas y la envías.</p>
          {esIos() ? <button type="button" className="btn primary block" onClick={() => void mostrarPro('Respuestas preparadas con IA.').catch(() => undefined)}>Ver InmoAgente Pro</button> : <p className="small">InmoAgente Pro está en la app de iPhone.</p>}
        </section>
      </Screen>
    );
  }
  if (!aceptada) {
    return (
      <Screen title="Preparar respuesta" back={back}>
        <section className="card" aria-label="Permiso para usar la IA">
          <h2>Antes de empezar</h2>
          <p>Para escribir la respuesta, InmoAgente manda a la IA de Meta (Muse):</p>
          <ul className="small"><li>lo que ha preguntado el cliente,</li><li>los datos del anuncio del piso,</li><li>lo que tú le indiques.</li></ul>
          <p>La app quita antes los nombres del cliente y del propietario, los teléfonos, los emails y los DNI. Tampoco manda la dirección del piso. Aun así, revisa el texto: no escribas datos personales.</p>
          <p className="small muted">La IA puede equivocarse. Nada se envía al cliente hasta que lo envías tú.</p>
          <button type="button" className="btn primary block" onClick={() => void db.meta.put({ id: 'ia', at: new Date().toISOString() })}>Aceptar y continuar</button>
        </section>
      </Screen>
    );
  }

  const piso = pisos.find((p) => p.id === pisoId);
  const peticion = peticionIA({ mensaje, indicaciones, piso, cliente });

  const preparar = async () => {
    if (busy) return;
    if (!mensaje.trim() && !indicaciones.trim()) return setError('Escribe qué ha preguntado el cliente o qué quieres decirle.');
    const c = new AbortController();
    parar.current = c;
    setBusy(true);
    setError(null);
    setCopiado(false);
    try {
      const t = await pedirRespuesta(await getClaveMovil(db), peticion, c.signal);
      if (!c.signal.aborted) setRespuesta(completar(t, cliente.nombre, agente));
    } catch (e) {
      if (!c.signal.aborted) setError(e instanceof CloudError ? e.message : 'No se ha podido preparar la respuesta. Inténtalo otra vez.');
    } finally {
      if (parar.current === c) setBusy(false);
    }
  };
  const cancelar = () => {
    parar.current?.abort();
    parar.current = null;
    setBusy(false);
  };
  const copiar = async () => {
    try {
      await copiarTexto(respuesta);
      setCopiado(true);
    } catch {
      setError('No se ha podido copiar. Mantén pulsado el texto para copiarlo.');
    }
  };
  const apuntar = async () => {
    try {
      await addActividad(db, { tipo: 'whatsapp', texto: `Le he contestado:\n${respuesta.trim()}`.slice(0, 2000), buyerId: id, ...(piso ? { propertyId: piso.id } : {}) });
      if (avisado?.recordarEl && !avisado.hecho) await marcarHecho(db, avisado.id);
      navigate(aviso ? '/' : back, { replace: true });
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido apuntar.');
    }
  };

  return (
    <Screen title={`Responder a ${cliente.nombre}`} back={back}>
      <section className="card">
        <div className="field">
          <label htmlFor="resp-piso">Inmueble</label>
          <select id="resp-piso" value={pisoId} onChange={(e) => setPisoId(e.target.value)}>
            <option value="">Ninguno en concreto</option>
            {pisos.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
        </div>
        <TextArea label="Qué ha dicho el cliente" value={mensaje} onChange={setMensaje} rows={5} placeholder="Pega aquí su mensaje" dictado />
        <TextArea label="Qué quieres decirle (si quieres)" value={indicaciones} onChange={setIndicaciones} rows={2} placeholder="Puedo enseñárselo el sábado por la mañana" dictado />
        <button type="button" className="link-btn" style={{ alignSelf: 'flex-start', padding: 0 }} aria-expanded={verDatos} onClick={() => setVerDatos(!verDatos)}>{verDatos ? 'Ocultar lo que se manda' : 'Ver lo que se manda a la IA'}</button>
        {verDatos && <pre className="small" data-testid="se-manda" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: 0, font: 'inherit', fontSize: 13 }}>{[peticion.inmueble, peticion.mensaje, peticion.indicaciones].filter(Boolean).join('\n\n')}</pre>}
        <ErrorBox message={error} />
        <button type="button" className={`btn ${respuesta ? 'secondary' : 'primary'} block`} onClick={preparar} disabled={busy}>{busy ? 'Escribiendo… (unos 10 segundos)' : respuesta ? 'Preparar otra' : 'Preparar respuesta'}</button>
        {busy && <button type="button" className="btn secondary block" onClick={cancelar}>Cancelar</button>}
      </section>
      {respuesta && (
        <section className="card" aria-label="Respuesta preparada">
          <TextArea label="Respuesta (revísala antes de enviarla)" value={respuesta} onChange={(v) => { setRespuesta(v); setCopiado(false); }} rows={9} />
          {cliente.telefono && <a className="btn primary block" href={waUrl(cliente.telefono, respuesta)} target="_blank" rel="noopener noreferrer">Abrir en WhatsApp</a>}
          <button type="button" className="btn secondary block" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar para Idealista o email'}</button>
          <button type="button" className="btn secondary block" onClick={apuntar}>Ya la he enviado: apuntarlo</button>
        </section>
      )}
    </Screen>
  );
}
