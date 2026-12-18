import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/casero/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Casero - Calculadora de ganancias',
        short_name: 'Casero',
        description: 'Calculadora de ganancias, precios e inventario para comerciantes',
        theme_color: '#16A34A',
        background_color: '#ffffff',
        display: 'standalone',
        scope: '/casero/',
        start_url: '/casero/',
        icons: [
          { src: '/casero/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/casero/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
});
