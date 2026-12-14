import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DETERMINISTIC_ENTRIES = new Set(['service-worker', 'boot']);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'esnext',
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        newtab: resolve(__dirname, 'newtab.html'),
        offscreen: resolve(__dirname, 'offscreen.html'),
        blocked: resolve(__dirname, 'blocked.html'),
        'service-worker': resolve(__dirname, 'src/background/service-worker.ts'),
        boot: resolve(__dirname, 'src/boot/boot.ts'),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (DETERMINISTIC_ENTRIES.has(chunkInfo.name)) {
            return '[name].js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
