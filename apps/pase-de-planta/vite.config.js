import { defineConfig } from 'vite';
export default defineConfig({
  base: '/www/pase-de-planta/',
  build: { sourcemap: false, target: 'es2022', chunkSizeWarningLimit: 1600 },
});
