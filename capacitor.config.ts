import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.globalsolutions.travel',
  appName: 'Global Solutions Travel',
  // Archivos locales empaquetados en la app (versionados en el repo). En modo
  // remoto solo se usa mobile/offline.html, la pantalla de error de abajo.
  webDir: 'mobile',
  server: {
    // Modo WebView remoto: la APK carga el sitio en produccion.
    url: 'https://globalsolutiontravel.com',
    // Si el sitio no carga (sin internet o error del servidor) se muestra
    // esta pagina local en lugar de la pagina de error del navegador.
    errorPath: 'offline.html',
    cleartext: false,
    // Permite que supabase se abra DENTRO de la app
    allowNavigation: ['*.supabase.co'],
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      backgroundColor: '#0F172A',
      androidSplashResourceName: 'splash',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    GoogleAuth: {
      scopes: ['profile', 'email'],
      serverClientId: 'TU_WEB_CLIENT_ID.apps.googleusercontent.com',
      forceCodeForRefreshToken: true,
    },
  },
};

export default config;