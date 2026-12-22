import * as THREE from 'three';
import { ELEMENT_COLOR, type Element } from '../data/cards';
import { createDebrisChunkGeometry } from '../vfx/VfxGeometry';
import { drawCardBack, glyph, makeCanvas } from './CardFace';
import { bakeStatic } from './merge';
import { NOISE_GLSL, brass, clothMaterial, darkBrass, emissive, energyMaterial, type EnergyMaterial } from './Materials';
import { createSeededRandom } from '../utils/random';

const R = 8.2;

function floorTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const S = 2048; const rng = createSeededRandom(77);
  const [cm, m] = makeCanvas(S, S); const [cb, b] = makeCanvas(S, S); const [cg, g] = makeCanvas(S, S);
  m.fillStyle = '#4d4a42'; m.fillRect(0, 0, S, S); b.fillStyle = '#999'; b.fillRect(0, 0, S, S); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  for (const ctx of [m, b, g]) ctx.translate(S / 2, S / 2);
  // Radial flagstones with individually varied tone.
  const rings = [0, 150, 270, 400, 540, 690, 850, 1024];
  for (let r = 1; r < rings.length; r += 1) {
    const n = Math.round(6 + r * 5.5); const off = rng() * 6;
    for (let i = 0; i < n; i += 1) {
      const a0 = off + i / n * Math.PI * 2; const a1 = off + (i + 1) / n * Math.PI * 2; const pad = 4 / rings[r];
      const tone = 62 + rng() * 34; const warm = rng() * 10;
      const path = (ctx: CanvasRenderingContext2D) => { ctx.beginPath(); ctx.arc(0, 0, rings[r] - 4, a0 + pad, a1 - pad); ctx.arc(0, 0, rings[r - 1] + 4, a1 - pad * 1.5, a0 + pad * 1.5, true); ctx.closePath(); };
      m.fillStyle = `rgb(${tone + warm + 8},${tone + 5},${tone - warm})`; path(m); m.fill();
      const v = 165 + rng() * 60; b.fillStyle = `rgb(${v},${v},${v})`; path(b); b.fill();
      if (rng() < 0.3) { const a = (a0 + a1) / 2; const rr = (rings[r] + rings[r - 1]) / 2; for (const ctx of [m, b]) { ctx.strokeStyle = ctx === m ? 'rgba(18,20,20,.7)' : '#333'; ctx.lineWidth = 3; ctx.beginPath(); let x = Math.cos(a) * rr; let y = Math.sin(a) * rr; ctx.moveTo(x, y); const seed = createSeededRandom(r * 100 + i); for (let k = 0; k < 6; k += 1) { x += (seed() - 0.5) * 70; y += (seed() - 0.5) * 70; ctx.lineTo(x, y); } ctx.stroke(); } }
    }
  }
  for (let i = 0; i < 4200; i += 1) { const a = rng() * 7; const r = Math.sqrt(rng()) * 1020; m.fillStyle = rng() < 0.5 ? 'rgba(20,24,22,.16)' : 'rgba(214,200,160,.1)'; m.beginPath(); m.arc(Math.cos(a) * r, Math.sin(a) * r, 1 + rng() * 7, 0, 7); m.fill(); }
  // Moss gathers at the rim.
  for (let i = 0; i < 700; i += 1) { const a = rng() * 7; const r = 860 + rng() * 160; m.fillStyle = `rgba(${70 + rng() * 40},${96 + rng() * 40},50,.35)`; m.beginPath(); m.arc(Math.cos(a) * r, Math.sin(a) * r, 4 + rng() * 16, 0, 7); m.fill(); }
  // Inlay: brass in colour, raised in bump, lit in emissive.
  const inlay = (draw: (ctx: CanvasRenderingContext2D) => void): void => { m.strokeStyle = m.fillStyle = '#c9973f'; b.strokeStyle = b.fillStyle = '#fff'; g.strokeStyle = g.fillStyle = '#ffb84a'; for (const ctx of [m, b, g]) draw(ctx); };
  inlay((ctx) => {
    for (const [r, w] of [[962, 14], [930, 4], [548, 9], [402, 5], [156, 10]]) { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
    for (let i = 0; i < 72; i += 1) { ctx.save(); ctx.rotate(i / 72 * Math.PI * 2); ctx.lineWidth = i % 6 ? 4 : 10; ctx.beginPath(); ctx.moveTo(0, 930); ctx.lineTo(0, i % 6 ? 900 : 864); ctx.stroke(); ctx.restore(); }
    ctx.lineWidth = 7; ctx.beginPath(); for (let i = 0; i <= 3; i += 1) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; ctx.lineTo(Math.cos(a) * 402, Math.sin(a) * 402); } ctx.stroke();
    ctx.beginPath(); for (let i = 0; i <= 3; i += 1) { const a = Math.PI / 2 + i * Math.PI * 2 / 3; ctx.lineTo(Math.cos(a) * 402, Math.sin(a) * 402); } ctx.stroke();
  });
  const tint: Element[] = ['fire', 'water', 'nature'];
  tint.forEach((e, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; const x = Math.cos(a) * 474; const y = Math.sin(a) * 474; const c = ELEMENT_COLOR[e].mid; glyph(m, e, x, y, 118, c); glyph(b, e, x, y, 118, '#fff'); glyph(g, e, x, y, 118, c); });
  glyph(m, 'arcane', 0, 0, 230, '#d9a94f'); glyph(b, 'arcane', 0, 0, 230, '#fff'); glyph(g, 'arcane', 0, 0, 230, '#ffc45e');
  const wrap = (c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { map: wrap(cm, true), bump: wrap(cb, false), glow: wrap(cg, true) };
}

