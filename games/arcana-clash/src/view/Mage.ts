import * as THREE from 'three';
import { ELEMENT_COLOR, type Element } from '../data/cards';
import { drawCardBack, glyph, makeCanvas } from './CardFace';
import { bakeStatic } from './merge';
import { brass, clothMaterial, darkBrass, emissive, energyMaterial, ink, ivory, type EnergyMaterial } from './Materials';

export type MageStyle = 'player' | 'agni' | 'panalee' | 'ratri';
interface Look { robe: string; under: string; lining: string; element: Element; eyes: string }
const LOOK: Record<MageStyle, Look> = {
  player: { robe: '#0f5560', under: '#d8c594', lining: '#c4502c', element: 'arcane', eyes: '#ffe2a0' },
  agni: { robe: '#9a2415', under: '#2b1512', lining: '#e89a34', element: 'fire', eyes: '#ffb050' },
  panalee: { robe: '#3a6230', under: '#d9c79a', lining: '#1c7f8a', element: 'nature', eyes: '#d6ff7a' },
  ratri: { robe: '#1a2130', under: '#d8d2c4', lining: '#b3872f', element: 'arcane', eyes: '#fff0c0' },
};

export type Pose = 'idle' | 'cast' | 'ward' | 'summon' | 'hurt' | 'down' | 'win';
const POSE_TIME: Record<Pose, number> = { idle: 0, cast: 0.55, ward: 0.7, summon: 0.9, hurt: 0.45, down: 1e9, win: 1e9 };

const v = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);
const shadow = <T extends THREE.Object3D>(o: T): T => { o.traverse((c) => { c.castShadow = true; c.receiveShadow = true; }); return o; };
let backTexture: THREE.CanvasTexture | null = null;
const cardBackTexture = (): THREE.CanvasTexture => {
  if (!backTexture) { backTexture = new THREE.CanvasTexture(drawCardBack()); backTexture.colorSpace = THREE.SRGBColorSpace; backTexture.anisotropy = 4; }
  return backTexture;
};

