import { Capacitor } from '@capacitor/core';
import { useRegisterSW } from 'virtual:pwa-register/react';

/** Aviso de «nueva versión disponible» cuando el service worker descarga una actualización. */
export function UpdateBar() {
  // En la app nativa las actualizaciones llegan por la tienda, no por el service worker.
  if (Capacitor.isNativePlatform()) return null;
  return <WebUpdateBar />;
}

function WebUpdateBar() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="update-bar" role="status">
      <span>Hay una versión nueva de la app.</span>
      <span style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setNeedRefresh(false)}>Luego</button>
        <button type="button" onClick={() => updateServiceWorker(true)}>Actualizar</button>
      </span>
    </div>
  );
}