/** Floating observatory court: play layer, mid ruins, far spires, cloud sea and sky. */
export class Arena {
  readonly group = new THREE.Group();
  readonly floorMaterial: THREE.MeshStandardMaterial;
  private readonly time = { value: 0 };
  private readonly rings: THREE.Object3D[] = [];
  private readonly flames: { mesh: THREE.Mesh<THREE.BufferGeometry, EnergyMaterial>; light?: THREE.PointLight }[] = [];
  private readonly drift: THREE.InstancedMesh;
  private readonly islands: THREE.Group[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly skyUniforms: { uTime: { value: number }; uWarm: { value: THREE.Color } };
  private readonly warmTarget = new THREE.Color('#f0a05a');

  constructor(mobile: boolean) {
    const rng = createSeededRandom(5);
    const stone = new THREE.MeshStandardMaterial({ color: '#7b7566', roughness: 0.92 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: '#4a4a45', roughness: 0.96, flatShading: true });
    const tex = floorTextures();
    this.floorMaterial = new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 2.2, emissiveMap: tex.glow, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.72, metalness: 0.08 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96), this.floorMaterial); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.group.add(floor);

    // Rim blocks, some missing, and a ragged rock underside.
    const block = new THREE.BoxGeometry(0.92, 0.5, 0.7); const n = 56; const rim = new THREE.InstancedMesh(block, stone, n); const d = this.dummy; let used = 0;
    for (let i = 0; i < n; i += 1) { if (rng() < 0.12) continue; const a = i / n * Math.PI * 2; d.position.set(Math.cos(a) * (R + 0.12), -0.12 + rng() * 0.12, Math.sin(a) * (R + 0.12)); d.rotation.set((rng() - 0.5) * 0.08, -a + Math.PI / 2, (rng() - 0.5) * 0.08); d.scale.set(1, 1, 1); d.updateMatrix(); rim.setMatrixAt(used, d.matrix); rim.setColorAt(used, new THREE.Color().setScalar(0.75 + rng() * 0.4)); used += 1; }
    rim.count = used; rim.receiveShadow = true; rim.castShadow = true; this.group.add(rim);
    const under = new THREE.CylinderGeometry(R, 1.4, 7, 40, 9); const up = under.attributes.position;
    for (let i = 0; i < up.count; i += 1) { const y = up.getY(i); if (y > 3.4) continue; const f = 0.78 + rng() * 0.36; up.setXYZ(i, up.getX(i) * f, y + (rng() - 0.5) * 0.7, up.getZ(i) * f); }
    under.computeVertexNormals(); const underMesh = new THREE.Mesh(under, stoneDark); underMesh.position.y = -3.6; this.group.add(underMesh);

