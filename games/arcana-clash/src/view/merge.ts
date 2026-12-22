import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Bake every descendant mesh of `root` that never moves on its own into one mesh per material.
 * Objects flagged `userData.live` (and their subtrees) keep their own transform.
 */
export function bakeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>();
  const gone: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D): void => {
    if (o !== root && o.userData.live) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m !== root && o.children.length === 0) {
      let g = m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
      const key = `${m.material.uuid}${m.castShadow}${m.receiveShadow}`;
      const b = buckets.get(key) ?? { mat: m.material, cast: m.castShadow, receive: m.receiveShadow, geos: [] };
      b.geos.push(g); buckets.set(key, b); gone.push(m);
    }
    for (const c of [...o.children]) visit(c);
  };
  visit(root);
  const old = new Set(gone.map((m) => m.geometry));
  for (const m of gone) m.removeFromParent();
  for (const g of old) g.dispose();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos);
    for (const g of b.geos) g.dispose();
    if (!merged) throw new Error('Static merge failed');
    const mesh = new THREE.Mesh(merged, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.receive; root.add(mesh);
  }
}
