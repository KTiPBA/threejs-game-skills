import * as THREE from 'three';
import type { Boon } from '../data/boons';
import { CARDS, ELEMENT_COLOR, ELEMENT_NAME, type CardId, type Element } from '../data/cards';
import { RIVALS, type RivalDef } from '../data/rivals';
import { MAX_MANA, type Duel, type Side } from '../sim/Duel';
import { ELEMENT_PATH } from '../view/CardFace';

export const icon = (e: Element): string => `<svg class="el el-${e}" viewBox="0 0 100 100" aria-hidden="true"><path fill-rule="evenodd" d="${ELEMENT_PATH[e]}"/></svg>`;
const ui = {
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h4v16H7zM13 4h4v16h-4z"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 5V4L8 9z"/><path d="M16 8c2 2 2 6 0 8M18.5 5.5c3.4 3.4 3.4 9.6 0 13" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 5V4L8 9z"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  swap: '<svg viewBox="0 0 24 24"><path d="M3 8h13V4l5 5.5-5 5.5v-4H3zM21 17H8v4l-5-5 5-5v3" opacity=".9"/></svg>',
};
type Action = 'start' | 'retry' | 'restart' | 'resume' | 'pause' | 'mute' | 'shuffle' | `boon:${number}`;

const vitals = (side: Side): string => `<div class="vitals v${side}"><div class="who"><b class="name"></b><span class="title"></span></div><div class="hp"><i class="lag"></i><i class="fill"></i><span class="num"></span></div><div class="guard" hidden><span></span><div class="ghp"><i></i></div></div></div>`;

export class Hud {
  private readonly root = document.querySelector<HTMLElement>('#hud')!;
  private readonly screen = document.querySelector<HTMLElement>('#screen')!;
  private readonly q = <T extends HTMLElement>(s: string): T => this.root.querySelector<T>(s)!;
  private readonly v = new THREE.Vector3();
  private readonly gems: HTMLElement[];
  private readonly last = new Map<string, string>();
  private bannerTimer = 0;
  private readonly lag = [1, 1];

