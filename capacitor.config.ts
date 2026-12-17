import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rafaelsegarra.inmoagente',
  appName: 'InmoAgente',
  webDir: 'dist',
  // La web ya respeta la muesca y la barra inferior (safe-area); iOS no debe añadir otro margen.
  ios: { contentInset: 'never', backgroundColor: '#f6f7f5' },
  android: { backgroundColor: '#f6f7f5' },
  // Android: la web ya respeta las barras del sistema con env(safe-area-inset-*) y viewport-fit=cover.
  plugins: { SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' } },
};

export default config;
