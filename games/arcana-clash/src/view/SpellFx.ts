import * as THREE from 'three';
import { ELEMENT_COLOR, type CardId, type Element } from '../data/cards';
import type { Side, Spell } from '../sim/Duel';
import { createDebrisChunkGeometry, createLightningStrip, createPolarRingGeometry, createRibbonTrail, createShardGeometry, type DynamicRibbonTrail } from '../vfx/VfxGeometry';
import { createEnergyRibbonMaterial, createGroundVortexMaterial, createSdfSigilMaterial } from '../vfx/VfxShaders';
import { createVfxTextureAtlas } from '../vfx/ProceduralVfxTextures';
import { clamp01, easeOutBack, easeOutCubic, smoothstep } from '../vfx/VfxTimeline';
import { NOISE_GLSL, energyMaterial, type EnergyMaterial } from './Materials';
import type { Particles } from './Particles';

interface BoltView { uid: number; side: Side; element: Element; card: CardId; group: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; pos: THREE.Vector3; prev: THREE.Vector3; trail: DynamicRibbonTrail | null; ground: boolean; scale: number; tick(k: number, t: number): void; dying: number; progress: number; emitAcc: number }
interface Effect { group: THREE.Object3D; age: number; dur: number; tick(k: number, age: number): void }

const UP = new THREE.Vector3(0, 1, 0);

