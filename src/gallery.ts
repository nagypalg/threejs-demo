import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FoxCubes } from './cubes';
import { loadFox } from './fox';
import { boot, createStage, damp, shadowFloor, sunlight, toDevice } from './stage';
import './gallery.css';

const FIELD_OF_VIEW = 24;
const FOX_CENTRE = -0.28;
const time = { value: 0 };

interface Strip {
  link: HTMLAnchorElement;
  width: number;
  draw(dt: number): void;
}

boot(async () => {
  const { canvas, renderer, start } = createStage();
  renderer.shadowMap.enabled = true;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const fox = await loadFox();
  fox.group.rotation.y = Math.PI / 2;
  fox.actions.Run.play();
  const cubes = new FoxCubes(fox);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 60);

  const yellow = backdrop('#ffc629');
  const teal = backdrop('#0a5c58');
  const sky = backdrop('#bfe4f5');
  const night = backdrop('#1d0c2b', { sun: 0.4, ambient: 0.25, shadow: 0.5 });
  teal.add(cubes.mesh);

  const composer = new EffectComposer(renderer);
  for (const pass of [new RenderPass(night, camera), new UnrealBloomPass(new THREE.Vector2(1, 1), 0.38, 0.45, 0.3), new OutputPass()]) {
    composer.addPass(pass);
  }

  const drawFox = (scene: THREE.Scene, material: THREE.Material, render = () => renderer.render(scene, camera)) => () => {
    scene.add(fox.group);
    fox.mesh.material = material;
    render();
  };
  let poke: THREE.Vector3 | null = null;
  const painters: Record<string, Strip['draw']> = {
    shaders: drawFox(yellow, stripes()),
    physics(dt) {
      cubes.update(dt, poke);
      renderer.render(teal, camera);
    },
    models: drawFox(sky, fox.material),
    effects: drawFox(night, rimGlow(), () => composer.render()),
  };
  const strips = [...document.querySelectorAll<HTMLAnchorElement>('main a')].map(
    (link): Strip => ({ link, width: 1, draw: painters[link.id] }),
  );

  let active: Strip | null = null;
  const pointer = new THREE.Vector2();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  for (const strip of strips) {
    strip.link.addEventListener('pointerenter', () => (active = strip));
    strip.link.addEventListener('pointermove', (e) => pointer.copy(toDevice(canvas, e)));
    strip.link.addEventListener('focus', () => (active = strip));
    strip.link.addEventListener('blur', () => (active = null));
  }
  document.documentElement.addEventListener('pointerleave', () => (active = null));

  let height = 1;
  start({
    resize(w, h) {
      height = h;
      composer.setSize(w, h);
      camera.aspect = w / h;
      const wide = w > h;
      // The fox always runs across the strips. On a tall screen they are stacked, so the camera is turned on its side.
      const alongFox = wide ? camera.aspect : 1;
      const distance = 2.4 / (2 * Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2)) * alongFox);
      camera.up.set(wide ? 0 : -1, wide ? 1 : 0, 0);
      camera.position.set(FOX_CENTRE, wide ? 0.72 : 0.4, distance + 0.3);
      camera.lookAt(FOX_CENTRE, wide ? 0.36 : 0.4, 0);
      camera.updateProjectionMatrix();
    },
    frame(dt, elapsed) {
      if (!calm) {
        time.value = elapsed;
        fox.mixer.update(dt * 0.62);
      }
      fox.group.updateMatrixWorld(true);
      fox.mesh.skeleton.update();

      ray.setFromCamera(pointer, camera);
      poke = active?.link.id === 'physics' ? ray.ray.intersectPlane(plane, new THREE.Vector3()) : null;

      for (const strip of strips) {
        const target = !active || calm ? 1 : strip === active ? 2.2 : 0.75;
        strip.width = damp(strip.width, target, 6, dt);
        strip.link.style.flexGrow = String(strip.width);
      }
      const top = canvas.getBoundingClientRect().top;
      const boxes = strips.map(({ link }) => link.getBoundingClientRect());
      renderer.setScissorTest(true);
      strips.forEach((strip, i) => {
        const box = boxes[i];
        renderer.setScissor(box.left, height - (box.bottom - top), box.width + 1, box.height + 1);
        strip.draw(dt);
      });
      renderer.setScissorTest(false);
    },
  });
});

function backdrop(colour: string, { sun = 2.6, ambient = 2.4, shadow = 0.25 } = {}): THREE.Scene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(colour);
  const light = sunlight(sun, 2, 1024);
  light.position.set(1.5, 5, 3);
  scene.add(light, new THREE.HemisphereLight('#ffffff', colour, ambient), shadowFloor(shadow));
  return scene;
}

function stripes(): THREE.Material {
  return skinned({
    vertexAfter: '#include <skinning_vertex>',
    vertex: 'vPoint = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    fragment: /* glsl */ `
      float wave = sin(vPoint.y * 46.0 + sin(vPoint.x * 7.0 + uTime * 2.0) * 2.2 - uTime * 4.0);
      float edge = fwidth(wave) * 0.8;
      diffuseColor.rgb = mix(vec3(0.012, 0.05, 0.67), vec3(1.0, 0.93, 0.82), smoothstep(-edge, edge, wave));`,
  });
}

function rimGlow(): THREE.Material {
  return skinned({
    vertexAfter: '#include <project_vertex>',
    vertex: 'vPoint = mvPosition.xyz;',
    fragment: /* glsl */ `
      vec3 facing = normalize(cross(dFdx(vPoint), dFdy(vPoint)));
      float rim = pow(1.0 - abs(dot(facing, normalize(vPoint))), 1.6);
      vec3 glow = mix(vec3(1.0, 0.25, 0.42), vec3(1.0, 0.62, 0.2), clamp(facing.y * 0.5 + 0.5, 0.0, 1.0));
      diffuseColor.rgb = mix(vec3(0.24, 0.05, 0.17), glow * 1.5, rim);`,
  });
}

/** A plain material that keeps three.js's own bone animation and swaps in a custom colour. */
function skinned({ vertexAfter, vertex, fragment }: { vertexAfter: string; vertex: string; fragment: string }): THREE.Material {
  const material = new THREE.MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `varying vec3 vPoint;\n${shader.vertexShader.replace(vertexAfter, `${vertexAfter}\n${vertex}`)}`;
    shader.fragmentShader = `uniform float uTime;\nvarying vec3 vPoint;\n${shader.fragmentShader.replace('#include <map_fragment>', fragment)}`;
  };
  material.customProgramCacheKey = () => fragment;
  return material;
}
