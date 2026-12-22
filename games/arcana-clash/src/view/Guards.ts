import * as THREE from 'three';
import { ELEMENT_COLOR, type CardId } from '../data/cards';
import { createDebrisChunkGeometry } from '../vfx/VfxGeometry';
import { makeCanvas } from './CardFace';
import { bakeStatic } from './merge';
import { brass, darkBrass, emissive, energyMaterial, ink, type EnergyMaterial } from './Materials';

export interface GuardView {
  root: THREE.Group;
  /** attack: 1 at the strike, decaying to 0. hurt: 1 at impact. */
  update(t: number, attack: number, hurt: number): void;
}
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const finish = (root: THREE.Group): THREE.Group => { root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return root; };

function phoenix(): GuardView {
  const root = new THREE.Group(); const body = new THREE.Group(); body.position.y = 1.75; root.add(body);
  const c = ELEMENT_COLOR.fire;
  const plume = new THREE.MeshStandardMaterial({ color: '#d13a12', emissive: '#e2430d', emissiveIntensity: 0.65, roughness: 0.55, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: '#f0a63a', emissive: '#ff8a1e', emissiveIntensity: 1.1, roughness: 0.4, side: THREE.DoubleSide });
  const torso = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.55], [0.2, -0.38], [0.31, 0], [0.24, 0.32], [0.13, 0.55], [0.12, 0.72]].map(([x, y]) => new THREE.Vector2(x, y)), 24), plume); torso.rotation.x = 0.5;
  const head = new THREE.Group(); head.position.set(0, 0.74, 0.36);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 14), gold); skull.scale.set(0.85, 0.95, 1.15);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 6), brass); beak.rotation.x = Math.PI / 2 + 0.25; beak.position.set(0, -0.03, 0.28);
  head.add(skull, beak);
  for (const s of [-1, 1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), emissive('#fff2b0', 4)); eye.position.set(s * 0.12, 0.05, 0.12); head.add(eye); }
  const featherShape = (l: number, w: number): THREE.ShapeGeometry => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(w, l * 0.25, w * 0.9, l * 0.8, 0, l); s.bezierCurveTo(-w * 0.5, l * 0.7, -w * 0.6, l * 0.3, 0, 0); return new THREE.ShapeGeometry(s, 8); };
  for (let i = 0; i < 5; i += 1) { const f = new THREE.Mesh(featherShape(0.42 - i * 0.03, 0.06), gold); f.position.set(0, 0.12, -0.05); f.rotation.set(-0.5 - i * 0.28, 0, (i - 2) * 0.12); head.add(f); }
  const wings: THREE.Group[] = [];
  const long = featherShape(1.3, 0.15); const mid = featherShape(0.8, 0.13); const short = featherShape(0.42, 0.11);
  for (const s of [-1, 1]) {
    const wing = new THREE.Group(); wing.position.set(s * 0.2, 0.24, 0);
    const bone = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(s * 0.5, 0.35, 0), V(s * 1.05, 0.4, -0.05)]), 14, 0.06, 7), plume); wing.add(bone);
    for (let i = 0; i < 11; i += 1) {
      const k = i / 10; const x = s * (0.12 + k * 0.95); const y = 0.08 + Math.sin(k * 1.9) * 0.36;
      const f = new THREE.Mesh(long, plume); f.position.set(x, y, -0.03); f.scale.set(1, 0.62 + k * 0.42, 1); f.rotation.z = s * (-2.9 + k * 1.75); wing.add(f);
      const g = new THREE.Mesh(mid, gold); g.position.set(x, y, 0.0); g.scale.setScalar(0.8); g.rotation.z = s * (-2.85 + k * 1.6); wing.add(g);
      const h = new THREE.Mesh(short, plume); h.position.set(x, y, 0.03); h.rotation.z = s * (-2.75 + k * 1.4); wing.add(h);
    }
    wings.push(wing); body.add(wing);
  }
  const tails: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i += 1) { const f = new THREE.Mesh(featherShape(1.7 - Math.abs(i - 2) * 0.25, 0.13), i % 2 ? gold : plume); f.position.set((i - 2) * 0.05, -0.42, -0.2); f.rotation.set(-0.5, 0, Math.PI + (i - 2) * 0.24); body.add(f); tails.push(f); }
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 4), energyMaterial(c, { wobble: 0.5, scale: 3, additive: true })); heart.scale.set(1, 1.5, 1); body.add(torso, head, heart);
  finish(root); heart.castShadow = false; heart.userData.live = true; head.userData.live = true; for (const w of wings) { w.userData.live = true; bakeStatic(w); } for (const f of tails) f.userData.live = true; bakeStatic(head); bakeStatic(body);
  return { root, update(t, attack, hurt) {
    const flap = Math.sin(t * 5.2) * 0.42 + attack * 0.8;
    wings[0].rotation.set(0, 0.3 - attack * 0.6, -flap); wings[1].rotation.set(0, -0.3 + attack * 0.6, flap);
    body.position.set(0, 1.75 + Math.sin(t * 5.2 + 1.4) * 0.1, attack * 0.55 - hurt * 0.35); body.rotation.x = attack * 0.4 - hurt * 0.5;
    tails.forEach((f, i) => { f.rotation.x = -0.5 + Math.sin(t * 2.6 + i) * 0.14; }); head.rotation.y = Math.sin(t * 1.1) * 0.18;
    (heart.material as EnergyMaterial).uniforms.uTime.value = t * 1.4;
    plume.emissiveIntensity = 0.65 + hurt * 2.5;
  } };
}

