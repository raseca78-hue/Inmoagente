import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { db } from '../db/db';
import { buildAgenda, EVENT_LABELS } from './agenda';
import { formatShort } from './dates';

const MINUTES_BEFORE = 30;
const MAX = 50; // iOS admite 64 avisos pendientes por app.

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000 || 1;
}

/** Reprograma los avisos de las próximas citas y visitas (solo en la app nativa). */
export async function syncReminders(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') {
      const asked = await LocalNotifications.requestPermissions();
      if (asked.display !== 'granted') return;
    } else if (perm.display !== 'granted') return;

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) await LocalNotifications.cancel({ notifications: pending.notifications });

    const [eventos, docs, props] = await Promise.all([db.eventos.toArray(), db.documents.toArray(), db.properties.toArray()]);
    const titles = new Map(props.map((p) => [p.id, p.titulo]));
    const nowMs = Date.now();
    const notifications = buildAgenda(eventos, docs.filter((d) => d.kind === 'visita'), titles)
      .map((it) => ({ it, at: new Date(Date.parse(it.at) - MINUTES_BEFORE * 60_000) }))
      .filter(({ at }) => at.getTime() > nowMs)
      .slice(0, MAX)
      .map(({ it, at }) => ({
        id: hash(it.key),
        title: `${EVENT_LABELS[it.tipo]} en ${MINUTES_BEFORE} min`,
        body: `${it.titulo}${it.detalle ? ` · ${it.detalle}` : ''} (${formatShort(it.at)})`,
        schedule: { at },
      }));
    if (notifications.length > 0) await LocalNotifications.schedule({ notifications });
  } catch {
    // Sin permiso o sin soporte: la agenda funciona igual, solo faltan los avisos.
  }
}
