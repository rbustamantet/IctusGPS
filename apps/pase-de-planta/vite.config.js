import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
export default defineConfig({
  base: '/www/pase-de-planta/',
  plugins: [
    {
      name: 'pase-offline',
      apply: 'build',
      closeBundle() {
        const files = [
          'index.html',
          'manifest.webmanifest',
          'config.json',
          'resources/cama-192.png',
          'resources/cama-512.png',
          'resources/HRU_Malaga_blanco.png',
          'resources/rafael.webp',
          'resources/rafael.jpg',
          ...readdirSync('dist/assets')
            .sort()
            .map((f) => 'assets/' + f),
        ];
        const template = readFileSync('src/round-sw.js', 'utf8');
        const hash = createHash('sha256').update(template).update(JSON.stringify(files));
        for (const file of files) if (file !== 'config.json') hash.update(readFileSync('dist/' + file));
        writeFileSync(
          'dist/round-sw.js',
          template
            .replace('__ROUND_ASSETS__', JSON.stringify(files))
            .replace('__ROUND_BUILD__', hash.digest('hex').slice(0, 20)),
        );
      },
    },
  ],
  worker: { format: 'es', rollupOptions: { output: { comments: false, topLevelVar: true } } },
  build: { sourcemap: false, target: 'es2022', chunkSizeWarningLimit: 1600 },
});
