import { CARDS, ELEMENT_COLOR, type CardId, type Element } from '../data/cards';

export const CARD_W = 512;
export const CARD_H = 720;

/** Element glyphs are distinct shapes, so nothing is conveyed by hue alone. Drawn in a 100x100 box. */
export const ELEMENT_PATH: Record<Element, string> = {
  fire: 'M50 4C56 24 82 36 82 64C82 84 68 96 50 96C32 96 18 84 18 64C18 50 26 42 32 32C36 42 40 46 44 46C50 36 46 20 50 4ZM50 88C60 88 66 80 66 71C66 60 56 56 52 46C48 58 34 60 34 72C34 81 41 88 50 88Z',
  water: 'M50 4C62 26 82 44 82 64C82 83 68 96 50 96C32 96 18 83 18 64C18 44 38 26 50 4ZM32 62C32 76 40 84 52 85C44 80 40 72 41 60Z',
  nature: 'M88 10C92 58 74 88 40 86C34 86 28 84 24 80L12 94L6 88L20 74C10 42 38 16 88 10ZM30 72C46 62 60 46 70 28C52 38 38 54 28 68Z',
  arcane: 'M50 2L61 39L98 50L61 61L50 98L39 61L2 50L39 39ZM50 34L46 46L34 50L46 54L50 66L54 54L66 50L54 46Z',
};

type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [canvas, ctx];
}

export function glyph(ctx: Ctx, element: Element, x: number, y: number, size: number, fill: string | CanvasGradient): void {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = fill;
  ctx.fill(new Path2D(ELEMENT_PATH[element]), 'evenodd');
  ctx.restore();
}

function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function brass(ctx: Ctx, y0: number, y1: number): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, CARD_W, y1);
  g.addColorStop(0, '#f3d690');
  g.addColorStop(0.3, '#a87527');
  g.addColorStop(0.5, '#f8e3a6');
  g.addColorStop(0.72, '#8d5c1c');
  g.addColorStop(1, '#e2ba66');
  return g;
}

/** Deterministic pseudo-random for painted detail. */
const rand = (i: number): number => {
  const x = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
};

function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha = 1): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}

function flame(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, lean = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.bezierCurveTo(x - w * 0.62, y - h * 0.45, x - w * 0.05 + lean, y - h * 0.55, x + lean * 1.4, y - h);
  ctx.bezierCurveTo(x + w * 0.12 + lean, y - h * 0.6, x + w * 0.64, y - h * 0.42, x + w / 2, y);
  ctx.bezierCurveTo(x + w * 0.4, y + w * 0.42, x - w * 0.4, y + w * 0.42, x - w / 2, y);
  ctx.fill();
}

