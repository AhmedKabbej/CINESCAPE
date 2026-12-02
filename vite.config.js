import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: true },
  build: {
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        // three et gsap dans des fichiers a part pour le cache
        advancedChunks: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three/ },
            { name: 'vendor', test: /node_modules[\\/](gsap|qrcode-generator)/ },
          ],
        },
      },
    },
  },
});
