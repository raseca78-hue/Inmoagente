/**
 * Textos de los documentos que se firman. BORRADORES: deben revisarlos un abogado antes de usarlos de verdad.
 */
import { formatCents } from './money';
import { formatDate, formatDateTime } from './dates';
import type { AgentSnapshot, Buyer, Fees, Property } from './types';

export interface DocumentText {
  titulo: string;
  parrafos: string[];
  firmante: { nombre: string; dni: string };
}

export interface EncargoConditions {
  precioSalidaCents: number;
  honorarios: Exclude<Fees, { tipo: 'ninguno' }>;
  exclusiva: boolean;
  meses: number;
}

export interface VisitaConditions {
  visitAt: string;
  honorariosComprador: Fees;
  mesesProteccion: number;
}

export function formatPercent(p: number): string {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(p) + ' %';
}

export function feesText(fees: Fees): string {
  switch (fees.tipo) {
    case 'porcentaje':
      return `el ${formatPercent(fees.porcentaje)} del precio final de venta, más el IVA correspondiente`;
    case 'fijo':
      return `${formatCents(fees.importeCents)}, más el IVA correspondiente`;
    case 'ninguno':
      return 'ningún importe';
  }
}

function personWithId(nombre: string, dni: string): string {
  return dni.trim() ? `${nombre.trim()}, con documento de identidad ${dni.trim().toUpperCase()}` : nombre.trim();
}

function address(p: Property): string {
  return [p.direccion.trim(), p.localidad.trim()].filter(Boolean).join(', ');
}

function agentLine(a: AgentSnapshot): string {
  const nif = a.nif.trim() ? `, con NIF ${a.nif.trim().toUpperCase()}` : '';
  const brand = a.nombreComercial.trim() && a.nombreComercial.trim() !== a.titular.trim()
    ? `, que actúa con el nombre comercial ${a.nombreComercial.trim()}`
    : '';
  return `${a.titular.trim()}${nif}${brand}`;
}

function privacyText(a: AgentSnapshot, finalidad: string): string {
  const contacto = a.email.trim() || a.telefono.trim() || a.direccion.trim();
  return (
    `Protección de datos: ${a.titular.trim()} tratará los datos personales de este documento con la finalidad de ${finalidad}, ` +
    `sobre la base de la relación que aquí se establece, y los conservará mientras sean necesarios para esa finalidad y los plazos legales. ` +
    `No se cederán a terceros salvo obligación legal o cuando sea necesario para la operación. ` +
    `Puede ejercer sus derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad` +
    (contacto ? ` dirigiéndose a ${contacto}` : '') +
    `, y reclamar ante la Agencia Española de Protección de Datos.`
  );
}

export function validateEncargoConditions(c: Partial<EncargoConditions>): string[] {
  const errors: string[] = [];
  if (!c.precioSalidaCents || c.precioSalidaCents <= 0) errors.push('Indica el precio de salida.');
  if (!c.honorarios) errors.push('Indica los honorarios.');
  else if (c.honorarios.tipo === 'porcentaje' && !(c.honorarios.porcentaje > 0 && c.honorarios.porcentaje <= 20))
    errors.push('El porcentaje de honorarios debe estar entre 0 y 20 %.');
  else if (c.honorarios.tipo === 'fijo' && !(c.honorarios.importeCents > 0)) errors.push('Indica el importe de los honorarios.');
  if (!c.meses || !Number.isInteger(c.meses) || c.meses < 1 || c.meses > 36) errors.push('La duración debe ser de 1 a 36 meses.');
  return errors;
}

