import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Screen } from '../components/Layout';
import { ErrorBox } from '../components/Fields';
import { EnvioFirma } from '../components/EnvioFirma';
import { Caducado, Rechazar } from '../components/Rechazar';
import { SignStep } from '../components/SignStep';
import { addMonths } from '../lib/audit';
import { buildEncargo, type DocumentText } from '../lib/documents';
import { downloadBlob } from '../lib/browser';
import { formatDate } from '../lib/dates';
import { haCaducado } from '../lib/envios';
import { makeReturnLink, readSignLink, waUrl, RemoteError, textHash, type SignLinkData } from '../lib/remote';
import type { Point } from '../lib/signature';
import type { SignedDocument } from '../lib/types';

type State =
  | { step: 'loading' }
  | { step: 'error'; message: string }
  | { step: 'sign'; data: SignLinkData; preview: DocumentText; notice?: string }
  | { step: 'done'; data: SignLinkData; link: string; copy: SignedDocument };

/**
 * Pantalla que abre el propietario con el enlace de WhatsApp: lee la nota, firma en su móvil
 * y devuelve la firma al agente con otro enlace. No guarda nada en su móvil.
 */
export default function RemoteSign() {
  const [search] = useSearchParams();
  const d = search.get('d') ?? '';
  const [state, setState] = useState<State>({ step: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [rechazada, setRechazada] = useState(false);

  useEffect(() => {
    let alive = true;
    readSignLink(d)
      .then((data) => alive && setState({ step: 'sign', data, preview: buildEncargo(data.agente, data.inmueble, data.condiciones, new Date().toISOString()) }))
      .catch((e) => alive && setState({ step: 'error', message: e instanceof RemoteError ? e.message : 'No se ha podido abrir el enlace.' }));
    return () => {
      alive = false;
    };
  }, [d]);

  if (state.step === 'loading') return <Screen title="Nota de encargo"><p className="muted" role="status">Abriendo documento…</p></Screen>;
  if (state.step === 'error') return <Screen title="Nota de encargo"><ErrorBox message={state.message} /></Screen>;

  const { data } = state;
  const agentName = data.agente.nombreComercial || data.agente.titular;

  if (state.step === 'sign' && haCaducado(data.caducaAt)) {
    return (
      <Screen title="Nota de encargo">
        <Caducado caducaEl={formatDate(data.caducaAt!)} agente={agentName} pedirUrl={waUrl(data.agente.telefono, `Hola, el enlace para firmar la nota de encargo de «${data.inmueble.titulo.trim()}» ha caducado. ¿Me puedes enviar otro?`)} />
      </Screen>
    );
  }

  if (state.step === 'sign') {
    const sign = async (png: string, strokes: Point[][]): Promise<string | null> => {
      const signedAt = new Date().toISOString();
      if (haCaducado(data.caducaAt)) return 'El enlace acaba de caducar. Pida otro al agente.';
      const text = buildEncargo(data.agente, data.inmueble, data.condiciones, signedAt);
      if (JSON.stringify(text) !== JSON.stringify(state.preview)) {
        setState({ ...state, preview: text, notice: 'La fecha del documento ha cambiado. Revise el texto y vuelva a firmar.' });
        return 'Vuelva a firmar con el texto actualizado.';
      }
      try {
        const dispositivo = navigator.userAgent;
        const link = await makeReturnLink({ id: data.id, signedAt, hash: await textHash(text), strokes, dispositivo });
        const copy: SignedDocument = {
          id: data.id, kind: 'encargo', propertyId: '', titulo: text.titulo, parrafos: text.parrafos, firmante: text.firmante,
          agente: data.agente, borrador: data.borrador, firmaPng: png, consentimiento: true, signedAt,
          venceAt: addMonths(signedAt, data.condiciones.meses), dispositivo, remota: true, notaPrivada: '',
        };
        setState({ step: 'done', data, link, copy });
        window.scrollTo(0, 0);
        return null;
      } catch {
        return 'No se ha podido preparar la firma. Inténtelo de nuevo.';
      }
    };
    return (
      <Screen title="Nota de encargo">
        {!rechazada && (
          <>
            <p className="muted">{agentName} le envía esta nota de encargo para que la lea y, si está de acuerdo, la firme con el dedo.{data.caducaAt ? ` Puede firmarla hasta el ${formatDate(data.caducaAt)}.` : ''}</p>
            {state.notice && <div className="alert warn">{state.notice}</div>}
            <SignStep doc={state.preview} borrador={data.borrador} onSign={sign} remote />
          </>
        )}
        <Rechazar id={data.id} documento={`la nota de encargo de «${data.inmueble.titulo.trim()}»`} nombre={data.inmueble.propietario.nombre} agente={agentName} telefono={data.agente.telefono} buzon={data.buzon} onRechazado={() => setRechazada(true)} />
      </Screen>
    );
  }

  const message = `He firmado la nota de encargo de «${data.inmueble.titulo.trim()}». Abre este enlace para guardarla:\n\n${state.link}`;
  const downloadPdf = async () => {
    try {
      const { buildPdf, pdfFileName } = await import('../lib/pdf');
      downloadBlob(buildPdf(state.copy).output('blob'), pdfFileName(state.copy));
    } catch {
      setError('No se ha podido generar el PDF.');
    }
  };

  return (
    <Screen title="Nota de encargo">
      <div className="alert ok" role="status">Documento firmado.</div>
      <EnvioFirma buzon={data.buzon} enlace={state.link} mensaje={message} agente={agentName} telefono={data.agente.telefono} />
      <button type="button" className="btn secondary block" onClick={downloadPdf}>Descargar mi copia en PDF</button>
      <ErrorBox message={error} />
    </Screen>
  );
}