function naga(): GuardView {
  const root = new THREE.Group();
  const scaleMat = new THREE.MeshPhysicalMaterial({ color: '#0f7c93', roughness: 0.28, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.2, iridescence: 0.8, iridescenceIOR: 1.5 });
  const belly = new THREE.MeshStandardMaterial({ color: '#d7e9cf', roughness: 0.4 });
  const fin = new THREE.MeshStandardMaterial({ color: '#35d0e0', emissive: '#1a9fc0', emissiveIntensity: 0.7, side: THREE.DoubleSide, roughness: 0.3 });
  // One continuous tube, re-posed each frame: back scales and pale belly come from a painted map.
  const N = 44; const M = 18;
  const [canvas, ctx] = makeCanvas(256, 1024); ctx.fillStyle = '#0f7c93'; ctx.fillRect(0, 0, 256, 1024);
  for (let y = 0; y < 66; y += 1) for (let x = -1; x < 13; x += 1) { const cx = x * 21.4 + (y % 2) * 10.7; const cy = y * 16; const g = ctx.createRadialGradient(cx, cy - 5, 2, cx, cy, 15); g.addColorStop(0, '#5ee0dc'); g.addColorStop(0.6, '#13859b'); g.addColorStop(1, '#063f55'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, 11, 14, 0, 0, 7); ctx.fill(); }
  for (let y = 0; y < 40; y += 1) { ctx.fillStyle = y % 2 ? '#e8dfb4' : '#cdbb82'; ctx.fillRect(32, y * 26, 64, 24); }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4; const skinMat = scaleMat.clone(); skinMat.color.set('#ffffff'); skinMat.map = map;
  const bodyGeo = new THREE.CylinderGeometry(1, 1, 1, M, N, true); const bodyMesh = new THREE.Mesh(bodyGeo, skinMat); bodyMesh.frustumCulled = false; root.add(bodyMesh);
  const bodyPos = bodyGeo.attributes.position; const bodyNor = bodyGeo.attributes.normal;
  const finShape = new THREE.Shape(); finShape.moveTo(0, -0.08); finShape.quadraticCurveTo(-0.36, 0.06, -0.46, 0.36); finShape.quadraticCurveTo(-0.16, 0.22, 0, 0.16);
  const finGeo = new THREE.ShapeGeometry(finShape, 6); finGeo.rotateY(-Math.PI / 2);
  const F = 22; const fins = new THREE.InstancedMesh(finGeo, fin, F); fins.frustumCulled = false; root.add(fins); const dummy = new THREE.Object3D();
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 16), scaleMat); skull.scale.set(0.9, 0.72, 1.15);
  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.26, 6, 14), scaleMat); snout.rotation.x = Math.PI / 2; snout.position.set(0, -0.02, 0.4); snout.scale.set(1.05, 1, 0.7);
  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.28, 6, 12), belly); jaw.rotation.x = Math.PI / 2; jaw.position.set(0, -0.2, 0.34); jaw.scale.set(1, 1, 0.5);
  head.add(skull, snout, jaw);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), emissive('#ffe9a0', 3.5)); eye.position.set(s * 0.24, 0.12, 0.28); eye.scale.y = 0.6;
    const horn = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.16, 0.18, -0.08), V(s * 0.3, 0.46, -0.3), V(s * 0.24, 0.8, -0.42)]), 12, 0.045, 7), brass);
    const whisk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.16, -0.04, 0.6), V(s * 0.5, 0.06, 0.62), V(s * 0.72, -0.24, 0.4)]), 12, 0.014, 5), brass);
    const ear = new THREE.Mesh(finGeo, fin); ear.position.set(s * 0.3, 0, -0.1); ear.rotation.y = s * 0.9; ear.scale.setScalar(1.1); head.add(eye, horn, whisk, ear);
  }
  // Naga crest: the flame-shaped crown of Thai temple serpents.
  for (let i = 0; i < 4; i += 1) { const h = 0.85 - i * 0.16; const s = new THREE.Shape(); s.moveTo(-0.09, 0); s.quadraticCurveTo(-0.17, h * 0.5, 0.05, h); s.quadraticCurveTo(0.03, h * 0.5, 0.1, 0); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }), i % 2 ? darkBrass : brass); m.position.set(-0.015, 0.2 - i * 0.02, 0.14 - i * 0.13); m.rotation.y = Math.PI / 2; head.add(m); }
  jaw.userData.live = true; root.add(head); finish(root); bakeStatic(head);
  const p = V(0, 0, 0); const q = V(0, 0, 0);
  const curve = (k: number, t: number, attack: number, out: THREE.Vector3): THREE.Vector3 => {
    if (k < 0.45) { const a = k / 0.45 * Math.PI * 2.1 + 0.4; const r = 0.95 - k * 0.7; return out.set(Math.cos(a) * r, 0.2 + k * 0.75, Math.sin(a) * r); }
    const u = (k - 0.45) / 0.55; const a = Math.PI * 2.1 + 0.4; const w = Math.min(1, u * 2.5);
    return out.set(THREE.MathUtils.lerp(Math.cos(a) * 0.63, Math.sin(u * 5 + t * 1.6) * 0.2, w), 0.54 + u * 1.95 - attack * u * 0.55, THREE.MathUtils.lerp(Math.sin(a) * 0.63, -0.25 + u * u * 0.6 + attack * u * 1.1, w));
  };
  const side = V(0, 0, 0); const back = V(0, 0, 0); const ref = V(0, 0, 1);
  return { root, update(t, attack, hurt) {
    const lean = attack - hurt * 0.4;
    for (let i = 0; i <= N; i += 1) {
      const k = i / N; curve(k * 0.985, t, lean, p); curve(k * 0.985 + 0.015, t, lean, q); q.sub(p).normalize();
      side.crossVectors(q, ref).normalize(); back.crossVectors(side, q).normalize();
      const r = 0.36 * Math.sin(Math.min(1, k * 2.6 + 0.04) * Math.PI / 2) * (1 - Math.max(0, k - 0.7) * 0.75) * (1 + Math.max(0, 0.12 - Math.abs(k - 0.86)) * 3.2);
      const row = N - i; // cylinder rows run top to bottom
      for (let j = 0; j <= M; j += 1) { const a = j / M * Math.PI * 2 - Math.PI / 2; const c = Math.cos(a); const s = Math.sin(a); const v = row * (M + 1) + j; const nx = side.x * c - back.x * s; const ny = side.y * c - back.y * s; const nz = side.z * c - back.z * s; bodyPos.setXYZ(v, p.x + nx * r, p.y + ny * r, p.z + nz * r); bodyNor.setXYZ(v, nx, ny, nz); }
      if (i >= 14 && i - 14 < F) { dummy.position.copy(p).addScaledVector(back, -r * 0.9); dummy.up.copy(q); dummy.lookAt(side.copy(dummy.position).add(back)); dummy.scale.setScalar(0.8 + k * 0.7); dummy.updateMatrix(); fins.setMatrixAt(i - 14, dummy.matrix); }
    }
    bodyPos.needsUpdate = true; bodyNor.needsUpdate = true; fins.instanceMatrix.needsUpdate = true;
    curve(1, t, lean, head.position); head.position.y += 0.1; head.scale.setScalar(1.25); head.rotation.set(0.15 - attack * 0.4 + Math.sin(t * 1.3) * 0.06, Math.sin(t * 0.8) * 0.2, 0); jaw.rotation.x = Math.PI / 2 + attack * 0.6;
    fin.emissiveIntensity = 0.7 + hurt * 3 + attack * 1.5;
  } };
}