  constructor(private readonly onAction: (a: Action) => void) {
    this.root.innerHTML = `
      <div class="top">${vitals(1)}</div>
      <div class="corner left"><div class="score"><b>0</b></div><div class="combo" hidden></div></div>
      <div class="corner right"><button data-a="mute" aria-label="เปิดหรือปิดเสียง">${ui.sound}</button><button data-a="pause" aria-label="หยุดเกม">${ui.pause}</button></div>
      <div class="wheel" aria-label="ไฟชนะพฤกษา พฤกษาชนะน้ำ น้ำชนะไฟ">${icon('fire')}<s></s>${icon('nature')}<s></s>${icon('water')}<s></s>${icon('fire')}</div>
      <div class="threat" hidden><span class="ti"></span><div><b></b><em></em></div></div>
      <div class="banner" hidden></div>
      <div class="deck">${vitals(0)}<div class="mana"><b class="mn"></b><div class="gems">${'<i><u></u></i>'.repeat(MAX_MANA)}</div><button data-a="shuffle" class="swap" aria-label="สับไพ่ใหม่ทั้งมือ ใช้มานา 1">${ui.swap}<span>สับไพ่</span></button></div></div>
      <div class="tip" hidden></div><div class="pops"></div><div class="hurt"></div>`;
    this.gems = [...this.root.querySelectorAll<HTMLElement>('.gems u')];
    document.querySelector('#app')!.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (b && !(b as HTMLButtonElement).disabled) this.onAction(b.dataset.a as Action); });
  }

  private text(sel: string, value: string): void { if (this.last.get(sel) !== value) { this.last.set(sel, value); this.q(sel).textContent = value; } }
  setVisible(on: boolean): void { this.root.classList.toggle('on', on); }
  setHandHeight(px: number): void { document.documentElement.style.setProperty('--hand', `${Math.round(px)}px`); }
  setMuted(m: boolean): void { this.q('[data-a=mute]').innerHTML = m ? ui.muted : ui.sound; }

  begin(rival: RivalDef): void {
    this.q('.v1 .name').textContent = rival.name; this.q('.v1 .title').textContent = rival.title; this.q('.v0 .name').textContent = 'คุณ'; this.q('.v0 .title').textContent = '';
    this.root.dataset.element = rival.element; this.lag.fill(1); this.last.clear(); this.q('.banner').hidden = true; this.q('.pops').replaceChildren();
  }

  update(duel: Duel, dt: number, score: number): void {
    ([0, 1] as Side[]).forEach((side) => {
      const s = duel.sides[side]; const k = s.hp / s.maxHp; const box = `.v${side}`; this.lag[side] = Math.max(k, this.lag[side] - dt * 0.35);
      this.q(`${box} .fill`).style.transform = `scaleX(${k})`; this.q(`${box} .lag`).style.transform = `scaleX(${this.lag[side]})`; this.text(`${box} .num`, `${Math.ceil(s.hp)}/${s.maxHp}`); this.q(box).classList.toggle('low', k < 0.3);
      const g = this.q(`${box} .guard`); g.hidden = !s.guard; if (s.guard) { this.text(`${box} .guard span`, CARDS[s.guard.card].name); this.q(`${box} .ghp i`).style.transform = `scaleX(${Math.max(0, s.guard.hp / s.guard.maxHp)})`; }
    });
    const me = duel.sides[0]; this.text('.mn', String(Math.floor(me.mana))); this.gems.forEach((u, i) => { u.style.transform = `scaleY(${THREE.MathUtils.clamp(me.mana - i, 0, 1)})`; }); this.q('.mana').classList.toggle('slow', me.slow > 0); this.q<HTMLButtonElement>('.swap').disabled = me.mana < 1 || me.shuffleCd > 0;
    this.text('.score b', (score + duel.score).toLocaleString('en-US')); const c = this.q('.combo'); c.hidden = duel.combo < 2; this.text('.combo', `คอมโบ ${duel.combo}`);
  }

  /** Marker that rides on the most urgent incoming spell. */
  threat(info: { card: CardId; eta: number; world: THREE.Vector3; revealed: boolean } | null, camera: THREE.Camera): void {
    const el = this.q('.threat'); el.hidden = !info; if (!info) return; const def = CARDS[info.card]; const p = this.project(info.world, camera);
    if (this.last.get('threat') !== info.card) { this.last.set('threat', info.card); el.querySelector('.ti')!.innerHTML = icon(def.element); el.querySelector('b')!.textContent = def.name; el.style.setProperty('--c', ELEMENT_COLOR[def.element].mid); }
    el.querySelector('em')!.textContent = info.revealed ? 'กำลังร่าย' : `${info.eta.toFixed(1)} วิ`; el.classList.toggle('urgent', info.eta < 0.6); const half = el.offsetWidth / 2 + 8; el.style.transform = `translate(${THREE.MathUtils.clamp(p.x, half, window.innerWidth - half)}px,${THREE.MathUtils.clamp(p.y - 62, 92, window.innerHeight * 0.6)}px) translateX(-50%)`;
  }
  private project(w: THREE.Vector3, camera: THREE.Camera): { x: number; y: number } { this.v.copy(w).project(camera); return { x: (this.v.x + 1) / 2 * window.innerWidth, y: (1 - this.v.y) / 2 * window.innerHeight }; }

  pop(world: THREE.Vector3, camera: THREE.Camera, text: string, cls: string): void { const p = this.project(world, camera); const el = document.createElement('div'); el.className = `pop ${cls}`; el.textContent = text; const box = this.q('.pops'); while (box.childElementCount > 9) box.firstElementChild!.remove(); el.style.left = `${THREE.MathUtils.clamp(p.x + (box.childElementCount % 3 - 1) * 26, 40, window.innerWidth - 40)}px`; el.style.top = `${THREE.MathUtils.clamp(p.y, 110, window.innerHeight - 40)}px`; box.append(el); el.addEventListener('animationend', () => el.remove()); }
  banner(text: string, sub = '', cls = ''): void { const b = this.q('.banner'); b.className = `banner ${cls}`; b.innerHTML = `<b></b><span></span>`; b.querySelector('b')!.textContent = text; b.querySelector('span')!.textContent = sub; b.hidden = false; void b.offsetWidth; b.classList.add('go'); window.clearTimeout(this.bannerTimer); this.bannerTimer = window.setTimeout(() => { b.hidden = true; }, 1150); }
  hurt(): void { const h = this.q('.hurt'); h.classList.remove('go'); void h.offsetWidth; h.classList.add('go'); }
  tip(id: CardId | null, x = 0): void { const t = this.q('.tip'); t.hidden = !id; if (!id) return; const d = CARDS[id]; if (this.last.get('tip') !== id) { this.last.set('tip', id); t.innerHTML = `<b>${icon(d.element)}${d.name}</b><p>${d.text}</p><small>ธาตุ${ELEMENT_NAME[d.element]}  ใช้มานา ${d.cost}${d.travel && d.kind === 'bolt' ? `  ถึงใน ${d.travel} วิ` : ''}</small>`; } const half = t.offsetWidth / 2 + 10; t.style.left = `${THREE.MathUtils.clamp(x, half, window.innerWidth - half)}px`; }

  private showScreen(cls: string, html: string): void { this.screen.className = cls; this.screen.innerHTML = html; if (document.hasFocus()) this.screen.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }
  hideScreen(): void { this.screen.className = ''; this.screen.innerHTML = ''; }
  title(best: number): void {
    this.showScreen('title', `<div class="logo"><h1>อาคมปะทะ</h1><p>อ่านไพ่ศัตรู แล้วสวนด้วยธาตุที่เหนือกว่า</p></div>
      <div class="rules"><div class="tri">${icon('fire')}<span>เผา</span>${icon('nature')}<span>ดูดซับ</span>${icon('water')}<span>ดับ</span>${icon('fire')}</div>
      <p>แตะไพ่เพื่อร่าย เวทที่สวนกันจะปะทะกลางสนาม กางโล่ก่อนโดนพอดีเพื่อสะท้อนกลับ</p></div>
      <button class="primary" data-a="start">เริ่มดวล</button>${best ? `<p class="best">คะแนนสูงสุด ${best.toLocaleString('en-US')}</p>` : ''}<p class="keys">คีย์บอร์ด: 1–5 ร่ายไพ่, R สับไพ่, P หยุดเกม</p>`);
  }
  intro(rival: RivalDef, index: number): void { this.showScreen('intro', `<div class="card-in"><span class="round">ดวลที่ ${index + 1} จาก ${RIVALS.length}</span>${icon(rival.element)}<h2>${rival.name}</h2><p>${rival.title}</p><p class="hint">${rival.hint}</p></div>`); }
  pause(): void { this.showScreen('modal', `<div class="panel"><h2>หยุดพัก</h2><button class="primary" data-a="resume">ดวลต่อ</button><button data-a="retry">เริ่มดวลนี้ใหม่</button><button data-a="restart">กลับหน้าแรก</button></div>`); }
  reward(rival: RivalDef, boons: Boon[], duel: Duel): void { this.showScreen('modal reward', `<div class="panel wide"><h2>ชนะ${rival.name}</h2>${this.stats(duel)}<p>เลือกพรหนึ่งอย่างติดตัวไปดวลถัดไป</p><div class="boons">${boons.map((b, i) => `<button data-a="boon:${i}">${icon(b.icon)}<b>${b.name}</b><span>${b.text}</span></button>`).join('')}</div></div>`); }
  lose(rival: RivalDef, duel: Duel): void { const by = duel.lastHitBy ? CARDS[duel.lastHitBy] : null; const tip = by ? { fire: 'ครั้งหน้าเก็บเวทน้ำไว้สวน', water: 'ครั้งหน้าเก็บเวทพฤกษาไว้สวน', nature: 'ครั้งหน้าเก็บเวทไฟไว้สวน', arcane: 'เวทนี้สวนไม่ได้ ต้องกางโล่รับ' }[by.element] : ''; this.showScreen('modal lose', `<div class="panel"><h2>พ่ายแพ้</h2><p>${by ? `คุณล้มด้วย${by.name}ของ${rival.name} ${tip}` : ''}</p>${this.stats(duel)}<button class="primary" data-a="retry">ดวลใหม่</button><button data-a="restart">กลับหน้าแรก</button></div>`); }
  win(score: number, best: boolean, duel: Duel): void { this.showScreen('modal win', `<div class="panel"><h2>เจ้าแห่งอาคม</h2><p class="final">${score.toLocaleString('en-US')}</p><p>${best ? 'สถิติใหม่ของคุณ' : 'คุณล้มคู่ต่อสู้ครบทุกคน'}</p>${this.stats(duel)}<button class="primary" data-a="restart">เล่นอีกครั้ง</button></div>`); }
  private stats(d: Duel): string { return `<dl><div><dt>แก้ทาง</dt><dd>${d.counters}</dd></div><div><dt>สะท้อน</dt><dd>${d.perfects}</dd></div><div><dt>คอมโบสูงสุด</dt><dd>${d.bestCombo}</dd></div><div><dt>เวลา</dt><dd>${Math.round(d.time)} วิ</dd></div></dl>`; }
}
