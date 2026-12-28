import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const CLIPS = ['Survey', 'Walk', 'Run'] as const;
export type Clip = (typeof CLIPS)[number];

export interface Fox {
  group: THREE.Group;
  mesh: THREE.SkinnedMesh;
  material: THREE.MeshStandardMaterial;
  mixer: THREE.AnimationMixer;
  actions: Record<Clip, THREE.AnimationAction>;
}

export async function loadFox(): Promise<Fox> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}fox.glb`);
  const mesh = gltf.scene.getObjectsByProperty('type', 'SkinnedMesh')[0];
  if (!(mesh instanceof THREE.SkinnedMesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) {
    throw new Error('fox.glb has no skinned mesh');
  }
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const action = (name: Clip) => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip) throw new Error(`fox.glb has no ${name} animation`);
    return mixer.clipAction(clip);
  };
  const actions = { Survey: action('Survey'), Walk: action('Walk'), Run: action('Run') };

  gltf.scene.scale.setScalar(0.0125);
  const group = new THREE.Group();
  group.add(gltf.scene);
  return { group, mesh, material: mesh.material, mixer, actions };
}
