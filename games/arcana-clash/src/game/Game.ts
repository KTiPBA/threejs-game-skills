import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Audio } from '../audio/Audio';
import { Loop } from '../core/Loop';
import { createRenderer } from '../core/Renderer';
import { BASE_MODS, BOONS, type Boon, type Mods } from '../data/boons';
import { CARDS, ELEMENT_COLOR, beats, type CardId } from '../data/cards';
import { RIVALS } from '../data/rivals';
import { botMove } from '../sim/bot';
import { Duel, type DuelEvent, type Side, type Spell } from '../sim/Duel';
import { Hud } from '../ui/Hud';
import { createSeededRandom } from '../utils/random';
import { Arena } from '../view/Arena';
import { createGuard, disposeTree, renderPortraits, type GuardView } from '../view/Guards';
import { Hand3D } from '../view/Hand3D';
import { Mage, type MageStyle } from '../view/Mage';
import { wind } from '../view/Materials';
import { Particles } from '../view/Particles';
import { Pipeline } from '../view/Pipeline';
import { SpellFx } from '../view/SpellFx';

type Phase = 'title' | 'intro' | 'duel' | 'ending' | 'reward' | 'lose' | 'win';
interface GuardActor { view: GuardView; uid: number; card: CardId; attack: number; hurt: number; age: number; gone: number }
const MAGE_POS = [new THREE.Vector3(-1.75, 0, 4.7), new THREE.Vector3(0.7, 0, -4.9)] as const;
const GUARD_POS = [new THREE.Vector3(-0.35, 0, 1.75), new THREE.Vector3(-0.35, 0, -2.3)] as const;
const BEST_KEY = 'arcana-clash-best';
const STATES = ['title', 'active-play', 'clash', 'boss', 'reward', 'lose', 'win'];

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  private readonly pipeline: Pipeline; private readonly arena: Arena; private readonly particles: Particles; private readonly fx: SpellFx; private readonly hand: Hand3D; private readonly hud: Hud; private readonly audio = new Audio();
  private readonly player = new Mage('player');
  private readonly rivals = new Map<MageStyle, Mage>();
  private readonly loop = new Loop((d) => this.update(d), () => this.render());
  private readonly guards: (GuardActor | null)[] = [null, null]; private readonly fallen: { actor: GuardActor; side: Side }[] = [];
  private readonly reveal: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; private revealAge = 9; private revealFor = 0;
  private rng = createSeededRandom(Date.now() & 0xffff); private readonly fxRng = createSeededRandom(9);
  private phase: Phase = 'title'; private phaseAge = 0; private index = 0; private mods: Mods = { ...BASE_MODS }; private duel!: Duel; private offered: Boon[] = []; private taken: string[] = [];
  private banked = 0; private paused = false; private frozen = false; private reduced = false;
  private time = 0; private frame = 0; private hitstop = 0; private trauma = 0; private punch = 0; private energy = 0;
  private width = 0; private height = 0; private dpr = 0; private quality = 1; private slowFrames = 0; private readonly mobile: boolean;
  private press: { slot: number; at: number; long: boolean } | null = null; private readonly cleanup: (() => void)[] = [];
  private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private readonly look = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.mobile = matchMedia('(pointer: coarse)').matches; this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer = createRenderer(canvas); this.renderer.info.autoReset = false; this.renderer.toneMappingExposure = 1.0;
    const pmrem = new THREE.PMREMGenerator(this.renderer); const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    const portraits = renderPortraits(this.renderer, env);
    this.scene.environment = env; this.scene.environmentIntensity = 0.26; this.scene.fog = new THREE.FogExp2('#123038', 0.0125);
    const key = new THREE.DirectionalLight('#ffc98a', 3.4); key.position.set(7, 11, -6.5); key.castShadow = true; key.shadow.mapSize.setScalar(this.mobile ? 1024 : 2048); const cam = key.shadow.camera; cam.left = -10; cam.right = 10; cam.top = 10; cam.bottom = -10; cam.near = 1; cam.far = 34; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
    const fill = new THREE.DirectionalLight('#a9d4e0', 1.15); fill.position.set(-5, 6, 10); this.scene.add(key, fill, new THREE.HemisphereLight('#8cc8d0', '#2c241c', 0.5));
    this.arena = new Arena(this.mobile); this.scene.add(this.arena.group);
    this.player.group.position.copy(MAGE_POS[0]); this.scene.add(this.player.group);
    for (const r of RIVALS) { const m = new Mage(r.id); m.group.position.copy(MAGE_POS[1]); m.group.visible = false; m.group.scale.setScalar(r.id === 'ratri' ? 1.16 : 1.04); this.rivals.set(r.id, m); this.scene.add(m.group); }
    if (this.mobile) { for (const m of [this.player, ...this.rivals.values()]) trimShadows(m.group, 6); this.arena.trimForMobile(); }
    this.face(this.player, MAGE_POS[1]); for (const m of this.rivals.values()) this.face(m, MAGE_POS[0]);
    this.particles = new Particles(this.mobile ? 900 : 1600, this.fxRng); this.scene.add(this.particles.points);
    this.fx = new SpellFx(this.camera, this.particles, this.fxRng, this.mobile); this.scene.add(this.fx.group); this.fx.wardAt(0, MAGE_POS[0]); this.fx.wardAt(1, MAGE_POS[1]);
    this.hand = new Hand3D({ portraits }, this.renderer.capabilities.getMaxAnisotropy());
    this.reveal = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.11), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, alphaTest: 0.3, color: '#d8d8d8', fog: false })); this.reveal.visible = false; this.scene.add(this.reveal);
    this.pipeline = new Pipeline(this.renderer, this.scene, this.camera, this.mobile); this.pipeline.reducedMotion = this.reduced;
    this.hud = new Hud((a) => this.action(a));
    this.toTitle(); this.bindInput(); this.resize(); this.prewarm(); if (import.meta.env.DEV) this.installHooks(); this.publish();
  }

  start(): void { this.loop.start(); }
  dispose(): void { this.loop.stop(); this.audio.dispose(); for (const f of this.cleanup) f(); this.renderer.dispose(); window.__THREE_GAME_DIAGNOSTICS__ = undefined; window.__THREE_GAME_TEST_HOOKS__ = undefined; }
  private face(m: Mage, at: THREE.Vector3): void { m.group.rotation.y = Math.atan2(at.x - m.group.position.x, at.z - m.group.position.z); }
  private get rivalMage(): Mage { return this.rivals.get(RIVALS[this.index].id)!; }
  private mage(side: Side): Mage { return side === 0 ? this.player : this.rivalMage; }

  /** Compile every spell shader up front so the first cast never hitches. */
  private prewarm(): void {
    const from = new THREE.Vector3(0, 1, 2); const to = new THREE.Vector3(0, 1, -2);
    (['fireball', 'meteor', 'ice', 'wave', 'thorn'] as CardId[]).forEach((card, i) => this.fx.launch({ uid: -10 - i, side: 0, card, element: CARDS[card].element, damage: 1, travel: 1, progress: 0.5, windup: 0, splash: false, minor: false, empowered: false }, from, to));
    this.fx.clash(from, 'fire', 'water'); this.fx.lightning(from); this.fx.dispel(from); this.fx.heal(from); this.fx.summon(from, 'fire'); this.fx.impact(from, 'water', 'wave', false); this.fx.impact(from, 'fire', 'meteor', false); this.fx.impact(from, 'water', 'ice', false);
    for (const m of this.rivals.values()) m.group.visible = true; this.pipeline.compile(); this.fx.clear(); this.particles.clear(); for (const [id, m] of this.rivals) m.group.visible = id === RIVALS[this.index].id;
  }

  // --- flow ------------------------------------------------------------------

  private setPhase(p: Phase): void { this.phase = p; this.phaseAge = 0; this.audio.intensity = p === 'duel' ? (this.index === 2 ? 2 : 1) : 0; }
  private clearField(): void { this.fx.clear(); this.particles.clear(); this.pipeline.reset(); for (const g of [...this.guards, ...this.fallen.map((f) => f.actor)]) if (g) { this.scene.remove(g.view.root); disposeTree(g.view.root); } this.guards.fill(null); this.fallen.length = 0; this.reveal.visible = false; this.revealFor = 0; this.hitstop = 0; this.trauma = 0; this.player.setCharge(null); this.player.setPose('idle'); for (const m of this.rivals.values()) { m.setCharge(null); m.setPose('idle'); } }
  private loadDuel(): void { this.clearField(); this.duel = new Duel(RIVALS[this.index], this.rng, { ...this.mods }); for (const [id, m] of this.rivals) m.group.visible = id === RIVALS[this.index].id; this.arena.setMood(RIVALS[this.index].element); this.hud.begin(RIVALS[this.index]); this.hud.threat(null, this.camera); }
  private toTitle(): void { this.index = 0; this.mods = { ...BASE_MODS }; this.taken = []; this.banked = 0; this.paused = false; this.loadDuel(); this.setPhase('title'); this.hud.setVisible(false); this.hand.show = false; this.hud.title(this.best()); }
  private toIntro(): void { this.paused = false; this.loadDuel(); this.setPhase('intro'); this.hud.setVisible(false); this.hand.show = false; this.hud.intro(RIVALS[this.index], this.index); }
  private toDuel(): void { this.setPhase('duel'); this.hud.hideScreen(); this.hud.setVisible(true); this.hand.show = true; }
  private best(): number { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } }
  private toReward(): void { this.setPhase('reward'); this.banked += this.duel.score; const pool = BOONS.filter((b) => !this.taken.includes(b.id)); this.offered = []; while (this.offered.length < 3) this.offered.push(...pool.splice(Math.floor(this.rng() * pool.length), 1)); this.leaveDuel(); this.hud.reward(RIVALS[this.index], this.offered, this.duel); }
  private toLose(): void { this.setPhase('lose'); this.leaveDuel(); this.hud.lose(RIVALS[this.index], this.duel); }
  private toWin(): void { this.setPhase('win'); this.banked += this.duel.score; const record = this.banked > this.best(); if (record) try { localStorage.setItem(BEST_KEY, String(this.banked)); } catch { /* storage can be blocked */ } this.leaveDuel(); this.hud.win(this.banked, record, this.duel); }
  private leaveDuel(): void { this.hud.setVisible(false); this.hud.tip(null); this.hand.show = false; }

  private action(a: string): void {
    this.audio.unlock(); if (a !== 'shuffle') this.audio.ui();
    if (a === 'start' && this.phase === 'title') this.toIntro();
    else if (a === 'retry' && (this.phase === 'lose' || this.paused)) this.toIntro();
    else if (a === 'restart') this.toTitle();
    else if (a === 'pause') this.setPaused(true);
    else if (a === 'resume') this.setPaused(false);
    else if (a === 'mute') { this.audio.setMuted(!this.audio.muted); this.hud.setMuted(this.audio.muted); } else if (a === 'shuffle') { if (this.live() && this.duel.shuffleHand(0)) this.audio.draw(); } else if (a.startsWith('boon:') && this.phase === 'reward') { const boon = this.offered[Number(a.slice(5))]; if (!boon) return; boon.apply(this.mods); this.taken.push(boon.id); this.index += 1; this.toIntro(); }
  }
  private setPaused(on: boolean): void { if (this.phase !== 'duel' || on === this.paused) return; this.paused = on; if (on) this.hud.pause(); else this.hud.hideScreen(); this.hand.show = !on; this.hud.setVisible(!on); this.hud.tip(null); }
  private live(): boolean { return this.phase === 'duel' && !this.paused && !this.frozen && !this.duel.over; }
  private cast(slot: number): void { if (this.live()) this.duel.cast(0, slot); }

  private bindInput(): void {
    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void, target: EventTarget = window) => { target.addEventListener(t, f as EventListener); this.cleanup.push(() => target.removeEventListener(t, f as EventListener)); };
    on('keydown', (e) => { if (e.repeat) return; if (e.code === 'KeyP' || e.code === 'Escape') { this.setPaused(!this.paused); return; } if (e.code === 'KeyM') { this.action('mute'); return; } const n = /^(?:Digit|Numpad)([1-5])$/.exec(e.code); if (n) { if (this.phase === 'reward') this.action(`boon:${Number(n[1]) - 1}`); else this.cast(Number(n[1]) - 1); } else if (e.code === 'KeyR' && this.live()) this.action('shuffle'); });
    const slotAt = (e: PointerEvent): number => { const r = this.canvas.getBoundingClientRect(); return this.live() ? this.hand.pick(e.clientX - r.left, e.clientY - r.top, r.width, r.height) : -1; };
    const hover = (slot: number): void => { this.hand.setHover(slot); this.canvas.style.cursor = slot >= 0 ? 'pointer' : ''; };
    on('pointermove', (e) => { if (e.pointerType === 'mouse') { const s = slotAt(e); hover(s); this.showTip(s); } }, this.canvas);
    on('pointerleave', () => { hover(-1); this.hud.tip(null); }, this.canvas);
    on('pointerdown', (e) => { if (e.button !== 0) return; this.audio.unlock(); const slot = slotAt(e); this.press = slot >= 0 ? { slot, at: performance.now(), long: false } : null; hover(slot); }, this.canvas);
    on('pointerup', (e) => { const p = this.press; this.press = null; if (p && !p.long && slotAt(e) === p.slot) this.cast(p.slot); if (e.pointerType !== 'mouse') { hover(-1); this.hud.tip(null); } }, this.canvas);
    const cancel = (): void => { this.press = null; hover(-1); this.hud.tip(null); }; on('pointercancel', cancel, this.canvas); on('contextmenu', (e) => e.preventDefault(), this.canvas);
    on('blur', () => { cancel(); }); const vis = (): void => { if (document.hidden) this.setPaused(true); this.audio.suspend(document.hidden); }; document.addEventListener('visibilitychange', vis); this.cleanup.push(() => document.removeEventListener('visibilitychange', vis));
  }
  private showTip(slot: number): void { const id = slot >= 0 ? this.duel.sides[0].hand[slot] : null; this.hud.tip(id, slot >= 0 ? this.hand.slotScreen(slot, this.width, this.height).x : 0); }

  // --- events from the rules --------------------------------------------------

  private anchor(side: Side, out: THREE.Vector3): THREE.Vector3 { return out.copy(this.guards[side] ? GUARD_POS[side] : MAGE_POS[side]).setY(this.guards[side] ? 1.5 : 1.65); }
  private shake(n: number): void { if (!this.reduced) this.trauma = Math.min(1, this.trauma + n); }
  private stop(ms: number): void { this.hitstop = Math.max(this.hitstop, ms / 1000); }

  private handle(e: DuelEvent): void {
    const hud = this.hud; const cam = this.camera;
    switch (e.type) {
      case 'cast': {
        const def = CARDS[e.card]; const m = this.mage(e.side); m.setCharge(def.element); this.audio.cast(def.element); m.setPose(def.kind === 'summon' || def.kind === 'heal' ? 'summon' : def.kind === 'ward' ? 'ward' : e.side === 0 ? 'cast' : 'summon');
        if (e.side === 1) { this.reveal.material.map = this.hand.faces.get(e.card)!; this.reveal.material.needsUpdate = true; this.revealAge = 0; this.revealFor = Math.max(0.6, this.duel.spells.at(-1)?.windup ?? 0.6); } else if (def.kind === 'bolt') { m.handPosition(this.a); this.particles.emit({ at: this.a, count: 18, color: ELEMENT_COLOR[def.element].mid, hot: ELEMENT_COLOR[def.element].hot, implode: 1.1, life: 0.2, drag: 0, size: 0.12 }); }
        break;
      }
      case 'launch': {
        const sp = e.spell; const foe = (1 - sp.side) as Side; const g = this.guards[sp.side];
        if (sp.minor && g) { this.a.copy(GUARD_POS[sp.side]).setY(1.7); g.attack = 1; } else { this.mage(sp.side).handPosition(this.a); this.mage(sp.side).setPose('cast'); this.mage(sp.side).setCharge(null); }
        this.fx.launch(sp, this.a, this.anchor(foe, this.b)); if (!sp.minor) this.fx.burst(this.a, sp.element, 14); break;
      }
      case 'end-spell': this.fx.end(e.uid); break;
      case 'clash': {
        this.anchor(0, this.a); this.anchor(1, this.b); this.a.lerp(this.b, THREE.MathUtils.clamp(e.at, 0.12, 0.88)).setY(1.9); const minor = e.a.minor || e.b.minor;
        if (minor) { this.fx.burst(this.a, e.a.element, 18); this.fx.burst(this.a, e.b.element, 18); this.audio.tick(); } else {
          this.fx.clash(this.a, e.a.element, e.b.element); const mine = e.winner?.side === 0; const c = ELEMENT_COLOR[(e.winner ?? e.a).element]; this.pipeline.shockwave(this.a, 1, c.mid, c.hot); this.audio.clash(mine); this.stop(e.advantage ? 110 : 70); this.shake(0.5); this.punch = 1; this.energy = 1;
          if (e.advantage) { this.pipeline.impactFrame(1); hud.banner(mine ? 'แก้ทาง!' : 'ถูกแก้ทาง', mine ? `${CARDS[e.winner!.card].name}ทะลวง แรงขึ้นเป็น ${e.winner!.damage}` : 'ธาตุของคุณแพ้ทาง', mine ? '' : 'bad'); } else hud.pop(this.a, cam, e.winner ? (mine ? 'เหนือกว่า' : 'ต้านไว้บางส่วน') : 'หักล้าง', 'big');
        }
        if (e.winner?.empowered) this.fx.empower(e.winner.uid); break;
      }
      case 'hit': {
        const big = e.card === 'meteor' || e.card === 'wave'; if (e.target === 'guard') this.a.copy(GUARD_POS[e.side]).setY(1.5); else this.a.copy(MAGE_POS[e.side]).setY(1.6);
        if (e.card !== 'lightning') this.fx.impact(this.a, e.element, e.card, e.minor); hud.pop(this.b.copy(this.a).setY(2.9), cam, String(e.damage), `${e.minor ? 'minor' : ''} ${e.strong ? 'big' : ''} ${e.side === 0 ? 'me' : ''}`);
        if (e.minor) this.audio.tick(); else { this.audio.impact(e.element, big); this.shake(e.side === 0 ? 0.5 : 0.32); this.stop(e.damage > 15 ? 85 : 45); this.pipeline.shockwave(this.a, big ? 0.8 : 0.4, ELEMENT_COLOR[e.element].mid, ELEMENT_COLOR[e.element].hot); }
        const g = this.guards[e.side]; if (e.target === 'guard' && g) g.hurt = 1; else if (e.target === 'mage') { this.mage(e.side).setPose('hurt'); if (e.side === 0 && !e.minor) hud.hurt(); } break;
      }
      case 'ward': this.mage(e.side).setPose('ward'); this.mage(e.side).setCharge(null); this.audio.ward(); break;
      case 'block': this.fx.wardHit(e.side); this.a.copy(MAGE_POS[e.side]).setY(1.8); this.fx.burst(this.a, 'arcane', 40); this.audio.block(); hud.pop(this.a, cam, 'กันได้', ''); this.shake(0.2); break;
      case 'reflect': this.a.copy(MAGE_POS[e.side]).setY(1.7); this.fx.wardHit(e.side); this.fx.burst(this.a, 'arcane', 70); this.fx.launch(e.spell, this.a, this.anchor((1 - e.side) as Side, this.b)); this.fx.empower(e.spell.uid); this.pipeline.shockwave(this.a, 1, '#ffca5a', '#fff2c8'); this.pipeline.impactFrame(0); this.audio.reflect(); this.stop(120); this.shake(0.45); this.energy = 1; hud.banner(e.side === 0 ? 'สะท้อนกลับ!' : 'ถูกสะท้อน', '', e.side === 0 ? 'cool' : 'bad'); break;
      case 'summon': { const view = createGuard(e.guard.card); if (this.mobile) trimShadows(view.root, 3); view.root.position.copy(GUARD_POS[e.side]); view.root.rotation.y = e.side === 0 ? Math.PI : 0; view.root.scale.setScalar(0.01); this.scene.add(view.root); this.guards[e.side] = { view, uid: e.guard.uid, card: e.guard.card, attack: 0, hurt: 0, age: 0, gone: 0 }; this.fx.summon(GUARD_POS[e.side], e.guard.element); this.mage(e.side).setCharge(null); this.audio.summon(); this.shake(0.25); this.energy = 0.7; break; }
      case 'guard-down': { const g = this.guards[e.side]; if (g && g.uid === e.uid) { this.guards[e.side] = null; this.fallen.push({ actor: g, side: e.side }); this.a.copy(GUARD_POS[e.side]).setY(1.4); this.fx.burst(this.a, CARDS[g.card].element, 80); this.fx.shards(this.a, '#6d6a5c', g.card === 'golem' ? 18 : 6, 0.6); } break; }
      case 'dispel': this.a.set(0, 2.4, 0); this.fx.dispel(this.a); this.pipeline.blackHole(this.a); this.audio.dispel(); this.shake(0.35); this.mage(e.side).setCharge(null); this.energy = 1; if (e.erased) hud.pop(this.a, cam, `ลบล้าง ${e.erased} เวท`, 'big'); break;
      case 'heal': this.a.copy(MAGE_POS[e.side]).setY(1.5); this.mage(e.side).setCharge(null); if (e.amount > 0) hud.pop(this.b.copy(this.a).setY(3), cam, `+${e.amount}`, 'heal'); if (e.amount !== 4) { this.fx.heal(this.a); this.audio.heal(); } break;
      case 'strike': this.a.copy(MAGE_POS[1 - e.side]).setY(1.4); this.fx.lightning(this.a); this.pipeline.shockwave(this.a, 0.9, '#ffd45a', '#fffbe0'); this.audio.lightning(); this.stop(70); this.shake(0.5); this.mage(e.side).setCharge(null); break;
      case 'draw': if (e.side === 0) this.audio.draw(); break;
      case 'denied': this.hand.deny(e.slot); this.audio.deny(); break;
      case 'surge': hud.banner('มานาเดือดพล่าน', 'มานาของทั้งสองฝ่ายฟื้นเร็วขึ้น', 'cool'); break;
      case 'phase': hud.banner('ราตรีเผยพลังแท้', 'ร่ายถี่ขึ้นและมานาฟื้นไวขึ้น', 'bad'); this.pipeline.impactFrame(2); this.audio.lightning(); this.shake(0.7); this.arena.setMood('fire'); break;
      case 'end': this.setPhase('ending'); this.mage((1 - e.winner) as Side).setPose('down'); this.mage(e.winner).setPose('win'); this.audio.end(e.winner === 0); this.stop(260); this.shake(0.8); this.a.copy(MAGE_POS[1 - e.winner]).setY(1.5); this.fx.burst(this.a, 'arcane', 120); this.pipeline.shockwave(this.a, 1.2, '#ffd27a', '#ffffff'); this.pipeline.impactFrame(2); this.hud.threat(null, cam); this.press = null; break;
      case 'shuffle': break;
    }
  }

  // --- frame -----------------------------------------------------------------

  private update(delta: number): void {
    this.frame += 1; this.resize(); if (this.frozen) { this.publish(); return; }
    this.adapt(delta); if (this.paused) { this.updateHand(delta); this.publish(); return; }
    this.phaseAge += delta;
    if (this.press && !this.press.long && performance.now() - this.press.at > 380) { this.press.long = true; this.showTip(this.press.slot); }
    this.hitstop = Math.max(0, this.hitstop - delta); const scale = this.hitstop > 0 ? 0.06 : this.phase === 'ending' && this.phaseAge < 0.9 ? 0.35 : 1; const dt = delta * scale; this.time += dt;
    if (this.phase === 'duel') this.duel.step(dt);
    this.drain();
    if (this.phase === 'intro' && this.phaseAge > 2.7) this.toDuel();
    if (this.phase === 'ending' && this.phaseAge > 2.3) { if (this.duel.sides[0].hp <= 0) this.toLose(); else if (this.index === RIVALS.length - 1) this.toWin(); else this.toReward(); }
    this.animate(dt, delta);
    this.publish();
  }
  private drain(): void { const list = this.duel.events.splice(0); for (const e of list) this.handle(e); }

  private animate(dt: number, real: number): void {
    const t = this.time; wind.value = this.reduced ? t * 0.3 : t; this.energy = Math.max(0, this.energy - real * 1.4); this.arena.update(dt, t, this.energy); this.player.update(dt, t); this.rivalMage.update(dt, t + 2);
    this.guards.forEach((g) => { if (g) { this.tickGuard(g, dt, t); const s = THREE.MathUtils.clamp((g.age - 0.12) / 0.5, 0.01, 1); g.view.root.scale.setScalar(s * (1 + Math.sin(s * Math.PI) * 0.18) * 0.92); } });
    for (let i = this.fallen.length - 1; i >= 0; i -= 1) { const { actor } = this.fallen[i]; actor.gone += dt; this.tickGuard(actor, dt, t); const k = 1 - actor.gone / 0.45; actor.view.root.scale.set(0.92 * (1 + (1 - k) * 0.4), Math.max(0.01, k * 0.92), 0.92 * (1 + (1 - k) * 0.4)); if (k <= 0) { this.scene.remove(actor.view.root); disposeTree(actor.view.root); this.fallen.splice(i, 1); } }
    this.fx.update(dt, t, this.duel.spells, [this.duel.sides[0].ward != null, this.duel.sides[1].ward != null]); this.particles.update(dt); this.pipeline.update(real, t);
    this.updateCamera(real); this.updateReveal(dt); this.updateHand(real);
    if (this.phase === 'duel') { this.hud.update(this.duel, real, this.banked); this.updateThreat(); }
  }
  private tickGuard(g: GuardActor, dt: number, t: number): void { g.age += dt; g.attack = Math.max(0, g.attack - dt * 2.6); g.hurt = Math.max(0, g.hurt - dt * 3.5); g.view.update(t, Math.sin(g.attack * Math.PI) * (g.attack > 0 ? 1 : 0), g.hurt); }

  private updateReveal(dt: number): void {
    this.revealAge += dt; const k = this.revealAge / Math.max(0.01, this.revealFor); const on = k < 1.12 && this.revealFor > 0 && (this.phase === 'duel' || this.phase === 'ending'); this.reveal.visible = on; if (!on) return;
    const grow = THREE.MathUtils.smoothstep(k, 0, 0.22); const burn = THREE.MathUtils.smoothstep(k, 0.92, 1.12); this.reveal.position.set(MAGE_POS[1].x + 1.75, 3.05 + grow * 0.35, MAGE_POS[1].z + 1); this.reveal.quaternion.copy(this.camera.quaternion); this.reveal.rotateY((1 - grow) * Math.PI); this.reveal.scale.setScalar((0.3 + grow * 0.7) * (1 + burn * 0.5)); this.reveal.material.opacity = 1 - burn;
  }

  private updateThreat(): void {
    const sp = this.duel.threat(0); if (!sp) { this.hud.threat(null, this.camera); return; } const revealed = sp.windup > 0; if (revealed || !this.fx.boltPosition(sp.uid, this.a)) this.a.copy(this.reveal.position).setY(this.reveal.position.y - 2.5); else this.a.y += 0.5; this.hud.threat({ card: sp.card, eta: this.duel.eta(sp), world: this.a, revealed }, this.camera);
  }
  private counterFlags(): boolean[] { const threat = this.phase === 'duel' ? this.duel.threat(0) : null; const me = this.duel.sides[0]; return me.hand.map((id) => { if (!id || !threat) return false; const d = CARDS[id]; if (d.kind === 'ward') return !me.ward && this.duel.eta(threat) < this.mods.perfect + 0.16; return d.kind === 'bolt' && beats(d.element, threat.element) && this.duel.eta(threat) > 0.35; }); }
  private updateHand(dt: number): void { this.hand.update(dt, this.time, { cards: this.duel.sides[0].hand, mana: this.duel.sides[0].mana, counters: this.counterFlags() }); }

  private updateCamera(dt: number): void {
    const cam = this.camera; const portrait = cam.aspect < 1; const t = this.time; this.trauma = Math.max(0, this.trauma - dt * 1.5); this.punch = Math.max(0, this.punch - dt * 3);
    let fov = portrait ? 54 : 41; const sway = this.reduced ? 0 : 1;
    if (portrait) { this.a.set(0.1 + Math.sin(t * 0.3) * 0.12 * sway, 5.3, 13.2); this.look.set(-0.5, 0.75, -2); } else { this.a.set(1.5 + Math.sin(t * 0.3) * 0.16 * sway, 3.75, 11.6); this.look.set(-0.25, 0.85, -2.5); }
    if (this.phase === 'title') { const a = Math.sin(t * 0.12) * 0.35 * sway + 0.42; const r = portrait ? 15 : 12.5; this.a.set(Math.sin(a) * r, 3.2, Math.cos(a) * r); this.look.set(0, portrait ? 2.4 : 2.1, 0); fov = portrait ? 52 : 38; }
    if (this.phase === 'intro') { const p = MAGE_POS[1]; const k = Math.min(1, this.phaseAge / 2.7); this.a.set(p.x - 1.5 + k * 0.9, 2.1, p.z + (portrait ? 7.4 : 5.9) - k * 0.6); this.look.set(p.x, portrait ? 1.35 : 1.75, p.z); fov = 36; }
    const first = this.phaseAge < 0.02 || this.frame < 3; const ease = first && (this.phase === 'title' || this.phase === 'intro') ? 1 : 1 - Math.exp(-dt * 5);
    this.camPos.lerp(this.a, ease); this.camLook.lerp(this.look, ease); cam.position.copy(this.camPos); const s = this.trauma * this.trauma; const n = (k: number): number => Math.sin(t * 61 * k + k * 9) * Math.sin(t * 37 + k * 5); cam.position.x += n(1) * s * 0.4; cam.position.y += n(1.3) * s * 0.35; cam.lookAt(this.camLook); cam.rotation.z += n(1.7) * s * 0.035; this.fov += (fov - this.fov) * ease; const f = this.fov - this.punch * this.punch * 3.2 * sway; if (Math.abs(cam.fov - f) > 0.001) { cam.fov = f; cam.updateProjectionMatrix(); }
  }
  private readonly camPos = new THREE.Vector3(0, 3, 12); private readonly camLook = new THREE.Vector3(); private fov = 41;

  private render(): void { this.pipeline.render(this.hand.scene, this.hand.camera); }

  /** Step resolution down when the device cannot hold frame rate. */
  private adapt(delta: number): void { if (this.phase !== 'duel') return; this.slowFrames = Math.max(0, this.slowFrames + (delta > 0.028 ? 1 : -0.5)); if (this.slowFrames > 50 && this.quality > 0.55) { this.quality -= 0.15; this.slowFrames = 0; } }
  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth); const h = Math.max(1, this.canvas.clientHeight); const dpr = Math.min(window.devicePixelRatio || 1, this.mobile ? 1.75 : 2) * this.quality; if (w === this.width && h === this.height && dpr === this.dpr) return;
    this.width = w; this.height = h; this.dpr = dpr; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.pipeline.resize(w, h, dpr); this.particles.material.uniforms.uPx.value = h * dpr * 1.3; this.hand.resize(w, h); this.hud.setHandHeight(this.hand.handHeight(h));
  }

  // --- diagnostics and deterministic hooks ------------------------------------

  private installHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (v) => { this.rng = createSeededRandom(v); },
      setState: (name) => {
        if (!STATES.includes(name) && !(name.startsWith('vfx-') && name.slice(4) in CARDS)) throw new Error(`Unknown test state: ${name}`);
        this.frozen = false; this.toTitle(); this.hud.hideScreen(); if (name === 'title') this.hud.title(0);
        else {
          this.index = name === 'boss' || name === 'win' ? 2 : 0; this.loadDuel(); this.toDuel(); const d = this.duel; const step = (n: number): void => { for (let i = 0; i < n; i += 1) { this.frame += 1; d.step(1 / 60); this.drain(); this.time += 1 / 60; this.phaseAge += 1 / 60; this.animate(1 / 60, 1 / 60); } };
          step(30); d.sides[0].mana = 10;
          if (name === 'active-play' || name === 'boss') { d.sides[0].hand[0] = 'naga'; d.cast(0, 0); step(50); d.sides[1].mana = 10; if (name === 'boss') { d.sides[1].hand[1] = 'phoenix'; d.cast(1, 1); step(80); } d.sides[1].mana = 10; d.sides[1].hand[0] = 'fireball'; d.cast(1, 0); d.sides[0].hand[1] = 'ice'; d.sides[0].mana = 8; step(name === 'boss' ? 75 : 95); } else if (name.startsWith('vfx-')) { d.sides[1].mana = 0; d.sides[0].hand[0] = name.slice(4) as CardId; d.cast(0, 0); step(12); } else if (name === 'clash') { const sp = (side: Side, card: CardId): Spell => ({ uid: 900 + side, side, card, element: CARDS[card].element, damage: 11, travel: 1.7, progress: 0.3, windup: 0, splash: false, minor: false, empowered: false }); for (const x of [sp(0, 'ice'), sp(1, 'fireball')]) { d.spells.push(x); d.events.push({ type: 'launch', spell: x }); } step(24); } else if (name === 'lose') { d.lastHitBy = 'fireball'; this.toLose(); } else if (name === 'reward') this.toReward(); else this.toWin();
          if (name === 'lose' || name === 'reward' || name === 'win') step(40);
        }
        this.animate(0, 1); this.render(); this.publish(); return { state: name };
      },
      setPausedForScreenshot: (p) => { this.frozen = p; },
      setReducedMotion: (on) => { this.reduced = on; this.pipeline.reducedMotion = on; if (on) this.pipeline.reset(); this.trauma = 0; this.render(); this.publish(); },
      hideDebugUi: () => { /* the game ships no debug UI */ },
    };
  }
  private publish(): void {
    if (!import.meta.env.DEV) return;
    const i = this.renderer.info; const d = this.duel;
    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame, elapsed: d.time, score: this.banked + (this.phase === 'duel' || this.phase === 'ending' ? d.score : 0), targetScore: 0, complete: this.phase === 'win', phase: this.paused ? 'paused' : this.phase, duelIndex: this.index,
      player: { hp: d.sides[0].hp, mana: d.sides[0].mana, hand: [...d.sides[0].hand] }, rival: { hp: d.sides[1].hp }, counters: d.counters, perfects: d.perfects,
      suggestion: this.phase === 'duel' ? botMove(d, 'expert', () => 0.9) : null, handPoints: [0, 1, 2, 3, 4].map((s) => this.hand.slotScreen(s, this.width, this.height)),
      renderer: { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures }, canvas: { clientWidth: this.width, clientHeight: this.height, width: this.canvas.width, height: this.canvas.height, dpr: this.dpr },
    };
  }
}

/** Phones: only the largest pieces of a character cast shadows. */
function trimShadows(root: THREE.Object3D, keep: number): void {
  const casters: { mesh: THREE.Mesh; size: number }[] = [];
  root.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh || !mesh.castShadow) return; mesh.geometry.computeBoundingSphere(); casters.push({ mesh, size: mesh.geometry.boundingSphere?.radius ?? 0 }); });
  casters.sort((a, b) => b.size - a.size).slice(keep).forEach((c) => { c.mesh.castShadow = false; });
}