    this.buildPillars(rng, stone, stoneDark);
    this.buildGate(stone);
    this.buildBraziers();
    this.buildDebris(rng, stoneDark);
    this.buildSpires(rng);

    const backs = new THREE.CanvasTexture(drawCardBack()); backs.colorSpace = THREE.SRGBColorSpace;
    this.drift = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 1.55), new THREE.MeshStandardMaterial({ map: backs, side: THREE.DoubleSide, alphaTest: 0.5, metalness: 0.4, roughness: 0.4, emissive: '#ffd890', emissiveMap: backs, emissiveIntensity: 0.3 }), mobile ? 22 : 40);
    this.drift.frustumCulled = false; this.group.add(this.drift);

    this.skyUniforms = { uTime: this.time, uWarm: { value: new THREE.Color('#f0a05a') } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 40, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyUniforms,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uWarm; varying vec3 vP; ${NOISE_GLSL}
        void main(){
          vec3 d = normalize(vP); float h = d.y;
          vec3 top = vec3(.008,.030,.052), mid = vec3(.022,.115,.140);
          float front = smoothstep(.5,-1.,d.z);
          vec3 col = mix(mid, top, smoothstep(.02,.62,h));
          float band = exp(-max(h+.02,0.)*6.5);
          col += uWarm * band * (.06 + front * .5);
          float c = fbm(vec3(d.x*3.2+uTime*.006, h*9., d.z*3.2));
          col = mix(col, uWarm*.62+vec3(.04,.05,.06), smoothstep(.5,.78,c)*smoothstep(.5,.0,h)*.65);
          vec3 sp = d*130.; float s = h31(floor(sp)); vec3 f = fract(sp)-.5;
          col += vec3(.9,.95,1.)*step(.9965,s)*smoothstep(.42,.0,length(f))*smoothstep(.06,.4,h)*(.6+.4*sin(uTime*2.+s*900.));
          vec3 m = normalize(vec3(.2,.17,-1.)); float a = acos(clamp(dot(d,m),-1.,1.));
          float disc = smoothstep(.105,.1,a); float crater = fbm(d*26.);
          col = mix(col, vec3(1.,.93,.78)*(.62+crater*.42), disc);
          col += vec3(1.,.82,.55)*exp(-a*7.)*.22;
          gl_FragColor = vec4(col,1.);
        }`,
    })); this.group.add(sky);
    const cloud = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.skyUniforms,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uWarm; varying vec3 vW; ${NOISE_GLSL}
        void main(){
          vec2 p = vW.xz*.07; float n = fbm(vec3(p+uTime*.012, uTime*.02)); float n2 = fbm(vec3(p*2.3-uTime*.02, 4.));
          float c = smoothstep(.3,.72,n*.7+n2*.38); float far = smoothstep(8.,70.,length(vW.xz));
          vec3 col = mix(vec3(.012,.05,.066), vec3(.16,.27,.29), c); col = mix(col, uWarm*.8, c*smoothstep(10.,-50.,vW.z)*.55);
          gl_FragColor = vec4(col, (.55+c*.45)*(1.-smoothstep(55.,79.,length(vW.xz)))*mix(1.,.85,far));
        }`,
    })); cloud.rotation.x = -Math.PI / 2; cloud.position.y = -7.5; this.group.add(cloud);
  }

  private buildPillars(rng: () => number, stone: THREE.Material, dark: THREE.Material): void {
    const shaft = new THREE.CylinderGeometry(0.42, 0.5, 1, 20, 6); const sp = shaft.attributes.position;
    for (let i = 0; i < sp.count; i += 1) { const a = Math.atan2(sp.getZ(i), sp.getX(i)); const r = Math.hypot(sp.getX(i), sp.getZ(i)); if (r < 0.1) continue; const f = 1 - (Math.abs(Math.sin(a * 5)) < 0.35 ? 0.07 : 0); sp.setX(i, sp.getX(i) * f); sp.setZ(i, sp.getZ(i) * f); }
    shaft.computeVertexNormals();
    const base = new THREE.BoxGeometry(1.35, 0.42, 1.35); const cap = new THREE.CylinderGeometry(0.78, 0.48, 0.42, 8); const band = new THREE.TorusGeometry(0.5, 0.055, 8, 28);
    const chunk = createDebrisChunkGeometry(); const pillars = new THREE.Group(); const banners = [0, 1, 2].map((i) => clothMaterial('#ffffff', { sway: 0.05, anchorY: 1.25, map: this.bannerTexture(i) })); const orbMat = emissive('#ffc66a', 1.25);
    for (const [deg, h, broken] of [[22, 4.6, 0], [50, 2.4, 1], [130, 3.1, 1], [158, 4.6, 0], [202, 4.6, 0], [232, 5.4, 0], [308, 5.4, 0], [338, 4.6, 0]]) {
      const a = deg / 180 * Math.PI; const g = new THREE.Group(); g.position.set(Math.cos(a) * 7.35, 0, Math.sin(a) * 7.35); g.rotation.y = -a;
      const b = new THREE.Mesh(base, stone); b.position.y = 0.2; const s = new THREE.Mesh(shaft, stone); s.scale.y = h; s.position.y = 0.4 + h / 2; g.add(b, s);
      for (const y of [0.55, h * 0.72]) { const t = new THREE.Mesh(band, y < 1 ? darkBrass : brass); t.rotation.x = Math.PI / 2; t.position.y = y; g.add(t); }
      if (broken) { for (let i = 0; i < 4; i += 1) { const c = new THREE.Mesh(chunk, dark); c.position.set((rng() - 0.5) * 0.6, 0.4 + h + rng() * 0.12, (rng() - 0.5) * 0.6); c.scale.setScalar(0.35 + rng() * 0.3); c.rotation.set(rng() * 6, rng() * 6, 0); g.add(c); } } else {
        const c = new THREE.Mesh(cap, stone); c.position.y = h + 0.6; const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.26), orbMat); orb.position.y = h + 1.25; orb.scale.y = 1.5; g.add(c, orb);
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 2.5, 4, 12), banners[deg % 3]); banner.position.set(-0.56, h - 1, 0); banner.rotation.y = -Math.PI / 2; banner.castShadow = true; banner.userData.live = true; g.add(banner);
      }
      g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; }); pillars.add(g);
    }
    bakeStatic(pillars); this.group.add(pillars);
  }

  /** Phones keep the full court but fewer distant islands, and banners stop casting shadows. */
  trimForMobile(): void {
    this.islands.forEach((g, i) => { if (i % 2) g.visible = false; });
    this.group.traverse((o) => { if (o.userData.live) o.castShadow = false; });
  }

  private bannerTexture(i: number): THREE.CanvasTexture {
    const e = (['fire', 'water', 'nature'] as Element[])[i]; const [c, ctx] = makeCanvas(128, 410); ctx.fillStyle = ['#8a2c17', '#14586a', '#3c6428'][i]; ctx.fillRect(0, 0, 128, 410);
    ctx.strokeStyle = '#dcb060'; ctx.lineWidth = 7; ctx.strokeRect(9, -10, 110, 408); glyph(ctx, e, 64, 130, 74, '#f0d190');
    for (let y = 210; y < 360; y += 32) { ctx.beginPath(); ctx.moveTo(34, y); ctx.lineTo(64, y + 18); ctx.lineTo(94, y); ctx.stroke(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  /** Giant astrolabe behind the rival: the arena's landmark. */
  private buildGate(stone: THREE.Material): void {
    const g = new THREE.Group(); g.position.set(-1.6, 4.6, -15);
    const ringGeo = (r: number, w: number, teeth: number): THREE.BufferGeometry => { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2, false); const hole = new THREE.Path(); hole.absarc(0, 0, r - w, 0, Math.PI * 2, true); s.holes.push(hole); for (let i = 0; i < teeth; i += 1) { const a = i / teeth * Math.PI * 2; const h = new THREE.Path(); h.absarc(Math.cos(a) * (r - w / 2), Math.sin(a) * (r - w / 2), w * 0.24, 0, Math.PI * 2, true); s.holes.push(h); } return new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 72 }); };
    const outer = new THREE.Mesh(ringGeo(7, 0.7, 36), darkBrass); const mid = new THREE.Mesh(ringGeo(5.6, 0.42, 24), brass); const inner = new THREE.Mesh(ringGeo(3.7, 0.36, 12), brass);
    for (let i = 0; i < 12; i += 1) { const ray = new THREE.Mesh(new THREE.ConeGeometry(0.2, i % 3 ? 0.9 : 1.7, 4), brass); const a = i / 12 * Math.PI * 2; const r = i % 3 ? 7.4 : 7.8; ray.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.1); ray.rotation.z = a - Math.PI / 2; outer.add(ray); }
    for (let i = 0; i < 3; i += 1) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 10.6, 0.12), darkBrass); bar.rotation.z = i * Math.PI / 3; mid.add(bar); }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), emissive('#ffb45a', 1.35)); core.scale.y = 1.5; for (const r of [outer, mid]) { const holder = new THREE.Group(); holder.add(...r.children); bakeStatic(holder); r.add(holder); }
    g.add(outer, mid, inner, core); this.rings.push(outer, mid, inner, core);
    for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.5, 9, 6), stone); leg.position.set(s * 6, -7, 0); leg.rotation.z = s * 0.22; g.add(leg); }
    this.group.add(g);
  }

  private buildBraziers(): void {
    const bowl = new THREE.LatheGeometry([[0.12, 0], [0.4, 0.05], [0.16, 0.18], [0.12, 0.75], [0.2, 0.9], [0.52, 1.1], [0.56, 1.22], [0.46, 1.2], [0.3, 1.05], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
    const flameGeo = new THREE.SphereGeometry(0.4, 24, 20); flameGeo.translate(0, 0.3, 0); const p = flameGeo.attributes.position; for (let i = 0; i < p.count; i += 1) { const y = p.getY(i); const f = 1 - THREE.MathUtils.clamp(y / 0.8, 0, 0.85); p.setXYZ(i, p.getX(i) * f, y * 1.7, p.getZ(i) * f); } flameGeo.computeVertexNormals();
    [[-5.1, -4.4], [5.1, -4.4], [-6.1, 2.6], [6.1, 2.6]].forEach(([x, z], i) => {
      const b = new THREE.Mesh(bowl, darkBrass); b.position.set(x, 0, z); b.castShadow = true;
      const flame = new THREE.Mesh(flameGeo, energyMaterial(ELEMENT_COLOR.fire, { wobble: 0.55, scale: 3, rise: 2.6 })); flame.position.set(x, 1.12, z); this.group.add(b, flame);
      let light: THREE.PointLight | undefined; if (i < 2) { light = new THREE.PointLight('#ff9a4a', 18, 10, 1.8); light.position.set(x, 2.2, z); this.group.add(light); }
      this.flames.push({ mesh: flame, light });
    });
  }

  private buildDebris(rng: () => number, mat: THREE.Material): void {
    const n = 46; const m = new THREE.InstancedMesh(createDebrisChunkGeometry(), mat, n); const d = this.dummy;
    for (let i = 0; i < n; i += 1) { const a = rng() * Math.PI * 2; const r = i < 24 ? 6.4 + rng() * 1.6 : 10 + rng() * 9; d.position.set(Math.cos(a) * r, i < 24 ? 0.08 : -3 + rng() * 6, Math.sin(a) * r); d.rotation.set(rng() * 6, rng() * 6, rng() * 6); d.scale.setScalar(i < 24 ? 0.2 + rng() * 0.35 : 0.5 + rng() * 1.3); if (i >= 24 && d.position.z > 6) d.position.z *= -1; d.updateMatrix(); m.setMatrixAt(i, d.matrix); }
    m.castShadow = true; m.receiveShadow = true; this.group.add(m);
  }

  private buildSpires(rng: () => number): void {
    const rock = new THREE.MeshStandardMaterial({ color: '#2f5058', roughness: 1, flatShading: true }); const lit = emissive('#ffb45a', 1.5);
    for (let i = 0; i < 11; i += 1) {
      const g = new THREE.Group(); const a = -Math.PI / 2 + (i - 5) * 0.3 + (rng() - 0.5) * 0.12; const r = 30 + rng() * 24; const s = 1 + rng() * 1.5; g.position.set(Math.cos(a) * r, -4 + rng() * 6, Math.sin(a) * r); g.scale.setScalar(s);
      const base = new THREE.ConeGeometry(3, 6, 9, 3); const p = base.attributes.position; for (let k = 0; k < p.count; k += 1) p.setXYZ(k, p.getX(k) * (0.8 + rng() * 0.4), p.getY(k), p.getZ(k) * (0.8 + rng() * 0.4)); const b = new THREE.Mesh(base, rock); b.rotation.x = Math.PI; b.position.y = -3; g.add(b);
      for (let k = 0; k < 4; k += 1) { const h = 2 + rng() * 4.5; const x = (rng() - 0.5) * 3; const z = (rng() - 0.5) * 2; const t = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, h, 7), rock); t.position.set(x, h / 2, z); const roof = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 7), rock); roof.position.set(x, h + 0.7, z); const w = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.9), lit); w.position.set(x, h * 0.75, z); g.add(t, roof, w); }
      bakeStatic(g); this.group.add(g); this.islands.push(g); g.userData.y = g.position.y;
    }
  }

  setMood(element: Element): void { this.warmTarget.set({ fire: '#f07a3a', water: '#58b8c8', nature: '#c8b45a', arcane: '#d98a6a' }[element]); const c = ELEMENT_COLOR[element]; for (const f of this.flames) { f.mesh.material.uniforms.uDeep.value.set(c.deep); f.mesh.material.uniforms.uMid.value.set(c.mid); f.mesh.material.uniforms.uHot.value.set(c.hot); f.light?.color.set(c.mid); } }

  update(dt: number, t: number, energy: number): void {
    this.time.value = t; this.skyUniforms.uWarm.value.lerp(this.warmTarget, 1 - Math.exp(-dt * 1.2));
    this.rings[0].rotation.z = t * 0.03; this.rings[1].rotation.z = -t * 0.07; this.rings[1].rotation.y = Math.sin(t * 0.13) * 0.45; this.rings[2].rotation.set(Math.sin(t * 0.17) * 0.6, t * 0.12, 0); this.rings[3].rotation.y = t * 0.5;
    this.floorMaterial.emissiveIntensity = 0.32 + Math.sin(t * 1.1) * 0.05 + energy * 0.9;
    this.flames.forEach((f, i) => { f.mesh.material.uniforms.uTime.value = t + i * 3; if (f.light) f.light.intensity = 16 + Math.sin(t * 11 + i) * 3 + Math.sin(t * 17.3) * 2; });
    for (const g of this.islands) g.position.y = (g.userData.y as number) + Math.sin(t * 0.25 + g.position.x) * 0.5;
    const d = this.dummy; const n = this.drift.count;
    for (let i = 0; i < n; i += 1) { const a = i / n * Math.PI * 2 + t * 0.035; const r = 13 + (i * 7 % 5) * 1.5; d.position.set(Math.cos(a) * r, 2 + (i * 13 % 9) * 0.9 + Math.sin(t * 0.6 + i) * 0.5, Math.sin(a) * r - 2); if (d.position.z > 5) d.position.y -= 14; d.rotation.set(Math.sin(t * 0.4 + i) * 0.4, -a + Math.PI / 2 + Math.sin(t * 0.3 + i * 2) * 0.7, 0.2); d.scale.setScalar(1); d.updateMatrix(); this.drift.setMatrixAt(i, d.matrix); }
    this.drift.instanceMatrix.needsUpdate = true;
  }
}