/** Illustrations are painted in a 440x420 window centred on (0,0). */
const ART: Partial<Record<CardId, (ctx: Ctx) => void>> = {
  fireball(ctx) {
    ctx.save();
    ctx.rotate(0.72);
    for (let i = 0; i < 9; i += 1) flame(ctx, (rand(i) - 0.5) * 120, 40, 100 - i * 3, 190 + rand(i + 9) * 130, ['#8f1d08', '#d53a0e', '#ff7a22'][i % 3], (rand(i + 4) - 0.5) * 60);
    ctx.restore();
    glow(ctx, -28, 30, 170, '#ff9a3a', 0.9);
    ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(-28, 30, 72, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6da'; ctx.beginPath(); ctx.arc(-42, 44, 42, 0, 7); ctx.fill();
  },
  meteor(ctx) {
    ctx.fillStyle = '#2a0f0a';
    ctx.beginPath(); ctx.moveTo(-220, 210); ctx.lineTo(-220, 130);
    for (let x = -220; x <= 220; x += 40) ctx.lineTo(x, 120 + rand(x) * 44);
    ctx.lineTo(220, 210); ctx.fill();
    for (let i = 0; i < 16; i += 1) {
      const o = (i - 8) * 13;
      ctx.strokeStyle = ['#ff8a2b', '#ffd27a', '#c93510'][i % 3]; ctx.lineWidth = 3 + rand(i) * 9; ctx.globalAlpha = 0.75;
      ctx.beginPath(); ctx.moveTo(-6 + o * 0.62, -6 + o * 0.62); ctx.lineTo(150 + o + rand(i) * 60, -190 + o * 0.5); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    glow(ctx, -20, 20, 190, '#ff6a1c', 0.85);
    ctx.fillStyle = '#3a1a14'; ctx.beginPath();
    for (let i = 0; i < 11; i += 1) { const a = i / 11 * Math.PI * 2; const r = 82 + rand(i + 30) * 26; ctx.lineTo(-20 + Math.cos(a) * r, 20 + Math.sin(a) * r); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#ffb14a'; ctx.lineWidth = 7; ctx.stroke();
    ctx.lineWidth = 6; ctx.strokeStyle = '#ff7a26';
    ctx.beginPath(); ctx.moveTo(-78, 6); ctx.lineTo(-34, 24); ctx.lineTo(-44, 70); ctx.moveTo(-34, 24); ctx.lineTo(20, -4); ctx.lineTo(36, -46); ctx.moveTo(20, -4); ctx.lineTo(46, 40); ctx.stroke();
  },
  ice(ctx) {
    glow(ctx, 0, 0, 210, '#4ad3f2', 0.55);
    const shard = (x: number, y: number, l: number, w: number, a: number) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = '#eafdff'; ctx.beginPath(); ctx.moveTo(0, -l); ctx.lineTo(-w, 0); ctx.lineTo(0, l * 0.55); ctx.fill();
      ctx.fillStyle = '#5cc6e6'; ctx.beginPath(); ctx.moveTo(0, -l); ctx.lineTo(w, 0); ctx.lineTo(0, l * 0.55); ctx.fill();
      ctx.fillStyle = '#17789f'; ctx.beginPath(); ctx.moveTo(0, l * 0.55); ctx.lineTo(w, 0); ctx.lineTo(0, l * 0.1); ctx.fill();
      ctx.restore();
    };
    for (let i = 0; i < 7; i += 1) shard(-70 - rand(i) * 100, 60 + rand(i + 5) * 120 - i * 14, 34 + rand(i + 3) * 30, 12, 0.8);
    shard(66, 86, 105, 25, 0.8); shard(-62, -58, 105, 25, 0.8);
    shard(18, -8, 212, 48, 0.8);
  },
  wave(ctx) {
    const curl = (dy: number, color: string, s: number) => {
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-220, 210); ctx.lineTo(-220, 90 + dy);
      ctx.bezierCurveTo(-120, 80 + dy, -90, -130 * s + dy, 60, -150 * s + dy);
      ctx.bezierCurveTo(170, -160 * s + dy, 190, -50 + dy, 120, -20 + dy);
      ctx.bezierCurveTo(150, -80 + dy, 70, -92 + dy, 40, -30 + dy);
      ctx.bezierCurveTo(16, 40 + dy, 90, 120 + dy, 220, 110 + dy); ctx.lineTo(220, 210); ctx.fill();
    };
    glow(ctx, 60, -80, 200, '#ffe0a0', 0.45);
    curl(-26, '#eafcff', 1.05); curl(-6, '#5fd0ea', 1); curl(30, '#1a93bd', 0.92); curl(74, '#0b5c86', 0.8);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 26; i += 1) { ctx.beginPath(); ctx.arc(40 + rand(i) * 170, -190 + rand(i + 40) * 150, 2 + rand(i + 9) * 8, 0, 7); ctx.fill(); }
  },
  thorn(ctx) {
    glow(ctx, 0, 20, 210, '#8cd44a', 0.4);
    const vine = (pts: number[], w: number, color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); ctx.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]); ctx.stroke();
      for (let i = 1; i < 9; i += 1) {
        const t = i / 9; const u = 1 - t;
        const x = u ** 3 * pts[0] + 3 * u * u * t * pts[2] + 3 * u * t * t * pts[4] + t ** 3 * pts[6];
        const y = u ** 3 * pts[1] + 3 * u * u * t * pts[3] + 3 * u * t * t * pts[5] + t ** 3 * pts[7];
        const a = i * 1.9; ctx.fillStyle = color; ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * (w * 0.5 + 34), y + Math.sin(a) * (w * 0.5 + 34));
        ctx.lineTo(x + Math.cos(a + 1.5) * w * 0.55, y + Math.sin(a + 1.5) * w * 0.55); ctx.lineTo(x + Math.cos(a - 1.5) * w * 0.55, y + Math.sin(a - 1.5) * w * 0.55); ctx.fill();
      }
    };
    vine([-210, 200, -60, 120, -190, -90, 40, -170], 38, '#3f7d2b');
    vine([200, 200, 40, 110, 210, -30, 60, -120], 32, '#5ea336');
    vine([-60, 220, 60, 120, -100, 10, 0, -60], 30, '#b4e25c');
    glow(ctx, 6, -78, 90, '#f6ffb0', 0.9);
  },
  bloom(ctx) {
    glow(ctx, 0, 0, 220, '#fff0b0', 0.55);
    for (let ring = 0; ring < 3; ring += 1) {
      const n = 9 - ring; const len = 168 - ring * 46;
      for (let i = 0; i < n; i += 1) {
        ctx.save(); ctx.rotate(i / n * Math.PI * 2 + ring * 0.3);
        ctx.fillStyle = ['#e2698a', '#f49bb0', '#ffd9dc'][ring]; ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-52, -len * 0.4, -34, -len * 0.9, 0, -len); ctx.bezierCurveTo(34, -len * 0.9, 52, -len * 0.4, 0, 0); ctx.fill();
        ctx.strokeStyle = 'rgba(120,20,50,.25)'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
      }
    }
    ctx.fillStyle = '#ffe28a'; ctx.beginPath(); ctx.arc(0, 0, 30, 0, 7); ctx.fill();
  },
  ward(ctx) {
    glow(ctx, 0, 0, 220, '#ffdf94', 0.5);
    ctx.lineJoin = 'round';
    const shield = (s: number) => { ctx.beginPath(); ctx.moveTo(0, -170 * s); ctx.lineTo(136 * s, -112 * s); ctx.bezierCurveTo(140 * s, 40 * s, 80 * s, 130 * s, 0, 176 * s); ctx.bezierCurveTo(-80 * s, 130 * s, -140 * s, 40 * s, -136 * s, -112 * s); ctx.closePath(); };
    shield(1); ctx.fillStyle = '#8a5f1f'; ctx.fill(); shield(0.9); ctx.fillStyle = '#143a42'; ctx.fill(); ctx.strokeStyle = '#f6d98c'; ctx.lineWidth = 8; ctx.stroke();
    ctx.save(); shield(0.86); ctx.clip(); ctx.fillStyle = '#2b6a70'; ctx.fillRect(0, -200, 200, 400); ctx.restore();
    glyph(ctx, 'arcane', 0, -8, 190, '#fff0c0');
  },
  dispel(ctx) {
    for (let i = 0; i < 34; i += 1) {
      const a = i * 0.72; const r = 84 + i * 4.2;
      ctx.strokeStyle = i % 3 ? '#e3b04b' : '#fff1c4'; ctx.globalAlpha = 0.35 + rand(i) * 0.6; ctx.lineWidth = 3 + rand(i + 7) * 8;
      ctx.beginPath(); ctx.arc(0, 0, r, a, a + 0.7 + rand(i + 2) * 0.8); ctx.stroke();
    }
    ctx.globalAlpha = 1; glow(ctx, 0, 0, 140, '#ffce6a', 0.9);
    ctx.fillStyle = '#050608'; ctx.beginPath(); ctx.arc(0, 0, 76, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = 6; ctx.stroke();
  },
  lightning(ctx) {
    glow(ctx, 0, 0, 220, '#ffe9a0', 0.6);
    const bolt = (s: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); [[30, -200], [-92, 26], [-14, 14], [-58, 200], [96, -48], [16, -36], [92, -200]].forEach(([x, y]) => ctx.lineTo(x * s, y * (s * 0.5 + 0.5))); ctx.closePath(); ctx.fill(); };
    bolt(1.2, '#a8741c'); bolt(1, '#ffd257'); bolt(0.6, '#fffbe6');
  },
};

