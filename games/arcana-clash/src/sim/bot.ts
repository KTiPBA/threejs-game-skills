import { CARDS, beats } from '../data/cards';
import type { Duel } from './Duel';

/** Scripted players used for balance simulation and the browser playtest. */
export type BotSkill = 'masher' | 'average' | 'expert';

export function botMove(duel: Duel, skill: BotSkill, rng: () => number): number | null {
  const me = duel.sides[0];
  const slots = me.hand.map((id, slot) => ({ id, slot })).filter((h) => h.id && duel.canCast(0, h.slot));
  if (slots.length === 0) return null;
  if (skill === 'masher') return slots[Math.floor(rng() * slots.length)].slot;
  const miss = skill === 'average' ? 0.45 : 0.08;
  const threat = duel.threat(0);
  if (threat && rng() > miss) {
    const counter = slots.find((h) => CARDS[h.id!].kind === 'bolt' && beats(CARDS[h.id!].element, threat.element));
    const eta = duel.eta(threat);
    if (counter && threat.windup < 0.1) return counter.slot;
    const ward = slots.find((h) => h.id === 'ward');
    if (ward && eta < 0.55 && !me.ward) return ward.slot;
    if (eta > 0.6 && (counter || ward)) return null;
  }
  const reserve = skill === 'expert' ? 4 : 2;
  const pick = slots.find((h) => {
    const def = CARDS[h.id!];
    if (def.kind === 'summon') return !me.guard;
    if (def.kind === 'heal') return me.hp < me.maxHp - 12;
    if (def.kind === 'bolt' || def.kind === 'strike') return me.mana >= def.cost + reserve;
    return false;
  });
  return pick ? pick.slot : null;
}
