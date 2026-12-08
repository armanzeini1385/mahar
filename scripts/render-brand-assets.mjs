/**
 * MAHAR brand assets — renders the SVG mark into the PNG/ICO files the app and PWA need.
 * Uses headless Chrome; no external image libraries.
 *   node scripts/render-brand-assets.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(ROOT, '.brand-tmp');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const BIN = existsSync(CHROME) ? CHROME : EDGE;

const INK = '#1A1610';
const CREAM = '#FFF2D9';
const OFFWHITE = '#FFF9ED';
const ORANGE = '#FFB347';

const mark = readFileSync(join(ROOT, 'public/brand/mahar-mark.svg'), 'utf8');

const page = (w, h, body, bg = 'transparent') => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg === 'transparent' ? 'transparent' : bg}}
  .box{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
  svg{display:block}
</style></head><body><div class="box">${body}</div></body></html>`;

/** The mark scaled to `size` px inside a `w`x`h` canvas. */
const markAt = (size) => mark.replace('viewBox="0 0 48 48"', `viewBox="0 0 48 48" width="${size}" height="${size}"`);

/** Full-bleed app icon: dark field, mark centred inside the maskable safe zone. */
const appIcon = (px, ratio) =>
  page(px, px, markAt(Math.round(px * ratio)), `radial-gradient(120% 120% at 20% 0%, #241d13 0%, ${INK} 60%)`);

const share = () =>
  page(1200, 630, `<div style="display:flex;flex-direction:column;align-items:center;gap:26px">
      ${markAt(190)}
      <div style="font:700 64px/1 'Segoe UI',Tahoma,sans-serif;letter-spacing:.22em;color:${OFFWHITE};font-family:Arial,sans-serif">MAHAR</div>
      <div style="font:600 26px/1 Tahoma,sans-serif;color:${ORANGE};letter-spacing:.06em">تجهیزات قالب‌بندی ساختمان</div>
    </div>`, `radial-gradient(70% 60% at 15% 0%, rgba(255,179,71,.18), transparent 60%), radial-gradient(60% 60% at 90% 100%, rgba(194,118,10,.22), transparent 62%), ${INK}`);

const targets = [
  { out: 'public/brand/mahar-mark-96.png', w: 96, h: 96, html: page(96, 96, markAt(96)) },
  { out: 'public/brand/mahar-mark-192.png', w: 192, h: 192, html: page(192, 192, markAt(192)) },
  { out: 'public/brand/mahar-mark-384.png', w: 384, h: 384, html: page(384, 384, markAt(384)) },
  { out: 'public/brand/mahar-mark-768.png', w: 768, h: 768, html: page(768, 768, markAt(768)) },
  { out: 'public/icons/icon-192.png', w: 192, h: 192, html: appIcon(192, 0.62) },
  { out: 'public/icons/icon-512.png', w: 512, h: 512, html: appIcon(512, 0.66) },
  { out: 'public/icons/icon-maskable-512.png', w: 512, h: 512, html: appIcon(512, 0.6) },
  { out: 'public/icons/apple-touch-icon.png', w: 180, h: 180, html: appIcon(180, 0.66) },
  { out: 'public/favicon-32.png', w: 32, h: 32, html: page(32, 32, markAt(32)) },
  { out: 'public/brand/mahar-share.png', w: 1200, h: 630, html: share() }
];

mkdirSync(TMP, { recursive: true });
const profile = join(TMP, 'profile');

for (const t of targets) {
  const src = join(TMP, `${t.out.replace(/[\\/]/g, '_')}.html`);
  const dst = join(ROOT, t.out);
  writeFileSync(src, t.html);
  mkdirSync(dirname(dst), { recursive: true });
  rmSync(dst, { force: true });
  const res = spawnSync(
    BIN,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000',
      `--user-data-dir=${profile}`,
      `--window-size=${t.w},${t.h}`,
      `--screenshot=${dst}`,
      `file:///${src.replace(/\\/g, '/')}`
    ],
    { encoding: 'utf8' }
  );
  if (!existsSync(dst)) console.error(`FAILED ${t.out}: ${res.stderr?.slice(0, 200)}`);
  else console.log(`wrote ${t.out}`);
}

/** favicon.ico — a PNG payload inside a single-entry ICO container. */
const png = readFileSync(join(ROOT, 'public/favicon-32.png'));
const ico = Buffer.alloc(6 + 16);
ico.writeUInt16LE(0, 0);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico.writeUInt8(32, 6);
ico.writeUInt8(32, 7);
ico.writeUInt16LE(0, 8);
ico.writeUInt16LE(32, 10);
ico.writeUInt32LE(png.length, 12);
ico.writeUInt32LE(22, 16);
writeFileSync(join(ROOT, 'public/favicon.ico'), Buffer.concat([ico, png]));
console.log('wrote public/favicon.ico');

rmSync(TMP, { recursive: true, force: true });
