import * as THREE from 'three';

export interface Emit {
  at: THREE.Vector3; count: number; color: string; hot?: string;
  speed?: number; spread?: number; dir?: THREE.Vector3; gravity?: number; size?: number; life?: number; drag?: number;
  /** Pull inward toward `at` instead of bursting outward. */
  implode?: number;
}

/** One pooled draw call for every ember, droplet, leaf and spark. */
export class Particles {
  readonly points: THREE.Points;
  private readonly pos: Float32Array; private readonly col: Float32Array; private readonly siz: Float32Array;
  private readonly vel: Float32Array; private readonly life: Float32Array; private readonly max: Float32Array; private readonly base: Float32Array; private readonly grav: Float32Array; private readonly drag: Float32Array;
  private next = 0;
  private readonly a = new THREE.Color(); private readonly b = new THREE.Color();
  readonly material: THREE.ShaderMaterial;

  constructor(private readonly cap: number, private readonly rng: () => number) {
    this.pos = new Float32Array(cap * 3).fill(-999); this.col = new Float32Array(cap * 4); this.siz = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.max = new Float32Array(cap).fill(1); this.base = new Float32Array(cap); this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 700 } },
      vertexShader: 'attribute vec4 aColor; attribute float aSize; uniform float uPx; varying vec4 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=min(90.,aSize*uPx/max(.5,-mv.z)); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec4 vC; void main(){ vec2 p=gl_PointCoord-.5; float r=length(p)*2.; float s=smoothstep(1.,.0,r); float star=max(0.,1.-abs(p.x*p.y)*90.)*smoothstep(1.,.2,r)*.5; float a=(s*s+star)*vC.a; if(a<.01) discard; gl_FragColor=vec4(vC.rgb*(1.+s*1.2),a); }',
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false;
  }

  emit(o: Emit): void {
    this.a.set(o.color); this.b.set(o.hot ?? o.color); const speed = o.speed ?? 3; const spread = o.spread ?? 1;
    for (let n = 0; n < o.count; n += 1) {
      const i = this.next; this.next = (this.next + 1) % this.cap; const i3 = i * 3;
      const z = this.rng() * 2 - 1; const ang = this.rng() * Math.PI * 2; const r = Math.sqrt(1 - z * z); const x = Math.cos(ang) * r; const y = Math.sin(ang) * r; const v = speed * (0.35 + this.rng() * 0.85);
      const life = (o.life ?? 0.8) * (0.55 + this.rng() * 0.7);
      if (o.implode) { this.pos[i3] = o.at.x + x * o.implode; this.pos[i3 + 1] = o.at.y + y * o.implode; this.pos[i3 + 2] = o.at.z + z * o.implode; const s = -o.implode / life; this.vel[i3] = x * s; this.vel[i3 + 1] = y * s; this.vel[i3 + 2] = z * s; } else {
        this.pos[i3] = o.at.x + x * 0.12 * spread; this.pos[i3 + 1] = o.at.y + y * 0.12 * spread; this.pos[i3 + 2] = o.at.z + z * 0.12 * spread;
        this.vel[i3] = (x * spread + (o.dir?.x ?? 0)) * v; this.vel[i3 + 1] = (y * spread + (o.dir?.y ?? 0)) * v; this.vel[i3 + 2] = (z * spread + (o.dir?.z ?? 0)) * v;
      }
      const k = this.rng(); this.col[i * 4] = this.a.r + (this.b.r - this.a.r) * k; this.col[i * 4 + 1] = this.a.g + (this.b.g - this.a.g) * k; this.col[i * 4 + 2] = this.a.b + (this.b.b - this.a.b) * k; this.col[i * 4 + 3] = 1;
      this.life[i] = life; this.max[i] = life; this.base[i] = (o.size ?? 0.16) * (0.5 + this.rng()); this.grav[i] = o.gravity ?? 0; this.drag[i] = o.drag ?? 1.5;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.cap; i += 1) {
      if (this.life[i] <= 0) { this.siz[i] = 0; this.pos[i * 3 + 1] = -999; continue; } // zero-size points still raster one pixel
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.max[i]); const i3 = i * 3; const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.03 && this.grav[i] > 0) { this.pos[i3 + 1] = 0.03; this.vel[i3 + 1] *= -0.3; }
      this.siz[i] = this.base[i] * Math.sqrt(k); this.col[i * 4 + 3] = Math.min(1, k * 1.6);
    }
    const g = this.points.geometry; g.attributes.position.needsUpdate = true; g.attributes.aColor.needsUpdate = true; g.attributes.aSize.needsUpdate = true;
  }

  clear(): void { this.life.fill(0); this.siz.fill(0); }
}