function golem(): GuardView {
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  const rock = createDebrisChunkGeometry();
  const stone = new THREE.MeshStandardMaterial({ color: '#a39c84', roughness: 0.95, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: '#6f6f60', roughness: 0.95, flatShading: true });
  const moss = new THREE.MeshStandardMaterial({ color: '#5f8f2e', roughness: 1, flatShading: true });
  const rune = emissive('#9cf04a', 2.6);
  const chunk = (parent: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, r = 0): THREE.Mesh => { const m = new THREE.Mesh(rock, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(r, r * 1.7, r * 0.6); parent.add(m); return m; };
  for (const s of [-1, 1]) { chunk(root, dark, s * 0.4, 0.24, 0.06, 0.7, 0.9, 0.9, s * 0.2); chunk(root, stone, s * 0.36, 0.62, 0, 0.55, 0.9, 0.6, s * 0.5); }
  chunk(body, dark, 0, 0.98, 0, 1, 0.9, 0.8, 0.3); chunk(body, stone, 0, 1.52, -0.02, 1.65, 1.5, 1.15, 0.12);
  chunk(body, moss, -0.3, 2.02, -0.12, 1, 0.5, 0.95, 0.4); chunk(body, moss, 0.42, 1.92, -0.05, 0.8, 0.45, 0.8, 1.1);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), rune); core.position.set(0, 1.5, 0.52); body.add(core);
  for (let i = 0; i < 5; i += 1) { const crack = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, 0.03), rune); const a = i / 5 * Math.PI * 2 + 0.3; crack.position.set(Math.cos(a) * 0.32, 1.5 + Math.sin(a) * 0.28, 0.5); crack.rotation.z = a + Math.PI / 2; body.add(crack); }
  const head = new THREE.Group(); head.position.set(0, 2.12, 0.28); chunk(head, stone, 0, 0, 0, 0.72, 0.8, 0.7, 0.2); chunk(head, dark, 0, 0.1, 0.24, 0.62, 0.22, 0.3, 0);
  for (const s of [-1, 1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), rune); eye.position.set(s * 0.12, -0.02, 0.32); head.add(eye); }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.5, 6), darkBrass); trunk.position.set(0.1, 0.4, 0); trunk.rotation.z = -0.2; head.add(trunk);
  for (let i = 0; i < 5; i += 1) { const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), moss); l.position.set(0.16 + Math.cos(i * 1.3) * 0.17, 0.66 + (i % 2) * 0.12, Math.sin(i * 1.3) * 0.17); head.add(l); }
  body.add(head);
  const arms = [-1, 1].map((s) => { const arm = new THREE.Group(); arm.position.set(s * 0.84, 1.84, 0); chunk(arm, dark, 0, 0, 0, 0.75, 0.8, 0.75, s); chunk(arm, stone, s * 0.1, -0.52, 0.05, 0.55, 1, 0.6, s * 0.4); chunk(arm, dark, s * 0.12, -1.08, 0.14, 0.95, 1.1, 0.95, s * 0.8); const band = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.05, 6, 14), brass); band.rotation.x = Math.PI / 2; band.position.set(s * 0.11, -0.78, 0.09); arm.add(band); body.add(arm); return arm; });
  finish(root); core.userData.live = true; head.userData.live = true; body.userData.live = true; for (const a of arms) { a.userData.live = true; bakeStatic(a); } bakeStatic(head); bakeStatic(body); bakeStatic(root);
  return { root, update(t, attack, hurt) {
    const b = Math.sin(t * 1.3); body.position.y = b * 0.03; body.rotation.set(attack * 0.3 - hurt * 0.25, Math.sin(t * 0.7) * 0.05, hurt * 0.08);
    arms[0].rotation.set(-0.15 + b * 0.05 - attack * 0.5, 0, -0.14); arms[1].rotation.set(-0.15 - b * 0.05 - attack * 2.1, 0, 0.14); head.rotation.y = Math.sin(t * 0.6) * 0.25;
    rune.emissiveIntensity = 2.2 + Math.sin(t * 2) * 0.5 + hurt * 4 + attack * 2; core.rotation.y = t;
  } };
}

