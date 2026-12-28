import * as THREE from 'three';

export interface Stage {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  start(handlers: StageHandlers): void;
}

interface StageHandlers {
  resize(width: number, height: number): void;
  frame(dt: number, elapsed: number): void;
}

const LONGEST_FRAME = 0.05;

export function element<T extends Element>(selector: string, type: new () => T): T {
  const found = document.querySelector(selector);
  if (!(found instanceof type)) throw new Error(`Page is missing ${selector}`);
  return found;
}

export function buttons(selector: string): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>(selector)];
}

export function damp(from: number, to: number, rate: number, dt: number): number {
  return THREE.MathUtils.damp(from, to, rate, dt);
}

export function createStage(): Stage {
  const canvas = element('#gl', HTMLCanvasElement);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  return {
    canvas,
    renderer,
    start({ resize, frame }) {
      const fit = () => {
        const { clientWidth: w, clientHeight: h } = canvas;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        resize(w, h);
      };
      fit();
      new ResizeObserver(fit).observe(canvas);

      let last = performance.now();
      let elapsed = 0;
      renderer.setAnimationLoop(() => {
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, LONGEST_FRAME);
        last = now;
        elapsed += dt;
        frame(dt, elapsed);
      });
      element('#note', HTMLElement).hidden = true;
    },
  };
}

export function boot(main: () => void | Promise<void>): void {
  Promise.resolve()
    .then(main)
    .catch((error: unknown) => {
      const note = element('#note', HTMLElement);
      note.hidden = false;
      note.textContent = 'This scene could not start. It needs a browser with WebGL 2 turned on.';
      console.error(error);
    });
}

/** Calls back with normalised device coordinates when the canvas is clicked or tapped, but not dragged. */
export function onTap(canvas: HTMLCanvasElement, tap: (at: THREE.Vector2) => void): void {
  let down: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('pointerup', (e) => {
    const still = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
    down = null;
    if (still) tap(toDevice(canvas, e));
  });
}

export function toDevice(canvas: HTMLCanvasElement, e: PointerEvent): THREE.Vector2 {
  const box = canvas.getBoundingClientRect();
  return new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
}

/** Makes a group of buttons act as a single choice. */
export function choose(group: HTMLButtonElement[], initial: number, picked: (index: number) => void): (index: number) => void {
  const select = (index: number) => {
    group.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    picked(index);
  };
  group.forEach((b, i) => b.addEventListener('click', () => select(i)));
  select(initial);
  return select;
}

export function toggle(button: HTMLButtonElement, changed: (on: boolean) => void): void {
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    changed(on);
  });
}

export function sunlight(intensity: number, reach: number, mapSize = 2048): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight('#ffffff', intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  sun.shadow.normalBias = 0.03;
  return sun;
}

export function shadowFloor(opacity: number): THREE.Mesh {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}
