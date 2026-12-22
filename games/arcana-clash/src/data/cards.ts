export type Element = 'fire' | 'water' | 'nature' | 'arcane';
export type CardKind = 'bolt' | 'summon' | 'ward' | 'dispel' | 'heal' | 'strike';
export type CardId =
  | 'fireball' | 'meteor' | 'phoenix'
  | 'ice' | 'wave' | 'naga'
  | 'thorn' | 'bloom' | 'golem'
  | 'ward' | 'dispel' | 'lightning';

export interface CardDef {
  id: CardId;
  name: string;
  element: Element;
  kind: CardKind;
  cost: number;
  /** Damage, or healing for heal cards. */
  power: number;
  /** Seconds a bolt needs to cross the arena. */
  travel: number;
  hp?: number;
  /** Seconds between a guard's attacks. */
  period?: number;
  splash?: boolean;
  text: string;
}

const card = (def: CardDef): CardDef => def;

export const CARDS: Record<CardId, CardDef> = {
  fireball: card({ id: 'fireball', name: 'ลูกไฟ', element: 'fire', kind: 'bolt', cost: 2, power: 11, travel: 1.7, text: 'เวทไฟพื้นฐาน ร่ายไว ใช้สวนได้ดี' }),
  meteor: card({ id: 'meteor', name: 'อุกกาบาต', element: 'fire', kind: 'bolt', cost: 5, power: 24, travel: 2.7, splash: true, text: 'ช้าแต่แรงมาก โดนทั้งอสูรและจอมเวท' }),
  phoenix: card({ id: 'phoenix', name: 'ฟีนิกซ์', element: 'fire', kind: 'summon', cost: 4, power: 6, travel: 1.4, hp: 16, period: 2.6, text: 'อสูรไฟ โจมตีถี่ แต่บอบบาง' }),
  ice: card({ id: 'ice', name: 'หอกน้ำแข็ง', element: 'water', kind: 'bolt', cost: 2, power: 9, travel: 1.15, text: 'พุ่งเร็ว โดนจอมเวทแล้วมานาฟื้นช้าลง 3 วิ' }),
  wave: card({ id: 'wave', name: 'คลื่นยักษ์', element: 'water', kind: 'bolt', cost: 4, power: 18, travel: 2.2, splash: true, text: 'กวาดทั้งแนว โดนทั้งอสูรและจอมเวท' }),
  naga: card({ id: 'naga', name: 'พญานาค', element: 'water', kind: 'summon', cost: 4, power: 7, travel: 1.4, hp: 21, period: 3.2, text: 'อสูรน้ำ สมดุลทั้งรับและรุก' }),
  thorn: card({ id: 'thorn', name: 'หนามพฤกษา', element: 'nature', kind: 'bolt', cost: 2, power: 10, travel: 1.6, text: 'โดนเป้าหมายแล้วฟื้นเลือดให้เรา 4' }),
  bloom: card({ id: 'bloom', name: 'บุปผาเยียวยา', element: 'nature', kind: 'heal', cost: 3, power: 12, travel: 0, text: 'ฟื้นเลือดให้ตัวเอง 12' }),
  golem: card({ id: 'golem', name: 'โกเลม', element: 'nature', kind: 'summon', cost: 5, power: 6, travel: 1.7, hp: 34, period: 4, text: 'อสูรพฤกษา อึดมาก โจมตีช้า' }),
  ward: card({ id: 'ward', name: 'โล่อาคม', element: 'arcane', kind: 'ward', cost: 2, power: 0, travel: 0, text: 'กันเวท 1 ครั้ง ถ้ากางก่อนโดนพอดี จะสะท้อนกลับ' }),
  dispel: card({ id: 'dispel', name: 'ลบล้าง', element: 'arcane', kind: 'dispel', cost: 3, power: 0, travel: 0, text: 'ดูดกลืนเวทศัตรูทั้งสนาม ได้มานาคืนใบละ 1' }),
  lightning: card({ id: 'lightning', name: 'อสนีบาต', element: 'arcane', kind: 'strike', cost: 3, power: 9, travel: 0, text: 'ฟาดทันที ทะลุอสูร สวนไม่ได้ กันได้ด้วยโล่' }),
};

export const FULL_DECK = Object.keys(CARDS) as CardId[];

/** Element -> the element it defeats. */
export const BEATS: Partial<Record<Element, Element>> = { fire: 'nature', nature: 'water', water: 'fire' };
export const beats = (a: Element, b: Element): boolean => BEATS[a] === b;

export const ELEMENT_NAME: Record<Element, string> = { fire: 'ไฟ', water: 'น้ำ', nature: 'พฤกษา', arcane: 'อาคม' };
export const ELEMENT_COLOR: Record<Element, { deep: string; mid: string; hot: string }> = {
  fire: { deep: '#7a1608', mid: '#ff5a1f', hot: '#ffd98a' },
  water: { deep: '#07405e', mid: '#25b7dd', hot: '#d8fbff' },
  nature: { deep: '#1d4a16', mid: '#6cc63a', hot: '#f0ffb4' },
  arcane: { deep: '#5a4212', mid: '#e3b04b', hot: '#fff4cf' },
};
