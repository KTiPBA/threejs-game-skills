import { BASE_MODS } from '../src/data/boons';
import { RIVALS } from '../src/data/rivals';
import { botMove, type BotSkill } from '../src/sim/bot';
import { Duel } from '../src/sim/Duel';
import { createSeededRandom } from '../src/utils/random';

const N = Number(process.argv[2] ?? 300);
const react: Record<BotSkill, number> = { masher: 0.5, average: 0.55, expert: 0.25 };
for (const rival of RIVALS) {
  for (const skill of ['masher', 'average', 'expert'] as BotSkill[]) {
    let wins = 0, time = 0, max = 0, counters = 0, perfects = 0;
    for (let i = 0; i < N; i += 1) {
      const rng = createSeededRandom(i * 7919 + 13);
      const duel = new Duel(rival, rng, { ...BASE_MODS });
      let wait = 1;
      while (!duel.over && duel.time < 400) {
        duel.step(1 / 60);
        duel.events.length = 0;
        wait -= 1 / 60;
        if (wait <= 0) {
          const slot = botMove(duel, skill, rng);
          if (slot != null) { duel.cast(0, slot); wait = react[skill]; } else wait = 0.1;
        }
      }
      if (!duel.over) throw new Error('duel never ended');
      wins += duel.sides[1].hp <= 0 ? 1 : 0;
      time += duel.time; max = Math.max(max, duel.time); counters += duel.counters; perfects += duel.perfects;
    }
    console.log(`${rival.id.padEnd(8)} ${skill.padEnd(8)} win ${(wins / N * 100).toFixed(0).padStart(3)}%  avg ${(time / N).toFixed(0)}s max ${max.toFixed(0)}s  counters ${(counters / N).toFixed(1)} perfects ${(perfects / N).toFixed(1)}`);
  }
}
