import * as THREE from 'three';
import { CARDS, type CardId } from '../data/cards';
import { HAND_SIZE } from '../sim/Duel';
import { drawCardBack, drawCardFace, makeCanvas, type CardArtSource } from './CardFace';

interface Slot { group: THREE.Group; mat: THREE.ShaderMaterial; badge: THREE.Mesh; id: CardId | null; hover: number; appear: number; shake: number; x: number; y: number; r: number }
export interface HandState { cards: (CardId | null)[]; mana: number; counters: boolean[] }

const W = 1; const H = 1.406;

/** The player's hand: real 3D cards drawn after post-processing so the text stays crisp. */
export class Hand3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  readonly faces = new Map<CardId, THREE.CanvasTexture>();
  private readonly slots: Slot[] = [];
  private readonly ray = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private hovered = -1;
  private size = 1;
  private visible = 0;
  show = false;

  constructor(art: CardArtSource, anisotropy: number) {
    this.camera.position.z = 12;
    for (const id of Object.keys(CARDS) as CardId[]) { const t = new THREE.CanvasTexture(drawCardFace(id, art)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; this.faces.set(id, t); }
    const back = new THREE.CanvasTexture(drawCardBack()); back.colorSpace = THREE.SRGBColorSpace;
    const badgeTex = this.badgeTexture(); const geo = new THREE.PlaneGeometry(W, H, 12, 1); const p = geo.attributes.position; for (let i = 0; i < p.count; i += 1) p.setZ(i, -(p.getX(i) ** 2) * 0.12);
    for (let i = 0; i < HAND_SIZE; i += 1) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, depthWrite: true,
        uniforms: { uMap: { value: this.faces.get('fireball') }, uBack: { value: back }, uReady: { value: 1 }, uFill: { value: 1 }, uTilt: { value: new THREE.Vector2() }, uTime: { value: 0 }, uHover: { value: 0 }, uCounter: { value: 0 }, uAlpha: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap,uBack; uniform float uReady,uFill,uTime,uHover,uCounter,uAlpha; uniform vec2 uTilt; varying vec2 vUv;
          void main(){
            vec4 t = gl_FrontFacing ? texture2D(uMap,vUv) : texture2D(uBack,vec2(1.-vUv.x,vUv.y)); if(t.a<.35) discard; vec3 col=t.rgb;
            float d = vUv.x*.8+vUv.y*.6; float foil = smoothstep(.13,.0,abs(fract(d*.55 - uTilt.x*1.4 - uTilt.y - uTime*.05)-.5)); col += (vec3(1.,.86,.6)*.16 + .1*cos(vec3(0.,2.,4.)+d*9.+uTilt.x*8.))*foil*(.4+uHover);
            if(gl_FrontFacing){ float g=dot(col,vec3(.3,.6,.1)); vec3 off=mix(vec3(g),col,.45)*.42; float filled=step(vUv.y,uFill); col=mix(mix(off,col*.62,filled), col, uReady); col+=vec3(.25,.85,.95)*(1.-uReady)*smoothstep(.012,.0,abs(vUv.y-uFill))*.9; }
            vec2 e=min(vUv,1.-vUv); float edge=1.-smoothstep(.0,.035,min(e.x,e.y)); float ang=atan(vUv.y-.5,vUv.x-.5); col=mix(col, vec3(1.,.93,.6)*(1.1+.4*sin(uTime*9.+ang*3.)), edge*max(uCounter, uHover*.6)*uReady);
            gl_FragColor=vec4(col,uAlpha*smoothstep(.35,.75,t.a)); #include <colorspace_fragment>
          }`.replace(' #include', '\n#include'),
      });
      const group = new THREE.Group(); const mesh = new THREE.Mesh(geo, mat); mesh.userData.slot = i; group.add(mesh);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.27), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, depthTest: false })); badge.position.set(0, H / 2 + 0.17, 0.05); badge.renderOrder = 9; badge.visible = false; group.add(badge);
      this.scene.add(group); this.slots.push({ group, mat, badge, id: null, hover: 0, appear: 0, shake: 0, x: 0, y: 0, r: 0 });
    }
  }

  private badgeTexture(): THREE.CanvasTexture {
    const [c, ctx] = makeCanvas(368, 108); ctx.beginPath(); ctx.moveTo(26, 4); ctx.lineTo(342, 4); ctx.lineTo(364, 46); ctx.lineTo(342, 88); ctx.lineTo(204, 88); ctx.lineTo(184, 106); ctx.lineTo(164, 88); ctx.lineTo(26, 88); ctx.lineTo(4, 46); ctx.closePath(); ctx.fillStyle = '#ffe08a'; ctx.fill(); ctx.strokeStyle = '#5c3b0c'; ctx.lineWidth = 6; ctx.stroke(); ctx.fillStyle = '#33200a'; ctx.font = '700 56px "Chakra Petch"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('แก้ทาง', 184, 50); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  resize(w: number, h: number): void { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); const viewH = 2 * 12 * Math.tan(THREE.MathUtils.degToRad(13)); const viewW = viewH * w / h; const portrait = w < h; this.size = portrait ? Math.min(viewW / 4.5, viewH * 0.2) : Math.min(viewH * 0.205, viewW / 7.5); }
  /** Top edge of the resting hand in CSS pixels from the bottom, so the HUD can sit above it. */
  handHeight(cssH: number): number { const viewH = 2 * 12 * Math.tan(THREE.MathUtils.degToRad(13)); return this.size * H * 1.09 / viewH * cssH; }

  pick(x: number, y: number, w: number, h: number): number { this.pointer.set(x / w * 2 - 1, 1 - y / h * 2); this.ray.setFromCamera(this.pointer, this.camera); const hits = this.ray.intersectObjects(this.slots.filter((s) => s.id).map((s) => s.group.children[0]), false); return hits.length ? hits[0].object.userData.slot as number : -1; }
  setHover(slot: number): void { this.hovered = slot; }
  deny(slot: number): void { this.slots[slot].shake = 1; }
  slotScreen(slot: number, w: number, h: number): { x: number; y: number } { const v = this.slots[slot].group.position.clone().project(this.camera); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; }

  update(dt: number, t: number, state: HandState): void {
    const viewH = 2 * 12 * Math.tan(THREE.MathUtils.degToRad(13)); const s = this.size; const portrait = this.camera.aspect < 1; const gap = portrait ? 0.84 : 1.04; const ease = 1 - Math.exp(-dt * 13); this.visible += ((this.show ? 1 : 0) - this.visible) * (1 - Math.exp(-dt * 7));
    this.slots.forEach((slot, i) => {
      const id = state.cards[i]; if (id !== slot.id) { slot.id = id; if (id) { slot.mat.uniforms.uMap.value = this.faces.get(id); slot.appear = 0; } }
      const o = i - (HAND_SIZE - 1) / 2; const hover = this.hovered === i && id ? 1 : 0; slot.hover += (hover - slot.hover) * ease; slot.appear += ((id ? 1 : 0) - slot.appear) * (1 - Math.exp(-dt * 9)); slot.shake = Math.max(0, slot.shake - dt * 3);
      const x = o * gap * s + Math.sin(slot.shake * 40) * slot.shake * 0.06 * s; const y = -viewH / 2 + H * s * 0.5 - Math.abs(o) ** 1.7 * 0.045 * s + (portrait ? 0.06 : 0.1) * s + slot.hover * 0.26 * s - (1 - this.visible) * 2 * s - (1 - slot.appear) * 0.5 * s;
      slot.group.visible = slot.appear > 0.02 && this.visible > 0.02; slot.group.position.set(x, y, i * 0.02 + slot.hover * 0.9); slot.group.rotation.set(-0.06 + Math.sin(t * 1.2 + i) * 0.015, (1 - slot.appear) * Math.PI * 0.95 + Math.sin(t * 0.9 + i * 1.3) * 0.05 + slot.hover * Math.sin(t * 2.2) * 0.1, -o * 0.045 * (1 - slot.hover)); slot.group.scale.setScalar(s * (1 + slot.hover * 0.1));
      const u = slot.mat.uniforms; const cost = id ? CARDS[id].cost : 1; const ready = state.mana >= cost; u.uReady.value += ((ready ? 1 : 0) - u.uReady.value) * ease; u.uFill.value = Math.min(1, state.mana / cost); u.uTime.value = t; u.uHover.value = slot.hover; u.uTilt.value.set(slot.group.rotation.y, slot.group.rotation.x); u.uAlpha.value = Math.min(1, slot.appear * 1.5);
      const counter = state.counters[i] && id != null; u.uCounter.value = counter ? 1 : 0; slot.badge.visible = counter && slot.appear > 0.6; slot.badge.position.y = H / 2 + 0.17 + Math.sin(t * 6) * 0.02;
    });
  }
}
