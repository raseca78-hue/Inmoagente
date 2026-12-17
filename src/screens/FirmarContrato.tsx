import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorBox } from '../components/Fields';
import { Screen } from '../components/Layout';
import { EnvioFirma } from '../components/EnvioFirma';
import { Caducado, Rechazar } from '../components/Rechazar';
import { SignStep } from '../components/SignStep';
import { PdfViewer } from '../components/PdfViewer';
import { CloudError, downloadPdf } from '../lib/cloud';
import { sha256Bytes } from '../lib/contrato-hash';
import { downloadBlob } from '../lib/browser';
import { firmaTextHash } from '../lib/contrato-hash';
import { makeContratoReturnLink, readContratoSignLink, type ContratoLinkData } from '../lib/contrato-remote';
import { formatDate, formatDateTime } from '../lib/dates';
import { haCaducado } from '../lib/envios';
import { RemoteError, waUrl } from '../lib/remote';
import type { Point } from '../lib/signature';
import type { Contrato, ParteFinal } from '../lib/types';

type Data = ContratoLinkData & { parte: ParteFinal; bytes?: Uint8Array<ArrayBuffer> };
type State =
  | { step: 'loading' }
  | { step: 'error'; message: string }
  | { step: 'sign'; data: Data }
  | { step: 'done'; data: Data; link: string; text: string; png: string; signedAt: string; dispositivo: string };

/**
 * Pantalla que abre cada parte con su enlace: lee el contrato, firma en su móvil y devuelve la firma
 * al agente con otro enlace. No guarda nada en su móvil.
 */
