# Three.js demo

**[Open the live site](https://nagypalg.github.io/threejs-demo/)**

One gallery page and four interactive scenes. Each scene explains, in plain English, what it shows and how it works.

| Page | Topic | Code |
| --- | --- | --- |
| `index.html` | Gallery: one fox drawn four ways | `src/gallery.ts`, `src/cubes.ts` |
| `shaders.html` | Shaders | `src/shaders.ts`, `src/sea.ts` |
| `physics.html` | Physics, using Rapier | `src/physics.ts` |
| `models.html` | Model loading | `src/models.ts`, `src/fox.ts` |
| `effects.html` | Post-processing | `src/effects.ts`, `src/forest.ts` |

## Commands

- `npm install` installs the dependencies.
- `npm run dev` starts the site while you work on it.
- `npm run build` checks the types and writes the finished site to `dist`.
- `npm run preview` serves the finished site.
- `npm run check` builds the site, tries every control, and measures the frame rate of each page. It opens a Chrome window for about 40 seconds. Leave the window visible while it runs. Set `CHROME` if Chrome is not at `/usr/bin/google-chrome`.

Every push to `master` builds the site and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

## Add a scene

1. Copy a scene's `.html` file and its `src/*.ts` file.
2. Add the page name to `pages` in `vite.config.js`, and to `SCENES` and `controls` in `scripts/check.mjs`.
3. Give it a strip in `index.html` and a painter in `src/gallery.ts`.

## Credits

The fox is from the [Khronos glTF sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox). The model is by PixelMannen (CC0). The rig and animation are by tomkranis, and the glTF conversion is by AsoboStudio and scurest (both CC BY 4.0).

## License

The code is under the [MIT License](LICENSE). The fox model (`public/fox.glb`) is not. It keeps the licenses listed under Credits.

The build writes `third-party-notices.txt`, which holds the licenses of the libraries, fonts and fox model that ship with the site. The gallery links to it. The list of packages comes from `dependencies` in `package.json`.
