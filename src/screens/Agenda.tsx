import { encargosFirmados } from '../db/subidos';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { CitaItem } from '../components/CitaItem';
import { Loading, Screen } from '../components/Layout';
import { IconPlus } from '../components/icons';
import { diaDe, diaLargo, horaDe, inicioDia, mesDe, semanaDe } from '../lib/agenda';
import { addDays, diaText, todayMadrid } from '../lib/dates';

const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const MAX_PASADAS = 50;

interface Entrada { key: string; dia: string; hora: string; node: ReactNode }

/** Agenda: semana con los días ocupados y, debajo, citas y recordatorios por día. */
export default function Agenda() {
  const hoy = todayMadrid();
  const [lunes, setLunes] = useState(() => semanaDe(hoy)[0]);
  const [dia, setDia] = useState<string | null>(null);
  const [vista, setVista] = useState<'proximas' | 'pasadas'>('proximas');
  const [porMes, setPorMes] = useState(false);
  const semana = porMes ? mesDe(addDays(lunes, 3)) : semanaDe(lunes);
  const ultimo = semana[semana.length - 1];

  const data = useLiveQuery(async () => {
    const sIni = inicioDia(semana[0]);
    const sFin = inicioDia(addDays(ultimo, 1));
    const enSemana = new Set((await db.citas.where('inicio').between(sIni, sFin).toArray()).map((c) => diaDe(c.inicio)));
    for (const a of await db.actividades.where('[hecho+recordarEl]').between([0, semana[0]], [0, ultimo], true, true).toArray()) enSemana.add(a.recordarEl!);

    const encargos = (await encargosFirmados(db)).filter((d) => d.venceAt);
    for (const d of encargos) if (d.venceAt! >= sIni && d.venceAt! < sFin) enSemana.add(diaDe(d.venceAt!));

    const inicioHoy = inicioDia(hoy);
    const citas = dia
      ? await db.citas.where('inicio').between(inicioDia(dia), inicioDia(addDays(dia, 1))).toArray()
      : vista === 'proximas'
        ? await db.citas.where('inicio').aboveOrEqual(inicioHoy).sortBy('inicio')
        : await db.citas.where('inicio').below(inicioHoy).reverse().limit(MAX_PASADAS).toArray();
    citas.sort((a, b) => (vista === 'pasadas' && !dia ? b.inicio.localeCompare(a.inicio) : a.inicio.localeCompare(b.inicio)));
    const avisos = dia
      ? await db.actividades.where('[hecho+recordarEl]').equals([0, dia]).toArray()
      : vista === 'proximas' ? await db.actividades.where('[hecho+recordarEl]').between([0, hoy], [0, '9999-12-31'], true, true).toArray() : [];
    const pids = [...citas, ...avisos].map((x) => x.propertyId ?? '');
    const bids = [...citas, ...avisos].map((x) => x.buyerId ?? '');
    const [props, buyers] = await Promise.all([db.properties.bulkGet(pids), db.buyers.bulkGet(bids)]);

    const entradas: Entrada[] = citas.map((c, i) => ({
      key: c.id, dia: diaDe(c.inicio), hora: horaDe(c.inicio), node: <CitaItem cita={c} property={props[i]} buyer={buyers[i]} />,
    }));
    avisos.forEach((a, j) => {
      const p = props[citas.length + j];
      const b = buyers[citas.length + j];
      entradas.push({
        key: a.id, dia: a.recordarEl!, hora: '', node: (
          <Link to={b ? `/compradores/${b.id}` : p ? `/pisos/${p.id}` : '/'} className="card-link">
            <div className="card">
              <span className="muted small">Recordatorio</span>
              <strong>{b?.nombre ?? p?.propietario.nombre ?? p?.titulo ?? 'Sin nombre'}</strong>
              <span className="small">{a.siguiente || a.texto}</span>
            </div>
          </Link>
        ),
      });
    });
    const vencen = encargos.filter((d) => (dia ? diaDe(d.venceAt!) === dia : vista === 'proximas' && d.venceAt! >= inicioHoy));
    const pisosV = await db.properties.bulkGet(vencen.map((d) => d.propertyId));
    vencen.forEach((d, k) => entradas.push({
      key: `v-${d.id}`, dia: diaDe(d.venceAt!), hora: '', node: (
        <Link to={`/pisos/${d.propertyId}`} className="card-link">
          <div className="card"><span className="muted small">Vence el encargo</span><strong>{pisosV[k]?.titulo ?? 'Piso'}</strong><span className="small">{d.firmante.nombre}</span></div>
        </Link>
      ),
    }));
    const dias = [...new Set(entradas.map((e) => e.dia))].sort();
    if (vista === 'pasadas' && !dia) dias.reverse();
    return { enSemana, grupos: dias.map((d) => ({ d, items: entradas.filter((e) => e.dia === d).sort((a, b) => (vista === 'pasadas' && !dia ? b.hora.localeCompare(a.hora) : a.hora.localeCompare(b.hora))) })) };
  }, [lunes, dia, vista, hoy, porMes]);

  const mover = (n: number) => {
    if (porMes) {
      const centro = new Date(`${addDays(lunes, 3).slice(0, 7)}-15T12:00:00Z`);
      centro.setUTCMonth(centro.getUTCMonth() + n);
      setLunes(semanaDe(centro.toISOString().slice(0, 10))[0]);
    } else setLunes(addDays(lunes, n * 7));
    setDia(null);
  };
  const mes = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${addDays(lunes, 3)}T12:00:00Z`));

  return (
    <Screen title="Agenda" action={<Link to={`/agenda/nueva${dia ? `?dia=${dia}` : ''}`} className="icon-btn" aria-label="Nueva cita"><IconPlus /></Link>}>
      <section className="card" aria-label="Semana">
        <div className="row">
          <button type="button" className="link-btn" onClick={() => mover(-1)} aria-label={porMes ? 'Mes anterior' : 'Semana anterior'}>‹</button>
          <strong>{mes.charAt(0).toUpperCase() + mes.slice(1)}</strong>
          <button type="button" className="link-btn" onClick={() => mover(1)} aria-label={porMes ? 'Mes siguiente' : 'Semana siguiente'}>›</button>
        </div>
        <div className="semana">
          {semana.map((d, i) => (
            <button key={d} type="button" className={[d === hoy ? 'hoy' : '', d === dia ? 'sel' : ''].join(' ').trim()} aria-pressed={d === dia}
              aria-label={`${diaLargo(d)}${data?.enSemana.has(d) ? ', con citas' : ''}`} onClick={() => setDia(d === dia ? null : d)}>
              {i < 7 && <span className="dow">{DOW[i]}</span>}
              <span className={`num${porMes && d.slice(0, 7) !== addDays(lunes, 3).slice(0, 7) ? ' fuera' : ''}`}>{Number(d.slice(8))}</span>
              <span className={`dot${data?.enSemana.has(d) ? ' si' : ''}`} />
            </button>
          ))}
        </div>
        <div className="row">
        <button type="button" className="link-btn" onClick={() => setPorMes(!porMes)}>{porMes ? 'Ver la semana' : 'Ver el mes'}</button>
        {(dia || lunes !== semanaDe(hoy)[0]) && <button type="button" className="link-btn" onClick={() => { setDia(null); setLunes(semanaDe(hoy)[0]); }}>Volver a hoy</button>}
        </div>
      </section>

      {!dia && (
        <div className="seg" role="group" aria-label="Qué ver">
          <label><input type="radio" name="vista" checked={vista === 'proximas'} onChange={() => setVista('proximas')} />Próximas</label>
          <label><input type="radio" name="vista" checked={vista === 'pasadas'} onChange={() => setVista('pasadas')} />Pasadas</label>
        </div>
      )}

      {!data && <Loading />}
      {data?.grupos.length === 0 && (
        <div className="empty">
          <p>{dia ? `No hay nada el ${diaLargo(dia)}.` : vista === 'proximas' ? 'No tienes citas próximas.' : 'No hay citas pasadas.'}</p>
        </div>
      )}
      {data?.grupos.map(({ d, items }) => {
        const rel = diaText(d, hoy);
        const largo = diaLargo(d);
        const t = ['hoy', 'mañana', 'ayer'].includes(rel) ? `${rel}, ${largo}` : largo;
        return (
          <section key={d} className="list" aria-label={largo}>
            <h2>{t.charAt(0).toUpperCase() + t.slice(1)}</h2>
            {items.map((e) => <div key={e.key}>{e.node}</div>)}
          </section>
        );
      })}
      <Link to={`/agenda/nueva${dia ? `?dia=${dia}` : ''}`} className="btn primary block"><IconPlus />Nueva cita</Link>
    </Screen>
  );
}