/** Each spell family has its own silhouette and motion; nothing is a recoloured orb. */
export class SpellFx {
  readonly group = new THREE.Group();
  private readonly bolts = new Map<number, BoltView>();
  private readonly fading: BoltView[] = [];
  private readonly effects: Effect[] = [];
  private readonly atlas: ReturnType<typeof createVfxTextureAtlas>;
  private readonly lights: { light: THREE.PointLight; life: number; peak: number }[] = [];
  private readonly wards: [THREE.Mesh, THREE.Mesh];
  private readonly wardLevel = [0, 0];
  private readonly shard = createShardGeometry();
  private readonly chunk = createDebrisChunkGeometry();
  private readonly tmp = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly camera: THREE.Camera, private readonly particles: Particles, private readonly rng: () => number, mobile: boolean) {
    this.atlas = createVfxTextureAtlas(mobile);
    for (let i = 0; i < 2; i += 1) { const light = new THREE.PointLight('#ffffff', 0, 12, 1.7); this.group.add(light); this.lights.push({ light, life: 0, peak: 0 }); }
    this.wards = [this.makeWard(0), this.makeWard(1)];
    this.group.add(...this.wards);
  }

  // --- projectiles ---------------------------------------------------------

  launch(sp: Spell, from: THREE.Vector3, to: THREE.Vector3): void {
    const c = ELEMENT_COLOR[sp.element]; const group = new THREE.Group(); let tick: BoltView['tick'] = () => {}; let ground = false;
    const energy = (geo: THREE.BufferGeometry, opts: Parameters<typeof energyMaterial>[1]): THREE.Mesh<THREE.BufferGeometry, EnergyMaterial> => { const m = new THREE.Mesh(geo, energyMaterial(c, opts)); group.add(m); return m; };
    if (sp.minor) {
      const orb = energy(new THREE.IcosahedronGeometry(0.22, 3), { wobble: 0.2, scale: 5 }); orb.scale.z = 1.7; tick = (_, t) => { orb.material.uniforms.uTime.value = t; };
    } else if (sp.card === 'fireball') {
      const core = energy(new THREE.IcosahedronGeometry(0.34, 5), { wobble: 0.5, scale: 2.6, rise: 0 }); const shell = energy(new THREE.ConeGeometry(0.38, 1.4, 24, 14, true), { wobble: 0.45, scale: 2.4, additive: true, rise: -3 }); shell.rotation.x = -Math.PI / 2; shell.position.z = -0.62;
      tick = (_, t) => { core.material.uniforms.uTime.value = t * 2; shell.material.uniforms.uTime.value = t * 1.6; core.rotation.z = t * 6; };
    } else if (sp.card === 'meteor') {
      const rock = new THREE.Mesh(this.chunk, new THREE.MeshStandardMaterial({ color: '#33201a', emissive: '#ff4a10', emissiveIntensity: 0.55, roughness: 0.9, flatShading: true })); rock.scale.setScalar(1.9); rock.castShadow = true; group.add(rock);
      const aura = energy(new THREE.SphereGeometry(0.95, 32, 24), { wobble: 0.6, scale: 1.8, additive: true, rise: 2 }); const tail = energy(new THREE.ConeGeometry(0.9, 4, 28, 18, true), { wobble: 0.8, scale: 1.4, additive: true, rise: -4 }); tail.rotation.x = -Math.PI / 2; tail.position.z = -2;
      tick = (_, t) => { rock.rotation.set(t * 2.2, t * 1.4, 0); aura.material.uniforms.uTime.value = t; tail.material.uniforms.uTime.value = t; };
    } else if (sp.card === 'ice') {
      const mat = new THREE.MeshPhysicalMaterial({ color: '#bdf3ff', emissive: '#2ba9d6', emissiveIntensity: 0.9, roughness: 0.08, clearcoat: 1, flatShading: true });
      const lance = new THREE.Mesh(this.shard, mat); lance.rotation.x = Math.PI / 2; lance.scale.set(1.3, 2.5, 2.1); group.add(lance); const sats: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i += 1) { const m = new THREE.Mesh(this.shard, mat); m.rotation.x = Math.PI / 2; m.scale.set(0.45, 0.8, 0.7); group.add(m); sats.push(m); }
      tick = (_, t) => { lance.rotation.y = t * 7; sats.forEach((m, i) => { const a = t * 9 + i * Math.PI / 3; m.position.set(Math.cos(a) * 0.45, Math.sin(a) * 0.45, -0.7 - i * 0.12); }); };
    } else if (sp.card === 'wave') {
      ground = true; const wave = new THREE.Mesh(waveGeometry(), waveMaterial()); group.add(wave);
      tick = (k, t) => { (wave.material as THREE.ShaderMaterial).uniforms.uTime.value = t; const grow = easeOutBack(clamp01(k * 5)); wave.scale.set(0.7 + 0.3 * grow, grow, 1); };
    } else if (sp.card === 'thorn') {
      ground = true; tick = this.makeThorns(group, from.distanceTo(to));
    } else {
      energy(new THREE.IcosahedronGeometry(0.35, 4), {});
    }
    let trail: DynamicRibbonTrail | null = null;
    if (!ground) { trail = createRibbonTrail(sp.minor ? 10 : 18, createEnergyRibbonMaterial(this.atlas.noise, { colorOuter: c.deep, colorMid: c.mid, colorHot: c.hot })); this.group.add(trail.mesh); }
    const view: BoltView = { uid: sp.uid, side: sp.side, element: sp.element, card: sp.card, group, from: from.clone(), to: to.clone(), pos: new THREE.Vector3(), prev: new THREE.Vector3(), trail, ground, scale: 1, tick, dying: 0, progress: sp.progress, emitAcc: 0 };
    this.place(view, sp.progress); view.prev.copy(view.pos); trail?.reset(view.pos); this.group.add(group); this.bolts.set(sp.uid, view);
  }

  private makeThorns(group: THREE.Group, length: number): BoltView['tick'] {
    const mat = new THREE.MeshStandardMaterial({ color: '#4c8a2a', emissive: '#5fbf1c', emissiveIntensity: 0.35, roughness: 0.7 });
    const n = 64; const spike = new THREE.ConeGeometry(0.13, 1, 6, 5); spike.translate(0, 0.5, 0); const sp = spike.attributes.position; for (let i = 0; i < sp.count; i += 1) { const y = sp.getY(i); sp.setZ(i, sp.getZ(i) + y * y * 0.35); } spike.computeVertexNormals();
    const spikes = new THREE.InstancedMesh(spike, mat, n); spikes.castShadow = true; spikes.frustumCulled = false; group.add(spikes);
    const seeds = Array.from({ length: n }, (_, i) => ({ z: (i + this.rng() * 0.7) / n, x: (this.rng() - 0.5) * 1.3, r: (this.rng() - 0.5) * 1.2, h: 0.5 + this.rng() * 1.1, yaw: this.rng() * 6 }));
    const vines = [0, 1, 2].map((j) => { const pts = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin(i * 1.1 + j * 2.1) * 0.5, 0.16 + Math.abs(Math.sin(i * 0.9 + j)) * 0.5, i / 11 * length)); const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 90, 0.1 - j * 0.015, 7); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; group.add(m); return { g, total: g.index!.count }; });
    return (k) => {
      const d = this.dummy; for (const v of vines) v.g.setDrawRange(0, Math.floor(v.total * clamp01(k) / 42) * 42);
      seeds.forEach((s, i) => { const grow = easeOutBack(clamp01((k - s.z) * 9)) * (1 - smoothstep(0.35, 0.8, k - s.z) * 0.65); d.position.set(s.x, -0.05, s.z * length); d.rotation.set(0.35 + s.r * 0.3, s.yaw * 0.12, s.r * 0.6); d.scale.set(1, Math.max(0.001, grow * s.h), 1); d.updateMatrix(); spikes.setMatrixAt(i, d.matrix); });
      spikes.instanceMatrix.needsUpdate = true;
    };
  }

  private place(v: BoltView, k: number): void {
    v.pos.lerpVectors(v.from, v.to, k);
    if (v.ground) v.pos.y = 0; else v.pos.y += Math.sin(k * Math.PI) * (v.card === 'meteor' ? 5.2 : v.card === 'ice' ? 0.25 : 1);
    if (v.card === 'thorn') { v.group.position.set(v.from.x, 0, v.from.z); v.group.rotation.y = Math.atan2(v.to.x - v.from.x, v.to.z - v.from.z); return; }
    v.group.position.copy(v.pos);
    if (v.ground) v.group.rotation.y = Math.atan2(v.to.x - v.from.x, v.to.z - v.from.z);
    else { this.tmp.lerpVectors(v.from, v.to, Math.min(1.05, k + 0.03)); this.tmp.y += Math.sin(Math.min(1.05, k + 0.03) * Math.PI) * (v.card === 'meteor' ? 5.2 : v.card === 'ice' ? 0.25 : 1); v.group.lookAt(this.tmp); }
  }

  boltPosition(uid: number, out: THREE.Vector3): boolean { const v = this.bolts.get(uid); if (!v) return false; out.copy(v.pos); if (v.ground) out.y = 1; return true; }
  empower(uid: number): void { const v = this.bolts.get(uid); if (v) v.scale = 1.4; }
  end(uid: number): void { const v = this.bolts.get(uid); if (!v) return; this.bolts.delete(uid); if (v.ground) { v.dying = 0.35; this.fading.push(v); } else this.dropBolt(v); }

  private dropBolt(v: BoltView): void {
    this.group.remove(v.group); v.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.geometry !== this.shard && m.geometry !== this.chunk) m.geometry.dispose(); (m.material as THREE.Material).dispose(); });
    if (v.trail) { this.group.remove(v.trail.mesh); (v.trail.mesh.material as THREE.Material).dispose(); v.trail.dispose(); }
  }

  // --- one-shot effects ----------------------------------------------------

  private addEffect(group: THREE.Object3D, dur: number, tick: Effect['tick']): void { this.group.add(group); this.effects.push({ group, dur, age: 0, tick }); tick(0, 0); }
  private flashLight(at: THREE.Vector3, color: string, peak: number): void { const l = this.lights.reduce((a, b) => (a.life < b.life ? a : b)); l.light.position.copy(at); l.light.color.set(color); l.life = 1; l.peak = peak; }

  private ring(at: THREE.Vector3, element: Element, radius: number, dur: number): void {
    const c = ELEMENT_COLOR[element]; const mat = createGroundVortexMaterial(this.atlas.noise, { colorOuter: c.deep, colorMid: c.mid, colorInner: c.hot, colorHot: '#ffffff', swirlTwist: 0.8, spinSpeed: 0.3, radialSpeed: -0.9, additive: true });
    const m = new THREE.Mesh(createPolarRingGeometry(0.35, 1, 64, 8, 0.12), mat); m.position.set(at.x, 0.06, at.z);
    this.addEffect(m, dur, (k, age) => { m.scale.setScalar(radius * easeOutCubic(k)); mat.uniforms.uTime.value = age; mat.uniforms.uDissolve.value = k * 0.75; mat.uniforms.uOpacity.value = 1 - k * k; });
  }

  impact(at: THREE.Vector3, element: Element, card: CardId, minor: boolean): void {
    const c = ELEMENT_COLOR[element]; const big = card === 'meteor' || card === 'wave';
    this.flashLight(at, c.mid, minor ? 20 : big ? 100 : 55);
    this.particles.emit({ at, count: minor ? 14 : big ? 90 : 46, color: c.mid, hot: c.hot, speed: minor ? 3 : big ? 8 : 5.5, gravity: element === 'fire' ? -1 : 7, size: big ? 0.26 : 0.19, life: big ? 1.2 : 0.8 });
    if (minor) return;
    this.ring(at, element, big ? 4.2 : 2.4, big ? 0.9 : 0.65);
    if (element === 'fire') this.flameCrown(at, big ? 1.5 : 0.9); else if (card === 'ice') this.iceSpikes(at); else if (card === 'wave') this.splashCrown(at); else if (element === 'nature') this.shards(at, '#5f9a2c', 12, 0.5);
    if (card === 'meteor') this.shards(at, '#3a2a22', 18, 0.8);
  }

  private flameCrown(at: THREE.Vector3, s: number): void {
    const g = new THREE.Group(); g.position.set(at.x, 0, at.z); const mats: EnergyMaterial[] = [];
    for (let i = 0; i < 7; i += 1) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.9, 12, 12, true), energyMaterial(ELEMENT_COLOR.fire, { wobble: 0.7, scale: 2.4, rise: 4 })); const a = i / 7 * Math.PI * 2; m.position.set(Math.cos(a) * 0.55 * s, 0.8, Math.sin(a) * 0.55 * s); m.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55); mats.push(m.material); g.add(m); }
    this.addEffect(g, 0.75, (k, age) => { const e = easeOutCubic(clamp01(k * 3)); g.scale.set(s * (0.5 + e * 0.8), s * e * (1 - k * 0.4), s * (0.5 + e * 0.8)); for (const m of mats) { m.uniforms.uTime.value = age * 2; m.uniforms.uAlpha.value = 1 - smoothstep(0.35, 1, k); } });
  }

  private iceSpikes(at: THREE.Vector3): void {
    const mat = new THREE.MeshPhysicalMaterial({ color: '#c8f6ff', emissive: '#1b86b5', emissiveIntensity: 0.7, roughness: 0.08, clearcoat: 1, flatShading: true, transparent: true }); const g = new THREE.Group(); g.position.set(at.x, 0, at.z);
    for (let i = 0; i < 10; i += 1) { const m = new THREE.Mesh(this.shard, mat); const a = i / 10 * Math.PI * 2 + this.rng() * 0.4; const r = 0.4 + this.rng() * 0.7; m.position.set(Math.cos(a) * r, 0.2, Math.sin(a) * r); m.rotation.set(Math.sin(a) * 0.6, a, -Math.cos(a) * 0.6); m.scale.set(0.9, 1.3 + this.rng() * 1.2, 1.3); m.castShadow = true; g.add(m); }
    this.addEffect(g, 1.5, (k) => { g.scale.setScalar(Math.max(0.01, easeOutBack(clamp01(k * 7)) * (1 - smoothstep(0.7, 1, k)))); mat.opacity = 1 - smoothstep(0.75, 1, k); });
  }

  private splashCrown(at: THREE.Vector3): void {
    const geo = new THREE.CylinderGeometry(1.5, 0.7, 1.6, 48, 10, true); const p = geo.attributes.position; for (let i = 0; i < p.count; i += 1) { const a = Math.atan2(p.getZ(i), p.getX(i)); const k = p.getY(i) / 1.6 + 0.5; p.setY(i, (k * 1.6) * (0.65 + 0.35 * Math.abs(Math.sin(a * 6)))); } geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, waveMaterial(true)); m.position.set(at.x, 0, at.z); const u = (m.material as THREE.ShaderMaterial).uniforms;
    this.addEffect(m, 0.9, (k, age) => { const e = easeOutCubic(k); m.scale.set(0.5 + e * 1.3, Math.sin(Math.min(1, k * 1.15) * Math.PI) * 1.5 + 0.01, 0.5 + e * 1.3); u.uTime.value = age; u.uAlpha.value = 1 - smoothstep(0.5, 1, k); });
  }

  shards(at: THREE.Vector3, color: string, n: number, size: number): void {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true }); const m = new THREE.InstancedMesh(this.chunk, mat, n); m.castShadow = true; m.frustumCulled = false; const o = at.clone();
    const v = Array.from({ length: n }, () => ({ x: (this.rng() - 0.5) * 7, y: 3 + this.rng() * 5, z: (this.rng() - 0.5) * 7, r: this.rng() * 9, s: size * (0.25 + this.rng() * 0.6) })); const d = this.dummy;
    this.addEffect(m, 1.1, (k, age) => { v.forEach((q, i) => { d.position.set(o.x + q.x * age, Math.max(0.05, o.y + q.y * age - 9 * age * age), o.z + q.z * age); d.rotation.set(q.r * age * 2, q.r * age, 0); d.scale.setScalar(q.s * (1 - smoothstep(0.6, 1, k))); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.instanceMatrix.needsUpdate = true; });
  }

  clash(at: THREE.Vector3, a: Element, b: Element): void {
    this.flashLight(at, '#fff2d8', 80); this.ring(at, a, 3.4, 0.6);
    // Two opposing sheets of energy collide along the contact plane.
    for (const [e, s] of [[a, 1], [b, -1]] as [Element, number][]) {
      const c = ELEMENT_COLOR[e]; const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), energyMaterial(c, { wobble: 0.6, scale: 2.4, rise: 3 })); m.position.copy(at); m.rotation.x = s * Math.PI / 2;
      this.addEffect(m, 0.45, (k, age) => { const o = easeOutCubic(k); m.scale.set(0.25 + o * 1.25, 0.2 + o * 0.4, 0.25 + o * 1.25); m.material.uniforms.uTime.value = age * 3; m.material.uniforms.uAlpha.value = (1 - k) ** 2; });
      this.particles.emit({ at, count: 44, color: c.mid, hot: c.hot, speed: 8, dir: new THREE.Vector3(0, 0.15, s * 0.6), size: 0.2, life: 0.8, gravity: 3 });
    }
    const slash = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.7, 2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); slash.position.copy(at); slash.quaternion.copy(this.camera.quaternion); slash.rotateZ(0.32);
    this.addEffect(slash, 0.28, (k) => { slash.scale.set(easeOutCubic(k), 1 - k, 1); (slash.material as THREE.MeshBasicMaterial).opacity = 1 - k; });
  }

  lightning(at: THREE.Vector3): void {
    this.flashLight(at, '#ffeeb0', 130); const top = new THREE.Vector3(at.x + 1.2, 13, at.z - 1); const foot = new THREE.Vector3(at.x, 0, at.z);
    for (let i = 0; i < 4; i += 1) {
      const strip = createLightningStrip(22, createEnergyRibbonMaterial(this.atlas.noise, { colorOuter: '#a8701a', colorMid: '#ffd45a', colorHot: '#fffbe8', hdrBoost: 2.4 })); const end = i === 0 ? foot : foot.clone().add(new THREE.Vector3((this.rng() - 0.5) * 3.4, 0, (this.rng() - 0.5) * 2.4)); const start = i === 0 ? top : top.clone().lerp(foot, 0.35 + i * 0.13); const mat = strip.mesh.material as THREE.ShaderMaterial;
      this.addEffect(strip.mesh, 0.42, (k, age) => { strip.update(start, end, { cameraPos: this.camera.position, seed: Math.floor(age * 24) + i * 31, jitter: i ? 0.35 : 0.6, widthStart: i ? 0.16 : 0.5, widthEnd: i ? 0.04 : 0.24 }); mat.uniforms.uTime.value = age; mat.uniforms.uOpacity.value = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45; });
    }
    this.particles.emit({ at: foot, count: 60, color: '#ffca4a', hot: '#fffbe0', speed: 8, gravity: 9, size: 0.14, life: 0.7 }); this.ring(foot, 'arcane', 2.6, 0.5);
  }

  /** Summoning circle followed by a rising column. */
  summon(at: THREE.Vector3, element: Element): void {
    const c = ELEMENT_COLOR[element]; const mat = createSdfSigilMaterial({ style: element === 'fire' ? 2 : element === 'water' ? 3 : 0, primaryColor: c.mid, secondaryColor: c.hot }); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), mat); m.rotation.x = -Math.PI / 2; m.position.set(at.x, 0.07, at.z);
    this.addEffect(m, 1.5, (k, age) => { mat.uniforms.uTime.value = age * 0.6; mat.uniforms.uIntensity.value = 1.3 * Math.sin(Math.min(1, k * 1.05) * Math.PI) ** 0.6; m.scale.setScalar(easeOutBack(clamp01(k * 4))); });
    this.particles.emit({ at: new THREE.Vector3(at.x, 0.2, at.z), count: 70, color: c.mid, hot: c.hot, speed: 4.5, dir: UP, spread: 0.5, size: 0.2, life: 1.2, gravity: -1 }); this.flashLight(new THREE.Vector3(at.x, 1.5, at.z), c.mid, 110);
  }

  heal(at: THREE.Vector3): void {
    const n = 26; const s = new THREE.Shape(); s.moveTo(0, -0.2); s.quadraticCurveTo(0.17, 0, 0, 0.22); s.quadraticCurveTo(-0.17, 0, 0, -0.2); const mat = new THREE.MeshStandardMaterial({ color: '#ffb7c6', emissive: '#ff7d9c', emissiveIntensity: 0.9, side: THREE.DoubleSide, transparent: true }); const m = new THREE.InstancedMesh(new THREE.ShapeGeometry(s, 6), mat, n); m.frustumCulled = false; const d = this.dummy; const o = at.clone();
    this.addEffect(m, 1.7, (k, age) => { for (let i = 0; i < n; i += 1) { const a = i * 2.4 + age * 3; const r = 1.3 - k * 0.5 + (i % 3) * 0.12; d.position.set(o.x + Math.cos(a) * r, 0.2 + ((i / n + age * 0.9) % 1) * 3, o.z + Math.sin(a) * r); d.rotation.set(a, a * 1.3, age * 2 + i); d.scale.setScalar(1 - smoothstep(0.7, 1, k)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.instanceMatrix.needsUpdate = true; });
    this.particles.emit({ at: new THREE.Vector3(at.x, 0.4, at.z), count: 36, color: '#e8c66a', hot: '#fff6cc', speed: 2.6, dir: UP, spread: 0.5, size: 0.17, life: 1.4 }); this.flashLight(at, '#ffd6b0', 70);
  }

  dispel(at: THREE.Vector3): void {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), new THREE.MeshBasicMaterial({ color: '#020304' })); const mat = createGroundVortexMaterial(this.atlas.noise, { flowTex: this.atlas.flowmap, colorOuter: '#5a4212', colorMid: '#e3a63a', colorInner: '#ffe9a8', colorHot: '#ffffff', spinSpeed: 2.6, radialSpeed: 1.4, swirlTwist: 4, additive: true }); const disc = new THREE.Mesh(createPolarRingGeometry(0.6, 2.6, 80, 10), mat); const g = new THREE.Group(); g.add(core, disc); g.position.copy(at); disc.rotation.set(0.5, 0, 0.25);
    this.addEffect(g, 1, (k, age) => { g.scale.setScalar(Math.max(0.01, easeOutBack(clamp01(k * 5)) * (1 - smoothstep(0.65, 1, k)))); mat.uniforms.uTime.value = age * 1.4; });
    this.particles.emit({ at, count: 110, color: '#e3a63a', hot: '#fff1c4', implode: 5, size: 0.16, life: 0.75, drag: 0 });
  }

  burst(at: THREE.Vector3, element: Element, count: number): void { const c = ELEMENT_COLOR[element]; this.particles.emit({ at, count, color: c.mid, hot: c.hot, speed: 4, size: 0.17, life: 0.8, gravity: 2 }); }

  // --- ward ----------------------------------------------------------------

  private makeWard(side: Side): THREE.Mesh {
    const geo = new THREE.SphereGeometry(1.95, 40, 28, side === 0 ? Math.PI + 0.35 : 0.35, Math.PI - 0.7, 0.45, 1.35);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uHit: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uLevel, uHit; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        float hex(vec2 p){ p.x*=1.1547; p.y+=mod(floor(p.x),2.)*.5; p=abs(fract(p)-.5); return abs(max(p.x*1.5+p.y,p.y*2.)-1.); }
        void main(){
          vec2 e = min(vUv, 1.-vUv); float edge = smoothstep(.0,.05,min(e.x,e.y)); float line = 1.-smoothstep(.02,.16,hex(vUv*vec2(9.,6.)));
          float rim = 1.-smoothstep(.02,.07,min(e.x,e.y)); float f = 1.-abs(dot(normalize(vN),normalize(vV)));
          float sweep = smoothstep(.12,.0,abs(fract(vUv.y - uTime*.6)-.5)-.02);
          vec3 col = mix(vec3(.05,.34,.36), vec3(1.,.76,.36), clamp(line+rim+f*.4,0.,1.)); col += vec3(1.,.9,.65)*(line*sweep*1.1+rim*.8+uHit*1.6);
          float a = (.13 + line*.42 + rim*.7*edge + f*.22 + uHit*.5) * smoothstep(1.-uLevel-.02, 1.-uLevel+.1, 1.-abs(vUv.x-.5)*2.);
          if(a<.01) discard; gl_FragColor=vec4(col,a);
        }`,
    });
    const m = new THREE.Mesh(geo, mat); m.visible = false; return m;
  }
  wardAt(side: Side, at: THREE.Vector3): void { this.wards[side].position.set(at.x, 1.05, at.z); }
  wardHit(side: Side): void { (this.wards[side].material as THREE.ShaderMaterial).uniforms.uHit.value = 1; }

  update(dt: number, t: number, spells: readonly Spell[], wardsUp: [boolean, boolean]): void {
    for (const sp of spells) { const v = this.bolts.get(sp.uid); if (v) v.progress = Math.min(1, sp.progress); }
    for (const v of this.bolts.values()) {
      this.place(v, v.progress); v.tick(v.progress, t); const s = v.group.scale.x + (v.scale - v.group.scale.x) * (1 - Math.exp(-dt * 10)); v.group.scale.setScalar(v.card === 'thorn' ? 1 : s);
      if (v.trail) { v.trail.push(v.pos, this.camera.position, (v.card === 'meteor' ? 0.8 : 0.34) * s); const m = v.trail.mesh.material as THREE.ShaderMaterial; m.uniforms.uTime.value = t; }
      v.emitAcc += dt * (v.card === 'meteor' || v.card === 'wave' ? 70 : 38); const n = Math.floor(v.emitAcc);
      if (n > 0) { v.emitAcc -= n; const c = ELEMENT_COLOR[v.element]; this.tmp.copy(v.pos); if (v.ground) { this.tmp.y = 0.4; this.tmp.x += (this.rng() - 0.5) * (v.card === 'wave' ? 3.6 : 1); } this.particles.emit({ at: this.tmp, count: Math.min(n, 5), color: c.mid, hot: c.hot, speed: 1.1, size: 0.15, life: 0.6, gravity: v.element === 'fire' ? -1.5 : 2 }); }
    }
    for (let i = this.fading.length - 1; i >= 0; i -= 1) { const v = this.fading[i]; v.dying -= dt; v.group.scale.y = Math.max(0.01, v.dying / 0.35); if (v.dying <= 0) { this.dropBolt(v); this.fading.splice(i, 1); } }
    for (let i = this.effects.length - 1; i >= 0; i -= 1) { const e = this.effects[i]; e.age += dt; const k = Math.min(1, e.age / e.dur); e.tick(k, e.age); if (k >= 1) { this.dropEffect(e); this.effects.splice(i, 1); } }
    for (const l of this.lights) { l.life = Math.max(0, l.life - dt * 3); l.light.intensity = l.peak * l.life * l.life; }
    for (const s of [0, 1] as Side[]) { const m = this.wards[s]; const u = (m.material as THREE.ShaderMaterial).uniforms; this.wardLevel[s] += ((wardsUp[s] ? 1 : 0) - this.wardLevel[s]) * (1 - Math.exp(-dt * 14)); u.uLevel.value = this.wardLevel[s]; u.uTime.value = t; u.uHit.value = Math.max(0, u.uHit.value - dt * 3); m.visible = this.wardLevel[s] > 0.02; }
  }

  private dropEffect(e: Effect): void { this.group.remove(e.group); e.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.geometry !== this.shard && m.geometry !== this.chunk) m.geometry.dispose(); (m.material as THREE.Material).dispose(); }); }
  clear(): void { for (const v of [...this.bolts.values(), ...this.fading]) this.dropBolt(v); this.bolts.clear(); this.fading.length = 0; for (const e of this.effects) this.dropEffect(e); this.effects.length = 0; this.wardLevel.fill(0); }
}

function waveGeometry(): THREE.BufferGeometry {
  const profile = new THREE.CatmullRomCurve3([[-1.7, 0], [-0.9, 0.35], [-0.25, 1.15], [0.35, 1.95], [0.95, 2.05], [1.25, 1.65], [1.05, 1.3]].map(([z, y]) => new THREE.Vector3(0, y, z))); const U = 40; const V = 26; const pos: number[] = []; const uv: number[] = []; const idx: number[] = []; const p = new THREE.Vector3();
  for (let i = 0; i <= U; i += 1) { const u = i / U; const e = Math.sin(u * Math.PI) ** 0.55; for (let j = 0; j <= V; j += 1) { profile.getPoint(j / V, p); pos.push((u - 0.5) * 4.8, p.y * (0.25 + e * 0.8) * (1 + Math.sin(u * 9) * 0.08), p.z - (1 - e) * 1.3); uv.push(u, j / V); } }
  for (let i = 0; i < U; i += 1) for (let j = 0; j < V; j += 1) { const a = i * (V + 1) + j; const b = a + V + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function waveMaterial(crown = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: !crown, uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime; ${NOISE_GLSL} void main(){ vUv=uv; vec3 p=position+normal*(fbm(position*1.6+vec3(0.,uTime*2.,uTime))-.5)*.35; vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*normal+vec3(1e-5)); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uTime,uAlpha; ${NOISE_GLSL} void main(){ float f=1.-abs(dot(normalize(vN),normalize(vV))); float n=fbm(vec3(vUv.x*9.,vUv.y*7.-uTime*3.,uTime*.6)); float streak=fbm(vec3(vUv.x*30.,vUv.y*3.-uTime*2.6,1.)); vec3 col=mix(vec3(.01,.12,.2),vec3(.06,.55,.7),smoothstep(.1,.8,vUv.y+n*.3-.1)); col=mix(col,vec3(.3,.9,1.),smoothstep(.55,.75,streak)*.55); col+=vec3(.25,.8,.95)*f*f*.8; float foam=smoothstep(.72,.95,vUv.y+(n-.45)*.75); col=mix(col,vec3(1.15,1.2,1.2),foam); float side=smoothstep(0.,.08,vUv.x)*smoothstep(1.,.92,vUv.x); ${crown ? 'side=1.;' : ''} float a=(.82+foam*.18)*side*uAlpha*smoothstep(0.,.12,vUv.y); if(a<.02) discard; gl_FragColor=vec4(col,a); }`,
  });
}
