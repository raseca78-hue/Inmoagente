import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { ContratoItem } from '../screens/Contratos';

/** Contratos de un piso o de un cliente (por su DNI o nombre), con botón para crear uno nuevo. */
export function ContratosDe({ propertyId, buyer }: { propertyId?: string; buyer?: { id: string; nombre: string; dni: string } }) {
  const list = useLiveQuery(async () => {
    if (propertyId) return db.contratos.where('propertyId').equals(propertyId).reverse().sortBy('updatedAt');
    if (!buyer) return [];
    const dni = buyer.dni.trim().toUpperCase();
    const nombre = buyer.nombre.trim().toLowerCase();
    return (await db.contratos.orderBy('updatedAt').reverse().toArray())
      .filter((c) => c.partes.some((p) => (dni && p.dni.trim().toUpperCase() === dni) || (!!nombre && p.nombre.trim().toLowerCase() === nombre)));
  }, [propertyId, buyer?.id, buyer?.dni, buyer?.nombre]);
  const q = propertyId ? `piso=${propertyId}` : buyer ? `cliente=${buyer.id}` : '';
  return (
    <section className="list" aria-label="Contratos">
      <h2>Contratos</h2>
      {list?.map((c) => <ContratoItem key={c.id} c={c} />)}
      <Link to={`/contratos/nuevo?${q}`} className="btn secondary block">Nuevo contrato (alquiler, arras, reserva)</Link>
    </section>
  );
}
