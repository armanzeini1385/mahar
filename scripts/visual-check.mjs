import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = 9224;
const OUT = path.resolve('qa-output/visual');

const routes = (process.env.ROUTE || '/').split(',').map((raw) => (raw.startsWith('/') ? raw : `/${raw}`));
const role = process.env.ROLE || '';
const widths = (process.env.WIDTHS || '390,1440').split(',').map(Number);
const themes = (process.env.THEMES || 'dark,light').split(',');
const langs = (process.env.LANGS || 'fa').split(',');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject, method, params } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} [${method} ${JSON.stringify(params).slice(0, 200)}]`));
      else resolve(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const callId = ++id;
      pending.set(callId, { resolve, reject, method, params });
      ws.send(JSON.stringify({ id: callId, method, params }));
    });
  return { send, close: () => ws.close() };
}

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(os.tmpdir(), 'mahar-visual-chrome'),
    '--no-first-run',
    '--disable-gpu',
    '--hide-scrollbars',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

try {
  await mkdir(OUT, { recursive: true });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      break;
    } catch {
      await wait(250);
    }
  }
  const cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  for (const lang of langs) {
    for (const theme of themes) {
      for (const width of widths) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: width < 768 ? 844 : 940,
          deviceScaleFactor: 1,
          mobile: width < 768
        });
        await cdp.send('Page.navigate', { url: `${BASE}/login` });
        await wait(800);
        await cdp.send('Runtime.evaluate', {
          expression: `(() => {
            const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}');
            raw.state = raw.state || {};
            ${role ? `raw.state.currentUserId = '${role}';` : ''}
            raw.state.theme = raw.state.theme || { mode: 'dark', primary: '#c6ff3e', accent: '#2ee6c5' };
            raw.state.theme.mode = '${theme}';
            localStorage.setItem('mahar-db', JSON.stringify(raw));
            localStorage.setItem('mahar-lang', '${lang}');
          })()`
        });
        for (const route of routes) {
          await cdp.send('Page.navigate', { url: `${BASE}${route}` });
          await wait(1700);
          if (process.env.PROBE) {
            const probe = await cdp.send('Runtime.evaluate', {
              expression: process.env.PROBE,
              returnByValue: true
            });
            console.log('PROBE', JSON.stringify(probe.result.value));
          }
          const shot = await cdp.send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false
          });
          const slug = route.replace(/^\/+/, '').replace(/[^a-z0-9]+/gi, '-') || 'root';
          const name = `${theme}-${width}-${lang}-${slug}${role ? '-' + role : ''}.png`;
          await writeFile(path.join(OUT, name), Buffer.from(shot.data, 'base64'));
          console.log(path.join(OUT, name));
        }
      }
    }
  }
  cdp.close();
} finally {
  chrome.kill();
}