export function validateVisitaConditions(c: Partial<VisitaConditions>): string[] {
  const errors: string[] = [];
  if (!c.visitAt || Number.isNaN(Date.parse(c.visitAt))) errors.push('Indica la fecha y hora de la visita.');
  const f = c.honorariosComprador;
  if (!f) errors.push('Indica si el comprador paga honorarios.');
  else if (f.tipo === 'porcentaje' && !(f.porcentaje > 0 && f.porcentaje <= 20))
    errors.push('El porcentaje de honorarios debe estar entre 0 y 20 %.');
  else if (f.tipo === 'fijo' && !(f.importeCents > 0)) errors.push('Indica el importe de los honorarios.');
  if (!c.mesesProteccion || !Number.isInteger(c.mesesProteccion) || c.mesesProteccion < 1 || c.mesesProteccion > 36)
    errors.push('El plazo debe ser de 1 a 36 meses.');
  return errors;
}

export function buildEncargo(agente: AgentSnapshot, p: Property, c: EncargoConditions, signedAtIso: string): DocumentText {
  const o = p.propietario;
  const lugar = agente.localidad.trim() ? `En ${agente.localidad.trim()}, a ${formatDate(signedAtIso)}.` : `Fecha: ${formatDate(signedAtIso)}.`;
  return {
    titulo: c.exclusiva ? 'Nota de encargo de venta en exclusiva' : 'Nota de encargo de venta',
    firmante: { nombre: o.nombre.trim(), dni: o.dni.trim().toUpperCase() },
    parrafos: [
      lugar,
      `De una parte, ${personWithId(o.nombre, o.dni)}, en adelante EL PROPIETARIO. De otra parte, ${agentLine(agente)}, en adelante EL AGENTE.`,
      `1. Objeto. EL PROPIETARIO encarga a EL AGENTE la búsqueda de un comprador para el inmueble «${p.titulo.trim()}», situado en ${address(p)}, por un precio de salida de ${formatCents(c.precioSalidaCents)}.`,
      c.exclusiva
        ? `2. Exclusiva. El encargo se hace en exclusiva: mientras esté vigente, EL PROPIETARIO no encargará la venta a otros intermediarios.`
        : `2. Sin exclusiva. EL PROPIETARIO puede encargar también la venta a otros intermediarios.`,
      `3. Duración. Este encargo tiene una duración de ${c.meses} ${c.meses === 1 ? 'mes' : 'meses'} desde su firma.`,
      `4. Honorarios. Si la venta se formaliza con un comprador presentado por EL AGENTE, EL PROPIETARIO le abonará ${feesText(c.honorarios)}, a la firma del contrato de arras o, si no lo hay, de la escritura de compraventa.`,
      `5. EL PROPIETARIO declara ser titular del inmueble o estar autorizado para venderlo, y autoriza a EL AGENTE a anunciarlo y a enseñarlo a posibles compradores.`,
      privacyText(agente, 'gestionar este encargo de venta'),
    ],
  };
}

export function buildVisita(agente: AgentSnapshot, p: Property, b: Buyer, c: VisitaConditions): DocumentText {
  const parrafos = [
    `${personWithId(b.nombre, b.dni)}, en adelante EL VISITANTE, declara que el ${formatDateTime(c.visitAt)} ha visitado el inmueble «${p.titulo.trim()}», situado en ${address(p)}, acompañado por ${agentLine(agente)}, en adelante EL AGENTE, que es quien le ha dado a conocer el inmueble.`,
    `EL VISITANTE se compromete a que cualquier oferta, negociación o compra de este inmueble, ya sea directamente o a través de otras personas, se haga con la intervención de EL AGENTE durante los ${c.mesesProteccion} ${c.mesesProteccion === 1 ? 'mes' : 'meses'} siguientes a esta visita.`,
  ];
  if (c.honorariosComprador.tipo !== 'ninguno') {
    parrafos.push(`Si EL VISITANTE compra el inmueble, abonará a EL AGENTE en concepto de honorarios ${feesText(c.honorariosComprador)}, a la firma del contrato de arras o, si no lo hay, de la escritura de compraventa.`);
  }
  parrafos.push(privacyText(agente, 'gestionar esta visita y la posible compra del inmueble'));
  return {
    titulo: 'Hoja de visita',
    firmante: { nombre: b.nombre.trim(), dni: b.dni.trim().toUpperCase() },
    parrafos,
  };
}