export interface CardArtSource { portraits: Partial<Record<CardId, CanvasImageSource>> }

export function drawCardFace(id: CardId, source: CardArtSource): HTMLCanvasElement {
  const def = CARDS[id];
  const c = ELEMENT_COLOR[def.element];
  const [canvas, ctx] = makeCanvas(CARD_W, CARD_H);
  rounded(ctx, 0, 0, CARD_W, CARD_H, 40); ctx.fillStyle = '#0c1215'; ctx.fill();
  rounded(ctx, 10, 10, CARD_W - 20, CARD_H - 20, 32); ctx.fillStyle = brass(ctx, 0, CARD_H); ctx.fill();
  rounded(ctx, 24, 24, CARD_W - 48, CARD_H - 48, 22);
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, c.deep); bg.addColorStop(1, '#0b1114');
  ctx.fillStyle = bg; ctx.fill();

  // Illustration window with a stepped arch, echoing the arena gate.
  ctx.save();
  ctx.beginPath(); ctx.moveTo(38, 520); ctx.lineTo(38, 130); ctx.quadraticCurveTo(40, 44, 130, 38); ctx.lineTo(382, 38); ctx.quadraticCurveTo(472, 44, 474, 130); ctx.lineTo(474, 520); ctx.closePath();
  ctx.save(); ctx.clip();
  const sky = ctx.createRadialGradient(256, 290, 20, 256, 290, 360);
  sky.addColorStop(0, c.mid); sky.addColorStop(0.55, c.deep); sky.addColorStop(1, '#070b0d');
  ctx.fillStyle = sky; ctx.fillRect(30, 30, 460, 500);
  ctx.translate(256, 288);
  const portrait = source.portraits[id];
  if (portrait) { glow(ctx, 0, 0, 240, c.hot, 0.5); ctx.drawImage(portrait, -235, -245, 470, 470); } else ART[id]?.(ctx);
  ctx.translate(-256, -288);
  const shade = ctx.createLinearGradient(0, 400, 0, 520);
  shade.addColorStop(0, 'rgba(8,12,14,0)'); shade.addColorStop(1, 'rgba(8,12,14,.85)');
  ctx.fillStyle = shade; ctx.fillRect(30, 400, 460, 124);
  ctx.restore();
  ctx.strokeStyle = brass(ctx, 0, 520); ctx.lineWidth = 7; ctx.stroke(); ctx.restore();

  // Name plate
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = 74;
  do { ctx.font = `700 ${size}px "Trirong"`; size -= 2; } while (ctx.measureText(def.name).width > 420);
  ctx.fillStyle = '#fff3d6'; ctx.shadowColor = '#000'; ctx.shadowBlur = 12; ctx.fillText(def.name, 256, 572); ctx.shadowBlur = 0;

  // Stats line: icon shape + value
  const stats = def.kind === 'summon' ? `โจมตี ${def.power}   เลือด ${def.hp}` : def.kind === 'heal' ? `ฟื้น ${def.power}` : def.kind === 'ward' ? 'กัน 1 ครั้ง' : def.kind === 'dispel' ? 'ล้างเวทศัตรู' : `แรง ${def.power}${def.splash ? '   วงกว้าง' : ''}`;
  ctx.font = '600 42px "Chakra Petch"'; ctx.fillStyle = c.hot; ctx.fillText(stats, 256, 644);

  // Cost gem and element glyph
  ctx.save(); ctx.translate(82, 84);
  ctx.beginPath(); for (let i = 0; i < 6; i += 1) ctx.lineTo(Math.sin(i / 6 * Math.PI * 2) * 72, -Math.cos(i / 6 * Math.PI * 2) * 72); ctx.closePath();
  ctx.fillStyle = '#0d3b45'; ctx.fill(); ctx.strokeStyle = '#f6d98c'; ctx.lineWidth = 8; ctx.stroke();
  ctx.font = '700 92px "Chakra Petch"'; ctx.fillStyle = '#eafdff'; ctx.fillText(String(def.cost), 0, 6); ctx.restore();
  ctx.beginPath(); ctx.arc(430, 82, 50, 0, 7); ctx.fillStyle = '#0b1114'; ctx.fill(); ctx.strokeStyle = '#f6d98c'; ctx.lineWidth = 6; ctx.stroke();
  glyph(ctx, def.element, 430, 82, 66, c.mid);
  return canvas;
}