function pleats(geo: THREE.BufferGeometry, count: number, depth: number, topY: number, bottomY: number): THREE.BufferGeometry {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const k = THREE.MathUtils.clamp((topY - y) / (topY - bottomY), 0, 1);
    const a = Math.atan2(z, x);
    const f = 1 + (Math.sin(a * count) * 0.6 + Math.sin(a * count * 2.3 + 1) * 0.4) * depth * k;
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

function emblemPanel(look: Look, w: number, h: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, Math.round(256 * h / w));
  ctx.fillStyle = look.under; ctx.fillRect(0, 0, 256, canvas.height);
  ctx.strokeStyle = look.lining; ctx.lineWidth = 16; ctx.strokeRect(14, -20, 228, canvas.height + 2);
  ctx.lineWidth = 4; ctx.strokeRect(36, -20, 184, canvas.height - 24);
  glyph(ctx, look.element, 128, canvas.height * 0.34, 128, look.lining);
  for (let i = 0; i < 5; i += 1) { ctx.fillStyle = look.lining; ctx.beginPath(); ctx.arc(128, canvas.height * 0.56 + i * 26, 7 - i, 0, 7); ctx.fill(); }
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Procedural robed card mage, about 3 units tall, facing +Z in local space. */
export class Mage {
  readonly group = new THREE.Group();
  readonly hand = new THREE.Object3D();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arms: { shoulder: THREE.Group; fore: THREE.Group }[] = [];
  private readonly cape: THREE.Mesh;
  private readonly orbit = new THREE.Group();
  private readonly handGlow: THREE.Mesh<THREE.BufferGeometry, EnergyMaterial>;
  private readonly crown = new THREE.Group();
  private readonly flash: { mat: THREE.MeshPhysicalMaterial; base: THREE.Color }[] = [];
  private pose: Pose = 'idle';
  private poseAge = 0;
  private flashAmount = 0;
  private charge = 0;
  private readonly armPose = [-0.35, -0.75, -0.7, -1.05, 0.28, 0.3, 0, 0, 0]; // smoothed pose channels

  constructor(style: MageStyle) {
    const look = LOOK[style];
    const c = ELEMENT_COLOR[look.element];
    const robe = clothMaterial(look.robe, { sway: 0.012, anchorY: 1.5 });
    const under = clothMaterial(look.under, { sway: 0.012, anchorY: 1.5 });
    const lining = clothMaterial(look.lining, { sway: 0.02, anchorY: 2.1 });
    for (const mat of [robe, under, lining]) this.flash.push({ mat, base: mat.emissive.clone() });

    // Layered robe: pale under-skirt, pleated over-robe split at the front, bodice.
    const underskirt = new THREE.Mesh(pleats(new THREE.LatheGeometry([v(0.7, 0.02), v(0.6, 0.35), v(0.44, 0.95), v(0.34, 1.42)], 64), 11, 0.09, 1.4, 0), under);
    const over = new THREE.Mesh(pleats(new THREE.LatheGeometry([v(0.86, 0.06), v(0.8, 0.2), v(0.64, 0.6), v(0.48, 1.05), v(0.38, 1.44)], 72, 0.42, Math.PI * 2 - 0.84), 9, 0.1, 1.44, 0), robe);
    const bodice = new THREE.Mesh(new THREE.LatheGeometry([v(0.37, 1.4), v(0.35, 1.55), v(0.41, 1.85), v(0.43, 2.05), v(0.3, 2.22), v(0.16, 2.3)], 40), robe);
    bodice.scale.z = 0.82;
    const hem = new THREE.Mesh(pleats(new THREE.LatheGeometry([v(0.875, 0.04), v(0.88, 0.1), v(0.845, 0.17)], 72, 0.42, Math.PI * 2 - 0.84), 9, 0.1, 1.44, 0), brass);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.055, 10, 40), darkBrass);
    belt.rotation.x = Math.PI / 2; belt.position.y = 1.45; belt.scale.y = 0.86;
    const buckle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 6), brass);
    buckle.rotation.x = Math.PI / 2; buckle.position.set(0, 1.45, 0.36);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), emissive(c.mid, 2.2)); gem.position.set(0, 1.45, 0.41);
    const tabardGeo = new THREE.PlaneGeometry(0.36, 1.02, 4, 10);
    const tp = tabardGeo.attributes.position;
    for (let i = 0; i < tp.count; i += 1) { const y = tp.getY(i) + 0.9; tp.setXYZ(i, tp.getX(i) * (1 + (1.4 - y) * 0.22), y, 0.4 + (1.4 - y) * 0.26 - tp.getX(i) ** 2 * 0.7); }
    tabardGeo.computeVertexNormals();
    const tabard = new THREE.Mesh(tabardGeo, clothMaterial('#ffffff', { sway: 0.03, anchorY: 1.35, map: emblemPanel(look, 0.36, 1.02) }));
    this.body.add(underskirt, over, bodice, hem, belt, buckle, gem, tabard);

    // Mantle with pointed scallops and a brass collar.
    const mantleGeo = new THREE.LatheGeometry([v(0.72, 1.72), v(0.66, 1.86), v(0.52, 2.1), v(0.24, 2.3)], 60);
    const mp = mantleGeo.attributes.position;
    for (let i = 0; i < mp.count; i += 1) { const k = THREE.MathUtils.clamp((1.9 - mp.getY(i)) / 0.18, 0, 1); const a = Math.atan2(mp.getZ(i), mp.getX(i)); mp.setY(i, mp.getY(i) - Math.abs(Math.sin(a * 4)) * 0.16 * k); }
    mantleGeo.scale(1, 1, 0.8); mantleGeo.computeVertexNormals();
    const mantle = new THREE.Mesh(mantleGeo, lining);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 10, 36), brass); collar.rotation.x = Math.PI / 2; collar.position.y = 2.28; collar.scale.y = 0.84;
    const brooch = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), emissive(c.mid, 2.4)); brooch.position.set(0, 2.12, 0.42);
    this.body.add(mantle, collar, brooch);

    // Cape: broad and emblazoned, since the player is seen from behind.
    const capeGeo = new THREE.PlaneGeometry(1.5, 2.1, 18, 20);
    const cp = capeGeo.attributes.position;
    for (let i = 0; i < cp.count; i += 1) {
      const x = cp.getX(i); const y = cp.getY(i) + 1.18; const k = (2.2 - y) / 2.1;
      cp.setXYZ(i, x * (0.62 + k * 0.62), y - Math.abs(x) * k * 0.12, -0.36 - k * 0.52 + x * x * 0.32 + Math.sin(x * 11) * 0.05 * k);
    }
    capeGeo.computeVertexNormals();
    this.cape = new THREE.Mesh(capeGeo, clothMaterial('#ffffff', { sway: 0.035, anchorY: 2.1, map: this.capeTexture(look) }));
    this.flash.push({ mat: this.cape.material as THREE.MeshPhysicalMaterial, base: new THREE.Color(0) });
    this.body.add(this.cape);

    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group(); shoulder.position.set(s * 0.44, 2.04, 0);
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), brass); pad.scale.set(1.1, 0.8, 1); pad.rotation.z = -s * 0.5;
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.52, 16), robe); upper.position.y = -0.26;
      const fore = new THREE.Group(); fore.position.y = -0.5;
      const sleeve = new THREE.Mesh(pleats(new THREE.LatheGeometry([v(0.33, -0.62), v(0.25, -0.4), v(0.15, 0.04)], 28), 6, 0.12, 0, -0.6), robe);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.028, 8, 28), brass); cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.61;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), ivory); palm.position.y = -0.74; palm.scale.set(0.85, 1.1, 0.5);
      fore.add(sleeve, cuff, palm);
      for (let f = 0; f < 4; f += 1) { const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.13, 3, 6), ivory); finger.position.set(-0.06 + f * 0.04, -0.88, 0.01); finger.rotation.z = (f - 1.5) * 0.16; fore.add(finger); }
      shoulder.add(pad, upper, fore); this.body.add(shoulder); this.arms.push({ shoulder, fore });
      if (s === 1) { this.hand.position.set(0, -0.95, 0.05); fore.add(this.hand); }
    }
    this.handGlow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 4), energyMaterial(c, { wobble: 0.22, scale: 5, additive: true }));
    this.hand.add(this.handGlow);

    // Head: cowl, porcelain mask, lit eyes, then a signature crown per character.
    this.head.position.y = 2.38;
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.33, 32, 24, Math.PI * 0.5 + 0.75, Math.PI * 2 - 1.5), robe); cowl.scale.set(0.95, 1.12, 1.05); cowl.position.y = 0.16;
    const dark = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 16), ink); dark.position.y = 0.16;
    const mask = new THREE.Mesh(new THREE.SphereGeometry(0.265, 28, 20, 0, Math.PI, 0.35, Math.PI * 0.72), style === 'ratri' ? brass : ivory); mask.position.set(0, 0.14, 0.045); mask.scale.set(0.8, 1.12, 0.92);
    this.head.add(cowl, dark, mask);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), emissive(look.eyes, 3.2)); eye.scale.set(1.35, 0.5, 0.4); eye.position.set(s * 0.09, 0.19, 0.27); eye.rotation.z = s * 0.28;
      const mark = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.17, 4), brass); mark.position.set(s * 0.09, 0.06, 0.265); mark.rotation.x = Math.PI;
      this.head.add(eye, mark);
    }
    this.buildCrown(style, look, c, robe, lining);
    this.head.add(this.crown);
    this.body.add(this.head);

    // Orbiting deck
    const cardGeo = new THREE.PlaneGeometry(0.3, 0.42);
    const cardMat = new THREE.MeshStandardMaterial({ map: cardBackTexture(), side: THREE.DoubleSide, roughness: 0.4, metalness: 0.3, emissive: '#ffffff', emissiveMap: cardBackTexture(), emissiveIntensity: 0.25, transparent: true, alphaTest: 0.5 });
    const n = style === 'ratri' ? 9 : 5;
    for (let i = 0; i < n; i += 1) { const m = new THREE.Mesh(cardGeo, cardMat); m.userData.a = i / n * Math.PI * 2; this.orbit.add(m); }
    this.group.add(this.body, this.orbit);
    shadow(this.body);
    this.handGlow.castShadow = false;
    // One mesh per material inside each moving part.
    this.head.userData.live = true; this.crown.userData.live = false; this.cape.userData.live = true; this.handGlow.userData.live = true;
    for (const arm of this.arms) { arm.shoulder.userData.live = true; arm.fore.userData.live = true; bakeStatic(arm.fore); bakeStatic(arm.shoulder); }
    bakeStatic(this.head); bakeStatic(this.body);
  }

  private capeTexture(look: Look): THREE.CanvasTexture {
    const [canvas, ctx] = makeCanvas(512, 720);
    const g = ctx.createLinearGradient(0, 0, 0, 720); g.addColorStop(0, look.robe); g.addColorStop(1, look.lining);
    ctx.fillStyle = look.robe; ctx.fillRect(0, 0, 512, 720); ctx.globalAlpha = 0.6; ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 720); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#e2b866'; ctx.lineWidth = 14; ctx.strokeRect(20, -30, 472, 730); ctx.lineWidth = 4; ctx.strokeRect(42, -30, 428, 706);
    ctx.save(); ctx.translate(256, 330);
    for (let i = 0; i < 16; i += 1) { ctx.save(); ctx.rotate(i / 16 * Math.PI * 2); ctx.beginPath(); ctx.moveTo(-8, -118); ctx.lineTo(0, i % 2 ? -150 : -180); ctx.lineTo(8, -118); ctx.fillStyle = '#e2b866'; ctx.fill(); ctx.restore(); }
    ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 108, 0, 7); ctx.stroke(); ctx.restore();
    glyph(ctx, look.element, 256, 330, 150, '#f3d590');
    for (let x = 60; x < 460; x += 40) { ctx.beginPath(); ctx.moveTo(x, 672); ctx.lineTo(x + 20, 620); ctx.lineTo(x + 40, 672); ctx.fillStyle = '#e2b866'; ctx.fill(); }
    const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  private buildCrown(style: MageStyle, look: Look, c: { deep: string; mid: string; hot: string }, robe: THREE.Material, lining: THREE.Material): void {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => { const m = new THREE.Mesh(geo, mat); this.crown.add(m); return m; };
    if (style === 'player') {
      // Wide-brimmed crooked hat: unmistakable from behind.
      const brim = new THREE.LatheGeometry([v(0.24, 0.06), v(0.5, 0), v(0.74, -0.05), v(0.77, -0.03), v(0.74, 0), v(0.5, 0.05), v(0.24, 0.12)], 56);
      const bp = brim.attributes.position;
      for (let i = 0; i < bp.count; i += 1) { const x = bp.getX(i); const z = bp.getZ(i); bp.setY(i, bp.getY(i) + Math.sin(Math.atan2(z, x) * 2 + 0.6) * 0.09 * Math.hypot(x, z)); }
      brim.computeVertexNormals(); add(brim, robe);
      const cone = new THREE.LatheGeometry([v(0.32, 0.05), v(0.29, 0.25), v(0.21, 0.52), v(0.14, 0.78), v(0.07, 1), v(0.001, 1.14)], 32);
      const pos = cone.attributes.position;
      for (let i = 0; i < pos.count; i += 1) { const y = pos.getY(i); pos.setX(i, pos.getX(i) + y * y * 0.32); pos.setZ(i, pos.getZ(i) - y * y * 0.22); if (y > 0.7) pos.setY(i, y - (y - 0.7) * 0.5); }
      cone.computeVertexNormals(); add(cone, robe);
      const band = add(new THREE.TorusGeometry(0.315, 0.045, 10, 40), brass); band.rotation.x = Math.PI / 2; band.position.y = 0.12;
      const gem = add(new THREE.OctahedronGeometry(0.09), emissive(c.mid, 2.4)); gem.position.set(0, 0.14, 0.34);
      const feather = new THREE.Shape(); feather.moveTo(0, 0); feather.quadraticCurveTo(0.16, 0.3, 0.02, 0.72); feather.quadraticCurveTo(-0.12, 0.3, 0, 0);
      const f = add(new THREE.ShapeGeometry(feather, 10), lining); f.position.set(0.3, 0.1, -0.05); f.rotation.set(-0.3, 0.9, -0.75);
      this.crown.position.y = 0.33; this.crown.rotation.set(-0.1, 0, 0.06);
    } else if (style === 'agni') {
      for (let i = 0; i < 9; i += 1) {
        const a = (i - 4) * 0.34; const h = 0.62 - Math.abs(i - 4) * 0.075;
        const s = new THREE.Shape(); s.moveTo(-0.08, 0); s.quadraticCurveTo(-0.13, h * 0.5, 0.03, h); s.quadraticCurveTo(0.02, h * 0.55, 0.08, 0);
        const m = add(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }), i % 2 ? brass : darkBrass);
        m.position.set(Math.sin(a) * 0.3, 0.3 + Math.cos(a) * 0.05, Math.cos(a) * 0.16 - 0.04); m.rotation.set(0, a, -a * 0.55);
      }
      const heart = add(new THREE.IcosahedronGeometry(0.12, 3), energyMaterial(c, { wobble: 0.2, scale: 6 })); heart.position.set(0, 0.56, 0.17); heart.scale.y = 1.6; heart.userData.energy = true; heart.userData.live = true;
    } else if (style === 'panalee') {
      for (const s of [-1, 1]) {
        const horn = new THREE.CatmullRomCurve3([[0.16, 0.36, 0], [0.4, 0.62, -0.1], [0.46, 0.98, -0.04], [0.32, 1.28, 0.04]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
        const geo = new THREE.TubeGeometry(horn, 24, 0.042, 8); add(geo, darkBrass);
        for (const [t, l, r] of [[0.35, 0.34, 0.9], [0.58, 0.32, -0.5], [0.78, 0.26, 0.8]]) {
          const p = horn.getPoint(t); const tine = add(new THREE.ConeGeometry(0.035, l, 6), darkBrass); tine.position.copy(p).add(new THREE.Vector3(s * r * 0.12, l * 0.4, 0)); tine.rotation.z = -s * r * 0.75;
        }
        for (let i = 0; i < 6; i += 1) { const leaf = add(new THREE.SphereGeometry(0.1, 8, 6), clothMaterial(i % 2 ? '#7fae3c' : '#4d8a34')); leaf.scale.set(0.5, 1.1, 0.2); leaf.position.copy(horn.getPoint(0.12 + i * 0.13)).add(new THREE.Vector3(0, 0.05, 0.05)); leaf.rotation.z = s * (0.5 + i * 0.7); }
      }
    } else {
      const mitre = new THREE.LatheGeometry([v(0.3, 0.26), v(0.33, 0.5), v(0.3, 0.8), v(0.16, 1.05), v(0.001, 1.16)], 28); mitre.scale(1, 1, 0.7); add(mitre, robe);
      for (const r of [0.62, 0.78]) { const halo = add(new THREE.TorusGeometry(r, r === 0.62 ? 0.028 : 0.045, 8, 72), brass); halo.position.set(0, 0.42, -0.24); }
      for (let i = 0; i < 16; i += 1) { const a = i / 16 * Math.PI * 2; const ray = add(new THREE.ConeGeometry(0.04, i % 2 ? 0.2 : 0.38, 4), i % 2 ? darkBrass : brass); const r = i % 2 ? 0.88 : 0.97; ray.position.set(Math.cos(a) * r, 0.42 + Math.sin(a) * r, -0.24); ray.rotation.z = a - Math.PI / 2; }
      const star = add(new THREE.OctahedronGeometry(0.11), emissive(look.eyes, 3)); star.position.set(0, 0.62, 0.24); star.scale.y = 1.7;
    }
  }

  setPose(pose: Pose): void {
    if (this.pose === 'down' && pose !== 'idle') return;
    this.pose = pose;
    this.poseAge = 0;
    if (pose === 'hurt') this.flashAmount = 1;
  }

  setCharge(element: Element | null): void {
    this.charge = element ? 1 : 0;
    if (element) {
      const c = ELEMENT_COLOR[element]; const u = this.handGlow.material.uniforms;
      u.uDeep.value.set(c.deep); u.uMid.value.set(c.mid); u.uHot.value.set(c.hot);
    }
  }

  handPosition(out: THREE.Vector3): THREE.Vector3 { return this.hand.getWorldPosition(out); }

  update(dt: number, t: number): void {
    this.poseAge += dt;
    if (this.poseAge > POSE_TIME[this.pose] && this.pose !== 'idle') { this.pose = 'idle'; this.poseAge = 0; }
    const k = this.poseAge;
    // [pitchL, pitchR, bendL, bendR, spreadL, spreadR, lean, twist, drop]
    let target = [-0.35, -0.75, -0.7, -1.05, 0.28, 0.3, 0, 0, 0];
    if (this.pose === 'cast') target = k < 0.12 ? [-0.2, 0.5, -0.9, -1.8, 0.4, 0.6, -0.12, -0.35, 0] : [0.4, -1.65, -0.6, -0.08, 0.5, 0.05, 0.2, 0.3, 0];
    else if (this.pose === 'ward') target = [-1.5, -1.5, -0.7, -0.7, 0.3, 0.3, -0.06, 0, -0.04];
    else if (this.pose === 'summon') target = [-2.4, -2.5, -0.25, -0.25, 0.55, 0.55, -0.14, 0, 0.12];
    else if (this.pose === 'hurt') target = [0.5, 0.3, -0.8, -1, 0.7, 0.8, -0.34, 0.2, -0.05];
    else if (this.pose === 'down') target = [0.1, -0.1, -0.5, -0.9, 0.15, 0.15, 0.62, 0.1, -0.75];
    else if (this.pose === 'win') target = [-0.3, -2.8, -0.9, -0.15, 0.4, 0.2, -0.08, 0, 0.1];
    const rate = 1 - Math.exp(-dt * (this.pose === 'idle' ? 6 : this.pose === 'down' ? 3 : 18));
    const cur = this.armPose;
    for (let i = 0; i < 9; i += 1) cur[i] += (target[i] - cur[i]) * rate;
    const breathe = Math.sin(t * 1.6);
    this.arms.forEach((arm, i) => {
      const s = i === 0 ? -1 : 1;
      arm.shoulder.rotation.set(cur[i] + breathe * 0.03, 0, s * cur[4 + i]);
      arm.fore.rotation.x = cur[2 + i] + Math.sin(t * 1.3 + i) * 0.05;
    });
    this.body.rotation.set(cur[6], cur[7], 0);
    this.body.position.y = cur[8] + 0.06 + breathe * 0.025;
    this.head.rotation.set(-cur[6] * 0.6 + Math.sin(t * 0.9) * 0.03, -cur[7] * 0.7 + Math.sin(t * 0.5) * 0.08, Math.sin(t * 0.7) * 0.02);
    this.orbit.children.forEach((card, i) => {
      const a = (card.userData.a as number) + t * 0.55; const r = 1.12;
      card.position.set(Math.cos(a) * r, 1.5 + Math.sin(t * 1.4 + i * 1.7) * 0.12 + cur[8], Math.sin(a) * r); card.rotation.set(0.12, -a + Math.PI / 2, 0.16);
    });
    this.flashAmount = Math.max(0, this.flashAmount - dt * 4.5);
    for (const f of this.flash) { f.mat.emissive.copy(f.base).lerp(HURT, this.flashAmount * 0.55); }
    const glow = this.handGlow; const want = this.charge > 0 ? 1.5 : 0.55;
    glow.scale.setScalar(THREE.MathUtils.lerp(glow.scale.x, want, 1 - Math.exp(-dt * 12)));
    glow.material.uniforms.uTime.value = t;
    this.crown.traverse((o) => { if (o.userData.energy) ((o as THREE.Mesh).material as EnergyMaterial).uniforms.uTime.value = t; });
  }
}
const HURT = new THREE.Color('#ff7a50');