export default function FirmarContrato() {
  const [search] = useSearchParams();
  const d = search.get('d') ?? '';
  const [state, setState] = useState<State>({ step: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [rechazado, setRechazado] = useState(false);

  useEffect(() => {
    let alive = true;
    (async (): Promise<Data> => {
      const data = await readContratoSignLink(d);
      if (!data.final.pdf || !data.remoto || haCaducado(data.caducaAt)) return data;
      // Contrato en PDF: se descarga cifrado y se comprueba que es exactamente el que se preparó.
      const bytes = await downloadPdf(data.remoto);
      if ((await sha256Bytes(bytes)) !== data.final.pdf.sha256) throw new RemoteError('El PDF recibido no coincide con el del contrato. Pida que se lo vuelvan a enviar.');
      return { ...data, bytes };
    })()
      .then((data) => alive && setState({ step: 'sign', data }))
      .catch((e) => alive && setState({ step: 'error', message: e instanceof RemoteError || e instanceof CloudError ? e.message : 'No se ha podido abrir el enlace.' }));
    return () => {
      alive = false;
    };
  }, [d]);

  if (state.step === 'loading') return <Screen title="Contrato"><p className="muted" role="status">Abriendo el contrato…</p></Screen>;
  if (state.step === 'error') return <Screen title="Contrato"><ErrorBox message={state.message} /></Screen>;
  const { data } = state;
  const f = data.final;
  const agente = f.agente.nombreComercial || f.agente.titular;

  const enFrase = `${f.titulo.charAt(0).toLowerCase()}${f.titulo.slice(1)}`;

  if (state.step === 'sign' && haCaducado(data.caducaAt)) {
    return (
      <Screen title={f.titulo}>
        <Caducado caducaEl={formatDate(data.caducaAt!)} agente={agente} pedirUrl={waUrl(f.agente.telefono, `Hola, soy ${data.parte.nombre}. El enlace para firmar «${f.titulo}» ha caducado. ¿Me puedes enviar otro?`)} />
      </Screen>
    );
  }

  if (state.step === 'sign') {
    const sign = async (png: string, strokes: Point[][]): Promise<string | null> => {
      try {
        const signedAt = new Date().toISOString();
        if (haCaducado(data.caducaAt)) return 'El enlace acaba de caducar. Pida otro al agente.';
        const dispositivo = navigator.userAgent;
        const link = await makeContratoReturnLink({ envioId: data.envioId, signedAt, hash: await firmaTextHash(f.huella, data.parte), strokes, dispositivo });
        setState({
          step: 'done', data, link, png, signedAt, dispositivo,
          text: `He firmado el ${enFrase} como ${data.parte.rol.toLowerCase().replace(/ \d+$/, '')}. Abre este enlace para guardar mi firma:\n\n${link}`,
        });
        window.scrollTo(0, 0);
        return null;
      } catch {
        return 'No se ha podido preparar la firma. Inténtelo de nuevo.';
      }
    };
    return (
      <Screen title={f.titulo}>
        {!rechazado && (
          <>
            <p className="muted">{agente} le envía este contrato para que lo lea y, si está de acuerdo, lo firme con el dedo como <strong>{data.parte.rol.toLowerCase().replace(/ \d+$/, '')}</strong>.{data.caducaAt ? ` Puede firmarlo hasta el ${formatDate(data.caducaAt)}.` : ''}</p>
            {data.firmados.length > 0 && <div className="alert ok">Ya han firmado: {data.firmados.map((x) => `${x.nombre} (${x.rol}, ${formatDateTime(x.signedAt)})`).join('; ')}.</div>}
            {data.bytes && (
              <section className="card" aria-label="PDF del contrato">
                <h2>Lea el contrato</h2>
                <PdfViewer data={data.bytes} />
              </section>
            )}
            <SignStep doc={{ titulo: f.titulo, parrafos: f.parrafos, firmante: { nombre: data.parte.nombre, dni: data.parte.dni } }} borrador={f.borrador} onSign={sign} remote />
          </>
        )}
        <Rechazar id={data.envioId} documento={`el ${enFrase}`} nombre={data.parte.nombre} agente={agente} telefono={f.agente.telefono} buzon={data.buzon} onRechazado={() => setRechazado(true)} />
      </Screen>
    );
  }

  /** Copia para quien firma: el contrato con su firma (las demás, si faltan, como pendientes). */
  const pdf = async () => {
    try {
      const { buildContratoPdf, contratoPdfName } = await import('../lib/contrato-pdf');
      const copia: Contrato = {
        id: data.envioId, kind: data.bytes ? 'pdf' : 'alquiler-vivienda', datos: { lugar: '', direccion: '', localidad: '', refCatastral: '', descripcion: '' }, partes: [],
        titulo: f.titulo, parrafos: f.parrafos, textoEditado: false, estado: 'firmando', final: f, envios: [], notaPrivada: '', createdAt: state.signedAt, updatedAt: state.signedAt,
        firmas: [{ parteId: data.parte.id, rol: data.parte.rol, nombre: data.parte.nombre, dni: data.parte.dni, signedAt: state.signedAt, firmaPng: state.png, dispositivo: state.dispositivo, consentimiento: true, remota: true, huellaContrato: f.huella, huella: '' }],
      };
      if (data.bytes) {
        const { buildContratoPdfConOriginal } = await import('../lib/contrato-pdfmerge');
        downloadBlob(await buildContratoPdfConOriginal(copia, data.bytes), contratoPdfName(copia));
      } else {
        downloadBlob(buildContratoPdf(copia).output('blob'), contratoPdfName(copia));
      }
    } catch {
      setError('No se ha podido generar el PDF.');
    }
  };
  return (
    <Screen title={f.titulo}>
      <div className="alert ok" role="status">Contrato firmado.</div>
      <EnvioFirma buzon={data.buzon} enlace={state.link} mensaje={state.text} agente={agente} telefono={f.agente.telefono} />
      <button type="button" className="btn secondary block" onClick={pdf}>Descargar mi copia en PDF</button>
      <p className="muted small">Cuando hayan firmado todos, {agente} le enviará el contrato firmado por todas las partes.</p>
      <ErrorBox message={error} />
    </Screen>
  );
}
