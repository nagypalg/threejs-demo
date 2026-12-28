import * as THREE from 'three';

interface Wave { x: number; z: number; frequency: number; height: number; speed: number }

// One table drives both the shader on the graphics card and the boat, which is moved by ordinary TypeScript.
const WAVES: Wave[] = [
  { x: 0.8, z: 0.6, frequency: 1.5, height: 0.13, speed: 1.1 },
  { x: -0.5, z: 0.86, frequency: 2.3, height: 0.075, speed: 1.5 },
  { x: 0.96, z: -0.27, frequency: 3.4, height: 0.045, speed: 1.9 },
  { x: -0.9, z: -0.43, frequency: 5.2, height: 0.022, speed: 2.6 },
  { x: 0.2, z: -0.98, frequency: 7.3, height: 0.012, speed: 3.3 },
];
const MAX_RIPPLES = 8;
const TOP = 0.55;
const SIZE = 4;

const f = (n: number) => n.toFixed(4);
const glslWaves = WAVES.map(
  (w) => `h += ${f(w.height)} * sin(dot(p, vec2(${f(w.x)}, ${f(w.z)})) * ${f(w.frequency)} + uTime * ${f(w.speed)});`,
).join('\n  ');

const vertexShader = /* glsl */ `
uniform float uTime, uHeight;
uniform vec3 uRipples[${MAX_RIPPLES}];
varying vec3 vNormal2, vWorld;
varying float vHeight, vDepth;

float waveHeight(vec2 p) {
  float h = 0.0;
  ${glslWaves}
  h *= uHeight;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    float age = uTime - uRipples[i].z;
    float d = distance(p, uRipples[i].xy);
    if (age > 0.0 && age < 4.0) h += 0.16 * sin(d * 9.0 - age * 8.0) * exp(-age * 1.1) * exp(-pow(d - age * 0.9, 2.0) * 3.0);
  }
  return h;
}

void main() {
  vec3 p = position;
  vNormal2 = normal;
  vHeight = 0.0;
  if (p.y > 0.0) {
    vHeight = waveHeight(p.xz);
    p.y += vHeight;
    if (normal.y > 0.5) {
      float e = 0.02;
      vNormal2 = normalize(vec3(
        waveHeight(p.xz - vec2(e, 0.0)) - waveHeight(p.xz + vec2(e, 0.0)),
        2.0 * e,
        waveHeight(p.xz - vec2(0.0, e)) - waveHeight(p.xz + vec2(0.0, e))));
    }
  }
  vDepth = p.y;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const fragmentShader = /* glsl */ `
uniform float uColour, uLight;
varying vec3 vNormal2, vWorld;
varying float vHeight, vDepth;

void main() {
  vec3 n = normalize(vNormal2);
  vec3 view = normalize(cameraPosition - vWorld);
  vec3 sun = normalize(vec3(0.5, 0.9, 0.35));
  bool top = n.y > 0.35;

  vec3 water = mix(vec3(0.004, 0.07, 0.30), vec3(0.02, 0.46, 0.62), smoothstep(-0.24, 0.26, vHeight));
  water = mix(water, vec3(0.93, 1.0, 1.0), smoothstep(0.15, 0.27, vHeight));
  if (!top) water = mix(vec3(0.002, 0.03, 0.17), vec3(0.01, 0.30, 0.52), smoothstep(-0.9, 0.55, vDepth));
  vec3 colour = mix(vec3(0.012, 0.05, 0.67), water, uColour);

  float facing = max(dot(n, sun), 0.0);
  float glint = pow(max(dot(n, normalize(sun + view)), 0.0), 90.0);
  float sky = pow(1.0 - max(dot(n, view), 0.0), 4.0);
  vec3 lit = colour * (0.45 + 0.85 * facing);
  if (top) lit += vec3(1.0, 0.96, 0.85) * glint * 0.9 + vec3(0.55, 0.8, 0.95) * sky * 0.45;

  gl_FragColor = vec4(mix(colour, lit, uLight), 1.0);
  #include <colorspace_fragment>
}`;

export class Sea {
  readonly group = new THREE.Group();
  readonly topY = TOP;
  readonly half = SIZE / 2;
  readonly solid: THREE.Mesh;
  readonly wire: THREE.Mesh;
  readonly boat = makeBoat();
  readonly uniforms = {
    uTime: { value: 0 },
    uHeight: { value: 1 },
    uColour: { value: 1 },
    uLight: { value: 1 },
    uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector3(0, 0, -99)) },
  };
  private nextRipple = 0;

  constructor() {
    const block = (segments: number) => new THREE.BoxGeometry(SIZE, TOP * 2, SIZE, segments, 1, segments);
    const material = (wireframe: boolean) =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms, wireframe });
    this.solid = new THREE.Mesh(block(240), material(false));
    this.wire = new THREE.Mesh(block(44), material(true));
    this.group.add(this.solid, this.wire, this.boat);
  }

  ripple(x: number, z: number): void {
    this.uniforms.uRipples.value[this.nextRipple++ % MAX_RIPPLES].set(x, z, this.uniforms.uTime.value);
  }

  height(x: number, z: number): number {
    const time = this.uniforms.uTime.value;
    let h = 0;
    for (const w of WAVES) h += w.height * Math.sin((x * w.x + z * w.z) * w.frequency + time * w.speed);
    h *= this.uniforms.uHeight.value;
    for (const r of this.uniforms.uRipples.value) {
      const age = time - r.z;
      const d = Math.hypot(x - r.x, z - r.y);
      if (age > 0 && age < 4) h += 0.16 * Math.sin(d * 9 - age * 8) * Math.exp(-age * 1.1) * Math.exp(-((d - age * 0.9) ** 2) * 3);
    }
    return h;
  }

  update(dt: number, speed: number): void {
    this.uniforms.uTime.value += dt * speed;
    const angle = this.uniforms.uTime.value * 0.16;
    const x = Math.cos(angle) * SIZE * 0.23;
    const z = Math.sin(angle) * SIZE * 0.23;
    const reach = 0.17;
    const slopeX = (this.height(x + reach, z) - this.height(x - reach, z)) / (2 * reach);
    const slopeZ = (this.height(x, z + reach) - this.height(x, z - reach)) / (2 * reach);

    const up = new THREE.Vector3(-slopeX, 1, -slopeZ).normalize();
    const forward = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
    const right = new THREE.Vector3().crossVectors(up, forward).normalize();
    forward.crossVectors(right, up);
    const pose = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward));
    this.boat.position.set(x, TOP + this.height(x, z), z);
    this.boat.quaternion.slerp(pose, 1 - Math.exp(-6 * dt));
  }
}

function makeBoat(): THREE.Group {
  const paint = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, flatShading: true });
  const outline = new THREE.Shape();
  outline.moveTo(-0.17, -0.3);
  outline.lineTo(0.17, -0.3);
  outline.quadraticCurveTo(0.21, 0.1, 0, 0.42);
  outline.quadraticCurveTo(-0.21, 0.1, -0.17, -0.3);
  const hull = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outline, { depth: 0.13, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 2 }),
    paint('#e8372b'),
  );
  hull.rotation.x = Math.PI / 2;
  hull.position.y = 0.16;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.85), paint('#5b3a22'));
  mast.position.set(0, 0.6, 0.05);
  const sail = (width: number) => {
    const cloth = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(width, 0), new THREE.Vector2(0, 0.72)]);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(cloth), paint('#fffaf0'));
    mesh.position.set(0, 0.28, 0.05);
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  };
  return new THREE.Group().add(hull, mast, sail(0.33), sail(-0.27));
}
