import { BASE_MODS, type Mods } from '../data/boons';
import { CARDS, FULL_DECK, beats, type CardId, type Element } from '../data/cards';
import type { RivalDef } from '../data/rivals';

export type Side = 0 | 1; // 0 = player, 1 = rival
export const HAND_SIZE = 5;
export const MAX_MANA = 10;
export const WARD_TIME = 2.6;
export const SURGE_AT = 75;
const PLAYER_WINDUP = 0.16;
const STRONG = 2.5;

export interface Guard { uid: number; card: CardId; element: Element; hp: number; maxHp: number; timer: number }
export interface Spell {
  uid: number;
  side: Side;
  card: CardId;
  element: Element;
  damage: number;
  travel: number;
  progress: number;
  windup: number;
  splash: boolean;
  minor: boolean; // a guard's basic attack
  empowered: boolean;
}
export interface SideState {
  hp: number;
  maxHp: number;
  mana: number;
  regen: number;
  slow: number;
  hand: (CardId | null)[];
  drawIn: number[];
  queue: CardId[];
  ward: { left: number; age: number } | null;
  guard: Guard | null;
  shuffleCd: number;
}

export type DuelEvent =
  | { type: 'cast'; side: Side; card: CardId; slot: number }
  | { type: 'launch'; spell: Spell }
  | { type: 'clash'; at: number; winner: Spell | null; a: Spell; b: Spell; advantage: boolean }
  | { type: 'hit'; side: Side; target: 'mage' | 'guard'; damage: number; element: Element; card: CardId; minor: boolean; strong: boolean }
  | { type: 'end-spell'; uid: number }
  | { type: 'ward'; side: Side }
  | { type: 'block'; side: Side; element: Element }
  | { type: 'reflect'; side: Side; spell: Spell }
  | { type: 'summon'; side: Side; guard: Guard }
  | { type: 'guard-down'; side: Side; uid: number }
  | { type: 'dispel'; side: Side; erased: number }
  | { type: 'heal'; side: Side; amount: number }
  | { type: 'strike'; side: Side }
  | { type: 'draw'; side: Side; slot: number }
  | { type: 'shuffle'; side: Side }
  | { type: 'denied'; slot: number }
  | { type: 'surge' }
  | { type: 'phase' }
  | { type: 'end'; winner: Side };

/** Pure duel rules: no rendering, no timers, no Math.random, so it can be simulated headlessly. */
export class Duel {
  readonly sides: [SideState, SideState];
  readonly spells: Spell[] = [];
  readonly events: DuelEvent[] = [];
  time = 0;
  over = false;
  phaseTwo = false;
  /** Kill/score context for the result screen. */
  lastHitBy: CardId | null = null;
  score = 0;
  combo = 0;
  bestCombo = 0;
  counters = 0;
  perfects = 0;
  private uid = 1;
  private think: number;
  private surged = false;
  private readonly judged = new Set<number>();

  constructor(
    readonly rival: RivalDef,
    private readonly rng: () => number,
    readonly mods: Mods = BASE_MODS,
  ) {
    this.sides = [
      this.makeSide(mods.maxHp, mods.regen, FULL_DECK, mods.startMana),
      this.makeSide(rival.hp, rival.regen, rival.deck, 3),
    ];
    this.think = rival.think + 0.8;
  }

  private makeSide(hp: number, regen: number, deck: readonly CardId[], mana: number): SideState {
    const queue = this.shuffled(deck);
    // The opening hand always holds an attack so the first decision is never empty.
    if (!queue.slice(0, HAND_SIZE).some((id) => CARDS[id].kind === 'bolt')) {
      const i = queue.findIndex((id) => CARDS[id].kind === 'bolt');
      [queue[0], queue[i]] = [queue[i], queue[0]];
    }
    return {
      hp, maxHp: hp, mana, regen, slow: 0, hand: queue.splice(0, HAND_SIZE), drawIn: new Array<number>(HAND_SIZE).fill(0),
      queue, ward: null, guard: null, shuffleCd: 0,
    };
  }

