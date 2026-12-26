import { defineConfig } from 'vite';
export default defineConfig({
  base: '/www/pase-de-planta/',
  worker: { format: 'es', rollupOptions: { output: { comments: false, topLevelVar: true } } },
  build: { sourcemap: false, target: 'es2022', chunkSizeWarningLimit: 1600 },
});
