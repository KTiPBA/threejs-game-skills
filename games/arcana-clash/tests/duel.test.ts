import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BASE_MODS } from '../src/data/boons';
import { CARDS, type CardId } from '../src/data/cards';
import { RIVALS } from '../src/data/rivals';
import { Duel, type DuelEvent, type Side } from '../src/sim/Duel';
import { createSeededRandom } from '../src/utils/random';

/** A duel whose rival never acts on its own, so each rule is tested alone. */
function setup(): Duel {
  const d = new Duel({ ...RIVALS[0], think: 1e9, counterChance: 0, wardChance: 0 }, createSeededRandom(1), { ...BASE_MODS });
  d.sides[1].regen = 0; d.sides[1].mana = 0;
  return d;
}
function play(d: Duel, side: Side, card: CardId): void { d.sides[side].hand[0] = card; d.sides[side].mana = 10; assert.ok(d.cast(side, 0)); }
function run(d: Duel, seconds: number): DuelEvent[] { const out: DuelEvent[] = []; for (let i = 0; i < seconds * 120; i += 1) { if (side1Idle(d)) d.sides[1].mana = 0; d.step(1 / 120); out.push(...d.events.splice(0)); } return out; }
const side1Idle = (d: Duel): boolean => !d.spells.some((s) => s.side === 1 && s.windup > 0);

test('a spell costs mana, is replaced in hand and damages the rival', () => {
  const d = setup(); play(d, 0, 'fireball');
  assert.equal(d.sides[0].mana, 10 - CARDS.fireball.cost); assert.equal(d.sides[0].hand[0], null);
  run(d, 4); assert.equal(d.sides[1].hp, d.sides[1].maxHp - CARDS.fireball.power); assert.notEqual(d.sides[0].hand[0], null);
});

test('casting without enough mana is refused and spends nothing', () => {
  const d = setup(); d.sides[0].hand[0] = 'meteor'; d.sides[0].mana = 1;
  assert.equal(d.cast(0, 0), false); assert.equal(d.sides[0].mana, 1); assert.equal(d.sides[0].hand[0], 'meteor'); assert.equal(d.events[0].type, 'denied');
});

test('the countering element wins the clash and lands stronger', () => {
  const d = setup(); play(d, 1, 'fireball'); play(d, 0, 'ice'); const events = run(d, 4);
  const clash = events.find((e) => e.type === 'clash'); assert.ok(clash && clash.type === 'clash'); assert.equal(clash.winner?.side, 0); assert.equal(clash.advantage, true);
  assert.equal(d.sides[0].hp, d.sides[0].maxHp); assert.ok(d.sides[1].maxHp - d.sides[1].hp > CARDS.ice.power); assert.equal(d.counters, 1);
});

test('a ward raised just before impact reflects, an early ward only blocks', () => {
  const late = setup(); play(late, 1, 'fireball'); let guard = 0;
  while (guard++ < 2000) { const t = late.threat(0); if (t && late.eta(t) < 0.4) break; late.step(1 / 120); }
  play(late, 0, 'ward'); const a = run(late, 4); assert.ok(a.some((e) => e.type === 'reflect')); assert.equal(late.sides[0].hp, late.sides[0].maxHp); assert.ok(late.sides[1].hp < late.sides[1].maxHp);
  const early = setup(); play(early, 1, 'fireball'); guard = 0;
  while (guard++ < 2000) { const t = early.threat(0); if (t && early.eta(t) < 1.5) break; early.step(1 / 120); }
  play(early, 0, 'ward'); const b = run(early, 4); assert.ok(b.some((e) => e.type === 'block')); assert.ok(!b.some((e) => e.type === 'reflect')); assert.equal(early.sides[1].hp, early.sides[1].maxHp);
});

test('a guard stands in front of its mage', () => {
  const d = setup(); play(d, 1, 'golem'); run(d, 2); assert.ok(d.sides[1].guard); const hp = d.sides[1].guard!.hp;
  play(d, 0, 'fireball'); run(d, 3); assert.equal(d.sides[1].hp, d.sides[1].maxHp); assert.ok(!d.sides[1].guard || d.sides[1].guard.hp < hp);
});

test('dispel erases enemy spells in flight', () => {
  const d = setup(); play(d, 1, 'meteor'); run(d, 1.2); play(d, 0, 'dispel'); const e = run(d, 4);
  assert.ok(e.some((x) => x.type === 'dispel' && x.erased >= 1)); assert.equal(d.sides[0].hp, d.sides[0].maxHp);
});

test('the duel ends once and then stops accepting input', () => {
  const d = setup(); d.sides[1].hp = 1; play(d, 0, 'fireball'); const e = run(d, 5);
  assert.equal(e.filter((x) => x.type === 'end').length, 1); d.sides[0].mana = 10; assert.equal(d.canCast(0, 1), false);
});

test('the same seed always gives the same duel', () => {
  const go = (): string => { const d = new Duel(RIVALS[2], createSeededRandom(77), { ...BASE_MODS }); for (let i = 0; i < 3600; i += 1) { d.step(1 / 60); d.events.length = 0; } return JSON.stringify([d.sides[0].hp, d.sides[1].mana, d.time]); };
  assert.equal(go(), go());
});
