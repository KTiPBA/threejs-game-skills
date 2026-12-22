import type { CardId, Element } from './cards';

export interface RivalDef {
  id: 'agni' | 'panalee' | 'ratri';
  name: string;
  title: string;
  hint: string;
  element: Element;
  hp: number;
  regen: number;
  deck: CardId[];
  /** Seconds the revealed card hangs before it launches. */
  windup: number;
  /** Seconds between decisions. */
  think: number;
  counterChance: number;
  wardChance: number;
  phaseTwo?: boolean;
}

export const RIVALS: RivalDef[] = [
  {
    id: 'agni', name: 'อัคนี', title: 'ศิษย์เพลิงกัลป์', element: 'fire',
    hint: 'ใช้เวทน้ำสวนไฟกลางอากาศ เวทของคุณจะแรงขึ้น',
    hp: 60, regen: 0.55, windup: 0.95, think: 1.5, counterChance: 0.12, wardChance: 0.1,
    deck: ['fireball', 'fireball', 'thorn', 'meteor', 'fireball', 'phoenix', 'ward', 'ice'],
  },
  {
    id: 'panalee', name: 'พนาลี', title: 'ผู้เฝ้าป่าน้ำลึก', element: 'nature',
    hint: 'ไฟเผาพฤกษา รีบล้มอสูรก่อนที่มันจะตั้งหลัก',
    hp: 74, regen: 0.66, windup: 0.85, think: 1.15, counterChance: 0.35, wardChance: 0.3,
    deck: ['thorn', 'golem', 'ice', 'wave', 'bloom', 'thorn', 'naga', 'ward', 'fireball'],
  },
  {
    id: 'ratri', name: 'ราตรี', title: 'เจ้าแห่งสำรับดารา', element: 'arcane',
    hint: 'รู้ทันทุกธาตุ เก็บมานาไว้แก้ทาง อย่าร่ายจนหมด',
    hp: 88, regen: 0.72, windup: 0.75, think: 0.95, counterChance: 0.5, wardChance: 0.4, phaseTwo: true,
    deck: ['fireball', 'ice', 'thorn', 'meteor', 'wave', 'phoenix', 'lightning', 'ward', 'naga', 'dispel'],
  },
];
