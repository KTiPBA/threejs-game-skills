import '@fontsource/chakra-petch/thai-500.css';
import '@fontsource/chakra-petch/thai-600.css';
import '@fontsource/chakra-petch/thai-700.css';
import '@fontsource/chakra-petch/latin-500.css';
import '@fontsource/chakra-petch/latin-700.css';
import '@fontsource/trirong/thai-700.css';
import '@fontsource/trirong/thai-800.css';
import '@fontsource/trirong/thai-900.css';
import './styles.css';
import { Game } from './game/Game';

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
  const loading = document.querySelector<HTMLElement>('#loading');
  if (!canvas || !loading) throw new Error('Missing game elements.');
  // Card faces are painted once, so their fonts must be ready first.
  await Promise.all(['700 40px "Trirong"', '600 40px "Chakra Petch"', '700 40px "Chakra Petch"'].map((f) => document.fonts.load(f, 'ไพ่อาคม 123'))).catch(() => undefined);
  await new Promise((r) => { setTimeout(r, 30); });
  try {
    const game = new Game(canvas); game.start(); canvas.style.visibility = 'visible'; loading.style.opacity = '0';
    if (import.meta.hot) import.meta.hot.dispose(() => game.dispose());
  } catch (error) { loading.textContent = 'เปิดสนาม 3D ไม่ได้ เบราว์เซอร์นี้อาจไม่รองรับ WebGL2'; throw error; }
}
void boot();