export function drawCardBack(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(CARD_W, CARD_H);
  rounded(ctx, 0, 0, CARD_W, CARD_H, 40); ctx.fillStyle = '#0c1215'; ctx.fill();
  rounded(ctx, 10, 10, CARD_W - 20, CARD_H - 20, 32); ctx.fillStyle = brass(ctx, 0, CARD_H); ctx.fill();
  rounded(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 22); ctx.fillStyle = '#0d2c33'; ctx.fill();
  ctx.save(); ctx.translate(256, 360); ctx.strokeStyle = '#c79a4a';
  for (let i = 0; i < 24; i += 1) { ctx.save(); ctx.rotate(i / 24 * Math.PI * 2); ctx.lineWidth = i % 2 ? 2 : 5; ctx.beginPath(); ctx.moveTo(0, -130); ctx.lineTo(0, i % 2 ? -176 : -215); ctx.stroke(); ctx.restore(); }
  for (const r of [218, 176, 128]) { ctx.lineWidth = r === 176 ? 3 : 6; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
  (['fire', 'nature', 'water'] as Element[]).forEach((e, i) => { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; glyph(ctx, e, Math.cos(a) * 72, Math.sin(a) * 72, 58, '#f1d38c'); });
  glyph(ctx, 'arcane', 0, -276, 70, '#f1d38c'); glyph(ctx, 'arcane', 0, 276, 70, '#f1d38c');
  ctx.restore();
  return canvas;
}
