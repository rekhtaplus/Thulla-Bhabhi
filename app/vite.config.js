import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Game engine server (functions) aur app dono mein same file se aata hai.
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@engine': fileURLToPath(new URL('../shared/engine.js', import.meta.url)),
      '@catalog': fileURLToPath(new URL('../shared/catalog.js', import.meta.url)),
    },
  },
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2020' },
});