  private shuffled(deck: readonly CardId[]): CardId[] {
    const out = [...deck];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  canCast(side: Side, slot: number): boolean {
    const s = this.sides[side];
    const id = s.hand[slot];
    return !this.over && id != null && s.mana >= CARDS[id].cost;
  }

  cast(side: Side, slot: number): boolean {
    const s = this.sides[side];
    const id = s.hand[slot];
    if (!this.canCast(side, slot) || id == null) {
      if (side === 0 && id != null && !this.over) this.events.push({ type: 'denied', slot });
      return false;
    }
    const def = CARDS[id];
    s.mana -= def.cost;
    s.hand[slot] = null;
    s.drawIn[slot] = 0.55;
    s.queue.push(id);
    this.events.push({ type: 'cast', side, card: id, slot });
    const reactive = def.kind === 'ward' || def.kind === 'dispel';
    this.spells.push({
      uid: this.uid++, side, card: id, element: def.element, damage: def.power, travel: def.travel, progress: 0,
      windup: side === 0 || reactive ? PLAYER_WINDUP : this.rival.windup, splash: def.splash ?? false, minor: false, empowered: false,
    });
    return true;
  }

  shuffleHand(side: Side): boolean {
    const s = this.sides[side];
    if (this.over || s.mana < 1 || s.shuffleCd > 0) return false;
    s.mana -= 1;
    s.shuffleCd = 4;
    for (let i = 0; i < HAND_SIZE; i += 1) {
      const id = s.hand[i];
      if (id) s.queue.push(id);
      s.hand[i] = null;
      s.drawIn[i] = 0.15 + i * 0.07;
    }
    this.events.push({ type: 'shuffle', side });
    return true;
  }

  /** Incoming enemy spell that will land first, including one still being revealed. */
  threat(side: Side): Spell | null {
    let best: Spell | null = null;
    let bestEta = Infinity;
    for (const sp of this.spells) {
      if (sp.side === side || CARDS[sp.card].kind === 'heal' || CARDS[sp.card].kind === 'ward' || CARDS[sp.card].kind === 'dispel') continue;
      if (CARDS[sp.card].kind === 'summon' && !sp.minor) continue;
      if (sp.minor) continue;
      const eta = this.eta(sp);
      if (eta < bestEta) { best = sp; bestEta = eta; }
    }
    return best;
  }

  eta(sp: Spell): number {
    return Math.max(0, sp.windup) + (1 - sp.progress) * sp.travel;
  }

  step(dt: number): void {
    if (this.over) return;
    this.time += dt;
    if (!this.surged && this.time > SURGE_AT) { this.surged = true; this.events.push({ type: 'surge' }); }
    const surge = this.surged ? 1.6 : 1;
    for (const side of [0, 1] as Side[]) {
      const s = this.sides[side];
      s.slow = Math.max(0, s.slow - dt);
      s.shuffleCd = Math.max(0, s.shuffleCd - dt);
      s.mana = Math.min(MAX_MANA, s.mana + s.regen * surge * (s.slow > 0 ? 0.5 : 1) * dt);
      if (s.ward) {
        s.ward.left -= dt;
        s.ward.age += dt;
        if (s.ward.left <= 0) s.ward = null;
      }
      for (let i = 0; i < HAND_SIZE; i += 1) {
        if (s.hand[i] != null) continue;
        s.drawIn[i] -= dt;
        if (s.drawIn[i] <= 0) {
          s.hand[i] = s.queue.shift() ?? null;
          this.events.push({ type: 'draw', side, slot: i });
        }
      }
      const g = s.guard;
      if (g) {
        g.timer -= dt;
        if (g.timer <= 0) {
          const def = CARDS[g.card];
          g.timer += def.period ?? 3;
          const bolt: Spell = {
            uid: this.uid++, side, card: g.card, element: g.element, damage: def.power, travel: def.travel, progress: 0.12,
            windup: 0, splash: false, minor: true, empowered: false,
          };
          this.spells.push(bolt);
          this.events.push({ type: 'launch', spell: bolt });
        }
      }
    }
    this.stepSpells(dt);
    this.stepRival(dt);
  }

  private stepSpells(dt: number): void {
    for (const sp of [...this.spells]) {
      if (!this.spells.includes(sp)) continue;
      if (sp.windup > 0) {
        sp.windup -= dt;
        if (sp.windup <= 0) this.release(sp);
        continue;
      }
      sp.progress += dt / sp.travel;
    }
    this.resolveClashes();
    for (const sp of [...this.spells]) {
      if (this.spells.includes(sp) && sp.windup <= 0 && sp.progress >= 1) this.land(sp);
      if (this.over) return;
    }
  }

  private release(sp: Spell): void {
    const def = CARDS[sp.card];
    const me = this.sides[sp.side];
    const foe = (1 - sp.side) as Side;
    if (def.kind === 'bolt') {
      this.events.push({ type: 'launch', spell: sp });
      return;
    }
    this.remove(sp);
    if (def.kind === 'ward') {
      me.ward = { left: WARD_TIME, age: 0 };
      this.events.push({ type: 'ward', side: sp.side });
    } else if (def.kind === 'heal') {
      this.heal(sp.side, def.power);
    } else if (def.kind === 'summon') {
      if (me.guard) this.events.push({ type: 'guard-down', side: sp.side, uid: me.guard.uid });
      const hp = Math.round((def.hp ?? 10) * (sp.side === 0 ? this.mods.guardHp : 1));
      me.guard = { uid: this.uid++, card: sp.card, element: sp.element, hp, maxHp: hp, timer: 1.3 };
      this.events.push({ type: 'summon', side: sp.side, guard: me.guard });
    } else if (def.kind === 'dispel') {
      const gone = this.spells.filter((o) => o.side === foe);
      for (const o of gone) this.remove(o);
      const major = gone.filter((o) => !o.minor).length;
      me.mana = Math.min(MAX_MANA, me.mana + major);
      if (sp.side === 0 && major > 0) this.reward(120 * major);
      this.events.push({ type: 'dispel', side: sp.side, erased: gone.length });
    } else if (def.kind === 'strike') {
      this.events.push({ type: 'strike', side: sp.side });
      if (this.sides[foe].ward) {
        this.sides[foe].ward = null;
        this.events.push({ type: 'block', side: foe, element: 'arcane' });
        if (foe === 0) this.reward(80);
      } else {
        this.damageMage(foe, sp.damage, sp, false);
      }
    }
  }

  private resolveClashes(): void {
    for (let guard = 0; guard < 12; guard += 1) {
      let pair: [Spell, Spell] | null = null;
      let depth = 0;
      for (const a of this.spells) {
        if (a.side !== 0 || a.windup > 0) continue;
        for (const b of this.spells) {
          if (b.side !== 1 || b.windup > 0) continue;
          const overlap = a.progress + b.progress - 1;
          if (overlap >= 0 && (!pair || overlap > depth)) { pair = [a, b]; depth = overlap; }
        }
      }
      if (!pair) return;
      this.clash(pair[0], pair[1]);
    }
  }

  private clash(a: Spell, b: Spell): void {
    const ka = beats(a.element, b.element) ? STRONG : 1;
    const kb = beats(b.element, a.element) ? STRONG : 1;
    const pa = a.damage * ka;
    const pb = b.damage * kb;
    const at = a.progress;
    let winner: Spell | null = null;
    let advantage = false;
    if (Math.abs(pa - pb) < 1.5) {
      this.remove(a);
      this.remove(b);
      if (!b.minor && !a.minor) this.reward(60);
    } else {
      const aWins = pa > pb;
      const w = aWins ? a : b;
      const l = aWins ? b : a;
      winner = w;
      advantage = (aWins ? ka : kb) > 1;
      if (advantage) {
        if (!l.minor) {
          w.damage = Math.round(w.damage * (w.side === 0 ? this.mods.clash : 1.35));
          w.empowered = true;
        }
      } else {
        w.damage = Math.max(2, Math.round(w.damage - l.damage * (aWins ? kb : ka)));
      }
      this.remove(l);
      if (w.side === 0 && !l.minor && !w.minor) {
        if (advantage) this.counters += 1;
        this.reward(advantage ? 200 : 90);
      }
    }
    this.events.push({ type: 'clash', at, winner, a, b, advantage });
  }

  private land(sp: Spell): void {
    const foe = (1 - sp.side) as Side;
    const t = this.sides[foe];
    if (t.ward) {
      if (sp.minor) {
        this.remove(sp);
        this.events.push({ type: 'block', side: foe, element: sp.element });
        return;
      }
      const perfect = t.ward.age <= (foe === 0 ? this.mods.perfect : 0.3);
      t.ward = null;
      this.remove(sp);
      if (perfect) {
        const back: Spell = { ...sp, uid: this.uid++, side: foe, progress: 0.02, windup: 0, empowered: true, travel: sp.travel * 0.7 };
        this.spells.push(back);
        this.events.push({ type: 'reflect', side: foe, spell: back });
        if (foe === 0) { this.perfects += 1; this.reward(260); }
      } else {
        this.events.push({ type: 'block', side: foe, element: sp.element });
        if (foe === 0) this.reward(50);
      }
      return;
    }
    this.remove(sp);
    if (t.guard) {
      const strong = beats(sp.element, t.guard.element);
      const dmg = Math.round(sp.damage * (strong ? 1.5 : 1));
      t.guard.hp -= dmg;
      this.events.push({ type: 'hit', side: foe, target: 'guard', damage: dmg, element: sp.element, card: sp.card, minor: sp.minor, strong });
      if (t.guard.hp <= 0) {
        this.events.push({ type: 'guard-down', side: foe, uid: t.guard.uid });
        t.guard = null;
        if (sp.side === 0) this.reward(100);
      }
      if (sp.splash) this.damageMage(foe, Math.round(sp.damage * 0.5), sp, false);
    } else {
      this.damageMage(foe, sp.damage, sp, sp.empowered);
    }
    if (sp.card === 'thorn' && !sp.minor && !this.over) this.heal(sp.side, 4);
  }

  private damageMage(side: Side, damage: number, sp: Spell, strong: boolean): void {
    const s = this.sides[side];
    s.hp = Math.max(0, s.hp - damage);
    if (sp.card === 'ice') s.slow = 3;
    this.events.push({ type: 'hit', side, target: 'mage', damage, element: sp.element, card: sp.card, minor: sp.minor, strong });
    if (side === 0) { if (!sp.minor) this.combo = 0; this.lastHitBy = sp.card; } else this.score += damage * 10;
    if (side === 1 && this.rival.phaseTwo && !this.phaseTwo && s.hp > 0 && s.hp <= s.maxHp / 2) {
      this.phaseTwo = true;
      s.regen *= 1.25;
      s.ward = { left: WARD_TIME, age: 1 };
      this.events.push({ type: 'phase' }, { type: 'ward', side: 1 });
    }
    if (s.hp <= 0) {
      this.over = true;
      if (side === 1) this.score += Math.round(this.sides[0].hp * 20 + Math.max(0, 120 - this.time) * 8);
      this.events.push({ type: 'end', winner: (1 - side) as Side });
    }
  }

  private heal(side: Side, amount: number): void {
    const s = this.sides[side];
    const real = Math.min(amount, s.maxHp - s.hp);
    s.hp += real;
    this.events.push({ type: 'heal', side, amount: real });
  }

  private reward(points: number): void {
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.score += Math.round(points * (1 + Math.min(this.combo - 1, 8) * 0.25));
  }

  private remove(sp: Spell): void {
    const i = this.spells.indexOf(sp);
    if (i >= 0) this.spells.splice(i, 1);
    this.events.push({ type: 'end-spell', uid: sp.uid });
  }

  // --- Rival decisions -----------------------------------------------------

  private stepRival(dt: number): void {
    if (this.over) return;
    const r = this.rival;
    const me = this.sides[1];
    const boost = this.phaseTwo ? 0.7 : 1;
    // Reactions: judge each player spell exactly once, partway through its flight.
    const threat = this.threat(1);
    if (threat && threat.windup <= 0 && !this.judged.has(threat.uid)) {
      const eta = this.eta(threat);
      const wardSlot = this.findSlot(1, (id) => id === 'ward');
      if (eta < 0.75) {
        this.judged.add(threat.uid);
        if (wardSlot >= 0 && !me.ward && this.rng() < r.wardChance) this.cast(1, wardSlot);
      } else if (!this.judged.has(-threat.uid)) {
        this.judged.add(-threat.uid);
        const slot = this.findSlot(1, (id) => CARDS[id].kind === 'bolt' && beats(CARDS[id].element, threat.element));
        if (slot >= 0 && this.rng() < r.counterChance) {
          this.cast(1, slot);
          const mine = this.spells[this.spells.length - 1];
          mine.windup = Math.min(mine.windup, 0.4);
          this.think = r.think;
          return;
        }
      }
    }
    this.think -= dt;
    if (this.think > 0) return;
    this.think = r.think * boost * (0.75 + this.rng() * 0.6);
    const options: { slot: number; weight: number }[] = [];
    me.hand.forEach((id, slot) => {
      if (!id || !this.canCast(1, slot)) return;
      const def = CARDS[id];
      let weight = 0;
      if (def.kind === 'bolt') weight = 1 + def.cost * 0.25;
      else if (def.kind === 'strike') weight = 1;
      else if (def.kind === 'summon') weight = me.guard ? 0 : 1.8;
      else if (def.kind === 'heal') weight = me.hp < me.maxHp * 0.65 ? 2.2 : 0;
      else if (def.kind === 'dispel') weight = this.spells.filter((s) => s.side === 0 && !s.minor).length * 1.5;
      if (weight > 0) options.push({ slot, weight });
    });
    if (options.length === 0) {
      // A hand with nothing playable at high mana is dead weight: cycle it.
      if (me.mana > 7) this.shuffleHand(1);
      return;
    }
    let roll = this.rng() * options.reduce((sum, o) => sum + o.weight, 0);
    for (const o of options) {
      roll -= o.weight;
      if (roll <= 0) { this.cast(1, o.slot); return; }
    }
  }

  private findSlot(side: Side, test: (id: CardId) => boolean): number {
    return this.sides[side].hand.findIndex((id, slot) => id != null && test(id) && this.canCast(side, slot));
  }
}
