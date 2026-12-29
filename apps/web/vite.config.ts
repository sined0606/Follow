import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // Eigene Datei statt Inline-Skript, sonst blockiert die CSP die Anmeldung.
      injectRegister: 'script-defer',
      workbox: {
        // Nur die App-Hülle. Bewusst kein runtimeCaching: /api wird nie gespeichert.
        globPatterns: ['**/*.{html,js,css,svg,png,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/gesund/],
        cleanupOutdatedCaches: true,
        // Setzt autoUpdate mit „script-defer“ nicht selbst. Ohne beides bleibt die alte App,
        // bis alle ihre Fenster geschlossen sind.
        skipWaiting: true,
        clientsClaim: true,
      },
      manifest: {
        id: '/',
        name: 'Follow - Item Cost Tracker',
        short_name: 'Follow',
        description: 'Was teure Dinge pro Tag und pro Nutzung wirklich kosten.',
        lang: 'de',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#12366b',
        background_color: '#12366b',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // Lizenztexte der eingebauten Pakete gehören zur ausgelieferten App.
  build: { license: { fileName: 'lizenzen.md' } },
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
