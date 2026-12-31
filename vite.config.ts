import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';
import { ocrFiles } from './scripts/ocr-files.ts';

// BASE_PATH: "/" for Cloudflare Pages, "/<repository>/" for GitHub Pages.
const base = process.env.BASE_PATH ?? '/';
// STANDALONE=1: one HTML file for a quick look without hosting (no service worker).
const standalone = process.env.STANDALONE === '1';
// NATIVE=1: files for the Android and iPhone app (no service worker, system notifications).
const native = process.env.NATIVE === '1';

export default defineConfig({
  base: standalone ? './' : base,
  define: { __NATIVE__: JSON.stringify(native), __READER__: JSON.stringify(!standalone), __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0') },
  resolve: standalone || native ? { alias: { 'virtual:pwa-register/react': fileURLToPath(new URL('./src/lib/no-pwa.ts', import.meta.url)) } } : {},
  build: { target: 'es2022', outDir: standalone ? 'dist-standalone' : native ? 'dist-native' : 'dist', chunkSizeWarningLimit: 2600 },
  publicDir: standalone ? false : 'public',
  plugins: [
    react(),
    tailwindcss(),
    ...(standalone ? [] : [ocrFiles()]),
    ...(standalone ? [viteSingleFile(), { name: 'no-icon-links', transformIndexHtml: (html: string) => html.replace(/ *<link rel="(icon|apple-touch)[^>]*>\n/g, '') }] : native ? [] : [VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'sw-notify.js'],
      manifest: {
        id: base, name: 'Дневник ухода', short_name: 'Уход', description: 'Личный дневник ухода. Данные хранятся только на устройстве.',
        lang: 'ru', dir: 'ltr', start_url: base, scope: base, display: 'standalone', orientation: 'portrait',
        background_color: '#1E3932', theme_color: '#1E3932', categories: ['health', 'lifestyle'],
        shortcuts: [['Отметить приём', 'intake'], ['Записать температуру', 'temp'], ['Самочувствие', 'feel']].map(([name, id]) => ({ name: name!, url: `${base}#/quick/${id}`, icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] })),
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,ttf,png,svg,jpg,webmanifest}'],
        globIgnores: ['**/splash/**', '**/ocr/**', '**/sheet-pdf-*.js'],
        runtimeCaching: [{ urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/(?:ocr\/|assets\/sheet-pdf-)/.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'care-diary-reader-1', expiration: { maxEntries: 12 }, cacheableResponse: { statuses: [200] } } }],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        cacheId: 'care-diary',
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        importScripts: ['sw-notify.js'],
      },
    })]),
  ],
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node', setupFiles: ['tests/unit/setup.ts'] },
});
