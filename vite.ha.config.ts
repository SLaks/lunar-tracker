import path from 'path';
import { defineConfig } from 'vite';

/**
 * Dedicated Vite build for the Home Assistant Lovelace dashboard card.
 * Outputs a tiny ES module shell (`dist-ha/lunar-tracker-card.js`) plus
 * code-split lazy chunk(s) loaded dynamically only when a card first renders.
 */
export default defineConfig({
  base: './',
  publicDir: false,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        entryFileNames: 'lunar-tracker-[name]-[hash].js',
        chunkFileNames: 'lunar-tracker-[name]-[hash].js',
        assetFileNames: 'lunar-tracker-[name]-[hash][extname]',
      },
    },
  },
  build: {
    outDir: 'dist-ha',
    assetsDir: '',
    copyPublicDir: false,
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: false,
    rollupOptions: {
      input: path.resolve(__dirname, 'src/ha/index.ts'),
      preserveEntrySignatures: 'exports-only',
      output: {
        format: 'es',
        entryFileNames: 'lunar-tracker-card.js',
        chunkFileNames: 'lunar-tracker-[name]-[hash].js',
        assetFileNames: 'lunar-tracker-[name]-[hash][extname]',
      },
    },
  },
});
