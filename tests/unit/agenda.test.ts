import { describe, expect, it } from 'vitest';
import { buildAgenda, madridDay, monthGrid } from '../../src/lib/agenda';
import type { AgendaEvent } from '../../src/lib/types';

const ev = (id: string, startsAt: string): AgendaEvent => ({
  id, titulo: `Cita ${id}`, tipo: 'llamada', startsAt, notas: '', createdAt: '', updatedAt: '',
});

describe('agenda', () => {
  it('une citas, visitas y vencimientos ordenados por fecha', () => {
    const items = buildAgenda(
      [ev('b', '2026-12-10T10:00:00Z'), ev('a', '2026-12-03T10:00:00Z')],
      [
        { id: 'd1', kind: 'visita', visitAt: '2026-12-05T09:00:00Z', firmante: { nombre: 'Ana', dni: '' }, propertyId: 'p1' },
        { id: 'd2', kind: 'encargo', venceAt: '2026-12-20T00:00:00Z', firmante: { nombre: 'Luis', dni: '' }, propertyId: 'p1' },
        { id: 'd3', kind: 'visita', firmante: { nombre: 'Sin fecha', dni: '' }, propertyId: 'p1' },
      ],
      new Map([['p1', 'Ático']]),
    );
    expect(items.map((i) => i.key)).toEqual(['e-a', 'v-d1', 'e-b', 'x-d2']);
    expect(items[1].titulo).toBe('Visita con Ana');
    expect(items[1].detalle).toBe('Ático');
  });
  it('agrupa por día de Madrid', () => {
    expect(madridDay('2026-12-03T23:30:00Z')).toBe('2026-12-04');
  });
  it('cuadrícula del mes empezando en lunes', () => {
    const g = monthGrid(2026, 12); // 1 de diciembre de 2026 es martes
    expect(g.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(g.filter(Boolean)).toHaveLength(31);
    expect(monthGrid(2026, 2).filter(Boolean)).toHaveLength(28);
  });
});
