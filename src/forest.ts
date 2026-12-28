import * as THREE from 'three';
import { sunlight } from './stage';

const NIGHT = '#2b1a3d';
const CAPS = ['#ff5a3c', '#ff8a2b', '#ff4d7d'];
const MUSHROOMS: [x: number, z: number, height: number][] = [
  [-1.5, 0.25, 1.05], [-1.95, -0.35, 0.65], [1.75, -0.5, 1.55], [2.25, 0.15, 0.8], [1.35, 0.75, 0.38],
  [-0.95, 1.15, 0.3], [-3.1, -2.6, 1.7], [3.6, -3, 2.1], [0.4, -3.4, 1.2], [-1.2, -4.6, 1.9],
  [2.3, -5.6, 1.5], [-1.2, 2.7, 0.42], [2.05, 2.5, 0.5], [-4.6, -5, 2.2],
];

/** Same sequence on every visit, so the forest always grows the same way. */
function seededRandom(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

function mushroom(height: number, colour: string): THREE.Group {
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(height * 0.07, height * 0.11, height, 16),
    new THREE.MeshStandardMaterial({ color: '#f1dcc8', roughness: 0.9, emissive: colour, emissiveIntensity: 0.12 }),
  );
  stem.position.y = height / 2;
  const curve = new THREE.SplineCurve(
    [[0, 0.34], [0.14, 0.32], [0.28, 0.24], [0.4, 0.09], [0.43, -0.02], [0.38, -0.04], [0.06, 0.02]].map(
      ([x, y]) => new THREE.Vector2(x * height, y * height),
    ),
  );
  const cap = new THREE.Mesh(
    new THREE.LatheGeometry(curve.getPoints(20), 36),
    new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.75, roughness: 0.5, side: THREE.DoubleSide }),
  );
  cap.position.y = height * 0.94;
  stem.castShadow = cap.castShadow = true;
  return new THREE.Group().add(stem, cap);
}

export function forest(): { scene: THREE.Scene; updateFireflies(elapsed: number): void } {
  const random = seededRandom(7);
  const spread = (size: number) => (random() - 0.5) * size;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.FogExp2(NIGHT, 0.075);

  const moon = sunlight(2.2, 7);
  moon.color.set('#c9d4ff');
  moon.position.set(-4, 7, 3);
  scene.add(moon, new THREE.HemisphereLight('#a58fd0', '#3a2030', 1.3));
  for (const [x, y, z] of [[-1.4, 1.1, 0.9], [1.7, 1.4, 0.4]]) {
    const glow = new THREE.PointLight('#ff7a3c', 2.5, 5);
    glow.position.set(x, y, z);
    scene.add(glow);
  }

  const land = new THREE.PlaneGeometry(50, 50, 90, 90).rotateX(-Math.PI / 2);
  const points = land.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    const hilliness = THREE.MathUtils.clamp((Math.hypot(x, z) - 1.8) / 4, 0, 1);
    points.setY(i, hilliness * (0.35 * Math.sin(x * 0.9) + 0.3 * Math.cos(z * 0.8 + x * 0.3)) - 0.01);
  }
  const ground = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ color: '#4b3550', roughness: 1, flatShading: true }));
  ground.receiveShadow = true;
  scene.add(ground);

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.3, 9, 9),
    new THREE.MeshStandardMaterial({ color: '#3a2738', roughness: 1, flatShading: true }),
    60,
  );
  trunks.castShadow = trunks.receiveShadow = true;
  const placer = new THREE.Object3D();
  for (let i = 0; i < trunks.count; i++) {
    const angle = random() * Math.PI * 2;
    const distance = 4.6 + random() * 11;
    const z = Math.sin(angle) * distance - 1;
    placer.position.set(Math.cos(angle) * distance, 4.2, z > 2.4 ? -z : z);
    placer.rotation.set(spread(0.12), random() * 6, spread(0.12));
    placer.scale.setScalar(0.7 + random() * 0.8);
    placer.updateMatrix();
    trunks.setMatrixAt(i, placer.matrix);
  }
  scene.add(trunks);

  for (const [x, z, height] of MUSHROOMS) {
    const plant = mushroom(height, CAPS[Math.floor(random() * CAPS.length)]);
    plant.position.set(x, 0, z);
    plant.rotation.z = spread(0.2);
    scene.add(plant);
  }

  const flies = Array.from({ length: 90 }, () => ({ x: spread(9), y: 0.3 + random() * 2.4, z: (random() - 0.6) * 8, phase: random() * 6 }));
  const brighterThanWhite = new THREE.Color(6, 3.6, 1);
  const flyMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: brighterThanWhite }), flies.length);
  flyMesh.frustumCulled = false;
  scene.add(flyMesh);
  const matrix = new THREE.Matrix4();

  return {
    scene,
    updateFireflies(t) {
      flies.forEach(({ x, y, z, phase }, i) =>
        flyMesh.setMatrixAt(
          i,
          matrix.makeTranslation(x + Math.sin(t * 0.5 + phase) * 0.4, y + Math.sin(t * 0.8 + phase * 2) * 0.25, z + Math.cos(t * 0.4 + phase) * 0.4),
        ),
      );
      flyMesh.instanceMatrix.needsUpdate = true;
    },
  };
}
