import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pages = ['index', 'shaders', 'physics', 'models', 'effects'];

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const FOX = `Fox model (fox.glb)
Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox
Model by PixelMannen, CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
Rig and animation by tomkranis, CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
glTF conversion by AsoboStudio and scurest, CC BY 4.0: https://creativecommons.org/licenses/by/4.0/`;

// Every package in "dependencies" ships with the site, so its license does too. A missing LICENSE file fails the build.
const notices = {
  name: 'third-party-notices',
  apply: 'build',
  generateBundle() {
    const packages = Object.keys(JSON.parse(read('package.json')).dependencies).map((name) => {
      const { version, license } = JSON.parse(read(`node_modules/${name}/package.json`));
      return `${name} ${version} (${license})\n\n${read(`node_modules/${name}/LICENSE`).trim()}`;
    });
    const source = ['This site includes the following third-party work.', FOX, ...packages].join(`\n\n${'-'.repeat(72)}\n\n`);
    this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: `${source}\n` });
  },
};

export default defineConfig({
  base: './',
  plugins: [notices],
  build: {
    target: 'es2023',
    // The physics engine ships its WebAssembly inside one 4 MB script (1.7 MB compressed), loaded only by the physics page.
    chunkSizeWarningLimit: 4500,
    rollupOptions: { input: Object.fromEntries(pages.map((p) => [p, `${p}.html`])) },
  },
});
