import { defineConfig } from 'vite';

const pages = ['index', 'shaders', 'physics', 'models', 'effects'];

export default defineConfig({
  base: './',
  build: {
    target: 'es2023',
    // The physics engine ships its WebAssembly inside one 4 MB script (1.7 MB compressed), loaded only by the physics page.
    chunkSizeWarningLimit: 4500,
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p, `${p}.html`])) },
  },
});
