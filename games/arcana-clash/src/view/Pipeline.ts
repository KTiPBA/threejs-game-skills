import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import type { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createImpactPostPass, resetImpactPostUniforms, setImpactTargetWorldPos } from '../vfx/ImpactPostPass';

/** HDR scene -> selective bloom -> tone map -> optical impacts, then the hand is drawn crisp on top. */
export class Pipeline {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly impact: ShaderPass;
  private shock = 1;
  private shockPower = 0;
  private hole = 0;
  private frameHold = 0;
  reducedMotion = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera, mobile: boolean) {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.26, 1.12);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.impact = createImpactPostPass();
    this.composer.addPass(this.impact);
  }

  resize(w: number, h: number, dpr: number): void {
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    this.impact.uniforms.uAspect.value = w / h;
  }

  shockwave(at: THREE.Vector3, power: number, washA?: string, washB?: string): void {
    if (!setImpactTargetWorldPos(this.impact, at, this.camera)) return;
    this.shock = 0; this.shockPower = power * (this.reducedMotion ? 0.15 : 0.5);
    if (washA) this.impact.uniforms.uWashColorA.value.set(washA);
    if (washB) this.impact.uniforms.uWashColorB.value.set(washB);
    const u = this.impact.uniforms;
    u.uFlash.value = Math.max(u.uFlash.value, (this.reducedMotion ? 0.06 : 0.16) * power);
    u.uChroma.value = this.reducedMotion ? 0 : 0.003 * power;
  }

  /** One graphic impact frame, reserved for winning clashes, reflections and finishing blows. */
  impactFrame(mode: 0 | 1 | 2 | 3 | 4): void {
    if (this.reducedMotion) return;
    this.impact.uniforms.uImpactMode.value = mode; this.impact.uniforms.uImpactFrame.value = 0.85; this.frameHold = 0.06;
  }

  blackHole(at: THREE.Vector3): void { if (setImpactTargetWorldPos(this.impact, at, this.camera)) this.hole = 1; }

  update(dt: number, t: number): void {
    const u = this.impact.uniforms; u.uTime.value = t;
    this.shock = Math.min(1, this.shock + dt * 1.9);
    u.uShockwaveProgress.value = this.shock; u.uShockwaveStrength.value = this.shock < 1 ? this.shockPower : 0;
    u.uFlash.value = Math.max(0, u.uFlash.value - dt * 3.2); u.uChroma.value = Math.max(0, u.uChroma.value - dt * 0.025);
    this.frameHold -= dt; if (this.frameHold <= 0) u.uImpactFrame.value = 0;
    this.hole = Math.max(0, this.hole - dt * 1.5); u.uBlackHoleMass.value = this.reducedMotion ? 0 : Math.sin(this.hole * Math.PI) * 0.8; u.uBlackHoleRadius.value = 0.07 + 0.05 * Math.sin(this.hole * Math.PI);
  }

  reset(): void { resetImpactPostUniforms(this.impact); this.shock = 1; this.hole = 0; }

  render(overlay: THREE.Scene, overlayCamera: THREE.Camera): void {
    this.renderer.info.reset();
    this.renderer.autoClear = true;
    this.composer.render();
    this.renderer.setRenderTarget(null); this.renderer.autoClear = false; this.renderer.clearDepth();
    this.renderer.render(overlay, overlayCamera);
    this.renderer.autoClear = true;
  }

  compile(): void { this.renderer.compile(this.scene, this.camera); }
}
