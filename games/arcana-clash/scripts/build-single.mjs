// Packs the whole game into one HTML file (no network requests) for hosts that serve a single page.
import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'vite';

const result = await build({
  logLevel: 'warn',
  build: { write: false, sourcemap: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false },
  plugins: [{ name: 'woff2-only', enforce: 'pre', transform: (code, id) => (id.includes('@fontsource') && id.endsWith('.css') ? code.replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '') : null) }],
});
const files = result.output;
const js = files.find((f) => f.type === 'chunk' && f.isEntry).code;
const css = files.filter((f) => f.fileName.endsWith('.css')).map((f) => f.source).join('\n');
const chunks = files.filter((f) => f.type === 'chunk');
if (chunks.length !== 1) throw new Error(`Expected one script, got ${chunks.length}`);
const search = 'เกมไพ่เวทมนตร์อาร์เคด 3D ร่ายไพ่ไฟ น้ำ พฤกษา และอาคม สวนเวทคู่ต่อสู้ด้วยธาตุที่เหนือกว่า อัญเชิญอสูร และกางโล่สะท้อน ดวลสามด่าน A 3D arcade card battler in Thai, similar to a real-time spell duel.';
const html = files.find((f) => f.fileName === 'index.html').source
  .replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
  .replace('</title>', () => `</title>\n    <meta name="claude:search" content="${search}" />`)
  .replace('</body>', () => `<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>\n  </body>`);
await mkdir('dist-single', { recursive: true });
await writeFile('dist-single/index.html', html);
console.log(`dist-single/index.html ${(html.length / 1024).toFixed(0)} KB`);
