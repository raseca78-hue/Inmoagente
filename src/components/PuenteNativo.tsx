import { App as AppNativa } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { liveQuery } from 'dexie';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../db/db';
import { calcularAvisos, programarAvisos } from '../lib/avisos';
import { esNativa, rutaDeEnlace } from '../lib/nativo';

/** Une la app con iOS: enlaces de firma que se abren en ella, toques en los avisos y avisos siempre al día. */
export function PuenteNativo() {
  const navigate = useNavigate();
  useEffect(() => {
    if (!esNativa()) return;
    const abrir = (url: string | undefined) => {
      const ruta = url ? rutaDeEnlace(url) : null;
      if (ruta) navigate(ruta);
    };
    void AppNativa.getLaunchUrl().then((r) => abrir(r?.url));
    const oyentes = [
      AppNativa.addListener('appUrlOpen', (e) => abrir(e.url)),
      LocalNotifications.addListener('localNotificationActionPerformed', (e) => {
        const ruta = (e.notification.extra as { ruta?: string } | undefined)?.ruta;
        if (ruta) navigate(ruta);
      }),
    ];
    // Cada vez que cambian citas, recordatorios o encargos, se vuelven a programar los avisos.
    let t: number | undefined;
    const sub = liveQuery(() => calcularAvisos(db)).subscribe(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => void programarAvisos(db), 800);
    });
    return () => {
      window.clearTimeout(t);
      sub.unsubscribe();
      for (const o of oyentes) void o.then((h) => h.remove());
    };
  }, [navigate]);
  return null;
}
