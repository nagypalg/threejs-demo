import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { forest } from './forest';
import { loadFox } from './fox';
import { boot, buttons, createStage, element, toggle } from './stage';
import './scene.css';

const finishShader = {
  uniforms: { tDiffuse: { value: null }, uGrade: { value: 1 }, uFilm: { value: 1 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uGrade, uFilm, uTime;
varying vec2 vUv;

float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec3 colour = texture2D(tDiffuse, vUv).rgb;
  float light = dot(colour, vec3(0.3, 0.6, 0.1));
  vec3 tint = mix(vec3(0.86, 0.84, 1.16), vec3(1.12, 1.0, 0.84), smoothstep(0.03, 0.55, light));
  colour = mix(colour, mix(vec3(light), colour, 1.06) * tint, uGrade);
  float edge = smoothstep(0.95, 0.3, length(vUv - 0.5));
  colour *= mix(1.0, 0.35 + 0.65 * edge, uFilm);
  colour += (noise(vUv * 700.0 + fract(uTime) * 31.0) - 0.5) * 0.035 * uFilm * (0.25 + sqrt(light));
  gl_FragColor = vec4(max(colour, 0.0), 1.0);
}`,
};

boot(async () => {
  const { canvas, renderer, start } = createStage();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  // The scene is drawn up to three times a frame, and one shadow update serves them all.
  renderer.shadowMap.autoUpdate = false;

  const { scene, updateFireflies } = forest();
  const fox = await loadFox();
  fox.actions.Survey.play();
  fox.group.rotation.y = 0.7;
  scene.add(fox.group);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  camera.position.set(0.9, 1.3, 5.6);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 3.5, maxDistance: 8, maxPolarAngle: 1.52 });
  controls.target.set(0, 0.62, 0);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const focus = new BokehPass(scene, camera, { focus: 5.6, aperture: 0.0022, maxblur: 0.009 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.6, 0.8);
  const finish = new ShaderPass(finishShader);
  for (const pass of [new RenderPass(scene, camera), focus, bloom, finish, new OutputPass()]) composer.addPass(pass);

  const setters: Record<string, (on: boolean) => void> = {
    bloom: (on) => (bloom.enabled = on),
    focus: (on) => (focus.enabled = on),
    grade: (on) => (finish.uniforms.uGrade.value = Number(on)),
    film: (on) => (finish.uniforms.uFilm.value = Number(on)),
  };
  for (const button of buttons('#steps button')) toggle(button, setters[button.value]);

  const stage = element('.stage', HTMLElement);
  const divider = element('#divider', HTMLButtonElement);
  let split = 0.5;
  const moveSplit = (to: number) => {
    split = THREE.MathUtils.clamp(to, 0.04, 0.96);
    stage.style.setProperty('--split', `${split * 100}%`);
  };
  divider.addEventListener('pointerdown', (e) => divider.setPointerCapture(e.pointerId));
  divider.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    if (divider.hasPointerCapture(e.pointerId)) moveSplit((e.clientX - box.left) / box.width);
  });
  divider.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') moveSplit(split - 0.03);
    if (e.key === 'ArrowRight') moveSplit(split + 0.03);
  });

  let width = 1;
  let height = 1;
  start({
    resize(w, h) {
      width = w;
      height = h;
      composer.setSize(w, h);
      camera.aspect = w / h;
      camera.fov = w < h ? 50 : 36;
      camera.updateProjectionMatrix();
    },
    frame(dt, elapsed) {
      controls.update();
      fox.mixer.update(dt);
      updateFireflies(elapsed);
      finish.uniforms.uTime.value = elapsed;
      Object.assign(focus.uniforms, { focus: { value: camera.position.distanceTo(controls.target) } });

      renderer.shadowMap.needsUpdate = true;
      const x = Math.round(split * width);
      renderer.setScissorTest(true);
      renderer.setScissor(x, 0, width - x, height);
      composer.render(dt);
      renderer.setScissor(0, 0, x, height);
      renderer.render(scene, camera);
      renderer.setScissorTest(false);
    },
  });
});
