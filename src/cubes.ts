import * as THREE from 'three';
import type { Fox } from './fox';

const COUNT = 1100;
const STIFFNESS = 420;
const DAMPING = 26;
const POKE_RADIUS = 0.3;
const LONGEST_STEP = 0.022;

/** Where a cube belongs: a point inside one triangle of the fox, given as weights for the three corners. */
interface Anchor { corner: number; a: number; b: number; c: number }

/** The fox as loose cubes. A spring pulls each cube towards its anchor on the moving model. */
export class FoxCubes {
  readonly mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.042, 0.042, 0.042),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    COUNT,
  );
  private readonly anchors: Anchor[];
  private readonly corners: THREE.Vector3[];
  private readonly positions = Array.from({ length: COUNT }, () => new THREE.Vector3(0, 2 + Math.random(), 0));
  private readonly velocities = Array.from({ length: COUNT }, () => new THREE.Vector3());

  constructor(private readonly fox: Fox) {
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.corners = Array.from({ length: fox.mesh.geometry.attributes.position.count }, () => new THREE.Vector3());
    this.anchors = scatter(fox.mesh.geometry.attributes.position);
    this.paint();
  }

  update(dt: number, poke: THREE.Vector3 | null): void {
    const { mesh } = this.fox;
    const points = mesh.geometry.attributes.position;
    this.corners.forEach((corner, i) => {
      mesh.applyBoneTransform(i, corner.fromBufferAttribute(points, i));
      corner.applyMatrix4(mesh.matrixWorld);
    });

    const step = Math.min(dt, LONGEST_STEP);
    for (let i = 0; i < COUNT; i++) {
      const { corner, a, b, c } = this.anchors[i];
      const position = this.positions[i];
      const velocity = this.velocities[i];
      force.set(0, 0, 0)
        .addScaledVector(this.corners[corner], a)
        .addScaledVector(this.corners[corner + 1], b)
        .addScaledVector(this.corners[corner + 2], c)
        .sub(position)
        .multiplyScalar(STIFFNESS)
        .addScaledVector(velocity, -DAMPING);
      if (poke) {
        const dx = position.x - poke.x;
        const dy = position.y - poke.y;
        const distance = Math.hypot(dx, dy) + 0.01;
        if (distance < POKE_RADIUS) {
          const push = (130 * (1 - (distance / POKE_RADIUS) ** 2)) / distance;
          force.add(away.set(dx * push, dy * push, i % 2 ? 25 : -25));
        }
      }
      velocity.addScaledVector(force, step);
      position.addScaledVector(velocity, step);
      position.y = Math.max(0.025, position.y);

      matrix.makeRotationY(velocity.x * 0.4).scale(scale.setScalar(0.8 + (i % 5) * 0.12)).setPosition(position);
      this.mesh.setMatrixAt(i, matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private paint(): void {
    const image = this.fox.material.map?.image;
    if (!(image instanceof ImageBitmap || image instanceof HTMLImageElement)) throw new Error('fox.glb has no colour picture');
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This browser cannot read pictures');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const uv = this.fox.mesh.geometry.attributes.uv;
    const colour = new THREE.Color();
    this.anchors.forEach(({ corner, a, b, c }, i) => {
      const u = uv.getX(corner) * a + uv.getX(corner + 1) * b + uv.getX(corner + 2) * c;
      const v = uv.getY(corner) * a + uv.getY(corner + 1) * b + uv.getY(corner + 2) * c;
      const x = Math.min(width - 1, Math.floor(u * width));
      const y = Math.min(height - 1, Math.floor(v * height));
      const [r, g, blue] = pixels.subarray((y * width + x) * 4);
      colour.setRGB(r / 255, g / 255, blue / 255, THREE.SRGBColorSpace).multiplyScalar(0.75 + Math.random() * 0.35);
      this.mesh.setColorAt(i, colour);
    });
  }
}

const force = new THREE.Vector3();
const away = new THREE.Vector3();
const scale = new THREE.Vector3();
const matrix = new THREE.Matrix4();

/** Spreads the anchors evenly over the surface, so bigger triangles get more cubes. */
function scatter(points: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Anchor[] {
  const triangle = new THREE.Triangle();
  const areaUpTo: number[] = [];
  let total = 0;
  for (let corner = 0; corner < points.count; corner += 3) {
    triangle.setFromAttributeAndIndices(points, corner, corner + 1, corner + 2);
    areaUpTo.push((total += triangle.getArea()));
  }
  return Array.from({ length: COUNT }, (_, i) => {
    const target = ((i + 0.5) / COUNT) * total;
    let b = Math.random();
    let c = Math.random();
    if (b + c > 1) [b, c] = [1 - b, 1 - c];
    return { corner: areaUpTo.findIndex((area) => area >= target) * 3, a: 1 - b - c, b, c };
  });
}
