import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

// Базовый URL относительный, чтобы сборка работала и в корне домена,
// и в подпапке (например, GitHub Pages).
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      // Вендорная сборка mind-ar@1.2.5 (см. CREDITS.md и README).
      'mindar-three': fileURLToPath(
        new URL('./src/vendor/mindar/mindar-image-three.prod.js', import.meta.url),
      ),
    },
  },
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    // MindAR — один большой вендорный чанк, предупреждение о размере для него ожидаемо.
    chunkSizeWarningLimit: 3500,
  },
});
