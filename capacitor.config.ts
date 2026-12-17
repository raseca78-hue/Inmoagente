import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rafaelsegarra.inmoagente',
  appName: 'InmoAgente',
  webDir: 'dist',
  // La web ya respeta la muesca y la barra inferior (safe-area); iOS no debe añadir otro margen.
  ios: { contentInset: 'never', backgroundColor: '#f6f7f5' },
};

export default config;
