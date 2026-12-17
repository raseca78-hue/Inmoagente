import { TextField } from './Fields';
import { IconPlus, IconX } from './icons';
import { ladoDe } from '../lib/reconocer';
import { CREAR, type DatosSubido } from '../db/subidos';
import type { Buyer, Property } from '../lib/types';

const ROLES = ['Arrendador', 'Arrendatario', 'Vendedor', 'Comprador', 'Propietario', 'Visitante', 'Avalista', 'Otro'];
interface Props {
  d: DatosSubido;
  onChange: (d: DatosSubido) => void;
  errores: Record<string, string>;
  pisos: Property[];
  clientes: Buyer[];
  /** Texto de «dar de alta», si se ofrece. */
  crearPiso?: string;
  crearCliente?: string;
}

/** Datos de un documento firmado: quién, cuándo y con qué piso y cliente va. */
export function SubidoForm({ d, onChange, errores, pisos, clientes, crearPiso, crearCliente }: Props) {
  const set = (c: Partial<DatosSubido>) => onChange({ ...d, ...c });
  const persona = (i: number, c: Partial<DatosSubido['personas'][number]>) => set({ personas: d.personas.map((p, j) => (j === i ? { ...p, ...c } : p)) });
  return (
    <>
      <section className="card" aria-label="Datos del documento">
        <TextField label="Título" value={d.titulo} onChange={(titulo) => set({ titulo })} error={errores.titulo} />
        <div className={d.clase === 'encargo' ? 'grid2' : ''}>
          <TextField label="Fecha de la firma" type="date" value={d.firmadoEl} onChange={(firmadoEl) => set({ firmadoEl })} error={errores.firmadoEl} />
          {d.clase === 'encargo' && <TextField label="Vence el (opcional)" type="date" value={d.venceEl ?? ''} onChange={(venceEl) => set({ venceEl })} error={errores.venceEl} />}
        </div>
      </section>
      <section className="card" aria-label="Quién lo firma">
        <h2>Quién lo firma</h2>
        {d.personas.map((p, i) => (
          <div key={i} className="field" role="group" aria-label={`Firmante ${i + 1}`}>
            <div className="row">
              <select aria-label={`Papel del firmante ${i + 1}`} value={ROLES.includes(p.rol) ? p.rol : p.rol ? p.rol : 'Otro'} onChange={(e) => persona(i, { rol: e.target.value })}>
                {(ROLES.includes(p.rol) || !p.rol ? ROLES : [p.rol, ...ROLES]).map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              {d.personas.length > 1 && <button type="button" className="link-btn danger" aria-label={`Quitar el firmante ${i + 1}`} onClick={() => set({ personas: d.personas.filter((_, j) => j !== i) })}><IconX /></button>}
            </div>
            <TextField label="Nombre" value={p.nombre} onChange={(nombre) => persona(i, { nombre })} />
            <TextField label="DNI/NIE" value={p.dni} onChange={(dni) => persona(i, { dni })} autoCapitalize="characters" />
          </div>
        ))}
        {errores.personas && <span className="error">{errores.personas}</span>}
        <button type="button" className="btn secondary" onClick={() => set({ personas: [...d.personas, { rol: ladoDe(d.personas[0]?.rol ?? '') === 0 ? (d.personas[0].rol === 'Vendedor' ? 'Comprador' : 'Arrendatario') : 'Arrendador', nombre: '', dni: '' }] })}><IconPlus size={18} />Añadir firmante</button>
      </section>
      <section className="card" aria-label="Dónde va">
        <h2>Dónde va</h2>
        <div className="field">
          <label htmlFor="sub-piso">Piso</label>
          <select id="sub-piso" value={d.propertyId ?? ''} onChange={(e) => set({ propertyId: e.target.value })}>
            <option value="">— Ninguno —</option>
            {crearPiso && <option value={CREAR}>Crear «{crearPiso}»</option>}
            {pisos.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </select>
          {errores.piso && <span className="error">{errores.piso}</span>}
        </div>
        {d.clase !== 'encargo' && (
          <div className="field">
            <label htmlFor="sub-cliente">Cliente</label>
            <select id="sub-cliente" value={d.buyerId ?? ''} onChange={(e) => set({ buyerId: e.target.value })}>
              <option value="">— Ninguno —</option>
              {crearCliente && <option value={CREAR}>Crear a {crearCliente}</option>}
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
        )}
      </section>
    </>
  );
}
