import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { clienteDeConsulta, guardarConsulta, pisoDeConsulta } from '../db/consultas';
import { RepoError } from '../db/repo';
import { ErrorBox, TextArea, TextField } from '../components/Fields';
import { Screen } from '../components/Layout';
import { limpiarTelefono, parseLeads, type ParsedLead } from '../lib/idealista';
import { leerPortapapeles } from '../lib/nativo';
import type { Buyer, Property } from '../lib/types';
import { checkEmail, checkPhone } from '../lib/validation';

interface Fila { l: ParsedLead; pisoId: string; elegida: boolean }

export default function BuyerImport() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [pisos, setPisos] = useState<Property[]>([]);
  const [clientes, setClientes] = useState<Buyer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pegar = async () => {
    try {
      const t = await leerPortapapeles();
      setText(t);
      setFilas(null);
      setError(null);
      if (t.trim()) await leer(t);
    } catch {
      setError('No se ha podido leer el portapapeles. Pega el texto en el recuadro.');
    }
  };

  const leer = async (t: string) => {
    setError(null);
    if (!t.trim()) return setError('Pega primero el texto de la consulta.');
    const ls = parseLeads(t);
    const ps = await db.properties.orderBy('updatedAt').reverse().toArray().catch(() => db.properties.toArray());
    setPisos(ps);
    setClientes(await db.buyers.toArray());
    setFilas(ls.map((l) => ({ l, pisoId: pisoDeConsulta(l, ps)?.id ?? '', elegida: true })));
    if (ls.every((l) => !l.nombre && !l.telefono && !l.email)) setError('No he encontrado los datos del cliente. Escríbelos aquí abajo.');
  };

  const cambia = (i: number, c: Partial<ParsedLead>) => setFilas((fs) => fs && fs.map((f, j) => (j === i ? { ...f, l: { ...f.l, ...c } } : f)));
  const pon = (i: number, c: Partial<Fila>) => setFilas((fs) => fs && fs.map((f, j) => (j === i ? { ...f, ...c } : f)));
  const elegidas = filas?.filter((f) => f.elegida) ?? [];

  const guardar = async () => {
    if (busy || !elegidas.length) return;
    for (const { l } of elegidas) {
      const quien = l.nombre.trim() || l.telefono || 'una consulta';
      if (!l.nombre.trim() && !clienteDeConsulta(l, clientes)) return setError(`Falta el nombre en ${quien}.`);
      const mal = checkPhone(l.telefono) ?? checkEmail(l.email);
      if (mal) return setError(`${quien}: ${mal}`);
    }
    setBusy(true);
    setError(null);
    try {
      let ultimo = '';
      for (const f of elegidas) {
        const l = { ...f.l, telefono: limpiarTelefono(f.l.telefono) || f.l.telefono.trim(), email: f.l.email.trim() };
        ultimo = (await guardarConsulta(db, l, f.pisoId || undefined)).id;
      }
      navigate(elegidas.length === 1 ? `/compradores/${ultimo}` : '/compradores', { replace: true });
    } catch (e) {
      setError(e instanceof RepoError ? e.message : 'No se ha podido guardar. Inténtalo otra vez.');
      setBusy(false);
    }
  };

  return (
    <Screen title="Importar consultas" back="/compradores">
      <div className="card">
        <p className="small">Abre el correo de Idealista (u otro portal), copia todo el texto y pégalo aquí. Puedes pegar varios correos seguidos. La app saca los datos del cliente y el piso por el que pregunta; tú los revisas antes de guardar.</p>
        <button type="button" className="btn secondary block" onClick={pegar}>Pegar del portapapeles</button>
        <TextArea label="Texto de la consulta" value={text} onChange={(v) => { setText(v); setFilas(null); }} rows={filas ? 3 : 8} />
        {!filas && <button type="button" className="btn primary block" onClick={() => leer(text)}>Leer</button>}
        {!filas && <ErrorBox message={error} />}
      </div>
      {filas?.map((f, i) => {
        const ya = clienteDeConsulta(f.l, clientes);
        return (
          <section key={i} className="card" data-testid="consulta" aria-label={`Consulta ${i + 1}`}>
            {filas.length > 1 && <label className="check"><input type="checkbox" checked={f.elegida} onChange={(e) => pon(i, { elegida: e.target.checked })} /><strong>{f.l.nombre || `Consulta ${i + 1}`}</strong></label>}
            {ya && <span className="badge warn">Ya tienes a {ya.nombre}: la consulta se añade a su ficha.</span>}
            <TextField label="Nombre *" value={f.l.nombre} onChange={(v) => cambia(i, { nombre: v })} autoComplete="off" />
            <TextField label="Teléfono" value={f.l.telefono} onChange={(v) => cambia(i, { telefono: v })} inputMode="tel" autoComplete="off" />
            <TextField label="Email" value={f.l.email} onChange={(v) => cambia(i, { email: v })} inputMode="email" autoComplete="off" />
            <div className="field">
              <label htmlFor={`piso-${i}`}>Pregunta por</label>
              <select id={`piso-${i}`} value={f.pisoId} onChange={(e) => pon(i, { pisoId: e.target.value })}>
                <option value="">{f.l.titulo || f.l.ref ? `No está en la app: ${[f.l.titulo, f.l.ref && `ref. ${f.l.ref}`].filter(Boolean).join(', ')}` : 'Sin piso'}</option>
                {pisos.map((p) => <option key={p.id} value={p.id}>{p.titulo}{p.refAgencia ? ` (ref. ${p.refAgencia})` : ''}</option>)}
              </select>
            </div>
            <TextArea label="Mensaje" value={f.l.notas} onChange={(v) => cambia(i, { notas: v })} rows={4} />
          </section>
        );
      })}
      {filas && (
        <>
          <p className="small muted">Al guardar, la consulta queda en el seguimiento del cliente y del piso, y te sale en «Para hoy» para responderle.</p>
          <ErrorBox message={error} />
          <button type="button" className="btn primary block" onClick={guardar} disabled={busy || !elegidas.length}>
            {busy ? 'Guardando…' : elegidas.length > 1 ? `Guardar ${elegidas.length} clientes` : 'Guardar el cliente'}
          </button>
        </>
      )}
    </Screen>
  );
}
