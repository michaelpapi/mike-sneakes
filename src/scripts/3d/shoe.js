// Loads a shoe GLB, centres it, scales it to a length of 1 unit and turns it so that
// the toe points to +X, the sole is down and the outer side faces the camera (+Z).
// Used by the site and by scripts/posters.mjs, so the stills match the live 3D.
import { Box3, Vector3, Group, MathUtils } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

/** Path to the right file for this device: phones get the lighter .m.glb. */
export const modelUrl = (model, phone) => `/models/${model}${phone ? '.m' : ''}.glb`;

/**
 * KHR_materials_variants (colourways inside one GLB). three.js doesn't apply these itself,
 * so this reads the mapping from the file and swaps materials on the meshes.
 */
function variantsOf(gltf, clone) {
  const parser = gltf.parser;
  const names = parser.json.extensions?.KHR_materials_variants?.variants?.map((v) => v.name) ?? [];
  if (!names.length) return null;
  // The loader's associations point at the original meshes; the clone has the same order.
  const orig = [], copy = [];
  gltf.scene.traverse((o) => o.isMesh && orig.push(o));
  clone.traverse((o) => o.isMesh && copy.push(o));
  const targets = [];
  orig.forEach((o, i) => {
    const assoc = parser.associations.get(o);
    if (assoc?.meshes === undefined) return;
    const prim = parser.json.meshes[assoc.meshes].primitives[assoc.primitives ?? 0];
    const mappings = prim?.extensions?.KHR_materials_variants?.mappings;
    if (mappings && copy[i]) targets.push({ mesh: copy[i], original: copy[i].material, mappings });
  });
  return {
    names,
    async select(name) {
      const i = names.indexOf(name);
      for (const t of targets) {
        const m = t.mappings.find((x) => x.variants.includes(i));
        t.mesh.material = m ? await parser.getDependency('material', m.material) : t.original;
      }
    },
  };
}

/** Fresh copy of a loaded shoe, normalised and wrapped in a group you can move freely. */
export async function loadShoe(piece, phone = false) {
  const url = modelUrl(piece.model, phone);
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  const gltf = await cache.get(url);
  const scene = gltf.scene.clone(true);
  scene.traverse((o) => {
    if (o.isMesh) {
      o.frustumCulled = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m) m.envMapIntensity = 1;
    }
  });

  // Orientation fix for this model (degrees, from products.json → pieces[].rot), then normalise.
  const fix = new Group();
  fix.add(scene);
  const [rx, ry, rz] = (piece.rot ?? [0, 0, 0]).map(MathUtils.degToRad);
  scene.rotation.set(rx, ry, rz, 'YXZ');
  fix.updateMatrixWorld(true);
  const box = new Box3().setFromObject(fix);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const s = 1 / Math.max(size.x, size.y, size.z);
  scene.position.sub(centre);
  fix.scale.setScalar(s);
  fix.updateMatrixWorld(true);

  const root = new Group();
  root.add(fix);
  root.userData = { piece, height: size.y * s, depth: size.z * s, variants: null };
  if (gltf.parser.json.extensions?.KHR_materials_variants) {
    root.userData.variants = variantsOf(gltf, scene);
  }
  return root;
}
