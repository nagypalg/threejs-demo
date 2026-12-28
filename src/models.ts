import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CLIPS, loadFox, type Clip } from './fox';
import { boot, buttons, choose, createStage, damp, element, shadowFloor, sunlight } from './stage';
import './scene.css';

const STEPS = ['triangles', 'picture', 'bones', 'movement'] as const;
type Step = (typeof STEPS)[number];

const GROUND_SPEED: Record<Clip, number> = { Survey: 0, Walk: 0.75, Run: 3.2 };
const DASHES = 60;
const TRACK = 24;

boot(async () => {
  const { canvas, renderer, start } = createStage();
  renderer.shadowMap.enabled = true;
  const fox = await loadFox();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe4f5');
  const sun = sunlight(2.8, 3);
  sun.position.set(3, 6, 3);
  scene.add(fox.group, sun, new THREE.HemisphereLight('#ffffff', '#bfe4f5', 2.2), shadowFloor(0.25));

  const bones = new THREE.SkeletonHelper(fox.group);
  bones.setColors(new THREE.Color('#d6245c'), new THREE.Color('#d6245c'));
  const joints = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.018, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#d6245c', depthTest: false }),
    fox.mesh.skeleton.bones.length,
  );
  joints.frustumCulled = false;
  joints.renderOrder = 2;
  bones.renderOrder = 1;
  scene.add(bones, joints);

  const dashes = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.02, 0.22).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#8cc3dc' }),
    DASHES,
  );
  dashes.frustumCulled = false;
  scene.add(dashes);

  const skin = fox.material;
  const wire = new THREE.MeshBasicMaterial({ color: '#0d3f5f', wireframe: true });
  const ghost = skin.clone();
  Object.assign(ghost, { transparent: true, opacity: 0.35, depthWrite: false });
  const materials: Record<Step, THREE.Material> = { triangles: wire, picture: skin, bones: ghost, movement: skin };

  let clip: Clip = 'Survey';
  const clipButtons = buttons('#clips button');
  const play = (next: Clip) => {
    if (next !== clip) fox.actions[next].reset().crossFadeFrom(fox.actions[clip], 0.4, false);
    fox.actions[next].play();
    clip = next;
  };

  let step: Step = 'movement';
  const selectStep = choose(buttons('#steps button'), 3, (i) => {
    step = STEPS[i];
    fox.mesh.material = materials[step];
    bones.visible = joints.visible = step === 'bones';
  });
  choose(clipButtons, 1, (i) => {
    play(CLIPS[i]);
    if (step === 'triangles' || step === 'picture') selectStep(3);
  });
  const speed = element('#speed', HTMLInputElement);

  const camera = new THREE.PerspectiveCamera(25, 1, 0.05, 60);
  camera.position.set(3, 1.5, 3);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 1.8, maxDistance: 8, maxPolarAngle: 1.52 });
  controls.target.set(0, 0.46, -0.1);

  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  let travelled = 0;
  let pace = 0;

  start({
    resize(w, h) {
      camera.aspect = w / h;
      camera.fov = w < h ? 40 : 25;
      camera.updateProjectionMatrix();
    },
    frame(dt) {
      const animated = step === 'bones' || step === 'movement';
      const rate = animated ? speed.valueAsNumber : 0;
      fox.mixer.update(dt * rate);
      pace = damp(pace, GROUND_SPEED[clip], 6, dt);
      travelled += pace * rate * dt;

      for (let i = 0; i < DASHES; i++) {
        const lane = (i % 3) - 1;
        const z = THREE.MathUtils.euclideanModulo((i / DASHES) * TRACK + lane * 0.17 - travelled, TRACK) - TRACK / 2;
        dashes.setMatrixAt(i, matrix.makeTranslation(lane * 0.75, 0.002, z));
      }
      dashes.instanceMatrix.needsUpdate = true;

      if (joints.visible) {
        fox.group.updateMatrixWorld(true);
        fox.mesh.skeleton.bones.forEach((bone, i) => {
          point.setFromMatrixPosition(bone.matrixWorld);
          joints.setMatrixAt(i, matrix.makeTranslation(point));
        });
        joints.instanceMatrix.needsUpdate = true;
      }
      controls.update();
      renderer.render(scene, camera);
    },
  });
});
