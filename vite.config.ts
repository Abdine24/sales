import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { politiqueDeSecurite } from './vite.csp';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    politiqueDeSecurite(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      workbox: {
        // Précache tout le shell applicatif → l'app démarre 100% hors-ligne
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico}'],
        // Dépendances facultatives de jsPDF que l'application n'utilise jamais : 400 Ko de moins à
        // télécharger à l'installation.
        globIgnores: ['**/html2canvas*', '**/index.es-*', '**/purify.es-*'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        id: './',
        name: 'iVente Pro',
        short_name: 'iVente Pro',
        description: 'Caisse, stock et clients de votre boutique.',
        lang: 'fr',
        categories: ['business', 'finance'],
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-motion': ['framer-motion'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
