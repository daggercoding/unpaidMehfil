import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Vite configuration for UnpaidMehfil PWA.
 * - Uses Tailwind CSS v4 plugin (no extra postcss/tailwind config files needed).
 * - Configures vite-plugin-pwa with autoUpdate and Workbox app-shell precaching
 *   so the app launches instantly even in airplane mode.
 * - Audio files are intentionally NOT cached by Workbox; they are downloaded
 *   on demand into IndexedDB (audio_blobs) to respect user storage.
 */
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'UnpaidMehfil',
        short_name: 'UnpaidMehfil',
        description: 'Music without the bill — offline-first PWA music player',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#0b0a10',
        theme_color: '#0b0a10',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Precache the entire app shell for instant airplane-mode launch
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Only cache same-origin images (app icons).
        // Remote Audius creator-node images are intentionally NOT intercepted by
        // Workbox because slow/unreachable nodes cause `no-response` console errors.
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.destination === 'image' && url.origin === self.location.origin,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'unpaid-mehfil-local-icons',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
