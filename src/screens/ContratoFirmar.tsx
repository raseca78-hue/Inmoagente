import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../db/db';
import { firmarEnPersona } from '../db/contratos';
import { RepoError } from '../db/repo';
import { Loading, NotFound, Screen } from '../components/Layout';
import { SignStep } from '../components/SignStep';
import { PdfGuardado } from '../components/PdfGuardado';
import { formatDateTime } from '../lib/dates';

/** Una parte firma el contrato en el móvil del agente. */
export default function ContratoFirmar() {
  const { id = '', parteId = '' } = useParams();
  const navigate = useNavigate();
  const c = useLiveQuery(async () => (await db.contratos.get(id)) ?? null, [id]);
  if (c === undefined) return <Screen title="Firmar" back={`/contratos/${id}`}><Loading /></Screen>;
  if (!c) return <NotFound what="El contrato" back="/contratos" />;
  const p = c.final?.partes.find((x) => x.id === parteId);
  const firma = c.firmas.find((f) => f.parteId === parteId);
  if (!c.final || !p) {
    return (
      <Screen title="Firmar" back={`/contratos/${id}`}>
        <div className="alert warn">{c.final ? 'Esa persona no firma este contrato.' : 'Prepara el contrato para firmar antes.'}</div>
        <Link to={`/contratos/${id}`} className="btn secondary block">Volver al contrato</Link>
      </Screen>
    );
  }
  if (firma) return <Screen title="Firmar" back={`/contratos/${id}`}><div className="alert ok">{p.nombre} ya ha firmado este contrato.</div></Screen>;

  return (
    <Screen title={`Firma: ${p.rol}`} back={`/contratos/${id}`}>
      {c.firmas.length > 0 && (
        <div className="alert ok">Ya han firmado: {c.firmas.map((f) => `${f.nombre} (${f.rol}, ${formatDateTime(f.signedAt)})`).join('; ')}.</div>
      )}
      {c.final.pdf && (
        <section className="card" aria-label="PDF del contrato">
          <h2>Lea el contrato</h2>
          <PdfGuardado sha256={c.final.pdf.sha256} paginas={c.final.pdf.paginas} open />
        </section>
      )}
      <SignStep
        doc={{ titulo: c.final.titulo, parrafos: c.final.parrafos, firmante: { nombre: p.nombre, dni: p.dni } }}
        borrador={c.final.borrador}
        onSign={async (png) => {
          try {
            await firmarEnPersona(db, c.id, p.id, { firmaPng: png, dispositivo: navigator.userAgent, consentimiento: true });
            navigate(`/contratos/${c.id}?firma=${encodeURIComponent(p.nombre)}`, { replace: true });
            return null;
          } catch (e) {
            return e instanceof RepoError ? e.message : 'No se ha podido guardar la firma.';
          }
        }}
      />
    </Screen>
  );
}
