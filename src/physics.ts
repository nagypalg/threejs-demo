import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { boot, buttons, choose, createStage, damp, element, onTap, shadowFloor, sunlight, toDevice, toggle } from './stage';
import './scene.css';

const STEPS = ['drawing', 'outlines', 'solid'] as const;
type Step = (typeof STEPS)[number];

const BLOCK = 0.5;
const GAP = 0.004;
const BALL_RADIUS = 0.34;
const MAX_BALLS = 24;
const COLOURS = ['#fff3e0', '#ff8a2b', '#ffc629', '#f0563a', '#fff3e0'];
const STILL = { x: 0, y: 0, z: 0 };
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

interface Block {
  home: THREE.Vector3;
  size: THREE.Vector3;
  colour: string;
}

function wall(): Block[] {
  const blocks: Block[] = [{ home: new THREE.Vector3(0, 4.5 * BLOCK, 0), size: new THREE.Vector3(4, 1, 2), colour: '#1d0c2b' }];
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 12; col++) {
      const doorway = row < 4 && (col === 5 || col === 6);
      const lintel = row === 4 && col >= 4 && col <= 7;
      const battlement = row === 8 && col % 2 === 1;
      if (doorway || lintel || battlement) continue;
      for (const layer of [-0.5, 0.5]) {
        blocks.push({
          home: new THREE.Vector3((col - 5.5) * (BLOCK + GAP), (row + 0.5) * BLOCK, layer * (BLOCK + GAP)),
          size: new THREE.Vector3(1, 1, 1),
          colour: COLOURS[(col * 3 + row) % COLOURS.length],
        });
      }
    }
  }
  return blocks;
}

boot(async () => {
  await RAPIER.init();
  const { canvas, renderer, start } = createStage();
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a5c58');
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  const sun = sunlight(3, 9);
  sun.position.set(-6, 10, 8);
  scene.add(sun, new THREE.HemisphereLight('#ffffff', '#0a5c58', 1.8), shadowFloor(0.35));

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(40, 0.5, 40).setTranslation(0, -0.5, 0).setFriction(0.9));

  const blocks = wall();
  const blockMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(BLOCK, BLOCK, BLOCK),
    new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    blocks.length,
  );
  const blockBodies = blocks.map(({ home, size, colour }, i) => {
    blockMesh.setColorAt(i, new THREE.Color(colour));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(home.x, home.y, home.z));
    const half = size.clone().multiplyScalar(BLOCK / 2);
    world.createCollider(RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0.7).setRestitution(0.05), body);
    return body;
  });

  const ballMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(BALL_RADIUS, 32, 16),
    new THREE.MeshStandardMaterial({ color: '#1d0c2b', roughness: 0.35 }),
    MAX_BALLS,
  );
  const ballBodies = Array.from({ length: MAX_BALLS }, () => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS).setDensity(4).setRestitution(0.3), body);
    body.setEnabled(false);
    return body;
  });
  for (const mesh of [blockMesh, ballMesh]) {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
  }

  const outlines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffe9c4' }));
  outlines.frustumCulled = false;
  scene.add(blockMesh, ballMesh, outlines);

  let step: Step = 'solid';
  const rebuild = () => {
    blockBodies.forEach((body, i) => {
      body.setEnabled(step !== 'drawing');
      body.setTranslation(blocks[i].home, true);
      body.setRotation(UPRIGHT, true);
      body.setLinvel(STILL, true);
      body.setAngvel(STILL, true);
    });
    ballBodies.forEach((body) => body.setEnabled(false));
  };
  choose(buttons('#steps button'), 2, (i) => {
    step = STEPS[i];
    outlines.visible = step === 'outlines';
    blockMesh.visible = ballMesh.visible = !outlines.visible;
    rebuild();
  });
  element('#rebuild', HTMLButtonElement).addEventListener('click', rebuild);

  const gravities = buttons('#gravity button');
  choose(gravities, 1, (i) => {
    world.gravity.y = -Number(gravities[i].value);
    blockBodies.forEach((body) => body.wakeUp());
  });
  let slow = false;
  toggle(element('#slow', HTMLButtonElement), (on) => (slow = on));

  const ray = new THREE.Raycaster();
  let nextBall = 0;
  onTap(canvas, (at) => {
    ray.setFromCamera(at, camera);
    const { origin, direction } = ray.ray;
    const body = ballBodies[nextBall++ % MAX_BALLS];
    body.setEnabled(true);
    body.setTranslation(origin.clone().addScaledVector(direction, 3), true);
    body.setAngvel(STILL, true);
    body.setLinvel(direction.clone().multiplyScalar(24).add(new THREE.Vector3(0, 1.6, 0)), true);
  });

  const look = new THREE.Vector2();
  const lookTarget = new THREE.Vector2();
  canvas.addEventListener('pointermove', (e) => lookTarget.copy(toDevice(canvas, e)));

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const none = new THREE.Vector3(0, 0, 0);
  const place = (mesh: THREE.InstancedMesh, i: number, body: RAPIER.RigidBody, scale: THREE.Vector3) =>
    mesh.setMatrixAt(i, matrix.compose(position.copy(body.translation()), rotation.copy(body.rotation()), scale));

  const status = element('#status', HTMLElement);
  let nextStatus = 0;
  let distance = 11;

  start({
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      distance = Math.max(10, 13.5 / camera.aspect);
    },
    frame(dt, elapsed) {
      world.timestep = Math.max(dt, 0.004) * (slow ? 0.2 : 1);
      world.step();

      blockBodies.forEach((body, i) => place(blockMesh, i, body, blocks[i].size));
      ballBodies.forEach((body, i) => place(ballMesh, i, body, body.isEnabled() ? one : none));
      blockMesh.instanceMatrix.needsUpdate = ballMesh.instanceMatrix.needsUpdate = true;
      if (outlines.visible) {
        outlines.geometry.dispose();
        outlines.geometry = new THREE.BufferGeometry();
        outlines.geometry.setAttribute('position', new THREE.BufferAttribute(world.debugRender().vertices, 3));
      }

      if (elapsed >= nextStatus) {
        nextStatus = elapsed + 0.3;
        const moving = blockBodies.filter((body) => body.isEnabled() && !body.isSleeping()).length;
        status.textContent = `${blocks.length} blocks, ${moving} moving`;
      }

      look.set(damp(look.x, lookTarget.x, 4, dt), damp(look.y, lookTarget.y, 4, dt));
      camera.position.set(look.x * 2 - 1.5, 3 + look.y * 0.8, distance);
      camera.lookAt(0, 2, 0);
      renderer.render(scene, camera);
    },
  });
});