export function createGuard(card: CardId): GuardView {
  const view = card === 'phoenix' ? phoenix() : card === 'naga' ? naga() : golem();
  view.update(0.4, 0, 0);
  return view;
}

/** Card illustrations for guards are portraits of the real models. */
export function renderPortraits(renderer: THREE.WebGLRenderer, env: THREE.Texture): Partial<Record<CardId, HTMLCanvasElement>> {
  const out: Partial<Record<CardId, HTMLCanvasElement>> = {};
  const size = 470; const target = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  for (const id of ['phoenix', 'naga', 'golem'] as CardId[]) {
    const scene = new THREE.Scene(); scene.environment = env; scene.environmentIntensity = 0.7;
    const guard = createGuard(id); guard.root.rotation.y = -0.45; guard.update(id === 'phoenix' ? 0.28 : 0.6, id === 'naga' ? 0.25 : 0.1, 0); scene.add(guard.root);
    const key = new THREE.DirectionalLight('#fff0d0', 4); key.position.set(-3, 5, 5); const rim = new THREE.DirectionalLight('#7fe0ff', 3); rim.position.set(4, 3, -4); scene.add(key, rim);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30); const y = id === 'phoenix' ? 1.85 : 1.35; cam.position.set(0, y + 0.3, id === 'phoenix' ? 6.4 : 6); cam.lookAt(0, y, 0);
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    const data = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(target, 0, 0, size, size, data);
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size; const ctx = canvas.getContext('2d')!; const img = ctx.createImageData(size, size);
    for (let row = 0; row < size; row += 1) img.data.set(data.subarray((size - 1 - row) * size * 4, (size - row) * size * 4), row * size * 4);
    // Render targets hold linear values; lift them for the sRGB card canvas.
    for (let i = 0; i < img.data.length; i += 4) for (let j = 0; j < 3; j += 1) img.data[i + j] = 255 * Math.pow(Math.min(1, img.data[i + j] / 255 * 1.15), 0.62);
    ctx.putImageData(img, 0, 0); out[id] = canvas;
    disposeTree(guard.root);
  }
  renderer.setRenderTarget(null); target.dispose();
  return out;
}

const SHARED = new Set<THREE.Material>([brass, darkBrass, ink]);
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (!SHARED.has(mat)) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); } });
}
