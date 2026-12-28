import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sea } from './sea';
import { boot, buttons, choose, createStage, damp, element, onTap } from './stage';
import './scene.css';

const STEPS = [
  { moving: false, coloured: false, lit: false },
  { moving: true, coloured: false, lit: false },
  { moving: true, coloured: true, lit: false },
  { moving: true, coloured: true, lit: true },
];

boot(() => {
  const { canvas, renderer, start } = createStage();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffc629');
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.set(5.6, 4.4, 7);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 5, maxDistance: 14, maxPolarAngle: 1.5 });

  const sea = new Sea();
  const sun = new THREE.DirectionalLight('#ffffff', 3);
  sun.position.set(5, 9, 3.5);
  scene.add(sea.group, softShadow(), new THREE.HemisphereLight('#ffffff', '#ffc629', 2.4), sun);

  let step = STEPS[3];
  const selectStep = choose(buttons('#steps button'), 3, (i) => (step = STEPS[i]));
  const height = element('#height', HTMLInputElement);
  const speed = element('#speed', HTMLInputElement);

  const ray = new THREE.Raycaster();
  const surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), -sea.topY);
  const hit = new THREE.Vector3();
  onTap(canvas, (at) => {
    ray.setFromCamera(at, camera);
    if (!ray.ray.intersectPlane(surface, hit) || Math.max(Math.abs(hit.x), Math.abs(hit.z)) > sea.half) return;
    if (!step.moving) selectStep(1);
    sea.ripple(hit.x, hit.z);
  });

  start({
    resize(w, h) {
      camera.aspect = w / h;
      camera.fov = w < h ? 46 : 32;
      camera.updateProjectionMatrix();
    },
    frame(dt) {
      const u = sea.uniforms;
      u.uHeight.value = damp(u.uHeight.value, step.moving ? height.valueAsNumber : 0, 4, dt);
      u.uColour.value = damp(u.uColour.value, step.coloured ? 1 : 0, 5, dt);
      u.uLight.value = damp(u.uLight.value, step.lit ? 1 : 0, 5, dt);
      sea.wire.visible = !step.coloured;
      sea.solid.visible = step.coloured;
      sea.boat.visible = step.lit;
      sea.update(dt, speed.valueAsNumber);
      controls.update();
      renderer.render(scene, camera);
    },
  });
});

function softShadow(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'varying vec2 p; void main() { float d = length(max(abs(p) - 1.9, 0.0)); gl_FragColor = vec4(0.55, 0.25, 0.0, 0.3 * (1.0 - smoothstep(0.0, 1.3, d))); }',
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.95;
  return mesh;
}
