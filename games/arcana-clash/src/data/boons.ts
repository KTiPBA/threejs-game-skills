import type { Element } from './cards';

export interface Mods {
  maxHp: number;
  regen: number;
  clash: number;
  perfect: number;
  guardHp: number;
  startMana: number;
}
export const BASE_MODS: Mods = { maxHp: 70, regen: 0.78, clash: 1.5, perfect: 0.5, guardHp: 1, startMana: 5 };

export interface Boon {
  id: string;
  name: string;
  text: string;
  icon: Element;
  apply(mods: Mods): void;
}
export const BOONS: Boon[] = [
  { id: 'spring', name: 'ตาน้ำมานา', text: 'มานาฟื้นเร็วขึ้น 15%', icon: 'water', apply: (m) => { m.regen *= 1.15; } },
  { id: 'riposte', name: 'คมสวนกลับ', text: 'ชนะการปะทะแล้ว เวทแรงขึ้นเป็น 2 เท่า', icon: 'fire', apply: (m) => { m.clash = 2; } },
  { id: 'mirror', name: 'กระจกนิ่ง', text: 'จังหวะสะท้อนของโล่กว้างขึ้น 60%', icon: 'arcane', apply: (m) => { m.perfect *= 1.6; } },
  { id: 'pact', name: 'พันธะอสูร', text: 'อสูรของคุณมีเลือดเพิ่ม 50%', icon: 'nature', apply: (m) => { m.guardHp *= 1.5; } },
  { id: 'heart', name: 'ดวงใจศิลา', text: 'เลือดสูงสุดเพิ่ม 16', icon: 'nature', apply: (m) => { m.maxHp += 16; } },
  { id: 'opening', name: 'มือแรก', text: 'เริ่มดวลด้วยมานา 9', icon: 'arcane', apply: (m) => { m.startMana = 9; } },
];
